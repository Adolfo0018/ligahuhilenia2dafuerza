import { useState, type ReactNode } from 'react'
import { Hoja } from '../admin/delegado/Hoja'
import { AnunciosVigentes } from '../components/AnunciosVigentes'
import { Escudo } from '../components/Escudo'
import { Pestanas } from '../components/Pestanas'
import { Racha } from '../components/Racha'
import { TodasLasColumnas } from '../components/TablaGeneral'
import { Titulo } from '../components/Titulo'
import { useTorneo } from '../lib/contexto'
import {
  asistencias,
  estadisticasPorEquipo,
  faseInicial,
  goleadores,
  resumenRegistros,
  suspendidos,
  tarjetasPorEquipo,
  tarjetasPorJugador,
  type FilaJugador,
  type FiltroFase,
  type ResumenRegistros,
} from '../lib/estadisticas'
import { fechaSinHora } from '../lib/formato'
import { useIr, type Ruta } from '../lib/ruta'
import { seVe, type ConfigSitio } from '../lib/sitio'

export const APARTADOS = [
  { id: 'goleadores', nombre: 'Goleadores', titulo: 'Goles por jugador' },
  { id: 'asistencias', nombre: 'Asistencias', titulo: 'Asistencias por jugador' },
  { id: 'tarjetas', nombre: 'Tarjetas', titulo: 'Tarjetas' },
  { id: 'equipos', nombre: 'Equipos', titulo: 'Estadísticas por equipo' },
  { id: 'disciplina', nombre: 'Sanciones', titulo: 'Suspendidos y sanciones' },
] as const

const FILTROS: { id: FiltroFase; nombre: string }[] = [
  { id: 'todo', nombre: 'Todo el torneo' },
  { id: 'regular', nombre: 'Fase regular' },
  { id: 'liguilla', nombre: 'Liguilla' },
]

/** Cuántas filas se ven antes de "Ver todos". */
const FILAS_VISIBLES = 10

export function PaginaEstadisticas({ config, ruta }: { config: ConfigSitio; ruta: Ruta }) {
  const { torneo } = useTorneo()
  const hayLiguilla = torneo.partidos.some((p) => p.fase === 'liguilla')
  const apartados = APARTADOS.filter((a) => seVe(config, `estadisticas.${a.id}`))
  const { id: apartado, titulo } = apartados.find((a) => a.id === ruta.apartado) ?? apartados[0]
  const fase = (hayLiguilla && ruta.fase) || faseInicial(torneo)
  const registros = resumenRegistros(torneo, fase)
  return (
    <div className="columna">
      <Titulo>Estadísticas</Titulo>
      {apartados.length > 1 && (
        <Pestanas
          etiqueta="Estadística"
          opciones={apartados.map((a) => ({ id: a.id, nombre: a.nombre, a: { ver: 'estadisticas', apartado: a.id, fase: ruta.fase }, actual: a.id === apartado }))}
        />
      )}
      <div className="titulo">
        <h3 className="subtitulo">{titulo}</h3>
        {hayLiguilla && apartado !== 'disciplina' && <ElegirFase fase={fase} ruta={{ ...ruta, apartado }} />}
      </div>
      {apartado === 'disciplina' ? (
        <Disciplina />
      ) : !registros.partidos ? (
        <p className="vacio">Todavía no hay partidos publicados en esta fase.</p>
      ) : (
        <>
          {apartado === 'goleadores' && <Goleadores filas={goleadores(torneo, fase)} registros={registros} />}
          {apartado === 'asistencias' &&
            (registros.asistencias ? <Ranking filas={asistencias(torneo, fase)} unidad="asistencias" /> : <p className="vacio">No hay asistencias registradas en esta fase.</p>)}
          {apartado === 'tarjetas' && <Tarjetas fase={fase} ruta={{ ...ruta, apartado }} hay={registros.tarjetas > 0} />}
          {apartado === 'equipos' && <Equipos fase={fase} conTarjetas={registros.tarjetas > 0} />}
        </>
      )}
      <AnunciosVigentes />
    </div>
  )
}

function ElegirFase({ fase, ruta }: { fase: FiltroFase; ruta: Ruta }) {
  const [abierta, setAbierta] = useState(false)
  const { torneo, ir } = useIr()
  return (
    <>
      <button type="button" className="boton-suave" aria-haspopup="dialog" onClick={() => setAbierta(true)}>
        <span className="sr-only">Fase: </span>
        {FILTROS.find((f) => f.id === fase)!.nombre} <span aria-hidden="true">▾</span>
      </button>
      {abierta && (
        <Hoja titulo="Elegir fase" onCerrar={() => setAbierta(false)}>
          <ul className="opciones">
            {FILTROS.map((f) => (
              <li key={f.id}>
                <button
                  type="button"
                  aria-pressed={f.id === fase}
                  onClick={() => {
                    setAbierta(false)
                    ir({ ...ruta, torneo, fase: f.id })
                  }}
                >
                  {f.nombre}
                </button>
              </li>
            ))}
          </ul>
        </Hoja>
      )}
    </>
  )
}

