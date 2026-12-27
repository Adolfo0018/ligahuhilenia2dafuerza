import { deleteField, doc, onSnapshot, serverTimestamp } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { ErrorValidacion } from '../admin/useGuardado'
import type { Anuncio, Cobro, Ronda, Torneo } from '../types'
import { db } from './firebase'
import { huella } from './formato'
import { RONDAS } from './liguilla'
import { modificarTorneo } from './repositorio'

/**
 * Publicidad por jornada de fase regular y por ronda de liguilla. Cada una es un "espacio" con su patrocinador
 * oficial y sus anuncios regulares.
 * - Los anuncios publicados van en `torneos/{id}.anuncios`, que el sitio ya lee: cero lecturas extra por visita. Los
 *   borradores y retirados van aparte, donde el público no los lee (ver privados.ts).
 * - El importe y el estado de pago van en `cobros/{torneoId}`, que solo el administrador puede leer y escribir.
 * - Los logos son archivos estáticos en src/assets/publicidad (agregar uno requiere desplegar).
 */

const ARCHIVOS = import.meta.glob<string>('../assets/publicidad/*.{webp,png,jpg,jpeg,svg}', {
  eager: true,
  query: '?url',
  import: 'default',
})

/** Logos disponibles: nombre del archivo sin extensión → URL publicada. */
export const LOGOS = new Map(
  Object.entries(ARCHIVOS)
    .map(([ruta, url]) => [ruta.split('/').pop()!.replace(/\.[^.]+$/, ''), url] as const)
    .sort(([a], [b]) => a.localeCompare(b)),
)

/** Fecha local de hoy como "2026-11-14". */
export const hoyLocal = () => new Date().toLocaleDateString('sv-SE')

export type Vigencia = 'vigente' | 'programado' | 'vencido'

export function vigencia(a: Pick<Anuncio, 'inicio' | 'fin'>, hoy = hoyLocal()): Vigencia {
  if (hoy < a.inicio) return 'programado'
  if (hoy > a.fin) return 'vencido'
  return 'vigente'
}

const porOrden = (a: Anuncio, b: Anuncio) => a.orden - b.orden || a.negocio.localeCompare(b.negocio)

/** Espacio publicitario: "j5" para la jornada 5, o la ronda de liguilla ("cuartos", "semifinal", "final"). */
export type Espacio = string

export const espacioJornada = (jornada: number): Espacio => `j${jornada}`

export function espacioDe(a: Pick<Anuncio, 'jornada' | 'ronda'>): Espacio {
  return a.ronda ?? espacioJornada(a.jornada ?? 0)
}

export const esLiguilla = (espacio: Espacio) => !espacio.startsWith('j')

/** Los campos que ubican un anuncio en su espacio. */
export function ubicacion(espacio: Espacio): Pick<Anuncio, 'jornada' | 'ronda'> {
  return esLiguilla(espacio) ? { ronda: espacio as Ronda } : { jornada: Number(espacio.slice(1)) }
}

/** "Jornada 5", "Cuartos de final", "Semifinales", "Final". */
export function nombreEspacio(espacio: Espacio): string {
  return esLiguilla(espacio) ? (RONDAS.find((r) => r.id === espacio)?.nombre ?? espacio) : `Jornada ${espacio.slice(1)}`
}

const ETIQUETAS_OFICIAL: Record<Ronda, string> = {
  cuartos: 'Patrocinador oficial de los cuartos de final',
  semifinal: 'Patrocinador oficial de las semifinales',
  final: 'Patrocinador oficial de la final',
}

export function etiquetaOficial(a: Pick<Anuncio, 'ronda'>): string {
  return a.ronda ? ETIQUETAS_OFICIAL[a.ronda] : 'Patrocinador oficial de la jornada'
}

/** Partidos del espacio, para proponer la vigencia. */
export function partidosDeEspacio(t: Torneo, espacio: Espacio) {
  const u = ubicacion(espacio)
  return t.partidos.filter((p) => (u.ronda ? p.ronda === u.ronda : p.fase === 'regular' && p.jornada === u.jornada))
}

