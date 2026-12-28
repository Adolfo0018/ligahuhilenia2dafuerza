import { useState } from 'react'
import { LUGARES_LIGUILLA, type FilaTabla } from '../lib/tabla'
import { Escudo } from './Escudo'
import { Racha } from './Racha'

// "Puntos a favor" y "puntos en contra" son goles: así los nombra la liga.
const COLUMNAS = [
  { clave: 'juegos', corto: 'PJ', nombre: 'Partidos jugados' },
  { clave: 'ganados', corto: 'G', nombre: 'Ganados', extra: true },
  { clave: 'empatados', corto: 'E', nombre: 'Empatados', extra: true },
  { clave: 'perdidos', corto: 'P', nombre: 'Perdidos', extra: true },
  { clave: 'aFavor', corto: 'PF', nombre: 'Puntos (goles) a favor', extra: true },
  { clave: 'enContra', corto: 'PC', nombre: 'Puntos (goles) en contra', extra: true },
  { clave: 'diferencia', corto: 'DG', nombre: 'Diferencia de goles' },
  { clave: 'puntos', corto: 'Pts', nombre: 'Puntos' },
] as const

const PUESTOS_RESUMEN = 5

/** Empates que solo resuelve un sorteo que la liga no ha registrado. Al empezar todos están en cero: eso no se avisa. */
export function sinSortear(tabla: FilaTabla[]): FilaTabla[][] {
  const grupos = new Map<string, FilaTabla[]>()
  for (const f of tabla) if (f.faltaSorteo && f.juegos) grupos.set(f.faltaSorteo.join(), [...(grupos.get(f.faltaSorteo.join()) ?? []), f])
  return [...grupos.values()]
}

export function AvisoSorteo({ tabla }: { tabla: FilaTabla[] }) {
  return sinSortear(tabla).map((g) => (
    <p key={g[0].equipo.id} className="aviso">
      <strong>Orden provisional.</strong> {g.map((f) => f.equipo.nombre).join(', ')}: empatados en todos los criterios. Falta el sorteo de la liga.
    </p>
  ))
}

/** En el celular muestra lo principal; el resto de las columnas se abre con un botón. `resumen` deja solo los primeros. */
export function TablaGeneral({ tabla, resumen = false }: { tabla: FilaTabla[]; resumen?: boolean }) {
  const [completa, setCompleta] = useState(false)
  const conAviso = new Set(sinSortear(tabla).flat())
  return (
    <>
      <div className="tarjeta">
        <table className={`tabla${completa ? ' tabla-completa' : ''}${resumen ? ' tabla-resumen' : ''}`}>
          <caption className="sr-only">{resumen ? 'Primeros lugares de la clasificación' : 'Clasificación de la fase regular'}</caption>
          <thead>
            <tr>
              <th scope="col" className="col-lugar">
                <abbr title="Lugar">#</abbr>
              </th>
              <th scope="col" className="col-nombre">
                Equipo
              </th>
              {COLUMNAS.map((c) => (
                <th key={c.clave} scope="col" className={'extra' in c ? 'col-extra' : c.clave === 'puntos' ? 'col-puntos' : undefined}>
                  <abbr title={c.nombre}>{c.corto}</abbr>
                </th>
              ))}
              <th scope="col" className="col-extra col-racha">
                Últimos 5
              </th>
            </tr>
          </thead>
          <tbody>
            {(resumen ? tabla.slice(0, PUESTOS_RESUMEN) : tabla).map((f, i) => (
              <tr key={f.equipo.id} className={i < LUGARES_LIGUILLA ? (i === LUGARES_LIGUILLA - 1 ? 'zona-liguilla corte-liguilla' : 'zona-liguilla') : undefined}>
                <td className="col-lugar">{i + 1}</td>
                <th scope="row" className="col-nombre">
                  <span className="con-escudo">
                    <Escudo equipo={f.equipo} chico />
                    <span>
                      {f.equipo.nombre}
                      {conAviso.has(f) && <small>Por sorteo</small>}
                    </span>
                  </span>
                </th>
                {COLUMNAS.map((c) => (
                  <td key={c.clave} className={'extra' in c ? 'col-extra' : c.clave === 'puntos' ? 'col-puntos' : undefined}>
                    {c.clave === 'diferencia' && f.diferencia > 0 ? `+${f.diferencia}` : f[c.clave]}
                  </td>
                ))}
                <td className="col-extra col-racha">
                  <Racha resultados={f.racha} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!resumen && <TodasLasColumnas completa={completa} onCambiar={setCompleta} />}
      </div>
      {!resumen && (
        <div className="leyenda">
          <p>
            <span className="muestra-liguilla" aria-hidden="true" /> Los primeros {LUGARES_LIGUILLA} van a la liguilla. Solo cuentan los resultados finales publicados.
          </p>
          <p>
            PJ partidos jugados · DG diferencia de goles · Pts puntos · G ganados · E empatados · P perdidos · PF y PC puntos (goles) a favor y en contra · Últimos 5: el más reciente a la
            derecha.
          </p>
          <p>Empate en puntos: diferencia de goles, goles a favor, resultado entre ellos, goles como visitante, juego limpio y sorteo.</p>
        </div>
      )}
    </>
  )
}

/** Solo se ve en pantallas angostas; en las demás caben todas. */
export function TodasLasColumnas({ completa, onCambiar }: { completa: boolean; onCambiar: (completa: boolean) => void }) {
  return (
    <button type="button" className="boton-tarjeta solo-angosto" aria-pressed={completa} onClick={() => onCambiar(!completa)}>
      {completa ? 'Ver solo lo principal' : 'Ver todas las columnas'}
    </button>
  )
}
