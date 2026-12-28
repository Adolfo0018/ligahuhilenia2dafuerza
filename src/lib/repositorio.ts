import {
  collection,
  doc,
  getCountFromServer,
  getDocsFromServer,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
  type DocumentData,
  type DocumentSnapshot,
  type Transaction,
} from 'firebase/firestore'
import { ErrorValidacion } from '../admin/useGuardado'
import type { Cambio } from '../admin/calendario'
import type { Captura, Partido, Solicitud, TipoCompetencia, Torneo } from '../types'
import { aCaptura, idCaptura } from './delegados'
import { aEnVivo, idEnVivo, type EnVivo } from './envivo'
import { db } from './firebase'
import { etiquetaPartido, huella, nombreTorneo } from './formato'
import { estaPublicado } from './partidos'
import { escribir } from './escritura'
import { aPrivado, faltaSeparar, separar, unir } from './privados'

const TORNEOS = 'torneos'
const PRIVADOS = 'privados'

/** Lo que se guarda de un torneo; el id es el del documento y las fechas las pone el servidor. */
export type DatosTorneo = Omit<Torneo, 'id' | 'creadoEn'>

function base() {
  if (!db) throw new Error('Firebase no está configurado (src/lib/firebase.ts)')
  return db
}

/** `privado` es el documento reservado del torneo; solo lo tiene el administrador. */
export function aTorneo(id: string, d: DocumentData, privado?: DocumentData): Torneo {
  return unir({
    id,
    tipo: d.tipo,
    nombre: d.nombre,
    estado: d.estado,
    equipos: d.equipos ?? [],
    jugadores: d.jugadores ?? [],
    partidos: d.partidos ?? [],
    suspensiones: d.suspensiones ?? [],
    sanciones: d.sanciones ?? [],
    plazoCapturaHoras: d.plazoCapturaHoras,
    anuncios: d.anuncios ?? [],
    creadoEn: d.creadoEn?.toMillis() ?? Date.now(),
  }, aPrivado(privado))
}

/**
 * Escucha los torneos en tiempo real: al publicar un resultado, la vista se actualiza sin recargar (RNF-004).
 * Sin `todos` descarga solo el que está en curso: cada torneo pesa decenas de KB y los terminados casi nadie los abre.
 * Con `conPrivados` (solo el panel del administrador) agrega los datos reservados y espera a tener ambas partes.
 * Con `confirmar` (sitio público) espera a que responda el servidor: sin conexión, una lista vacía no quiere decir que no haya torneos.
 */
export function escucharTorneos(todos: boolean, conPrivados: boolean, alCambiar: (torneos: Torneo[]) => void, alFallar: (error: Error) => void, confirmar = false) {
  const torneos = collection(base(), TORNEOS)
  let publicos: DocumentSnapshot[] | undefined
  let privados = conPrivados ? undefined : new Map<string, DocumentData>()
  const avisar = () => {
    if (!publicos || !privados) return
    const reservado = privados
    alCambiar(
      publicos.map((d) => {
        const datos = d.data({ serverTimestamps: 'estimate' })!
        const t = aTorneo(d.id, datos, reservado.get(d.id))
        return conPrivados && faltaSeparar(datos) ? { ...t, porSeparar: true } : t
      }),
    )
  }
  const dejar = [
    onSnapshot(
      todos ? torneos : query(torneos, where('estado', 'in', ['regular', 'liguilla'])),
      { includeMetadataChanges: confirmar },
      (snap) => {
        if (confirmar && (publicos ? !snap.docChanges().length : snap.metadata.fromCache)) return
        publicos = snap.docs
        avisar()
      },
      alFallar,
    ),
  ]
  if (conPrivados) {
    dejar.push(
      onSnapshot(
        collection(base(), PRIVADOS),
        (snap) => {
          privados = new Map(snap.docs.map((d) => [d.id, d.data()]))
          avisar()
        },
        alFallar,
      ),
    )
  }
  return () => dejar.forEach((f) => f())
}

