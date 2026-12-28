import { useEffect, useState, type ReactNode } from 'react'
import { Hoja } from '../admin/delegado/Hoja'
import { liga } from '../data'
import { nombreTorneo } from '../lib/formato'
import { useIr } from '../lib/ruta'
import type { Torneo } from '../types'

/** Se compacta al bajar y se despliega solo al llegar arriba; la diferencia evita que parpadee en el límite. */
function useCompacto() {
  const [compacto, setCompacto] = useState(false)
  useEffect(() => {
    const medir = () => setCompacto((antes) => window.scrollY > (antes ? 12 : 55))
    window.addEventListener('scroll', medir, { passive: true })
    return () => window.removeEventListener('scroll', medir)
  }, [])
  return compacto
}

/** `detalle` es el torneo y la jornada vigentes; `children`, la navegación, y `accion`, el cambio de torneo. */
export function Encabezado({ detalle, accion, children }: { detalle?: string; accion?: ReactNode; children?: ReactNode }) {
  const compacto = useCompacto()
  return (
    <header className={compacto ? 'cabecera cabecera-compacta' : 'cabecera'}>
      <div className="cabecera-interior">
        <img className="cabecera-logo" src={liga.logoChico} alt="" width="55" height="55" />
        <div className="cabecera-texto">
          {liga.division && <p className="cabecera-division">{liga.division}</p>}
          <h1>{liga.nombre}</h1>
          {detalle && <p className="cabecera-detalle">{detalle}</p>}
        </div>
        {children}
        {accion}
      </div>
    </header>
  )
}

/** Los torneos terminados se descargan solo si alguien los pide (`onAnteriores`). */
export function CambiarTorneo({ torneos, actual, onAnteriores }: { torneos: Torneo[]; actual: Torneo; onAnteriores?: () => void }) {
  const [abierta, setAbierta] = useState(false)
  const { ir } = useIr()
  if (torneos.length < 2 && !onAnteriores) return null
  return (
    <>
      <button type="button" className="cabecera-torneos" aria-haspopup="dialog" onClick={() => setAbierta(true)}>
        Torneos
      </button>
      {abierta && (
        <Hoja titulo="Elegir torneo" onCerrar={() => setAbierta(false)}>
          <ul className="opciones">
            {torneos.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  aria-pressed={t.id === actual.id}
                  onClick={() => {
                    setAbierta(false)
                    ir({ torneo: t.id, ver: 'inicio' })
                  }}
                >
                  {nombreTorneo(t)}
                  <small>{t.estado === 'terminado' ? 'Terminado' : 'En curso'}</small>
                </button>
              </li>
            ))}
          </ul>
          {onAnteriores && (
            <button type="button" className="boton-suave" onClick={onAnteriores}>
              Ver torneos anteriores
            </button>
          )}
        </Hoja>
      )}
    </>
  )
}
