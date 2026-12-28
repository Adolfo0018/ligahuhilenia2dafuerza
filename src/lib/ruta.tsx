import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type AnchorHTMLAttributes, type ReactNode } from 'react'
import type { FiltroFase } from './estadisticas'
import { RONDAS } from './liguilla'
import { esLiguilla, espacioJornada, type Espacio } from './publicidad'

/**
 * Cada vista del sitio público tiene su dirección, así un enlace compartido, recargar o "Atrás" abren lo mismo.
 * Conserva las direcciones anteriores: ?torneo=…&ver=partidos|clasificacion|estadisticas&jornada=5.
 */
export const VISTAS = ['inicio', 'partidos', 'clasificacion', 'estadisticas'] as const
export type Vista = (typeof VISTAS)[number]
const FASES: FiltroFase[] = ['regular', 'liguilla', 'todo']

export interface Ruta {
  torneo?: string
  ver: Vista
  partido?: string
  /** Jornada o ronda elegida; sin ella se abre la que toque. */
  espacio?: Espacio
  apartado?: string
  fase?: FiltroFase
  porEquipo?: boolean
  /** La dirección trae algo que no existe. */
  desconocida?: boolean
}

export function leerRuta(busqueda: string): Ruta {
  const q = new URLSearchParams(busqueda)
  const [ver, jornada, ronda, fase, partido] = ['ver', 'jornada', 'ronda', 'fase', 'partido'].map((k) => q.get(k) || undefined)
  const vista = VISTAS.find((v) => v === ver)
  const filtro = FASES.find((f) => f === fase)
  const espacio = ronda ? RONDAS.find((r) => r.id === ronda)?.id : jornada && /^\d{1,3}$/.test(jornada) ? espacioJornada(Number(jornada)) : undefined
  return {
    torneo: q.get('torneo') || undefined,
    // Las direcciones con jornada son anteriores a Inicio.
    ver: vista ?? (jornada || ronda || partido ? 'partidos' : 'inicio'),
    partido,
    espacio,
    apartado: q.get('apartado') || undefined,
    fase: filtro,
    porEquipo: q.get('por') === 'equipo' || undefined,
    desconocida: (!!ver && !vista) || (!!fase && !filtro) || (!!(jornada || ronda) && !espacio) || undefined,
  }
}

export function direccion(r: Ruta): string {
  const q = new URLSearchParams()
  if (r.torneo) q.set('torneo', r.torneo)
  q.set('ver', r.ver)
  if (r.partido) q.set('partido', r.partido)
  if (r.espacio) q.set(...((esLiguilla(r.espacio) ? ['ronda', r.espacio] : ['jornada', r.espacio.slice(1)]) as [string, string]))
  if (r.apartado) q.set('apartado', r.apartado)
  if (r.fase) q.set('fase', r.fase)
  if (r.porEquipo) q.set('por', 'equipo')
  return `${window.location.pathname}?${q}`
}

/** La dirección actual y cómo cambiarla. Cada cambio agrega una entrada al historial. */
export function useRuta() {
  const [ruta, setRuta] = useState(() => leerRuta(window.location.search))
  // A dónde mover la pantalla cuando la vista nueva ya esté dibujada.
  const destino = useRef<{ y: number; partido?: string } | null>(null)

  useEffect(() => {
    const alVolver = () => {
      setRuta((antes) => {
        destino.current = { y: window.history.state?.y ?? 0, partido: antes.partido }
        return leerRuta(window.location.search)
      })
    }
    window.addEventListener('popstate', alVolver)
    return () => window.removeEventListener('popstate', alVolver)
  }, [])

  const ir = useCallback((nueva: Ruta) => {
    const url = direccion(nueva)
    if (url === window.location.pathname + window.location.search) return
    const antes = leerRuta(window.location.search)
    window.history.replaceState({ ...window.history.state, y: window.scrollY }, '')
    window.history.pushState({ interna: true }, '', url)
    if (antes.ver !== nueva.ver || antes.partido !== nueva.partido || antes.torneo !== nueva.torneo) destino.current = { y: 0 }
    setRuta(nueva)
  }, [])

  useLayoutEffect(() => {
    if (!destino.current) return
    const { y, partido } = destino.current
    destino.current = null
    window.scrollTo(0, y)
    // Al volver de un partido el foco regresa a su tarjeta; al entrar a otra vista, a su contenido.
    const tarjeta = partido && document.querySelector<HTMLElement>(`main a[data-partido="${CSS.escape(partido)}"]`)
    ;(tarjeta || document.querySelector<HTMLElement>('main'))?.focus({ preventScroll: true })
  }, [ruta])

  return { ruta, ir }
}

const Contexto = createContext<{ torneo?: string; ir: (r: Ruta) => void }>({ ir: () => {} })

export function ProveedorRuta({ torneo, ir, children }: { torneo?: string; ir: (r: Ruta) => void; children: ReactNode }) {
  return <Contexto.Provider value={{ torneo, ir }}>{children}</Contexto.Provider>
}

export const useIr = () => useContext(Contexto)

/** Enlace real a otra vista: se puede abrir en otra pestaña o copiar. */
export function Enlace({ a, children, ...props }: { a: Ruta; children: ReactNode } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'onClick'>) {
  const { torneo, ir } = useIr()
  const ruta = { torneo, ...a }
  return (
    <a
      {...props}
      href={direccion(ruta)}
      onClick={(e) => {
        if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        ir(ruta)
      }}
    >
      {children}
    </a>
  )
}