const goles = (n: number) => (n === 1 ? '1 gol' : `${n} goles`)

/** Distingue que no haya goles, que nadie haya registrado a los autores y que la lista esté incompleta. */
function Goleadores({ filas, registros: { goles: total, sinAutor } }: { filas: FilaJugador[]; registros: ResumenRegistros }) {
  if (!total) return <p className="vacio">Todavía no hay goles en esta fase.</p>
  if (!filas.length) {
    return (
      <p className="vacio">
        {sinAutor
          ? `Hay ${goles(sinAutor)} sin goleador registrado en esta fase. El ranking aparecerá cuando la liga registre a los autores.`
          : 'Los goles de esta fase fueron autogoles y no se le cuentan a ningún jugador.'}
      </p>
    )
  }
  return (
    <>
      <Ranking filas={filas} unidad="goles" />
      {sinAutor > 0 && (
        <p className="aviso">
          <strong>Ranking parcial.</strong> {sinAutor === 1 ? 'Falta' : 'Faltan'} por registrar los autores de {sinAutor} de {goles(total)}.
        </p>
      )}
    </>
  )
}

function Ranking({ filas, unidad }: { filas: FilaJugador[]; unidad: string }) {
  const [todos, setTodos] = useState(false)
  return (
    <FilasJugadores filas={filas} cuantas={todos ? filas.length : FILAS_VISIBLES} unidad={unidad}>
      <VerTodos total={filas.length} todos={todos} onCambiar={setTodos} />
    </FilasJugadores>
  )
}

/** Con el mismo total comparten lugar. */
export function FilasJugadores({ filas, cuantas, unidad, children }: { filas: FilaJugador[]; cuantas: number; unidad: string; children?: ReactNode }) {
  const { equipo } = useTorneo()
  return (
    <div className="tarjeta">
      <ol className="filas">
        {filas.slice(0, cuantas).map((f) => {
          const eq = equipo(f.jugador.equipoId)
          return (
            <li key={f.jugador.id}>
              <span className="lugar">{filas.findIndex((x) => x.valor === f.valor) + 1}</span>
              {eq && <Escudo equipo={eq} chico />}
              <span className="fila-texto">
                {f.jugador.nombre}
                {eq && <small>{eq.nombre}</small>}
              </span>
              <strong className="valor">
                {f.valor} <span className="sr-only">{unidad}</span>
              </strong>
            </li>
          )
        })}
      </ol>
      {children}
    </div>
  )
}

function VerTodos({ total, todos, onCambiar }: { total: number; todos: boolean; onCambiar: (todos: boolean) => void }) {
  if (total <= FILAS_VISIBLES) return null
  return (
    <button type="button" className="boton-tarjeta" onClick={() => onCambiar(!todos)}>
      {todos ? 'Ver menos' : `Ver todos (${total})`}
    </button>
  )
}

function IconoTarjeta({ color }: { color: 'amarilla' | 'roja' }) {
  return <span className={`icono-tarjeta icono-${color}`} role="img" aria-label={color === 'amarilla' ? 'Amarillas' : 'Rojas'} />
}

