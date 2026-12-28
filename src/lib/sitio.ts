import { doc, onSnapshot, serverTimestamp } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { ErrorValidacion } from '../admin/useGuardado'
import { escribir } from './escritura'
import { db, firebaseConfigurado } from './firebase'

/**
 * Qué se ve en el sitio público. El administrador lo decide desde el panel y aplica a todos los torneos.
 * Se guarda en `configuracion/sitio` como la lista de lo que está oculto; lo que no está en la lista se ve.
 */
export const PARTES = [
  { id: 'partidos', nombre: 'Partidos' },
  {
    id: 'clasificacion',
    nombre: 'Clasificación',
    hijos: [
      { id: 'clasificacion.tabla', nombre: 'Tabla general' },
      { id: 'clasificacion.liguilla', nombre: 'Liguilla' },
    ],
  },
  {
    id: 'estadisticas',
    nombre: 'Estadísticas',
    hijos: [
      { id: 'estadisticas.goleadores', nombre: 'Goleadores' },
      { id: 'estadisticas.asistencias', nombre: 'Asistencias' },
      { id: 'estadisticas.tarjetas', nombre: 'Tarjetas' },
      { id: 'estadisticas.equipos', nombre: 'Equipos' },
      { id: 'estadisticas.disciplina', nombre: 'Suspendidos y sanciones' },
    ],
  },
  { id: 'acceso', nombre: 'Enlace “Acceso para administradores” al pie de la página' },
] as const

type Parte = (typeof PARTES)[number]
type Hijo = Extract<Parte, { hijos: unknown }>['hijos'][number]
export type IdParte = Parte['id'] | Hijo['id']

export interface ConfigSitio {
  ocultos: IdParte[]
}

const VACIA: ConfigSitio = { ocultos: [] }

/** Una sección se ve si no está oculta y, si tiene apartados, si al menos uno se ve. */
export function seVe(config: ConfigSitio, id: IdParte): boolean {
  if (config.ocultos.includes(id)) return false
  const padre = id.includes('.') ? (id.split('.')[0] as IdParte) : null
  if (padre) return !config.ocultos.includes(padre)
  const parte = PARTES.find((p) => p.id === id)
  return !parte || !('hijos' in parte) || parte.hijos.some((h) => !config.ocultos.includes(h.id))
}

export type CargaConfig = { estado: 'cargando' } | { estado: 'listo'; config: ConfigSitio; /** No se pudo leer: `config` muestra todo, no lo guardado. */ error?: true }

/** Configuración en tiempo real. Si no se puede leer, se muestra todo para no dejar el sitio vacío. */
export function useConfigSitio(): CargaConfig {
  const [carga, setCarga] = useState<CargaConfig>(() => (firebaseConfigurado ? { estado: 'cargando' } : { estado: 'listo', config: VACIA }))
  useEffect(() => {
    if (!db) return
    return onSnapshot(
      doc(db, 'configuracion', 'sitio'),
      (d) => {
        const ocultos = d.data()?.ocultos
        setCarga({ estado: 'listo', config: { ocultos: Array.isArray(ocultos) ? ocultos : [] } })
      },
      () => setCarga({ estado: 'listo', config: VACIA, error: true }),
    )
  }, [])
  return carga
}

/**
 * La configuración para el sitio público. `config` es null mientras no se sepa qué ocultó el administrador (cargando, sin
 * conexión o con error): nadie debe suponer que todo se ve. Solo vale "nada oculto" si el servidor confirma que no hay
 * configuración guardada. Si ya se conocía y la escucha falla, se conserva la última.
 */
export function useConfigPublica(intento = 0): { config: ConfigSitio | null; error: boolean } {
  const [estado, setEstado] = useState<{ config: ConfigSitio | null; error: boolean }>(() => ({ config: firebaseConfigurado ? null : VACIA, error: false }))
  useEffect(() => {
    if (!db) return
    setEstado((antes) => (antes.error ? { ...antes, error: false } : antes))
    return onSnapshot(
      doc(db, 'configuracion', 'sitio'),
      { includeMetadataChanges: true },
      (d) => {
        if (d.metadata.fromCache) return
        const guardados = d.data()?.ocultos
        const ocultos = Array.isArray(guardados) ? guardados : []
        // Al reconectar llega lo mismo otra vez: no hace falta redibujar.
        setEstado((antes) => (!antes.error && antes.config?.ocultos.join() === ocultos.join() ? antes : { config: { ocultos }, error: false }))
      },
      () => setEstado((antes) => ({ ...antes, error: true })),
    )
  }, [intento])
  return estado
}

const algoSeVe = (config: ConfigSitio) => PARTES.some((p) => p.id !== 'acceso' && seVe(config, p.id))

/**
 * Aplica solo los cambios pedidos (`true` = que se vea) sobre lo que haya guardado en ese momento, para no revertir lo que
 * otra sesión guardó en otras partes. `confirmada` es como quedaba el sitio al confirmar: si juntar los cambios de dos
 * sesiones lo deja vacío y nadie lo vio venir, no se guarda.
 */
export async function guardarConfigSitio(cambios: Partial<Record<IdParte, boolean>>, confirmada: ConfigSitio): Promise<void> {
  const ref = doc(db!, 'configuracion', 'sitio')
  await escribir(async (tx) => {
    const guardados = (await tx.get(ref)).data()?.ocultos
    const vigente: ConfigSitio = { ocultos: Array.isArray(guardados) ? guardados : [] }
    const ocultos = new Set(vigente.ocultos)
    for (const [id, visible] of Object.entries(cambios) as [IdParte, boolean][]) {
      if (visible) ocultos.delete(id)
      else ocultos.add(id)
    }
    const nueva: ConfigSitio = { ocultos: [...ocultos] }
    if (!algoSeVe(nueva) && algoSeVe(vigente) && algoSeVe(confirmada))
      throw new ErrorValidacion('Otra sesión ocultó más secciones: con tus cambios el sitio quedaría vacío. No se guardó; revisa y confirma otra vez.')
    tx.set(ref, { ...nueva, actualizadoEn: serverTimestamp() })
  })
}
