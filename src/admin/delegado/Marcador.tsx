import type { ReactNode } from 'react'
import { Escudo } from '../../components/Escudo'
import { useTorneo } from '../../lib/contexto'
import type { Partido } from '../../types'

/** Los dos equipos con su escudo, local a la izquierda, y en medio la hora o el marcador. */
export function Marcador({ partido, children }: { partido: Partido; children: ReactNode }) {
  const { equipo } = useTorneo()
  const lado = (id: string, donde: string) => (
    <div className="dlg-lado">
      <Escudo equipo={equipo(id)} />
      <strong>{equipo(id).nombre}</strong>
      <span>{donde}</span>
    </div>
  )
  return (
    <div className="dlg-marcador">
      {lado(partido.localId, 'Local')}
      <div className="dlg-centro">{children}</div>
      {lado(partido.visitanteId, 'Visitante')}
    </div>
  )
}
