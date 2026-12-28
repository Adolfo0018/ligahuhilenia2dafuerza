import { useEffect, useRef, useState } from 'react'
import { useTorneo } from '../lib/contexto'
import { marcadorEnVivo } from '../lib/envivo'
import { horaLiga } from '../lib/situacion'
import { useVivos } from '../lib/vivos'

/** Avisa cuando lo que se ve puede no ser lo último, y ofrece reintentar si la escucha se cerró con un error. */
export function AvisoConexion({ fallo, onReintentar }: { fallo: boolean; onReintentar: () => void }) {
  const { conectado, ultima, fallo: falloVivos, reintentar } = useVivos()
  const cerrada = fallo || falloVivos
  return (
    // La región existe siempre: un lector de pantalla solo anuncia lo que cambia dentro de ella.
    <div role="status">
      {(!conectado || cerrada) && (
        <div className="conexion">
          <p>
            <strong>{cerrada ? 'No se pudieron actualizar los datos.' : 'Sin conexión.'}</strong> {ultima ? `Última actualización: ${horaLiga(ultima).slice(11)}.` : 'Lo que ves puede no ser lo último.'}
            {!cerrada && ' Se actualizará solo al volver.'}
          </p>
          {cerrada && (
            <button
              type="button"
              className="boton-suave"
              onClick={() => {
                if (fallo) onReintentar()
                if (falloVivos) reintentar()
              }}
            >
              Reintentar
            </button>
          )}
        </div>
      )}
    </div>
  )
}

const PERIODOS = { primer: 'Empezó el partido', medio: 'Medio tiempo', segundo: 'Empezó el segundo tiempo', final: 'Terminó, por confirmar' }

/** Lee en voz alta los goles y los cambios de periodo que llegan con la página abierta; nunca el paso de los minutos. */
export function NarradorEnVivo() {
  const { vivos, listo } = useVivos()
  const { equipo } = useTorneo()
  const antes = useRef<typeof vivos | null>(null)
  const [texto, setTexto] = useState('')
  useEffect(() => {
    if (!listo) return
    const previos = antes.current
    antes.current = vivos
    if (!previos || previos === vivos) return
    const cambios = vivos.flatMap((v) => {
      const p = previos.find((x) => x.id === v.id)
      const [local, visitante] = [equipo(v.localId)?.nombre, equipo(v.visitanteId)?.nombre]
      if (!local || !visitante) return []
      const [m, n] = [marcadorEnVivo(v), p && marcadorEnVivo(p)]
      const marcador = `${local} ${m.local}, ${visitante} ${m.visitante}`
      if (p?.estado !== v.estado) return [`${PERIODOS[v.estado]}: ${marcador}.`]
      if (n && m.local + m.visitante > n.local + n.visitante) return [`Gol de ${m.local > n.local ? local : visitante}. ${marcador}.`]
      if (n && (m.local !== n.local || m.visitante !== n.visitante)) return [`Marcador corregido: ${marcador}.`]
      return []
    })
    if (cambios.length) setTexto(cambios.join(' '))
  }, [vivos, listo, equipo])
  return (
    <p className="sr-only" role="log" aria-live="polite" aria-atomic="true">
      {texto}
    </p>
  )
}
