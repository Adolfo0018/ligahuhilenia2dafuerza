import { Enlace, type Ruta } from '../lib/ruta'

/** Cambia de apartado dentro de una sección. Son enlaces: cada apartado se puede compartir y "Atrás" regresa al anterior. */
export function Pestanas({ etiqueta, opciones }: { etiqueta: string; opciones: { id: string; nombre: string; detalle?: string; a: Ruta; actual: boolean }[] }) {
  return (
    <nav className="pestanas" aria-label={etiqueta}>
      {opciones.map((o) => (
        <Enlace key={o.id} a={o.a} aria-current={o.actual ? 'page' : undefined}>
          {o.nombre}
          {o.detalle && <small>{o.detalle}</small>}
        </Enlace>
      ))}
    </nav>
  )
}
