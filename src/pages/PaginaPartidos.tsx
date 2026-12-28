import { useEffect, useState } from 'react'
import { Hoja } from '../admin/delegado/Hoja'
import { Pestanas } from '../components/Pestanas'
import { AnunciosRegulares, PatrocinadorOficial } from '../components/Publicidad'
import { ListaPartidos } from '../components/TarjetaPartido'
import { Titulo } from '../components/Titulo'
import { useTorneo } from '../lib/contexto'
import { fechaSinHora } from '../lib/formato'
import { esLiguilla, nombreEspacio, publicidadDe, type Espacio } from '../lib/publicidad'
import { useIr } from '../lib/ruta'
import { espaciosDe, horaLiga, partidosEn } from '../lib/situacion'
import { useVivos } from '../lib/vivos'

const CORTOS: Record<string, string> = { cuartos: 'Cuartos', semifinal: 'Semifinal', final: 'Final' }
const corto = (e: Espacio) => CORTOS[e] ?? e.toUpperCase()

/** `elegido` es la jornada o ronda del enlace; sin ella se abre la que toca. */
export function PaginaPartidos({ elegido }: { elegido?: Espacio }) {
  const { torneo } = useTorneo()
  const { vigente, listo, ahora } = useVivos()
  // La que toca se fija al abrir (cuando ya se sabe si hay partidos en vivo): que empiece otro partido no cambia lo que se está leyendo.
  const [fijo, setFijo] = useState({ espacio: vigente, listo })
  useEffect(() => {
    if (listo && !fijo.listo) setFijo({ espacio: vigente, listo })
  }, [listo, fijo.listo, vigente])

  const espacios = espaciosDe(torneo)
  const espacio = elegido ?? fijo.espacio ?? espacios[0]
  if (!espacio) return <p className="vacio">Todavía no hay partidos programados en este torneo.</p>

  const partidos = partidosEn(torneo, espacio)
  const juegan = new Set(partidos.flatMap((p) => [p.localId, p.visitanteId]))
  const descansan = esLiguilla(espacio) || !partidos.length ? [] : torneo.equipos.filter((e) => !juegan.has(e.id))
  // Viene en el mismo documento del torneo: no hace ninguna lectura más.
  const { oficial, regulares } = publicidadDe(torneo, espacio, horaLiga(ahora).slice(0, 10))
  const i = espacios.indexOf(espacio)
  const cercanos = espacios.slice(Math.max(0, Math.min(i - 1, espacios.length - 3))).slice(0, 3)
  const fecha = (e: Espacio) => {
    const f = partidosEn(torneo, e).find((p) => p.fecha)?.fecha
    return f && fechaSinHora(f.slice(0, 10)).replace(/^\S+\s/, '').replace(' de ', ' ')
  }

  return (
    <div className="columna">
      <Titulo>Partidos</Titulo>
      {espacios.length > 1 && (
        <div className="jornadas">
          <Pestanas
            etiqueta="Jornadas y rondas"
            opciones={cercanos.map((e) => ({ id: e, nombre: corto(e), detalle: fecha(e), a: { ver: 'partidos', espacio: e }, actual: e === espacio }))}
          />
          {espacios.length > 3 && <ElegirJornada espacios={espacios} actual={espacio} />}
        </div>
      )}
      <Titulo>{nombreEspacio(espacio)}</Titulo>
      {oficial && <PatrocinadorOficial anuncio={oficial} />}
      {partidos.length ? <ListaPartidos partidos={partidos} /> : <p className="vacio">Todavía no hay partidos programados en esta jornada.</p>}
      {descansan.length > 0 && <p className="leyenda">Descansa: {descansan.map((e) => e.nombre).join(', ')}</p>}
      <AnunciosRegulares anuncios={regulares} />
    </div>
  )
}

function ElegirJornada({ espacios, actual }: { espacios: Espacio[]; actual: Espacio }) {
  const [abierta, setAbierta] = useState(false)
  const { torneo, ir } = useIr()
  const grupo = (lista: Espacio[], titulo: string) =>
    lista.length > 0 && (
      <div role="group" aria-label={titulo} className="rejilla">
        {lista.map((e) => (
          <button
            key={e}
            type="button"
            aria-pressed={e === actual}
            aria-label={nombreEspacio(e)}
            onClick={() => {
              setAbierta(false)
              ir({ torneo, ver: 'partidos', espacio: e })
            }}
          >
            {corto(e)}
          </button>
        ))}
      </div>
    )
  return (
    <>
      <button type="button" className="boton-suave" aria-haspopup="dialog" onClick={() => setAbierta(true)}>
        Todas
      </button>
      {abierta && (
        <Hoja titulo="Elegir jornada" onCerrar={() => setAbierta(false)}>
          {grupo(espacios.filter((e) => !esLiguilla(e)), 'Fase regular')}
          {grupo(espacios.filter(esLiguilla), 'Liguilla')}
        </Hoja>
      )}
    </>
  )
}
