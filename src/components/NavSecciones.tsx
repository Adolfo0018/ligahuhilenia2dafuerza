import { Enlace, type Vista } from '../lib/ruta'

const ICONOS: Record<Vista, string> = {
  inicio: 'M3 10L12 3L21 10V21H15V14H9V21H3Z',
  partidos: 'M3 5H21V21H3ZM7 3V7M17 3V7M3 10H21M8 15H10M14 15H16',
  clasificacion: 'M3 4H21V20H3ZM3 9H21M3 14H21M9 4V20',
  estadisticas: 'M4 20V12H8V20ZM10 20V4H14V20ZM16 20V9H20V20Z',
}

/** Barra inferior en el celular y navegación superior en escritorio. Reparte el ancho entre las secciones visibles. */
export function NavSecciones({ secciones, actual }: { secciones: { id: Vista; nombre: string }[]; actual?: Vista }) {
  return (
    <nav className="nav" aria-label="Secciones">
      {secciones.map((s) => (
        <Enlace key={s.id} a={{ ver: s.id }} aria-current={s.id === actual ? 'page' : undefined}>
          <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={ICONOS[s.id]} />
          </svg>
          {s.nombre}
        </Enlace>
      ))}
    </nav>
  )
}
