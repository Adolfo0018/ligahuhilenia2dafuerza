import { useTorneo } from '../lib/contexto'
import { publicidadDe } from '../lib/publicidad'
import { horaLiga } from '../lib/situacion'
import { useVivos } from '../lib/vivos'
import { AnunciosRegulares } from './Publicidad'

/** Los anuncios regulares de la jornada o ronda que toca, para las vistas que no son de una jornada. El oficial va en Inicio, en Partidos y en cada partido. */
export function AnunciosVigentes() {
  const { torneo } = useTorneo()
  const { vigente, ahora } = useVivos()
  if (!vigente) return null
  return <AnunciosRegulares anuncios={publicidadDe(torneo, vigente, horaLiga(ahora).slice(0, 10)).regulares} />
}
