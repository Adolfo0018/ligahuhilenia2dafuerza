import { createContext, useContext, useEffect } from 'react'
import type { Consulta } from '../lib/delegados'
import type { Captura, Solicitud, Usuario } from '../types'

export type Seccion = 'pendientes' | 'partidos' | 'disciplina' | 'equipos' | 'publicidad' | 'torneo' | 'sitio'

/** Un partido abierto a pantalla completa encima de su sección, que conserva sus filtros. */
export interface Abierto {
  partidoId: string
  que: 'revision' | 'vivo'
}

/** Lo que comparten las secciones: cada colección se escucha una sola vez, en el panel. */
export interface ContextoAdmin {
  usuarios: Consulta<Usuario>
  capturas: Consulta<Captura>
  solicitudes: Consulta<Solicitud>
  /** Mensaje de éxito, arriba de la sección. */
  avisar: (texto: string) => void
  abrir: (a: Abierto | null) => void
  ir: (s: Seccion) => void
  /** Hay algo escrito fuera de una hoja que se perdería al salir. */
  marcarBorrador: (hay: boolean) => void
}

const Contexto = createContext<ContextoAdmin | null>(null)
export const ProveedorAdmin = Contexto.Provider

export function useAdmin(): ContextoAdmin {
  const valor = useContext(Contexto)
  if (!valor) throw new Error('useAdmin debe usarse dentro del panel del administrador')
  return valor
}

/** El navegador pregunta antes de cerrar o recargar la página. */
export function useAvisoAlCerrar(activo: boolean) {
  useEffect(() => {
    if (!activo) return
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', avisar)
    return () => window.removeEventListener('beforeunload', avisar)
  }, [activo])
}
