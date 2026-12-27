import { collection, doc, onSnapshot, query, serverTimestamp, where, type DocumentData, type Transaction } from 'firebase/firestore'
import { createContext, createElement, useContext, useEffect, useState, type ReactNode } from 'react'
import { ErrorValidacion } from '../admin/useGuardado'
import type { Evento, Partido } from '../types'
import { escribir, siSeNiega } from './escritura'
import { db } from './firebase'

/**
 * Marcador en vivo. Un documento por partido en `envivo/{torneoId}_{partidoId}`, aparte del torneo, para que cada
 * gol solo mueva ese documento y no el torneo completo. Cualquiera de los dos delegados del partido (o el administrador)
 * marca el inicio, el medio tiempo y el final; cada delegado suma solo los goles de su equipo.
 * No cuenta para la tabla: al terminar, el administrador revisa y publica el resultado, y entonces se borra.
 */
export type EstadoEnVivo = 'primer' | 'medio' | 'segundo' | 'final'

export interface GolEnVivo {
  jugadorId?: string
  asistenciaId?: string
  /** Lo lleva el gol que suma el administrador, para deshacer justo ese. Editarlo se lo quita. */
  id?: string
}

export interface EnVivo {
  id: string
  torneoId: string
  partidoId: string
  localId: string
  visitanteId: string
  estado: EstadoEnVivo
  /** Milisegundos; los pone el servidor. */
  inicioEn?: number
  reanudadoEn?: number
  golesLocal: GolEnVivo[]
  golesVisitante: GolEnVivo[]
}

const COLECCION = 'envivo'

function base() {
  if (!db) throw new Error('Firebase no está configurado (src/lib/firebase.ts)')
  return db
}

const milisegundos = (valor: unknown) => (valor as { toMillis?: () => number } | undefined)?.toMillis?.()

export const idEnVivo = (torneoId: string, partidoId: string) => `${torneoId}_${partidoId}`

export function aEnVivo(id: string, d: DocumentData): EnVivo {
  return {
    id,
    torneoId: d.torneoId,
    partidoId: d.partidoId,
    localId: d.localId,
    visitanteId: d.visitanteId,
    estado: d.estado,
    inicioEn: milisegundos(d.inicioEn),
    reanudadoEn: milisegundos(d.reanudadoEn),
    golesLocal: d.golesLocal ?? [],
    golesVisitante: d.golesVisitante ?? [],
  }
}

/** Los partidos en vivo (o terminados sin publicar) del torneo, en tiempo real. Solo hay documentos mientras se juegan. */
export function useEnVivo(torneoId: string | undefined): EnVivo[] {
  const [lista, setLista] = useState<EnVivo[]>([])
  useEffect(() => {
    if (!db || !torneoId) return
    return onSnapshot(
      query(collection(db, COLECCION), where('torneoId', '==', torneoId)),
      (snap) => setLista(snap.docs.map((d) => aEnVivo(d.id, d.data({ serverTimestamps: 'estimate' })))),
      (error) => {
        console.error(error)
        setLista([])
      },
    )
  }, [torneoId])
  return lista
}

const Contexto = createContext<EnVivo[]>([])

export function ProveedorEnVivo({ torneoId, children }: { torneoId: string | undefined; children: ReactNode }) {
  const lista = useEnVivo(torneoId)
  return createElement(Contexto.Provider, { value: lista }, children)
}

/** Todos los marcadores en vivo del torneo, del proveedor (una sola escucha por página). */
export function useEnVivoTorneo(): EnVivo[] {
  return useContext(Contexto)
}

/** El marcador en vivo de un partido, si lo hay y corresponde a sus mismos equipos. */
export function useEnVivoDe(partido: Partido): EnVivo | undefined {
  const lista = useContext(Contexto)
  return lista.find((v) => v.partidoId === partido.id && v.localId === partido.localId && v.visitanteId === partido.visitanteId)
}

export function marcadorEnVivo(v: EnVivo) {
  return { local: v.golesLocal.length, visitante: v.golesVisitante.length }
}

/** Goles en vivo como eventos, para prellenar la captura del delegado o la revisión del administrador. */
export function eventosEnVivo(v: EnVivo, equipoId?: string): Evento[] {
  const lado = (goles: GolEnVivo[], id: string): Evento[] =>
    goles.map((g) => ({ tipo: 'gol', equipoId: id, ...(g.jugadorId && { jugadorId: g.jugadorId }), ...(g.asistenciaId && { asistenciaId: g.asistenciaId }) }))
  return [
    ...(!equipoId || equipoId === v.localId ? lado(v.golesLocal, v.localId) : []),
    ...(!equipoId || equipoId === v.visitanteId ? lado(v.golesVisitante, v.visitanteId) : []),
  ]
}

