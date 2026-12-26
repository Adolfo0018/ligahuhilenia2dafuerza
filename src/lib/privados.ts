import type { DocumentData } from 'firebase/firestore'
import type { Anuncio, Torneo } from '../types'
import { huella } from './formato'
import { estaPublicado } from './partidos'

/**
 * Lo que el sitio público no debe recibir: si un jugador es menor de edad (RF-027) y los anuncios que no están publicados
 * (RF-030). Va en `privados/{torneoId}`, que solo lee el administrador. El documento del torneo es público completo, así que
 * todo lo que se guarda pasa por `separar` y todo lo que lee el panel pasa por `unir`.
 */
export interface Privado {
  /** Id de jugador → si es menor. Un jugador que no está aquí no tiene el dato, que no es lo mismo que `false`. */
  menores: Record<string, boolean>
  anuncios: Anuncio[]
}

export const aPrivado = (d?: DocumentData): Privado => ({ menores: d?.menores ?? {}, anuncios: d?.anuncios ?? [] })

/** Un documento anterior a la separación: los únicos con `actualizadoEn`. Trae todos sus datos reservados dentro. */
export const esFormatoAnterior = (d: DocumentData) => 'actualizadoEn' in d || !('guardadoEn' in d)

/** Un documento que expone datos reservados, por ser anterior o por cualquier otra causa. */
export const faltaSeparar = (d: DocumentData) =>
  esFormatoAnterior(d) ||
  (d.jugadores ?? []).some((j: DocumentData) => 'menor' in j) ||
  (d.anuncios ?? []).some((a: DocumentData) => a.estado !== 'publicado')

/** Torneo completo para el panel. Si el documento público todavía trae un dato reservado, es el más reciente. */
export function unir<T extends Pick<Torneo, 'jugadores' | 'anuncios'>>(t: T, privado: Privado): T {
  const publicos = t.anuncios ?? []
  return {
    ...t,
    jugadores: t.jugadores.map((j) => {
      const menor = j.menor ?? privado.menores[j.id]
      return menor === undefined ? j : { ...j, menor }
    }),
    anuncios: [...publicos, ...privado.anuncios.filter((a) => !publicos.some((p) => p.id === a.id))],
  }
}

/** Los datos reservados que hay en las dos partes de un torneo, vengan de donde vengan. */
function reservadosDe(publico?: DocumentData, privado?: DocumentData) {
  const { menores, anuncios } = aPrivado(privado)
  const visibles: Anuncio[] = publico?.anuncios ?? []
  const marcados = ((publico?.jugadores ?? []) as Torneo['jugadores']).filter((j) => typeof j.menor === 'boolean')
  return {
    menores: new Map([...Object.entries(menores), ...marcados.map((j) => [j.id, j.menor!] as const)]),
    anuncios: [...visibles, ...anuncios.filter((a) => !visibles.some((v) => v.id === a.id))].filter((a) => a.estado !== 'publicado'),
  }
}

/** Qué datos reservados de ahora se pierden, cambian o quedan a la vista si el torneo se reemplaza por `nuevo`. Solo cantidades, sin nombres. */
export function reservadosAfectados(publico: DocumentData | undefined, privado: DocumentData | undefined, nuevo: Pick<Torneo, 'jugadores' | 'anuncios'>): string[] {
  const ahora = reservadosDe(publico, privado)
  const menorNuevo = new Map(nuevo.jugadores.map((j) => [j.id, j.menor]))
  const anuncioNuevo = new Map((nuevo.anuncios ?? []).map((a) => [a.id, a]))
  const marcas = [...ahora.menores]
  const distinto = (a: Anuncio) => huella(anuncioNuevo.get(a.id)) !== huella(a)
  const cuentas: [string, number][] = [
    ['Marcas de menor o mayor de edad que se borran', marcas.filter(([id]) => menorNuevo.get(id) === undefined).length],
    ['Marcas de menor o mayor de edad que cambian', marcas.filter(([id, m]) => menorNuevo.get(id) !== undefined && menorNuevo.get(id) !== m).length],
    ['Anuncios sin publicar que se borran', ahora.anuncios.filter((a) => !anuncioNuevo.has(a.id)).length],
    ['Anuncios sin publicar que quedarán publicados', ahora.anuncios.filter((a) => anuncioNuevo.get(a.id)?.estado === 'publicado').length],
    ['Anuncios sin publicar que cambian', ahora.anuncios.filter((a) => anuncioNuevo.has(a.id) && anuncioNuevo.get(a.id)!.estado !== 'publicado' && distinto(a)).length],
  ]
  return cuentas.filter(([, n]) => n > 0).map(([que, n]) => `${que}: ${n}`)
}

/** Reparte el torneo en sus dos documentos. Lo público se arma campo por campo: un dato nuevo no se publica por descuido. */
export function separar(t: Omit<Torneo, 'id' | 'creadoEn'>) {
  const anuncios = t.anuncios ?? []
  return {
    publico: {
      tipo: t.tipo,
      nombre: t.nombre,
      estado: t.estado,
      equipos: t.equipos,
      jugadores: t.jugadores.map(({ id, equipoId, nombre, numero, posicion }) => ({ id, equipoId, nombre, numero, posicion })),
      partidos: t.partidos,
      suspensiones: t.suspensiones,
      sanciones: t.sanciones,
      plazoCapturaHoras: t.plazoCapturaHoras,
      anuncios: anuncios.filter((a) => a.estado === 'publicado'),
      // Las reglas no pueden buscar dentro de `partidos`: con esta lista impiden capturar un partido ya publicado (RN-013).
      publicados: t.partidos.filter(estaPublicado).map((p) => p.id),
    },
    privado: {
      menores: Object.fromEntries(t.jugadores.flatMap((j) => (typeof j.menor === 'boolean' ? [[j.id, j.menor]] : []))),
      anuncios: anuncios.filter((a) => a.estado !== 'publicado'),
    } satisfies Privado,
  }
}