/** Las dos partes de un torneo leídas en una transacción. */
export interface TorneoLeido {
  torneo?: Torneo
  publico?: DocumentData
  privado?: DocumentData
}

export async function leerTorneo(tx: Transaction, id: string): Promise<TorneoLeido> {
  const [publico, privado] = await Promise.all([TORNEOS, PRIVADOS].map((c) => tx.get(doc(base(), c, id))))
  return { torneo: publico.exists() ? aTorneo(id, publico.data(), privado.data()) : undefined, publico: publico.data(), privado: privado.data() }
}

async function leerExistente(tx: Transaction, id: string) {
  const leido = await leerTorneo(tx, id)
  if (!leido.torneo) throw new Error('El torneo ya no existe')
  return { ...leido, torneo: leido.torneo }
}

/**
 * Único lugar donde se escribe un torneo: reparte lo público y lo reservado en sus dos documentos, en la misma transacción.
 * Reemplaza el documento público completo, así un torneo guardado con el formato anterior queda separado al primer cambio.
 */
export function guardarTorneo(tx: Transaction, id: string, leido: TorneoLeido, nuevo: DatosTorneo) {
  const { publico, privado } = separar(nuevo)
  tx.set(doc(base(), TORNEOS, id), { ...publico, creadoEn: leido.publico?.creadoEn ?? serverTimestamp(), guardadoEn: serverTimestamp() })
  // Se escribe también vacío: así un respaldo distingue "no había nada reservado" de "no se sabe".
  if (!leido.privado || huella(privado) !== huella(aPrivado(leido.privado))) tx.set(doc(base(), PRIVADOS, id), { ...privado, actualizadoEn: serverTimestamp() })
}

/** Cuántos torneos terminados hay, sin descargarlos (cuesta una lectura). */
export async function contarTerminados(): Promise<number> {
  const cuenta = await getCountFromServer(query(collection(base(), TORNEOS), where('estado', '==', 'terminado')))
  return cuenta.data().count
}

export interface NuevoTorneo {
  tipo: TipoCompetencia
  nombre: string
  /** Torneo del que se copian equipos y jugadores; la inscripción de cada torneo es aparte. */
  copiarDe?: Torneo
  /** Torneos en curso que pasan a terminados: solo hay uno en curso a la vez. */
  terminar: Torneo[]
}

/**
 * Falla si hay otro torneo en curso además de `id` y de los que se van a terminar en la misma transacción. Se llama antes de
 * escribir. Una transacción no puede consultar una colección, así que todas las activaciones leen y reescriben
 * `configuracion/sitio` sin cambiar su contenido: si dos coinciden, Firestore repite la segunda y ya ve a la primera.
 */
export async function exigirUnicoEnCurso(tx: Transaction, id: string, terminar: string[] = []): Promise<TorneoLeido[]> {
  const turno = doc(base(), 'configuracion', 'sitio')
  const sitio = await tx.get(turno)
  const enCurso = await getDocsFromServer(query(collection(base(), TORNEOS), where('estado', 'in', ['regular', 'liguilla'])))
  const otros = enCurso.docs.filter((d) => d.id !== id).map((d) => aTorneo(d.id, d.data()))
  const ajeno = otros.find((t) => !terminar.includes(t.id))
  if (ajeno) throw new ErrorValidacion(`${nombreTorneo(ajeno)} está en curso y solo puede haber uno. Termínalo primero.`)
  const leidos = await Promise.all(otros.map((t) => leerTorneo(tx, t.id)))
  tx.set(turno, { ocultos: sitio.data()?.ocultos ?? [], actualizadoEn: serverTimestamp() })
  return leidos
}