/** "1.er tiempo · 23'" mientras corre; "Medio tiempo"; "Final · por confirmar". */
export function textoEnVivo(v: EnVivo, ahora = Date.now()): string {
  const minutos = (desde?: number) => (desde ? Math.max(1, Math.floor((ahora - desde) / 60000) + 1) : null)
  if (v.estado === 'primer') return `1.er tiempo${minutos(v.inicioEn) ? ` · ${minutos(v.inicioEn)}'` : ''}`
  if (v.estado === 'segundo') return `2.º tiempo${minutos(v.reanudadoEn) ? ` · ${minutos(v.reanudadoEn)}'` : ''}`
  if (v.estado === 'medio') return 'Medio tiempo'
  return 'Final · por confirmar'
}

/** Reloj que se refresca cada 30 segundos, para los minutos del partido. */
export function useAhora(activo: boolean): number {
  const [ahora, setAhora] = useState(() => Date.now())
  useEffect(() => {
    if (!activo) return
    const t = setInterval(() => setAhora(Date.now()), 30000)
    return () => clearInterval(t)
  }, [activo])
  return ahora
}

const recienIniciado = (torneoId: string, p: Partido) => ({
  torneoId,
  partidoId: p.id,
  localId: p.localId,
  visitanteId: p.visitanteId,
  estado: 'primer',
  inicioEn: serverTimestamp(),
  golesLocal: [],
  golesVisitante: [],
  actualizadoEn: serverTimestamp(),
})

const campoDeGoles = (v: EnVivo, equipoId: string) => (equipoId === v.localId ? 'golesLocal' : 'golesVisitante')

/** Firestore no acepta campos undefined dentro de listas. */
const limpiar = (goles: GolEnVivo[]): GolEnVivo[] =>
  goles.map((g) => ({ ...(g.jugadorId && { jugadorId: g.jugadorId }), ...(g.asistenciaId && { asistenciaId: g.asistenciaId }), ...(g.id && { id: g.id }) }))

// ---------- Cambios al marcador ----------
// Parten de lo que hay en el servidor, no de lo que se ve en pantalla, y solo terminan bien si el servidor confirma.
// El delegado no puede tocar un marcador terminado (tampoco lo dejan las reglas); el administrador sí lo corrige y lo reabre.

/** Las reglas admiten 30 goles por equipo. */
const MAXIMO_GOLES = 30

export type CambioDeGoles =
  | { tipo: 'sumar'; gol: GolEnVivo }
  /** `visto` es la lista propia que tenía el delegado al abrir el gol `i`. */
  | { tipo: 'cambiar'; i: number; visto: GolEnVivo[]; gol: GolEnVivo }
  | { tipo: 'quitar'; i: number; visto: GolEnVivo[] }
  /** Quita el gol que se sumó con ese `id`, esté donde esté; ni el lugar ni el contenido prueban que sea el mismo. */
  | { tipo: 'deshacer'; id: string }

/** El gol que se quería deshacer ya no se puede reconocer, o hay más de uno que podría ser: no se quita nada. */
export class GolIrreconocible extends ErrorValidacion {}

/** Aplica un solo cambio a los goles del equipo; falla si el gol que se quiere tocar ya no es el que se vio. */
export function aplicarCambio(goles: GolEnVivo[], cambio: CambioDeGoles): GolEnVivo[] {
  if (cambio.tipo === 'sumar') {
    if (goles.length >= MAXIMO_GOLES) throw new ErrorValidacion(`El marcador en vivo admite hasta ${MAXIMO_GOLES} goles por equipo.`)
    // Dos goles con la misma referencia no se podrían distinguir al deshacer.
    if (cambio.gol.id && goles.some((g) => g.id === cambio.gol.id)) throw new ErrorValidacion('Ese gol ya estaba en el marcador. No se sumó otro; revisa la lista.')
    return limpiar([...goles, cambio.gol])
  }
  if (cambio.tipo === 'deshacer') {
    // Los goles sin `id` no cuentan: pedir deshacer sin referencia los reconocería a todos.
    const iguales = cambio.id ? goles.filter((g) => g.id === cambio.id).length : 0
    if (iguales > 1) throw new GolIrreconocible('Hay más de un gol con la misma referencia y no se sabe cuál es el tuyo. No se quitó ninguno; revisa la lista.')
    if (!iguales)
      throw new GolIrreconocible('Ese gol ya no está como lo sumaste: se editó, se quitó o se reinició el marcador. No se quitó ninguno; revisa la lista.')
    return limpiar(goles.filter((g) => g.id !== cambio.id))
  }
  const { i, visto } = cambio
  // Hasta ese gol la lista debe seguir igual; los goles que se hayan sumado después no estorban.
  const igual = (a?: GolEnVivo, b?: GolEnVivo) => !!a && !!b && a.jugadorId === b.jugadorId && a.asistenciaId === b.asistenciaId && a.id === b.id
  if (!visto.slice(0, i + 1).every((g, k) => igual(g, goles[k])))
    throw new ErrorValidacion('Ese gol cambió en otro dispositivo. No se guardó; cierra y revisa la lista.')
  return limpiar(cambio.tipo === 'quitar' ? goles.filter((_, k) => k !== i) : goles.map((g, k) => (k === i ? { ...cambio.gol, id: undefined } : g)))
}