/** Lo que ve el público en una jornada o ronda: solo lo publicado y vigente hoy. */
export function publicidadDe(t: Torneo, espacio: Espacio, hoy = hoyLocal()) {
  const visibles = (t.anuncios ?? []).filter((a) => espacioDe(a) === espacio && a.estado === 'publicado' && vigencia(a, hoy) === 'vigente')
  return {
    oficial: visibles.find((a) => a.tipo === 'oficial'),
    regulares: visibles.filter((a) => a.tipo === 'regular').sort(porOrden),
  }
}

/** Todos los de un espacio, para el panel. */
export function anunciosDe(t: Torneo, espacio: Espacio) {
  const lista = (t.anuncios ?? []).filter((a) => espacioDe(a) === espacio)
  return {
    oficial: lista.find((a) => a.tipo === 'oficial' && a.estado !== 'retirado'),
    regulares: lista.filter((a) => a.tipo === 'regular').sort(porOrden),
    oficialesRetirados: lista.filter((a) => a.tipo === 'oficial' && a.estado === 'retirado'),
  }
}

/** Convierte lo capturado en un enlace seguro; un número de 10 dígitos se vuelve WhatsApp. Nada más se acepta. */
export function enlaceSeguro(enlace?: string): string | undefined {
  const e = enlace?.trim()
  if (!e) return undefined
  const digitos = e.replace(/[\s()-]/g, '')
  if (/^\+?\d{10,13}$/.test(digitos)) {
    const n = digitos.replace(/^\+/, '')
    return `https://wa.me/${n.length === 10 ? `52${n}` : n}`
  }
  if (/^(https?:\/\/|tel:|mailto:)/i.test(e)) return e
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(e)) return `https://${e}`
  return undefined
}

// ---------- Escritura (solo administrador) ----------

function base() {
  if (!db) throw new Error('Firebase no está configurado (src/lib/firebase.ts)')
  return db
}

interface Cambio {
  anuncios: Anuncio[]
  /** Solo los cobros que se tocan; `null` lo borra. */
  cobros?: Record<string, Cobro | null>
}

const SIN_LEER: Record<string, Cobro> = {}

/**
 * Cambia la lista de anuncios del torneo en una transacción. La transacción lee la versión más reciente del torneo:
 * si otro administrador asignó el patrocinador oficial del mismo espacio, Firestore la repite y la validación lo rechaza.
 * `leerCobros` lee también los importes vigentes, para decidir con ellos y no con los que tenía la pantalla.
 */
async function transaccion(torneoId: string, cambio: (anuncios: Anuncio[], cobros: Record<string, Cobro>) => Cambio, leerCobros = false) {
  const ref = doc(base(), 'cobros', torneoId)
  let vigentes = SIN_LEER
  let cobros: Cambio['cobros']
  await modificarTorneo(
    torneoId,
    (t) => {
      const nuevo = cambio(t.anuncios ?? [], vigentes)
      validarOficiales(nuevo.anuncios)
      cobros = nuevo.cobros
      return { anuncios: nuevo.anuncios }
    },
    (tx) => {
      if (cobros)
        tx.set(
          ref,
          {
            porAnuncio: Object.fromEntries(Object.entries(cobros).map(([id, c]) => [id, c ?? deleteField()])),
            actualizadoEn: serverTimestamp(),
          },
          { merge: true },
        )
    },
    leerCobros ? async (tx) => void (vigentes = (await tx.get(ref)).data()?.porAnuncio ?? {}) : undefined,
  )
}

/** Un solo patrocinador oficial (no retirado) por jornada o ronda. */
export function validarOficiales(anuncios: Anuncio[]) {
  const vistos = new Map<Espacio, Anuncio>()
  for (const a of anuncios) {
    if (a.tipo !== 'oficial' || a.estado === 'retirado') continue
    const e = espacioDe(a)
    const otro = vistos.get(e)
    if (otro) throw new ErrorValidacion(`${nombreEspacio(e)} ya tiene patrocinador oficial: ${otro.negocio}. Retíralo o cámbialo a regular.`)
    vistos.set(e, a)
  }
}