export async function crearTorneo({ tipo, nombre, copiarDe, terminar }: NuevoTorneo): Promise<string> {
  const ref = doc(collection(base(), TORNEOS))
  const datos: DatosTorneo = {
    tipo,
    nombre,
    estado: 'regular',
    // El sorteo de desempate es de cada torneo.
    equipos: copiarDe?.equipos.map(({ sorteo: _sorteo, ...e }) => e) ?? [],
    jugadores: copiarDe?.jugadores ?? [],
    partidos: [],
    suspensiones: [],
    sanciones: [],
  }
  await runTransaction(base(), async (tx) => {
    const otros = await exigirUnicoEnCurso(tx, ref.id, terminar.map((t) => t.id))
    guardarTorneo(tx, ref.id, {}, datos)
    for (const o of otros) if (o.torneo) guardarTorneo(tx, o.torneo.id, o, { ...o.torneo, estado: 'terminado' })
  })
  return ref.id
}

/** Quita las suspensiones cuyo partido o jugador se borra con este cambio: ya no contaban y dejarían un respaldo con referencias rotas. */
function sinSuspensionesDeBorrados(antes: Torneo, nuevo: Torneo): Torneo {
  const borrados = (a: { id: string }[], b: { id: string }[]) => {
    const quedan = new Set(b.map((x) => x.id))
    return new Set(a.filter((x) => !quedan.has(x.id)).map((x) => x.id))
  }
  const partidos = borrados(antes.partidos, nuevo.partidos)
  const jugadores = borrados(antes.jugadores, nuevo.jugadores)
  return { ...nuevo, suspensiones: nuevo.suspensiones.filter((s) => !partidos.has(s.partidoId) && !jugadores.has(s.jugadorId)) }
}

/**
 * Lee la versión más reciente del torneo, le aplica el cambio y la guarda en una transacción, para no pisar otros cambios.
 * `ademas` escribe otros documentos en la misma transacción y `antesDe` lee los que hagan falta para decidir el cambio.
 */
export async function modificarTorneo(
  id: string,
  cambio: (t: Torneo) => Partial<DatosTorneo>,
  ademas?: (tx: Transaction) => void,
  antesDe?: (tx: Transaction) => Promise<void>,
): Promise<void> {
  await runTransaction(base(), async (tx) => {
    await antesDe?.(tx)
    const leido = await leerExistente(tx, id)
    const antes = leido.torneo
    const nuevo = cambio(antes)
    if (antes.estado === 'terminado' && nuevo.estado && nuevo.estado !== 'terminado') await exigirUnicoEnCurso(tx, id)
    guardarTorneo(tx, id, leido, sinSuspensionesDeBorrados(antes, { ...antes, ...nuevo }))
    ademas?.(tx)
  })
}

/** Pasa los datos reservados de un torneo con el formato anterior a su documento privado. Repetirlo no cambia nada. */
export function separarReservados(id: string): Promise<void> {
  return modificarTorneo(id, () => ({}))
}

/**
 * Separa todos los torneos que falten, también los que no estén a la vista, y vuelve a revisar en el servidor. Solo termina bien
 * si no queda ninguno: si algo falla, los ya separados quedan protegidos y se puede repetir.
 */
export async function separarPendientes(): Promise<void> {
  const pendientes = async () => (await getDocsFromServer(collection(base(), TORNEOS))).docs.filter((d) => faltaSeparar(d.data())).map((d) => d.id)
  let fallo: unknown
  for (const id of await pendientes()) await separarReservados(id).catch((e) => (fallo = e))
  const quedan = (await pendientes()).length
  if (quedan) {
    console.error(fallo)
    throw new ErrorValidacion(`${quedan === 1 ? 'Queda 1 torneo' : `Quedan ${quedan} torneos`} por separar; los demás ya están protegidos. Vuelve a intentarlo.`)
  }
}

/** Lo que el administrador tenía a la vista al abrir la captura; si cambió mientras tanto, no se pisa. */
export interface VistoAlCapturar {
  partido: Partido
  capturas: Captura[]
  vivo?: EnVivo
}

const resultadoDePartido = ({ localId, visitanteId, estado, eventos, administrativo, penales }: Partido) =>
  huella([localId, visitanteId, estado, eventos, administrativo ?? null, penales ?? null])

