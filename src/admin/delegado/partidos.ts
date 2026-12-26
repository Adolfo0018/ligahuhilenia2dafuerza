import { yaSeJugo } from '../../lib/delegados'
import type { EnVivo } from '../../lib/envivo'
import { etiquetaPartido } from '../../lib/formato'
import { estaPublicado, porFecha } from '../../lib/partidos'
import type { Captura, Partido } from '../../types'

/** "Jornada 2" completa; en liguilla, la etiqueta de siempre. */
export const tituloPartido = (p: Partido) => (p.jornada ? `Jornada ${p.jornada}` : etiquetaPartido(p))

/** En qué punto está un partido para el delegado; de aquí salen su etiqueta y sus acciones. */
export type Situacion =
  | 'publicado'
  /** Ya envió su captura; el administrador no la ha publicado. */
  | 'enviada'
  /** Primer tiempo, descanso o segundo tiempo. */
  | 'envivo'
  /** Final confirmado en vivo y sin captura propia. */
  | 'final'
  /** Es hoy y nadie ha iniciado el marcador. Que ya haya pasado la hora no significa que terminó. */
  | 'hoy'
  /** De un día anterior, sin marcador en vivo ni captura. */
  | 'anterior'
  | 'proximo'

export interface PartidoDelegado {
  partido: Partido
  situacion: Situacion
  captura?: Captura
  vivo?: EnVivo
  /** Las reglas de la liga ya dejan capturar: pasó la hora del partido o se confirmó el final. */
  puedeCapturar: boolean
}

/** Día local en formato "2026-11-07", como empiezan las fechas de los partidos. */
export const diaLocal = (ahora: number) => new Date(ahora).toLocaleDateString('sv-SE')

export function revisarPartido(partido: Partido, capturas: Captura[], vivos: EnVivo[], hoy: string): PartidoDelegado {
  const captura = capturas.find((c) => c.partidoId === partido.id)
  const vivo = vivos.find((v) => v.partidoId === partido.id && v.localId === partido.localId && v.visitanteId === partido.visitanteId)
  const publicado = estaPublicado(partido)
  const situacion: Situacion = publicado
    ? 'publicado'
    : captura
      ? 'enviada'
      : vivo
        ? vivo.estado === 'final'
          ? 'final'
          : 'envivo'
        : partido.fecha.startsWith(hoy)
          ? 'hoy'
          : yaSeJugo(partido)
            ? 'anterior'
            : 'proximo'
  return { partido, situacion, captura, vivo, puedeCapturar: !publicado && !captura?.cerrada && (yaSeJugo(partido) || vivo?.estado === 'final') }
}

/** Reparte los partidos del equipo en secciones; cada partido queda en una sola. */
export function repartir(partidos: Partido[], capturas: Captura[], vivos: EnVivo[], hoy: string) {
  const secciones = {
    hoy: [] as PartidoDelegado[],
    /** Marcadores que siguen abiertos de un partido que no es de hoy. */
    abiertos: [] as PartidoDelegado[],
    anteriores: [] as PartidoDelegado[],
    proximos: [] as PartidoDelegado[],
    publicados: [] as PartidoDelegado[],
  }
  for (const partido of [...partidos].sort(porFecha)) {
    const p = revisarPartido(partido, capturas, vivos, hoy)
    if (p.situacion === 'publicado') secciones.publicados.unshift(p)
    else if (partido.fecha.startsWith(hoy)) secciones.hoy.push(p)
    else if (p.situacion === 'envivo') secciones.abiertos.push(p)
    else if (p.situacion === 'proximo') secciones.proximos.push(p)
    else secciones.anteriores.push(p)
  }
  // Primero lo que falta por capturar; lo enviado ya no es un pendiente.
  secciones.anteriores.sort((a, b) => Number(a.situacion === 'enviada') - Number(b.situacion === 'enviada'))
  return secciones
}
