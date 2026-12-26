import type { DatosJugador, Equipo, Solicitud, Torneo } from '../../types'
import { inscritoEnOtro, leerLista } from '../listin'
import { normalizar } from '../utilidades'

const MAXIMO_NOMBRE = 50

/** Revisa lo mismo que el administrador al aprobar: que el jugador no esté repetido ni inscrito en otro equipo. */
export function problemaDeAlta(torneo: Torneo, equipo: Equipo, nombre: string, solicitudes: Solicitud[]): string | undefined {
  if (nombre.length > MAXIMO_NOMBRE) return `Nombre de más de ${MAXIMO_NOMBRE} letras`
  if (torneo.jugadores.some((j) => j.equipoId === equipo.id && normalizar(j.nombre) === normalizar(nombre))) return 'Ya está en el plantel'
  const pedida = solicitudes.find((s) => s.datos && normalizar(s.datos.nombre) === normalizar(nombre))
  if (pedida) return pedida.estado === 'rechazada' ? 'Fue rechazada; descártala en Solicitudes para volver a pedirla' : 'Ya está pedida'
  const otro = inscritoEnOtro(torneo, equipo.id, nombre)
  return otro && `Ya está en ${otro}`
}

/** Un renglón del texto pegado: se pide el alta de `datos` o se omite por `problema`. */
export interface Entrada {
  texto: string
  datos?: DatosJugador
  problema?: string
}

/** Lee la lista con el lector de siempre, renglón por renglón, para poder decir qué se omite y por qué. */
export function revisarLista(texto: string, conNumero: boolean, torneo: Torneo, equipo: Equipo, solicitudes: Solicitud[]): Entrada[] {
  const vistos = new Set<string>()
  return texto.split(/\r?\n/).flatMap((linea): Entrada[] => {
    const original = linea.replace(/\s+/g, ' ').trim()
    if (!original) return []
    const { jugadores, cuerpo } = leerLista(linea, conNumero)
    if (!jugadores.length)
      return [{ texto: original, problema: cuerpo.length ? 'Cuerpo técnico: pásaselo al administrador' : 'Encabezado o renglón sin nombre de jugador' }]
    return jugadores.map((datos) => {
      const clave = normalizar(datos.nombre)
      const problema = vistos.has(clave) ? 'Repetido en la lista' : problemaDeAlta(torneo, equipo, datos.nombre, solicitudes)
      vistos.add(clave)
      return { texto: datos.nombre, datos, problema }
    })
  })
}

/** Busca por nombre (sin importar acentos ni el orden de las palabras) o por número de camiseta. */
export function coincide(j: { nombre: string; numero?: number }, busqueda: string): boolean {
  const palabras = normalizar(busqueda).split(' ').filter(Boolean)
  const nombre = normalizar(j.nombre)
  return palabras.every((p) => (/^\d+$/.test(p) ? String(j.numero ?? '').startsWith(p) : nombre.includes(p)))
}

/** Número de camiseta escrito: `undefined` si quedó vacío y `null` si no es un entero de 0 a 99. */
export function leerNumero(texto: string): number | undefined | null {
  const limpio = texto.trim()
  if (!limpio) return undefined
  return /^\d{1,2}$/.test(limpio) ? Number(limpio) : null
}
