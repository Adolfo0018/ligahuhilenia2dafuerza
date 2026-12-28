import { useMemo } from 'react'
import { PatrocinadorOficial } from '../components/Publicidad'
import { TablaGeneral } from '../components/TablaGeneral'
import { ListaPartidos } from '../components/TarjetaPartido'
import { Titulo } from '../components/Titulo'
import { useTorneo } from '../lib/contexto'
import { faseInicial, goleadores, resumenRegistros } from '../lib/estadisticas'
import { porFecha } from '../lib/partidos'
import { nombreEspacio, publicidadDe } from '../lib/publicidad'
import type { Ruta } from '../lib/ruta'
import { espacioDePartido, horaLiga, proximosPartidos, situacionDe, ultimosResultados, vivoDe } from '../lib/situacion'
import { seVe, type ConfigSitio } from '../lib/sitio'
import { calcularTabla } from '../lib/tabla'
import { useVivos } from '../lib/vivos'
import type { Partido } from '../types'
import { FilasJugadores } from './PaginaEstadisticas'

const PARTIDOS = 2
const GOLEADORES = 3

const alEspacio = (p: Partido): { a: Ruta; texto: string } => ({ a: { ver: 'partidos', espacio: espacioDePartido(p) }, texto: nombreEspacio(espacioDePartido(p)) })

/** Resumen de lo que ya está descargado: no hace ninguna lectura. Solo muestra lo que el administrador dejó visible y tiene contenido. */
export function PaginaInicio({ config }: { config: ConfigSitio }) {
  const { torneo } = useTorneo()
  const { vivos, ahora, reloj, vigente } = useVivos()
  const verPartidos = seVe(config, 'partidos')
  const tabla = useMemo(() => calcularTabla(torneo), [torneo])
  const fase = faseInicial(torneo)
  const lideres = useMemo(() => goleadores(torneo, fase), [torneo, fase])

  const enVivo = verPartidos ? torneo.partidos.filter((p) => situacionDe(p, vivoDe(vivos, p), ahora, reloj) === 'envivo').sort(porFecha) : []
  const proximos = verPartidos ? proximosPartidos(torneo, vivos, ahora, PARTIDOS) : []
  const ultimos = verPartidos ? ultimosResultados(torneo, vivos, ahora, PARTIDOS) : []
  const oficial = vigente && publicidadDe(torneo, vigente, horaLiga(ahora).slice(0, 10)).oficial
  const conTabla = seVe(config, 'clasificacion.tabla') && tabla.some((f) => f.juegos)
  const conGoleo = seVe(config, 'estadisticas.goleadores') && lideres.length > 0

  const primera = (enVivo.length > 0 || oficial || proximos.length > 0) && (
    <div>
      {enVivo.length > 0 && (
        <section>
          <Titulo {...alEspacio(enVivo[0])}>
            <span className="punto-vivo" aria-hidden="true" />
            En vivo <span className="cuenta">{enVivo.length}</span>
          </Titulo>
          <ListaPartidos partidos={enVivo} />
        </section>
      )}
      {oficial && <PatrocinadorOficial anuncio={oficial} etiqueta={`Patrocinador oficial · ${nombreEspacio(vigente)}`} />}
      {proximos.length > 0 && (
        <section>
          <Titulo a={alEspacio(proximos[0]).a}>Próximos partidos</Titulo>
          <ListaPartidos partidos={proximos} conEspacio />
        </section>
      )}
    </div>
  )
  const segunda = (ultimos.length > 0 || conTabla || conGoleo) && (
    <div>
      {ultimos.length > 0 && (
        <section>
          <Titulo {...alEspacio(ultimos[0])}>Últimos resultados</Titulo>
          <ListaPartidos partidos={ultimos} />
        </section>
      )}
      {conTabla && (
        <section>
          <Titulo a={{ ver: 'clasificacion', apartado: 'tabla' }} texto="Ver tabla">
            Clasificación
          </Titulo>
          <TablaGeneral tabla={tabla} resumen />
        </section>
      )}
      {conGoleo && (
        <section>
          <Titulo a={{ ver: 'estadisticas', apartado: 'goleadores' }} texto="Ver ranking">
            Goleadores
          </Titulo>
          <FilasJugadores filas={lideres} cuantas={GOLEADORES} unidad="goles" />
          {resumenRegistros(torneo, fase).sinAutor > 0 && <p className="leyenda">Ranking parcial: hay goles sin goleador registrado.</p>}
        </section>
      )}
    </div>
  )

  if (!primera && !segunda) return <p className="vacio">El torneo todavía no tiene partidos ni resultados publicados.</p>
  return (
    <div className={primera && segunda ? 'columnas' : 'columna'}>
      {primera}
      {segunda}
    </div>
  )
}