/** Un anuncio con su cobro, como estaban en un momento dado. */
export interface VersionAnuncio {
  anuncio: Anuncio
  cobro?: Cobro
}

/** Lo que se captura en el formulario. El orden y el estado se cambian aparte. */
const CAMPOS = ['jornada', 'ronda', 'tipo', 'negocio', 'logo', 'mensaje', 'enlace', 'textoBoton', 'inicio', 'fin'] as const
export type CampoAnuncio = (typeof CAMPOS)[number] | 'cobro'

/** Otra sesión cambió lo mismo que se quería guardar. No se guardó nada; `vigente` es lo que hay en el servidor. */
export class ConflictoAnuncio extends ErrorValidacion {
  readonly vigente: VersionAnuncio
  readonly campos: CampoAnuncio[]
  constructor(vigente: VersionAnuncio, campos: CampoAnuncio[]) {
    super('No se guardó: otra sesión cambió lo mismo. Elige con qué te quedas y vuelve a guardar.')
    this.vigente = vigente
    this.campos = campos
  }
}

/** Pone sobre lo vigente solo lo que cambió respecto a lo que se abrió. El importe y el pago van juntos: un pago se confirma por un importe. */
function combinar(visto: VersionAnuncio, mio: VersionAnuncio, vigente: VersionAnuncio): VersionAnuncio {
  const campos: CampoAnuncio[] = []
  const editados: Partial<Anuncio> = {}
  for (const c of CAMPOS) {
    if (mio.anuncio[c] === visto.anuncio[c]) continue
    if (vigente.anuncio[c] !== visto.anuncio[c] && vigente.anuncio[c] !== mio.anuncio[c]) campos.push(c)
    Object.assign(editados, { [c]: mio.anuncio[c] })
  }
  const anuncio = { ...vigente.anuncio, ...editados }
  if (anuncio.tipo === 'regular') anuncio.textoBoton = undefined
  // Una sesión movió el inicio y la otra el fin, y juntos quedan al revés.
  if (anuncio.fin < anuncio.inicio && !campos.includes('inicio') && !campos.includes('fin')) campos.push('inicio', 'fin')
  const [antes, quiero, hay] = [visto, mio, vigente].map((v) => huella(v.cobro))
  if (quiero !== antes && hay !== antes && hay !== quiero) campos.push('cobro')
  if (campos.length) throw new ConflictoAnuncio(vigente, campos)
  return { anuncio, cobro: quiero === antes ? vigente.cobro : mio.cobro }
}

/** Crea un anuncio con su cobro. El orden de un regular nuevo es el último de su espacio. Repetirlo no lo duplica ni lo pisa. */
export function guardarAnuncio(torneoId: string, anuncio: Anuncio, cobro: Cobro) {
  return transaccion(
    torneoId,
    (lista, cobros) => {
      const existe = lista.find((a) => a.id === anuncio.id)
      if (existe) {
        const nuevo = limpiar(anuncio)
        if (CAMPOS.some((c) => existe[c] !== nuevo[c]) || huella(cobros[anuncio.id]) !== huella(cobro))
          throw new ErrorValidacion('Este anuncio ya se había guardado con otros datos. No se cambió; ciérralo y edítalo desde la lista.')
        return { anuncios: lista }
      }
      const orden = Math.max(0, ...lista.filter((a) => espacioDe(a) === espacioDe(anuncio) && a.tipo === anuncio.tipo).map((a) => a.orden)) + 1
      return { anuncios: [...lista, limpiar({ ...anuncio, orden })], cobros: { [anuncio.id]: cobro } }
    },
    true,
  )
}

/**
 * Guarda solo lo que se cambió desde que se abrió (`visto`): lo demás, el estado y el cobro siguen como estén en el servidor.
 * Si otra sesión cambió lo mismo, lanza `ConflictoAnuncio`.
 */
