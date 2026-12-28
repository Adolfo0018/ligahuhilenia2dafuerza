import { liga } from '../data'
import type { Partido, Torneo } from '../types'
import type { EnVivo } from './envivo'
import { RONDAS } from './liguilla'
import { estaPublicado, porFecha, totalJornadas } from './partidos'
import { espacioJornada, type Espacio } from './publicidad'

/**
 * Cómo presenta el sitio público cada partido y qué jornada o ronda toca. Solo decide qué se muestra: no cambia ningún
 * dato ni el estado guardado del partido.
 */

const RELOJ = new Intl.DateTimeFormat('sv-SE', { timeZone: liga.zonaHoraria, dateStyle: 'short', timeStyle: 'short' })

/** Fecha y hora de la liga, "2026-11-07T10:00", con el mismo formato que `Partido.fecha`; no depende de la zona del teléfono. */
export const horaLiga = (ms = Date.now()) => RELOJ.format(ms).replace(' ', 'T')

/** Un calendario sin hora se guarda como 00:00. */
export const sinHora = (fecha: string) => fecha.endsWith('T00:00')

const vencio = (fecha: string, ahora: string) => (sinHora(fecha) ? fecha.slice(0, 10) < ahora.slice(0, 10) : fecha <= ahora)

// ---------- Marcador en vivo ----------

/** Después de estos minutos añadidos ya no se cuentan uno por uno. */
const MAXIMO_ANADIDO = 10
/** El descanso normal entre tiempos. */
const DESCANSO = 15
/**
 * Minutos que puede pasarse un periodo de su duración antes de dudar del marcador. Cubre el tiempo extra y los penales de la
 * final, que se juegan dentro del segundo tiempo del marcador. No depende de los goles: un 0-0 no es una señal perdida.
 */
const TOLERANCIA = 75

const minutosDesde = (desde: number | undefined, ahora: number) => (desde ? Math.floor((ahora - desde) / 60000) : null)

/** "23′", "45+2′", "45+′" (añadido largo), "68′" en el segundo tiempo, "Medio tiempo". Sin hora de inicio, solo el periodo. */
export function minutoDe(v: EnVivo, ahora: number): string {
  if (v.estado === 'medio') return 'Medio tiempo'
  if (v.estado === 'final') return 'Final'
  const segundo = v.estado === 'segundo'
  const pasaron = minutosDesde(segundo ? v.reanudadoEn : v.inicioEn, ahora)
  if (pasaron === null) return segundo ? '2.º tiempo' : '1.er tiempo'
  const T = liga.minutosPorTiempo
  const minuto = Math.max(1, pasaron + 1)
  const base = segundo ? T : 0
  if (minuto <= T) return `${base + minuto}′`
  return minuto - T <= MAXIMO_ANADIDO ? `${base + T}+${minuto - T}′` : `${base + T}+′`
}

/** El periodo lleva abierto mucho más de lo posible: probablemente nadie lo cerró. No dice que el partido haya terminado. */
export function sinSenal(v: EnVivo, ahora: number): boolean {
  if (v.estado === 'final') return false
  const pasaron = minutosDesde(v.estado === 'segundo' ? v.reanudadoEn : v.inicioEn, ahora)
  return pasaron !== null && pasaron > liga.minutosPorTiempo + (v.estado === 'medio' ? DESCANSO : 0) + TOLERANCIA
}

// ---------- Situación de un partido ----------

export type Situacion =
  | 'publicado'
  | 'envivo'
  /** Hay marcador, pero nadie lo ha movido de periodo en demasiado tiempo. */
  | 'sinsenal'
  /** El delegado marcó el final y falta que el administrador publique. */
  | 'porconfirmar'
  | 'aplazado'
  | 'revision'
  /** Ya pasó su hora y no hay resultado ni marcador en vivo. */
  | 'pendiente'
  | 'proximo'
  | 'sinfecha'

/** El marcador en vivo de un partido, si corresponde a sus mismos equipos. */
export const vivoDe = (vivos: EnVivo[], p: Partido) =>
  vivos.find((v) => v.partidoId === p.id && v.localId === p.localId && v.visitanteId === p.visitanteId)

