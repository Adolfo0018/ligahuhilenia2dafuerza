import { Enlace } from '../lib/ruta'
import { cruzar, paseSinConfirmar, RONDAS, sembrar, type Llave } from '../lib/liguilla'
import { estaPublicado, golesDe } from '../lib/partidos'
import { LUGARES_LIGUILLA, type FilaTabla } from '../lib/tabla'
import type { Partido, Ronda } from '../types'
import { Escudo } from './Escudo'
import { Pestanas } from './Pestanas'
import { AvisoSorteo } from './TablaGeneral'

/** La ronda vigente (la última generada) se abre primero; las demás, con las pestañas. */
export function CuadroLiguilla({ llaves, elegida, conPartidos }: { llaves: Llave[]; elegida?: Ronda; conPartidos: boolean }) {
  const rondas = RONDAS.filter((r) => llaves.some((l) => l.ronda === r.id))
  const vigente = rondas.at(-1)!
  const ronda = rondas.find((r) => r.id === elegida) ?? vigente
  const campeon = llaves.find((l) => l.ronda === 'final')?.ganador
  return (
    <>
      {campeon && (
        <div className="campeon">
          <Escudo equipo={campeon.equipo} />
          <p>
            <span>Campeón</span>
            <strong>{campeon.equipo.nombre}</strong>
          </p>
        </div>
      )}
      {rondas.length > 1 && (
        <Pestanas
          etiqueta="Rondas"
          opciones={rondas.map((r) => ({ id: r.id, nombre: r.nombre, a: { ver: 'clasificacion', apartado: 'liguilla', espacio: r.id }, actual: r.id === ronda.id }))}
        />
      )}
      <h3 className="subtitulo">
        {ronda.nombre} <span className="etiqueta">Cruces oficiales</span>
      </h3>
      <div className="llaves">
        {llaves
          .filter((l) => l.ronda === ronda.id)
          .map((l) => (
            <TarjetaLlave key={l.numero} llave={l} conPartidos={conPartidos} />
          ))}
      </div>
      <p className="leyenda">
        Ida y vuelta. Si el global queda empatado avanza el mejor de la tabla; en la final se juega tiempo extra y, si sigue el empate, penales.
      </p>
    </>
  )
}

function TarjetaLlave({ llave, conPartidos }: { llave: Llave; conPartidos: boolean }) {
  const goles = (p: Partido | undefined, id: string) => (p && estaPublicado(p) ? golesDe(p, id).aFavor : '–')
  const nota = notaDe(llave)
  return (
    <div className="tarjeta llave">
      <table className="tabla">
        <thead>
          <tr>
            <th scope="col" className="col-lugar">
              <abbr title="Lugar en la tabla">#</abbr>
            </th>
            <th scope="col" className="col-nombre">
              Equipo
            </th>
            <th scope="col">Ida</th>
            <th scope="col">
              <abbr title="Vuelta">Vta</abbr>
            </th>
            <th scope="col">
              <abbr title="Global">Glob</abbr>
            </th>
          </tr>
        </thead>
        <tbody>
          {(llave.registros?.equipos ?? [llave.alto, llave.bajo]).map((s) => (
            <tr key={s.equipo.id} className={llave.ganador ? (llave.ganador.equipo.id === s.equipo.id ? 'avanza' : 'eliminado') : undefined}>
              <td className="col-lugar">{s.lugar ?? '–'}</td>
              <th scope="row" className="col-nombre">
                <span className="con-escudo">
                  <Escudo equipo={s.equipo} chico />
                  <span>
                    {s.equipo.nombre}
                    {llave.ganador?.equipo.id === s.equipo.id && <small>{llave.ronda === 'final' ? 'Campeón' : 'Avanza'}</small>}
                  </span>
                </span>
              </th>
              <td>{goles(llave.ida, s.equipo.id)}</td>
              <td>{goles(llave.vuelta, s.equipo.id)}</td>
              <td className="col-puntos">{llave.global ? (s === llave.alto ? llave.global.alto : llave.global.bajo) : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {nota && <p className="llave-nota">{nota}</p>}
      {conPartidos && !llave.registros && (
        <p className="llave-partidos">
          {[llave.ida, llave.vuelta].map(
            (p) =>
              p && (
                <Enlace key={p.id} a={{ ver: 'partidos', partido: p.id }} data-partido={p.id}>
                  Ver {p.vuelta} <span aria-hidden="true">›</span>
                </Enlace>
              ),
          )}
        </p>
      )}
    </div>
  )
}

export function notaDe(llave: Llave): string {
  if (llave.revision) return `Pase pendiente de revisión por la liga: ${llave.revision}`
  if (llave.desempate === 'posicion') return `Global empatado: avanza ${llave.alto.equipo.nombre} por mejor posición`
  if (llave.desempate === 'penales' && llave.penales) return `Global empatado tras el tiempo extra · Penales ${llave.penales.alto} – ${llave.penales.bajo}`
  if (paseSinConfirmar(llave)) return 'Global empatado: pase pendiente de confirmar por la liga'
  if (!llave.global) return llave.ida && estaPublicado(llave.ida) ? 'Falta la vuelta' : 'Por jugarse'
  return ''
}

/** Antes de la liguilla se muestra cómo quedarían los cuartos con la tabla actual. */
export function ProyeccionLiguilla({ tabla }: { tabla: FilaTabla[] }) {
  const cruces = cruzar(sembrar(tabla, LUGARES_LIGUILLA))
  return (
    <>
      <h3 className="subtitulo">
        Cuartos de final <span className="etiqueta">Proyección</span>
      </h3>
      <p className="leyenda">Todavía no son cruces oficiales. Así quedarían los cuartos si la fase regular terminara hoy.</p>
      <AvisoSorteo tabla={tabla.slice(0, LUGARES_LIGUILLA + 1)} />
      <div className="llaves">
        {cruces.map((cruce) => (
          <ul key={cruce[0].equipo.id} className="tarjeta filas">
            {cruce.map((s) => (
              <li key={s.equipo.id}>
                <span className="lugar">{s.lugar}</span>
                <Escudo equipo={s.equipo} chico />
                <span className="fila-texto">{s.equipo.nombre}</span>
              </li>
            ))}
          </ul>
        ))}
      </div>
    </>
  )
}