function Tarjetas({ fase, ruta, hay }: { fase: FiltroFase; ruta: Ruta; hay: boolean }) {
  const { torneo, equipo } = useTorneo()
  const [todos, setTodos] = useState(false)
  if (!hay) return <p className="vacio">No hay tarjetas registradas en esta fase.</p>
  const porEquipo = !!ruta.porEquipo
  const filas = porEquipo
    ? tarjetasPorEquipo(torneo, fase).map((f) => ({ id: f.equipo.id, nombre: f.equipo.nombre, ...f }))
    : tarjetasPorJugador(torneo, fase).map((f) => ({ id: f.jugador.id, equipo: equipo(f.jugador.equipoId), nombre: f.jugador.nombre, ...f }))
  return (
    <>
      <Pestanas
        etiqueta="Agrupar"
        opciones={[
          { id: 'jugador', nombre: 'Por jugador', a: { ...ruta, porEquipo: undefined }, actual: !porEquipo },
          { id: 'equipo', nombre: 'Por equipo', a: { ...ruta, porEquipo: true }, actual: porEquipo },
        ]}
      />
      <div className="tarjeta">
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col" className="col-nombre">
                {porEquipo ? 'Equipo' : 'Jugador'}
              </th>
              <th scope="col">
                <IconoTarjeta color="amarilla" />
              </th>
              <th scope="col">
                <IconoTarjeta color="roja" />
              </th>
            </tr>
          </thead>
          <tbody>
            {(todos ? filas : filas.slice(0, FILAS_VISIBLES)).map((f) => (
              <tr key={f.id}>
                <th scope="row" className="col-nombre">
                  <span className="con-escudo">
                    <Escudo equipo={f.equipo} chico />
                    <span>
                      {f.nombre}
                      {!porEquipo && <small>{f.equipo.nombre}</small>}
                    </span>
                  </span>
                </th>
                <td>{f.amarillas}</td>
                <td>{f.rojas}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <VerTodos total={filas.length} todos={todos} onCambiar={setTodos} />
      </div>
      <p className="leyenda">Solo las tarjetas registradas por la liga. La doble amarilla cuenta como 1 amarilla y 1 roja.</p>
    </>
  )
}

function Equipos({ fase, conTarjetas }: { fase: FiltroFase; conTarjetas: boolean }) {
  const { torneo } = useTorneo()
  const [completa, setCompleta] = useState(false)
  return (
    <>
      <div className="tarjeta">
        <table className={completa ? 'tabla tabla-completa' : 'tabla'}>
          <thead>
            <tr>
              <th scope="col" className="col-nombre">
                Equipo
              </th>
              <th scope="col">
                <abbr title="Partidos jugados">PJ</abbr>
              </th>
              <th scope="col" className="col-puntos">
                <abbr title="Puntos (goles) a favor">PF</abbr>
              </th>
              <th scope="col">
                <abbr title="Puntos (goles) en contra">PC</abbr>
              </th>
              <th scope="col" className="col-extra">
                <abbr title="Diferencia de goles">DG</abbr>
              </th>
              <th scope="col" className="col-extra">
                <abbr title="Partidos sin recibir gol">SG</abbr>
              </th>
              <th scope="col" className="col-extra">
                <IconoTarjeta color="amarilla" />
              </th>
              <th scope="col" className="col-extra">
                <IconoTarjeta color="roja" />
              </th>
              <th scope="col" className="col-extra col-racha">
                Últimos 5
              </th>
            </tr>
          </thead>
          <tbody>
            {estadisticasPorEquipo(torneo, fase).map((f) => (
              <tr key={f.equipo.id}>
                <th scope="row" className="col-nombre">
                  <span className="con-escudo">
                    <Escudo equipo={f.equipo} chico />
                    <span>{f.equipo.nombre}</span>
                  </span>
                </th>
                <td>{f.juegos}</td>
                <td className="col-puntos">{f.aFavor}</td>
                <td>{f.enContra}</td>
                <td className="col-extra">{f.diferencia > 0 ? `+${f.diferencia}` : f.diferencia}</td>
                <td className="col-extra">{f.sinRecibir}</td>
                <td className="col-extra">{conTarjetas ? f.amarillas : '–'}</td>
                <td className="col-extra">{conTarjetas ? f.rojas : '–'}</td>
                <td className="col-extra col-racha">
                  <Racha resultados={f.racha} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <TodasLasColumnas completa={completa} onCambiar={setCompleta} />
      </div>
      <p className="leyenda">
        Ordenados por goles a favor. PJ partidos jugados · PF y PC puntos (goles) a favor y en contra · DG diferencia · SG partidos sin recibir gol.
        {!conTarjetas && ' El guion indica que no hay tarjetas registradas.'}
      </p>
    </>
  )
}

function Disciplina() {
  const { torneo, equipo } = useTorneo()
  const lista = suspendidos(torneo)
  return (
    <>
      <h4 className="subtitulo-menor">
        Suspendidos <small>no pueden jugar la próxima jornada</small>
      </h4>
      {torneo.estado === 'terminado' ? (
        <p className="vacio">El torneo terminó; las suspensiones pendientes se eliminaron.</p>
      ) : lista.length ? (
        <ul className="tarjeta filas">
          {lista.map((s) => {
            const eq = equipo(s.jugador.equipoId)
            return (
              <li key={s.jugador.id}>
                <Escudo equipo={eq} chico />
                <span className="fila-texto">
                  {s.jugador.nombre}
                  <small>
                    {eq.nombre} · {s.motivo}
                  </small>
                </span>
                <span className="fila-dato">Le {s.faltan === 1 ? 'falta 1 partido' : `faltan ${s.faltan} partidos`}</span>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="vacio">No hay suspensiones vigentes registradas.</p>
      )}
      <h4 className="subtitulo-menor">Sanciones a equipos</h4>
      {torneo.sanciones.length ? (
        <ul className="tarjeta filas">
          {torneo.sanciones.map((s, i) => {
            const eq = equipo(s.equipoId)
            return (
              <li key={i}>
                <Escudo equipo={eq} chico />
                <span className="fila-texto">
                  {eq.nombre}
                  <small>{s.descripcion}</small>
                </span>
                <span className="fila-dato">{fechaSinHora(s.fecha)}</span>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="vacio">No hay sanciones registradas.</p>
      )}
    </>
  )
}
