import { useTorneo } from '../lib/contexto'
import { marcadorEnVivo } from '../lib/envivo'
import { etiquetaPartido, fechaSinHora } from '../lib/formato'
import { estaPublicado, marcador, type Marcador } from '../lib/partidos'
import { Enlace } from '../lib/ruta'
import { horaLiga, minutoDe, sinHora, situacionDe, vivoDe, type Situacion } from '../lib/situacion'
import { useVivos } from '../lib/vivos'
import type { Equipo, Partido } from '../types'
import { Escudo } from './Escudo'

const ETIQUETAS: Partial<Record<Situacion, string>> = {
  sinsenal: 'Marcador sin actualizar',
  porconfirmar: 'Final · por confirmar',
  aplazado: 'Aplazado',
  revision: 'En revisión',
  pendiente: 'Resultado pendiente',
  sinfecha: 'Por definir',
}

/** "Hoy", "Mañana" o "dom 22 de nov". */
function dia(fecha: string, ahora: number) {
  const f = fecha.slice(0, 10)
  if (f === horaLiga(ahora).slice(0, 10)) return 'Hoy'
  if (f === horaLiga(ahora + 86400000).slice(0, 10)) return 'Mañana'
  return fechaSinHora(f)
}

export function usePartido(partido: Partido) {
  const { vivos, ahora, reloj } = useVivos()
  const vivo = estaPublicado(partido) ? undefined : vivoDe(vivos, partido)
  const situacion = situacionDe(partido, vivo, ahora, reloj)
  const goles: Marcador | null = estaPublicado(partido) ? marcador(partido) : vivo ? { ...marcadorEnVivo(vivo), tiempoExtra: false } : null
  const enVivo = situacion === 'envivo'
  const etiqueta = enVivo
    ? vivo!.estado === 'medio'
      ? 'Medio tiempo'
      : `En vivo · ${minutoDe(vivo!, reloj)}`
    : situacion === 'publicado'
      ? partido.estado === 'administrativo'
        ? 'Por default'
        : 'Final'
      : situacion === 'proximo'
        ? dia(partido.fecha, ahora)
        : ETIQUETAS[situacion]!
  const hora = partido.fecha && !sinHora(partido.fecha) ? partido.fecha.slice(11, 16) : ''
  return { vivo, situacion, goles, enVivo, etiqueta, hora, ahora }
}

/** Escudo, marcador u hora, y escudo. El centro tiene ancho propio: un nombre largo nunca lo empuja. */
export function Enfrentamiento({ partido, completo = false }: { partido: Partido; completo?: boolean }) {
  const { equipo } = useTorneo()
  const { goles, enVivo, etiqueta, hora, situacion } = usePartido(partido)
  const { penales } = partido
  return (
    <span className={completo ? 'duelo duelo-grande' : 'duelo'}>
      <Lado equipo={equipo(partido.localId)} completo={completo} />
      <span className="duelo-centro">
        <span className={`etiqueta${enVivo ? ' etiqueta-vivo' : ''}`}>{etiqueta}</span>{' '}
        {goles ? (
          <span className="marcador">
            {goles.local} – {goles.visitante}
          </span>
        ) : (
          <span className={hora && situacion === 'proximo' ? 'marcador' : 'marcador marcador-vs'}>{hora && situacion === 'proximo' ? hora : 'vs'}</span>
        )}
        {penales && (
          <span className="duelo-penales">
            Penales {penales.local} – {penales.visitante}
          </span>
        )}
      </span>
      <Lado equipo={equipo(partido.visitanteId)} completo={completo} />
    </span>
  )
}

function Lado({ equipo, completo }: { equipo: Equipo; completo: boolean }) {
  return (
    <span className="duelo-equipo">
      <Escudo equipo={equipo} />
      <span className={completo ? undefined : 'dos-lineas'} title={equipo.nombre}>
        {equipo.nombre}
      </span>
    </span>
  )
}

/** Fecha, hora, jornada y sede en su propio renglón, que puede bajar a otro si no cabe. */
export function lugarYFecha(partido: Partido, ahora: number, { conEspacio = false, hora = '' } = {}) {
  const cercano = partido.fecha && dia(partido.fecha, ahora)
  return [
    conEspacio && (partido.jornada ? `Jornada ${partido.jornada}` : etiquetaPartido(partido)),
    partido.fecha ? (cercano === 'Hoy' ? 'Hoy' : fechaSinHora(partido.fecha.slice(0, 10))) : estaPublicado(partido) ? 'Fecha no registrada' : 'Fecha por definir',
    hora,
    partido.cancha,
  ]
    .filter(Boolean)
    .join(' · ')
}

export function notasDe(partido: Partido, equipo: (id: string) => Equipo): string[] {
  return [
    partido.administrativo ? `${equipo(partido.administrativo.responsableId).nombre}: ${partido.administrativo.motivo}` : '',
    partido.estado === 'aplazado' ? 'Se reprogramará; conserva su jornada' : '',
    partido.estado === 'revision' ? 'El administrador está revisando el resultado' : '',
    estaPublicado(partido) && (marcador(partido).tiempoExtra || partido.penales) ? 'Con tiempo extra' : '',
  ].filter(Boolean)
}

/** Lleva a la pantalla del partido, donde los nombres se leen completos. `conEspacio` agrega la jornada o la ronda. */
export function TarjetaPartido({ partido, conEspacio = false }: { partido: Partido; conEspacio?: boolean }) {
  const { equipo } = useTorneo()
  const { ahora, hora, situacion } = usePartido(partido)
  // En los próximos la hora ya va al centro y en los resultados publicados no hace falta.
  const conHora = situacion !== 'proximo' && situacion !== 'publicado'
  const notas = notasDe(partido, equipo)
  return (
    <Enlace className="partido" a={{ ver: 'partidos', partido: partido.id }} data-partido={partido.id}>
      <Enfrentamiento partido={partido} />
      <span className="partido-lugar">
        {partido.vuelta && !conEspacio && `${partido.vuelta === 'ida' ? 'Ida' : 'Vuelta'} · `}
        {lugarYFecha(partido, ahora, { conEspacio, hora: conHora ? hora : '' })}
      </span>
      {notas.length > 0 && <span className="partido-lugar">{notas.join(' · ')}</span>}
    </Enlace>
  )
}

export function ListaPartidos({ partidos, conEspacio }: { partidos: Partido[]; conEspacio?: boolean }) {
  return (
    <div className="tarjeta lista">
      {partidos.map((p) => (
        <TarjetaPartido key={p.id} partido={p} conEspacio={conEspacio} />
      ))}
    </div>
  )
}