/** Capturas y marcador en vivo de un partido. Las capturas se buscan por su id fijo, así entra también la que un delegado acabe de enviar. */
async function leerEnvios(tx: Transaction, torneoId: string, { id, localId, visitanteId }: Partido, vistas: Captura[]) {
  const ids = new Set([...vistas.map((c) => c.id), ...[localId, visitanteId].map((e) => idCaptura(torneoId, id, e))])
  const [docVivo, ...docsCapturas] = await Promise.all([
    tx.get(doc(base(), 'envivo', idEnVivo(torneoId, id))),
    ...[...ids].map((c) => tx.get(doc(base(), 'capturas', c))),
  ])
  return {
    capturas: docsCapturas.flatMap((d) => (d.exists() ? [aCaptura(d.id, d.data())] : [])),
    vivo: docVivo.exists() ? aEnVivo(docVivo.id, docVivo.data()) : undefined,
  }
}

type Envios = Awaited<ReturnType<typeof leerEnvios>>

function mismosEnvios({ localId, visitanteId }: Partido, a: Envios, b: Envios): boolean {
  // Un marcador en vivo de otros equipos ya no es de este partido: solo se borra.
  const goles = (v?: EnVivo) => (v && v.localId === localId && v.visitanteId === visitanteId ? [v.golesLocal, v.golesVisitante] : [])
  const clave = (e: Envios) => huella([e.capturas.map((c) => [c.id, c.enviadoEn]).sort(), goles(e.vivo)])
  return clave(a) === clave(b)
}

/** Al publicar cierra las capturas (RN-013) y quita el vivo; al retirar el resultado, las reabre. */
function escribirEnvios(tx: Transaction, { capturas, vivo }: Envios, publicar: boolean) {
  for (const c of capturas) if (c.cerrada !== publicar) tx.update(doc(base(), 'capturas', c.id), { cerrada: publicar })
  if (publicar && vivo) tx.delete(doc(base(), 'envivo', vivo.id))
}

/**
 * Cambia el resultado de un partido y, en la misma transacción, sus capturas y su marcador en vivo: o se guarda todo o nada. */
async function cambiarResultado(torneoId: string, visto: VistoAlCapturar, cambio: Partial<Partido>, publicar: boolean): Promise<void> {
  await runTransaction(base(), async (tx) => {
    const { id } = visto.partido
    const [leido, envios] = await Promise.all([leerExistente(tx, torneoId), leerEnvios(tx, torneoId, visto.partido, visto.capturas)])
    const t = leido.torneo
    const partido = t.partidos.find((p) => p.id === id)
    if (!partido) throw new ErrorValidacion('Este partido ya no existe.')
    const nuevo: Partido = { ...partido, ...cambio }

    // Si ya está justo como se quiere dejar (un reintento), no hay nada que comparar.
    if (resultadoDePartido(partido) !== resultadoDePartido(nuevo)) {
      if (resultadoDePartido(partido) !== resultadoDePartido(visto.partido))
        throw new ErrorValidacion('Este partido cambió en otra sesión. Cierra la captura y vuelve a abrirla para ver lo último.')
      if (publicar && !mismosEnvios(visto.partido, envios, { capturas: visto.capturas, vivo: visto.vivo }))
        throw new ErrorValidacion('Los delegados enviaron algo nuevo de este partido. Cierra la captura y vuelve a abrirla para revisarlo.')
    }

    guardarTorneo(tx, torneoId, leido, { ...t, partidos: t.partidos.map((p) => (p.id === id ? nuevo : p)) })
    escribirEnvios(tx, envios, publicar)
  })
}

export interface PlanCalendario {
  cambios: Cambio[]
  partidos: Partido[]
}

/** Partidos ya existentes a los que el calendario pegado les pone resultado. */
export function seVanAPublicar(t: Torneo, plan: PlanCalendario): Partido[] {
  const sinPublicar = new Set(t.partidos.filter((p) => !estaPublicado(p)).map((p) => p.id))
  return plan.partidos.filter((p) => estaPublicado(p) && sinPublicar.has(p.id))
}

