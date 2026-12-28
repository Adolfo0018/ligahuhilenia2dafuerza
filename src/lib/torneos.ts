import { useEffect, useState } from 'react'
import type { Torneo } from '../types'
import { firebaseConfigurado } from './firebase'
import { contarTerminados, escucharTorneos } from './repositorio'

export type CargaTorneos = { estado: 'cargando' } | { estado: 'listo'; torneos: Torneo[]; /** Dejaron de llegar cambios; `torneos` es lo último que se recibió. */ error?: true } | { estado: 'error' }

/** El torneo en curso va primero (es el que se abre por defecto, RF-001); después, del más nuevo al más viejo. */
export function ordenarTorneos(lista: Torneo[]): Torneo[] {
  return [...lista].sort(
    (a, b) =>
      Number(a.estado === 'terminado') - Number(b.estado === 'terminado') || (b.creadoEn ?? 0) - (a.creadoEn ?? 0),
  )
}

/**
 * Torneos de Firestore en tiempo real o, si Firebase aún no está configurado, los de ejemplo.
 * Normalmente descarga solo el torneo en curso. Los trae todos si se piden (`todos`), si no hay ninguno en curso
 * o si el que se busca (`id`, por ejemplo de un enlace compartido) ya terminó.
 * `privados` agrega los datos reservados; solo el administrador tiene permiso de leerlos.
 * `publico` es para el sitio: no da por buena una lista que el servidor no confirmó y, si la escucha falla, conserva la última.
 * Cambiar `intento` vuelve a escuchar después de un error.
 */
export function useTorneos({ todos = false, id = '', privados = false, publico = false, intento = 0 }: { todos?: boolean; id?: string; privados?: boolean; publico?: boolean; intento?: number } = {}): CargaTorneos {
  const [faltan, setFaltan] = useState(false)
  const traerTodos = todos || faltan
  const [carga, setCarga] = useState<CargaTorneos>({ estado: 'cargando' })
  useEffect(() => {
    if (!firebaseConfigurado) {
      // Aparte, para que el sitio conectado no descargue los datos de ejemplo.
      void import('../data/ejemplo').then((m) => setCarga({ estado: 'listo', torneos: ordenarTorneos(m.torneosDeEjemplo) }))
      return
    }
    if (publico) setCarga((antes) => (antes.estado === 'error' ? { estado: 'cargando' } : antes))
    return escucharTorneos(
      traerTodos,
      privados,
      (torneos) => {
        if (!traerTodos && (!torneos.length || (id && !torneos.some((t) => t.id === id)))) return setFaltan(true)
        setCarga({ estado: 'listo', torneos: ordenarTorneos(torneos) })
      },
      () => setCarga((antes) => (publico && antes.estado === 'listo' ? { ...antes, error: true } : { estado: 'error' })),
      publico,
    )
  }, [traerTodos, id, privados, publico, intento])
  return carga
}

/** Si hay torneos terminados que ofrecer. Si no se puede saber, no se ofrecen: el torneo en curso se ve igual. */
export function useHayTerminados(): boolean {
  const [hay, setHay] = useState(false)
  useEffect(() => {
    if (!firebaseConfigurado) return
    contarTerminados().then((n) => setHay(n > 0), () => {})
  }, [])
  return hay
}