/** `reloj` es la hora del marcador en vivo: se detiene sin conexión, mientras `ahora` sigue. */
export function situacionDe(p: Partido, vivo: EnVivo | undefined, ahora: number, reloj = ahora): Situacion {
  if (estaPublicado(p)) return 'publicado'
  if (vivo) return vivo.estado === 'final' ? 'porconfirmar' : sinSenal(vivo, reloj) ? 'sinsenal' : 'envivo'
  if (p.estado === 'aplazado' || p.estado === 'revision') return p.estado
  if (!p.fecha) return 'sinfecha'
  return vencio(p.fecha, horaLiga(ahora)) ? 'pendiente' : 'proximo'
}

// ---------- Jornadas y rondas ----------

export const espacioDePartido = (p: Partido): Espacio => p.ronda ?? espacioJornada(p.jornada ?? 1)

export const partidosEn = (t: Torneo, espacio: Espacio) => t.partidos.filter((p) => espacioDePartido(p) === espacio).sort(porFecha)

/** Todas las jornadas y las rondas de liguilla que ya tienen partidos, en orden. */
export function espaciosDe(t: Torneo): Espacio[] {
  const jornadas = t.partidos.some((p) => p.fase === 'regular') ? Array.from({ length: totalJornadas(t) }, (_, i) => espacioJornada(i + 1)) : []
  return [...jornadas, ...RONDAS.map((r) => r.id).filter((r) => t.partidos.some((p) => p.ronda === r))]
}

/**
 * La jornada o ronda que toca: 1) la que tiene un partido en vivo, 2) la del próximo partido por fecha (lo que falta por
 * publicarse de hoy cuenta como de hoy), 3) en liguilla, la ronda que falta por jugarse aunque no tenga fecha y 4) la más
 * reciente cuya hora ya pasó. Los aplazados no cuentan mientras no tengan nueva fecha.
 */
export function espacioVigente(t: Torneo, vivos: EnVivo[], ahora: number, reloj = ahora): Espacio | undefined {
  const lista = [...t.partidos].sort(porFecha)
  const vivo = lista.find((p) => situacionDe(p, vivoDe(vivos, p), ahora, reloj) === 'envivo')
  if (vivo) return espacioDePartido(vivo)

  const hora = horaLiga(ahora)
  const conFecha = lista.filter((p) => p.fecha && p.estado !== 'aplazado')
  const proximo = t.estado === 'terminado' ? undefined : conFecha.find((p) => !estaPublicado(p) && p.fecha.slice(0, 10) >= hora.slice(0, 10))
  if (proximo) return espacioDePartido(proximo)

  const espacios = espaciosDe(t)
  if (t.estado === 'liguilla') {
    const ronda = [...RONDAS].reverse().find((r) => t.partidos.some((p) => p.ronda === r.id && !estaPublicado(p)))
    if (ronda) return ronda.id
  }
  const disputado = conFecha.filter((p) => estaPublicado(p) || vencio(p.fecha, hora)).at(-1)
  if (disputado) return espacioDePartido(disputado)
  return espacios.filter((e) => partidosEn(t, e).some(estaPublicado)).at(-1) ?? espacios[0]
}

/** Los siguientes partidos con fecha; si no hay ninguno, los primeros programados que aún no la tienen. */
export function proximosPartidos(t: Torneo, vivos: EnVivo[], ahora: number, cuantos: number): Partido[] {
  if (t.estado === 'terminado') return []
  const de = (s: Situacion) => t.partidos.filter((p) => situacionDe(p, vivoDe(vivos, p), ahora) === s)
  const conFecha = de('proximo').sort(porFecha)
  if (conFecha.length) return conFecha.slice(0, cuantos)
  const orden = espaciosDe(t)
  const sinFecha = de('sinfecha').sort((a, b) => orden.indexOf(espacioDePartido(a)) - orden.indexOf(espacioDePartido(b)))
  return sinFecha.filter((p) => espacioDePartido(p) === espacioDePartido(sinFecha[0])).slice(0, cuantos)
}

/** Lo más reciente que ya terminó, primero. Lo que falta confirmar se incluye con su aviso. */
export function ultimosResultados(t: Torneo, vivos: EnVivo[], ahora: number, cuantos: number): Partido[] {
  const orden = espaciosDe(t)
  return t.partidos
    .filter((p) => ['publicado', 'porconfirmar'].includes(situacionDe(p, vivoDe(vivos, p), ahora)))
    .sort((a, b) => (a.fecha && b.fecha ? b.fecha.localeCompare(a.fecha) : orden.indexOf(espacioDePartido(b)) - orden.indexOf(espacioDePartido(a))))
    .slice(0, cuantos)
}