/**
 * Guarda el calendario pegado. Un resultado importado se publica igual que uno capturado: en la misma transacción cierra las
 * capturas y quita el marcador en vivo. Se vuelve a planear con lo vigente y, si ya no es lo que el administrador revisó, no guarda nada.
 */
export async function importarCalendario(
  torneoId: string,
  visto: { torneo: Torneo; plan: PlanCalendario; capturas: Captura[]; vivos: EnVivo[] },
  planear: (t: Torneo) => PlanCalendario,
): Promise<void> {
  const revisado = (t: Torneo, { cambios }: PlanCalendario) =>
    huella(cambios.map((c) => [c.fila.linea, c.tipo, c.detalle, t.partidos.find((p) => p.id === c.partidoId) ?? null]))
  await runTransaction(base(), async (tx) => {
    const leido = await leerExistente(tx, torneoId)
    const plan = planear(leido.torneo)
    if (revisado(leido.torneo, plan) !== revisado(visto.torneo, visto.plan))
      throw new ErrorValidacion('El calendario cambió en otra sesión mientras lo revisabas. No se guardó nada; revisa las filas de nuevo.')
    const publicar = await Promise.all(
      seVanAPublicar(leido.torneo, plan).map(async (partido) => {
        const vistos = { capturas: visto.capturas.filter((c) => c.partidoId === partido.id), vivo: visto.vivos.find((v) => v.partidoId === partido.id) }
        const envios = await leerEnvios(tx, torneoId, partido, vistos.capturas)
        if (!mismosEnvios(partido, envios, vistos))
          throw new ErrorValidacion(`Los delegados enviaron algo nuevo de ${etiquetaPartido(partido)}. No se guardó nada; revisa las filas de nuevo.`)
        return envios
      }),
    )
    guardarTorneo(tx, torneoId, leido, { ...leido.torneo, partidos: plan.partidos })
    for (const envios of publicar) escribirEnvios(tx, envios, true)
  })
}

/** Publica el resultado, cierra las capturas de los delegados (RN-013) y retira el marcador en vivo. */
export function publicarResultado(torneoId: string, visto: VistoAlCapturar, resultado: Partial<Partido>): Promise<void> {
  return cambiarResultado(torneoId, visto, resultado, true)
}

/** El partido vuelve a programado y los delegados pueden capturar de nuevo. */
export function quitarResultado(torneoId: string, visto: VistoAlCapturar): Promise<void> {
  return cambiarResultado(torneoId, visto, { estado: 'programado', eventos: [], administrativo: undefined, penales: undefined }, false)
}

/** Aplica las solicitudes al torneo y las borra en la misma transacción. Si alguna ya se resolvió o se retiró, no aplica ninguna. */
export async function aprobarSolicitudes(torneoId: string, solicitudes: Solicitud[], aplicar: (t: Torneo, s: Solicitud[]) => Partial<DatosTorneo>): Promise<void> {
  await runTransaction(base(), async (tx) => {
    const refs = solicitudes.map((s) => doc(base(), 'solicitudes', s.id))
    const [leido, pendientes] = await Promise.all([leerExistente(tx, torneoId), Promise.all(refs.map((r) => tx.get(r)))])
    if (pendientes.some((d) => d.data()?.estado !== 'pendiente'))
      throw new ErrorValidacion('Alguna de esas solicitudes ya se resolvió o se retiró. Revisa la lista e intenta de nuevo.')
    const nuevo = { ...leido.torneo, ...aplicar(leido.torneo, solicitudes) }
    guardarTorneo(tx, torneoId, leido, sinSuspensionesDeBorrados(leido.torneo, nuevo))
    for (const r of refs) tx.delete(r)
  })
}

export async function borrarTorneo(id: string): Promise<void> {
  await escribir((tx) => {
    for (const coleccion of [TORNEOS, PRIVADOS]) tx.delete(doc(base(), coleccion, id))
  })
}