export function editarAnuncio(torneoId: string, visto: VersionAnuncio, anuncio: Anuncio, cobro?: Cobro) {
  return transaccion(
    torneoId,
    (lista, cobros) => {
      const { id } = visto.anuncio
      const vigente: VersionAnuncio = { anuncio: exigir(lista, id).find((a) => a.id === id)!, cobro: cobros[id] }
      const nuevo = combinar(visto, { anuncio, cobro }, vigente)
      return {
        anuncios: lista.map((a) => (a.id === id ? limpiar(nuevo.anuncio) : a)),
        ...(nuevo.cobro && nuevo.cobro !== vigente.cobro && { cobros: { [id]: nuevo.cobro } }),
      }
    },
    true,
  )
}

/** Publicar o retirar. No toca el cobro: registrar un pago no publica y publicar no marca pagado. */
export function cambiarEstadoAnuncio(torneoId: string, id: string, estado: Anuncio['estado']) {
  return transaccion(torneoId, (lista) => ({ anuncios: exigir(lista, id).map((a) => (a.id === id ? { ...a, estado } : a)) }))
}

/** Registra el pago sin tocar el anuncio ni el importe vigente; devuelve el cobro como quedó. */
export async function cambiarPago(torneoId: string, id: string, { pagado }: Pick<Cobro, 'pagado'>): Promise<Cobro> {
  let quedo!: Cobro
  await transaccion(
    torneoId,
    (lista, cobros) => {
      const anuncios = exigir(lista, id)
      if (!cobros[id]) throw new ErrorValidacion('Este anuncio no tiene importe registrado. Edítalo para capturarlo.')
      quedo = { importe: cobros[id].importe, pagado }
      return { anuncios, cobros: { [id]: quedo } }
    },
    true,
  )
  return quedo
}

function exigir(lista: Anuncio[], id: string) {
  if (!lista.some((a) => a.id === id)) throw new ErrorValidacion('Este anuncio ya no existe: se borró en otra sesión.')
  return lista
}

export function borrarAnuncio(torneoId: string, id: string) {
  return transaccion(torneoId, (lista) => ({ anuncios: lista.filter((a) => a.id !== id), cobros: { [id]: null } }))
}

/** Sube o baja un anuncio regular entre los no retirados de su espacio; renumera para que el orden quede 1, 2, 3… */
export function moverAnuncio(torneoId: string, id: string, paso: -1 | 1) {
  return transaccion(torneoId, (lista) => {
    const anuncio = lista.find((a) => a.id === id)
    if (!anuncio) return { anuncios: lista }
    const grupo = lista.filter((a) => espacioDe(a) === espacioDe(anuncio) && a.tipo === 'regular').sort(porOrden)
    const i = grupo.findIndex((a) => a.id === id)
    let j = i + paso
    // Los retirados van aparte: saltarlos evita un movimiento que no se nota.
    while (grupo[j]?.estado === 'retirado') j += paso
    if (j < 0 || j >= grupo.length) return { anuncios: lista }
    grupo.splice(j, 0, ...grupo.splice(i, 1))
    const nuevoOrden = new Map(grupo.map((a, k) => [a.id, k + 1]))
    return { anuncios: lista.map((a) => (nuevoOrden.has(a.id) ? { ...a, orden: nuevoOrden.get(a.id)! } : a)) }
  })
}

/** Firestore no acepta campos undefined: quita los opcionales vacíos. */
function limpiar(a: Anuncio): Anuncio {
  return Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined && v !== '')) as unknown as Anuncio
}

export type CargaCobros = { estado: 'cargando' } | { estado: 'listo'; cobros: Record<string, Cobro> } | { estado: 'error' }

/** Importes y pagos del torneo. Solo se usa en el panel del administrador: el público no tiene permiso de leerlos. */
export function useCobros(torneoId: string): CargaCobros {
  const [carga, setCarga] = useState<CargaCobros>({ estado: 'cargando' })
  useEffect(() => {
    if (!db) return setCarga({ estado: 'listo', cobros: {} })
    setCarga({ estado: 'cargando' })
    return onSnapshot(
      doc(db, 'cobros', torneoId),
      (snap) => setCarga({ estado: 'listo', cobros: (snap.data()?.porAnuncio as Record<string, Cobro>) ?? {} }),
      (error) => {
        console.error(error)
        setCarga({ estado: 'error' })
      },
    )
  }, [torneoId])
  return carga
}
