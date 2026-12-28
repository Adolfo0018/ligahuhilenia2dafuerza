import type { ReactNode } from 'react'
import { Enlace, type Ruta } from '../lib/ruta'

/** Título de un bloque, con el acceso al listado completo si lo hay. */
export function Titulo({ children, a, texto = 'Ver todos' }: { children: ReactNode; a?: Ruta; texto?: string }) {
  return (
    <div className="titulo">
      <h2>{children}</h2>
      {a && (
        <Enlace a={a}>
          {texto} <span aria-hidden="true">›</span>
        </Enlace>
      )}
    </div>
  )
}
