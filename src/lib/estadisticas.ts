import type { Equipo, Evento, Jugador, Partido, Suspension, Torneo } from '../types'
import { estaPublicado, golesDe, juegaEn, porFecha } from './partidos'
import { resumirEquipo, type FilaTabla } from './tabla'

export type FiltroFase = 'regular' | 'liguilla' | 'todo'

function partidosDe(t: Torneo, filtro: FiltroFase): Partido[] {
  return t.partidos.filter((p) => estaPublicado(p) && (filtro === 'todo' || p.fase === filtro)).sort(porFecha)
}

export interface FilaJugador {
  jugador: Jugador
  valor: number
}

function contarPorJugador(t: Torneo, filtro: FiltroFase, clave: (e: Evento) => string | undefined): FilaJugador[] {
  const conteo = new Map<string, number>()
  for (const p of partidosDe(t, filtro)) {
    for (const e of p.eventos) {
      const id = clave(e)
      if (id) conteo.set(id, (conteo.get(id) ?? 0) + 1)
    }
  }
  const jugadores = new Map(t.jugadores.map((j) => [j.id, j]))
  return [...conteo]
    .flatMap(([id, valor]) => {
      const jugador = jugadores.get(id)
      return jugador ? [{ jugador, valor }] : []
    })
    .sort((a, b) => b.valor - a.valor || a.jugador.nombre.localeCompare(b.jugador.nombre))
}

/**
 * Los autogoles y el 2-0 administrativo no se le cuentan a nadie (RN-007). Los goles del tiempo extra sí cuentan;
 * los penales de la tanda no son eventos, así que tampoco (RN-015).
 */
export function goleadores(t: Torneo, filtro: FiltroFase): FilaJugador[] {
  return contarPorJugador(t, filtro, (e) => (e.tipo === 'gol' && !e.autogol ? e.jugadorId : undefined))
}

export function asistencias(t: Torneo, filtro: FiltroFase): FilaJugador[] {
  return contarPorJugador(t, filtro, (e) => (e.tipo === 'gol' ? e.asistenciaId : undefined))
}

export interface ResumenRegistros {
  /** Partidos publicados en la fase. */
  partidos: number
  /** Goles anotados, con autogoles y sin contar los 2-0 administrativos. */
  goles: number
  sinAutor: number
  asistencias: number
  tarjetas: number
}

/** Qué tan completos están los registros de la fase, para no presentar como cero lo que nadie anotó. */
export function resumenRegistros(t: Torneo, filtro: FiltroFase): ResumenRegistros {
  const ids = new Set(t.jugadores.map((j) => j.id))
  const partidos = partidosDe(t, filtro)
  const eventos = partidos.flatMap((p) => p.eventos)
  const goles = eventos.filter((e) => e.tipo === 'gol')
  return {
    partidos: partidos.length,
    goles: goles.length,
    sinAutor: goles.filter((e) => !e.autogol && !(e.jugadorId && ids.has(e.jugadorId))).length,
    asistencias: goles.filter((e) => e.asistenciaId).length,
    tarjetas: eventos.length - goles.length,
  }
}

/** La fase que se abre sola: con liguilla se cuenta todo el torneo, para no dejar fuera lo más reciente. */
export function faseInicial(t: Torneo): FiltroFase {
  return t.estado !== 'regular' && t.partidos.some((p) => p.fase === 'liguilla') ? 'todo' : 'regular'
}

export interface Tarjetas {
  amarillas: number
  rojas: number
}

/** La doble amarilla se guarda como 1 amarilla y 1 roja, igual que en la Liga MX (RN-014). */
function contarTarjetas(t: Torneo, filtro: FiltroFase, clave: (e: Extract<Evento, { tipo: 'amarilla' | 'roja' }>) => string) {
  const conteo = new Map<string, Tarjetas>()
  for (const p of partidosDe(t, filtro)) {
    for (const e of p.eventos) {
      if (e.tipo === 'gol') continue
      const id = clave(e)
      const actual = conteo.get(id) ?? { amarillas: 0, rojas: 0 }
      if (e.tipo === 'amarilla') actual.amarillas++
      else actual.rojas++
      conteo.set(id, actual)
    }
  }
  return conteo
}

const porTarjetas = (a: Tarjetas, b: Tarjetas) => b.rojas - a.rojas || b.amarillas - a.amarillas

export function tarjetasPorJugador(t: Torneo, filtro: FiltroFase): (Tarjetas & { jugador: Jugador })[] {
  const conteo = contarTarjetas(t, filtro, (e) => e.jugadorId)
  return t.jugadores
    .flatMap((jugador) => {
      const tarjetas = conteo.get(jugador.id)
      return tarjetas ? [{ jugador, ...tarjetas }] : []
    })
    .sort((a, b) => porTarjetas(a, b) || a.jugador.nombre.localeCompare(b.jugador.nombre))
}

