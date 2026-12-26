import { eventosEnVivo, type EnVivo } from '../../lib/envivo'
import { versionDeCaptura } from '../../lib/delegados'
import { huella } from '../../lib/formato'
import type { Captura, Evento, Partido } from '../../types'
import { normalizarTarjetas, type Gol, type Renglon, type Tarjeta } from '../CapturaResultado'

/** De dónde parte la captura de un partido. Se usa una sola fuente: nunca se suman. */
export interface Origen {
  de: 'captura' | 'vivo' | 'vacio'
  eventos: Evento[]
  penales?: number
  /** La captura guardada de la que sale, si la hay. */
  version?: string
}

/** Lo que el delegado lleva editado sin enviar. Vive solo en memoria: se pierde al salir o cambiar de cuenta. */
export interface Borrador {
  goles: Renglon<Gol>[]
  tarjetas: Renglon<Tarjeta>[]
  /** Como lo escribió, para poder avisarle si no es válido. */
  penales: string
  /** Huella del origen con el que empezó, para saber si cambió mientras editaba. */
  base: string
  /** Versión de la captura guardada que está corrigiendo. No se actualiza sola si otra sesión guarda. */
  version?: string
}

/** Primero la captura guardada; si no hay, los goles propios del marcador en vivo; si tampoco, nada. */
export function origenDe(equipoId: string, captura?: Captura, vivo?: EnVivo): Origen {
  if (captura) return { de: 'captura', eventos: captura.eventos, penales: captura.penales, version: versionDeCaptura(captura) }
  const eventos = vivo ? eventosEnVivo(vivo, equipoId) : []
  return { de: eventos.length ? 'vivo' : 'vacio', eventos }
}

export function borradorDe(origen: Origen): Borrador {
  const conClave = <T,>(evento: T, i: number): Renglon<T> => ({ clave: `o${i}`, evento })
  return {
    goles: origen.eventos.filter((e): e is Gol => e.tipo === 'gol').map(conClave),
    tarjetas: origen.eventos.filter((e): e is Tarjeta => e.tipo !== 'gol').map(conClave),
    penales: origen.penales === undefined ? '' : String(origen.penales),
    base: huella(origen),
    version: origen.version,
  }
}

/** Exactamente lo que se guarda: dos amarillas al mismo jugador quedan como 1 amarilla y 1 roja (RN-014). */
export const eventosDe = (b: Borrador): Evento[] => [...b.goles.map((g) => g.evento), ...normalizarTarjetas(b.tarjetas.map((t) => t.evento))]

/** La vuelta de la final es la única que lleva tiempo extra y tanda de penales (RF-023). */
export const esVueltaFinal = (p: Partido) => p.fase === 'liguilla' && p.ronda === 'final' && p.vuelta === 'vuelta'

/** La tanda escrita como número; `undefined` si no hubo y `null` si no es un entero de 0 a 30. */
export function leerTanda(texto: string): number | undefined | null {
  const limpio = texto.trim()
  if (!limpio) return undefined
  return /^\d{1,2}$/.test(limpio) && Number(limpio) <= 30 ? Number(limpio) : null
}

/** Hay cambios que el administrador todavía no recibe. Falso si la captura guardada ya dice lo mismo. */
export function sinEnviar(b: Borrador | undefined, captura?: Captura): b is Borrador {
  if (!b) return false
  return !captura || huella([eventosDe(b), leerTanda(b.penales)]) !== huella([captura.eventos, captura.penales])
}

/** Otra sesión guardó algo distinto después de que se abrió esta versión: enviarla borraría ese envío. */
export function enConflicto(b: Borrador, captura?: Captura): boolean {
  return b.version !== versionDeCaptura(captura) && sinEnviar(b, captura)
}

/** Las reglas admiten 60 eventos por captura. */
const MAXIMO_EVENTOS = 60

/** Qué falta para poder enviar, o `undefined` si ya se puede. */
export function problemaDelBorrador(b: Borrador, conTanda: boolean): string | undefined {
  const sinGoleador = b.goles.filter((g) => !g.evento.jugadorId && !g.evento.autogol).length
  if (sinGoleador) return sinGoleador === 1 ? 'Falta elegir quién anotó un gol.' : `Falta elegir quién anotó ${sinGoleador} goles.`
  if (b.tarjetas.some((t) => !t.evento.jugadorId)) return 'Elige a qué jugador es cada tarjeta.'
  if (conTanda && leerTanda(b.penales) === null) return 'Los penales deben ser un número entero de 0 a 30, o quedar vacíos si no hubo tanda.'
  if (eventosDe(b).length > MAXIMO_EVENTOS) return `Una captura admite hasta ${MAXIMO_EVENTOS} goles y tarjetas.`
}