const NEGADO = 'No se aceptó el cambio: el partido ya terminó, el resultado ya se publicó o tu cuenta cambió.'

async function leerAbierto(tx: Transaction, id: string, comoAdmin = false): Promise<EnVivo> {
  const d = await tx.get(doc(base(), COLECCION, id))
  if (!d.exists()) throw new ErrorValidacion('El marcador en vivo de este partido ya no está abierto.')
  const vivo = aEnVivo(d.id, d.data())
  if (vivo.estado === 'final' && !comoAdmin) throw new ErrorValidacion('El partido ya se terminó. Solo el administrador puede reabrirlo.')
  return vivo
}

/** Abre el marcador, pero nunca encima de uno que ya abrió otra persona. */
export async function iniciarPartido(torneoId: string, p: Partido) {
  const ref = doc(base(), COLECCION, idEnVivo(torneoId, p.id))
  await escribir(async (tx) => {
    if ((await tx.get(ref)).exists()) throw new ErrorValidacion('El marcador en vivo de este partido ya estaba abierto.')
    tx.set(ref, recienIniciado(torneoId, p))
  }).catch(siSeNiega('No se pudo iniciar: el resultado de este partido ya se publicó o tu cuenta cambió.'))
}

export const iniciarComoDelegado = iniciarPartido

/** Cambia de periodo solo si el partido sigue como lo vio quien lo pide; al terminar, también el marcador debe ser el que confirmó. */
async function pasarA(visto: EnVivo, estado: EstadoEnVivo, comoAdmin: boolean) {
  await escribir(async (tx) => {
    const vivo = await leerAbierto(tx, visto.id, comoAdmin)
    if (vivo.estado !== visto.estado) throw new ErrorValidacion(`${comoAdmin ? 'Otra persona' : 'El otro delegado'} ya cambió el periodo. Revisa el marcador.`)
    const [a, b] = [marcadorEnVivo(vivo), marcadorEnVivo(visto)]
    if (estado === 'final' && (a.local !== b.local || a.visitante !== b.visitante))
      throw new ErrorValidacion(`El marcador cambió a ${a.local}-${a.visitante}. Revísalo y confirma otra vez.`)
    // Al reabrir, el reloj sigue desde que empezó el segundo tiempo.
    const reanuda = estado === 'segundo' && !(vivo.estado === 'final' && vivo.reanudadoEn)
    tx.update(doc(base(), COLECCION, visto.id), { estado, ...(reanuda && { reanudadoEn: serverTimestamp() }), actualizadoEn: serverTimestamp() })
  }).catch(siSeNiega(NEGADO))
}

export const cambiarPeriodo = (visto: EnVivo, estado: EstadoEnVivo) => pasarA(visto, estado, false)

/** Como `cambiarPeriodo`, y además puede reabrir un marcador terminado. */
export const cambiarEstado = (visto: EnVivo, estado: EstadoEnVivo) => pasarA(visto, estado, true)

async function tocarGoles(v: EnVivo, equipoId: string, cambio: CambioDeGoles, comoAdmin: boolean): Promise<void> {
  const campo = campoDeGoles(v, equipoId)
  await escribir(async (tx) => {
    const vivo = await leerAbierto(tx, v.id, comoAdmin)
    tx.update(doc(base(), COLECCION, v.id), { [campo]: aplicarCambio(vivo[campo], cambio), actualizadoEn: serverTimestamp() })
  }).catch(siSeNiega(NEGADO))
}

export const cambiarMisGoles = (v: EnVivo, equipoId: string, cambio: CambioDeGoles) => tocarGoles(v, equipoId, cambio, false)

/** El administrador cambia los goles de cualquiera de los dos equipos, también con el partido terminado. */
export const cambiarGoles = (v: EnVivo, equipoId: string, cambio: CambioDeGoles) => tocarGoles(v, equipoId, cambio, true)

/** Solo el administrador, para descartar un en vivo equivocado. Al publicar el resultado lo borra `publicarResultado`. */
export async function borrarEnVivo(id: string) {
  await escribir((tx) => void tx.delete(doc(base(), COLECCION, id)))
}

/**
 * Lo que revisa el administrador antes de publicar: de cada equipo, su captura si la envió (trae tarjetas)
 * y si no, los goles que su delegado marcó en vivo.
 */
export function eventosParaRevision(partido: Partido, capturas: { equipoId: string; eventos: Evento[] }[], vivo?: EnVivo): Evento[] {
  return [partido.localId, partido.visitanteId].flatMap((id) => {
    const captura = capturas.find((c) => c.equipoId === id)
    if (captura) return captura.eventos.filter((e) => e.equipoId === id)
    return vivo ? eventosEnVivo(vivo, id) : []
  })
}