export function tarjetasPorEquipo(t: Torneo, filtro: FiltroFase): (Tarjetas & { equipo: Equipo })[] {
  const conteo = contarTarjetas(t, filtro, (e) => e.equipoId)
  return t.equipos
    .map((equipo) => ({ equipo, ...(conteo.get(equipo.id) ?? { amarillas: 0, rojas: 0 }) }))
    .sort((a, b) => porTarjetas(a, b) || a.equipo.nombre.localeCompare(b.equipo.nombre))
}

export interface FilaEquipo extends FilaTabla, Tarjetas {
  sinRecibir: number
}

export function estadisticasPorEquipo(t: Torneo, filtro: FiltroFase): FilaEquipo[] {
  const partidos = partidosDe(t, filtro)
  const tarjetas = contarTarjetas(t, filtro, (e) => e.equipoId)
  return t.equipos
    .map((equipo) => ({
      ...resumirEquipo(equipo, partidos),
      ...(tarjetas.get(equipo.id) ?? { amarillas: 0, rojas: 0 }),
      sinRecibir: partidos.filter((p) => juegaEn(p, equipo.id) && golesDe(p, equipo.id).enContra === 0).length,
    }))
    .filter((f) => f.juegos > 0)
    .sort((a, b) => b.aFavor - a.aFavor || b.diferencia - a.diferencia || a.equipo.nombre.localeCompare(b.equipo.nombre))
}

export interface Suspendido {
  jugador: Jugador
  faltan: number
  motivo: string
}

/**
 * Partidos que le faltan por cumplir a una suspensión: descuentan los publicados de su equipo posteriores al de origen (RN-010).
 * Con `antesDe` solo cuentan los anteriores a ese partido. Si el de origen no tiene fecha no se sabe cuáles son posteriores,
 * así que no se descuenta ninguno hasta que la tenga; un partido sin fecha tampoco descuenta.
 */
export function faltanDe(t: Torneo, s: Suspension, antesDe?: Partido): number {
  const origen = t.partidos.find((p) => p.id === s.partidoId)
  const jugador = t.jugadores.find((j) => j.id === s.jugadorId)
  if (!origen || !jugador) return 0
  if (!origen.fecha) return s.partidos
  const cumplidos = t.partidos.filter(
    (p) =>
      estaPublicado(p) &&
      p.fecha > origen.fecha &&
      juegaEn(p, jugador.equipoId) &&
      (!antesDe?.fecha || (p.id !== antesDe.id && p.fecha < antesDe.fecha)),
  ).length
  return Math.max(0, s.partidos - cumplidos)
}

/** Jugadores que no pueden jugar la próxima jornada. Al terminar el torneo las suspensiones pendientes se eliminan (RN-010). */
export function suspendidos(t: Torneo): Suspendido[] {
  if (t.estado === 'terminado') return []
  const jugadores = new Map(t.jugadores.map((j) => [j.id, j]))
  const lista: Suspendido[] = []
  for (const s of t.suspensiones) {
    const jugador = jugadores.get(s.jugadorId)
    const faltan = faltanDe(t, s)
    if (jugador && faltan > 0) lista.push({ jugador, faltan, motivo: s.motivo })
  }
  return lista.sort((a, b) => b.faltan - a.faltan || a.jugador.nombre.localeCompare(b.jugador.nombre))
}

/**
 * Jugadores que estaban suspendidos para un partido: su suspensión empezó antes y su equipo no había
 * jugado todavía los partidos que le tocaban. Sirve para avisar al capturar (RN-010); no bloquea nada.
 */
export function suspendidosEn(t: Torneo, partido: Partido): Set<string> {
  if (!partido.fecha && t.estado === 'terminado') return new Set()
  const partidos = new Map(t.partidos.map((p) => [p.id, p]))
  const ids = new Set<string>()
  for (const s of t.suspensiones) {
    const origen = partidos.get(s.partidoId)
    if (!origen || origen.id === partido.id) continue
    if (origen.fecha && partido.fecha && origen.fecha >= partido.fecha) continue
    if (faltanDe(t, s, partido) > 0) ids.add(s.jugadorId)
  }
  return ids
}

export interface RojaPendiente {
  partido: Partido
  jugador: Jugador
  dobleAmarilla: boolean
}

/** Rojas de partidos publicados a las que el administrador todavía no les asigna suspensión (RF-019). */
export function rojasSinSuspension(t: Torneo): RojaPendiente[] {
  if (t.estado === 'terminado') return []
  const jugadores = new Map(t.jugadores.map((j) => [j.id, j]))
  const conSuspension = new Set(t.suspensiones.map((s) => `${s.partidoId}_${s.jugadorId}`))
  const lista: RojaPendiente[] = []
  for (const p of t.partidos.filter(estaPublicado).sort(porFecha)) {
    for (const e of p.eventos) {
      if (e.tipo !== 'roja' || conSuspension.has(`${p.id}_${e.jugadorId}`)) continue
      const jugador = jugadores.get(e.jugadorId)
      if (jugador) lista.push({ partido: p, jugador, dobleAmarilla: !!e.dobleAmarilla })
    }
  }
  return lista
}
