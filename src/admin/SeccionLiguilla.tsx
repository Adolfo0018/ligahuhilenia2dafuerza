import { useMemo, useState } from 'react'
import { useTorneo } from '../lib/contexto'
import { armarLlaves, generarRonda, paseSinConfirmar, registrarSorteo, RONDAS, siguientePaso, textoLugar, type Llave, type Sembrado } from '../lib/liguilla'
import { estaPublicado } from '../lib/partidos'
import { modificarTorneo } from '../lib/repositorio'
import { calcularTabla } from '../lib/tabla'
import type { Equipo, Ronda, Torneo } from '../types'
import { useAdmin } from './contexto'
import { Confirmar, cuantos, Etiqueta, HojaForm } from './piezas'
import { TarjetaPartidoAdmin } from './SeccionPartidos'
import { ErrorValidacion } from './useGuardado'
import { nuevoId } from './utilidades'

const nombreRonda = (r: Ronda) => RONDAS.find((x) => x.id === r)!.nombre
const CORTOS: Record<Ronda, string> = { cuartos: 'Cuartos', semifinal: 'Semifinales', final: 'Final' }

const deRonda = (t: Torneo, ronda: Ronda) => t.partidos.filter((p) => p.fase === 'liguilla' && p.ronda === ronda)
const conDatos = (t: Torneo, ronda: Ronda) => deRonda(t, ronda).some((p) => estaPublicado(p) || p.eventos.length > 0)

type HojaAbierta = 'generar' | 'sorteo' | 'borrar' | 'terminar' | { desde: number; equipos: Equipo[] }

/**
 * Cuadro de la liguilla: generar cada ronda, capturar sus partidos y cerrar el torneo con el campeón (RF-020, RN-004, RN-005, RN-015).
 * Se entra desde Partidos y desde Torneo; es el mismo componente.
 */
export function Liguilla() {
  const { torneo } = useTorneo()
  const { avisar, capturas } = useAdmin()
  const tabla = useMemo(() => calcularTabla(torneo), [torneo])
  const llaves = useMemo(() => armarLlaves(torneo), [torneo])
  const paso = siguientePaso(torneo, tabla, llaves)
  const generadas = RONDAS.filter((r) => llaves.some((l) => l.ronda === r.id)).map((r) => r.id)
  const ultima = generadas.at(-1)
  const terminado = torneo.estado === 'terminado'
  // La ronda por generar también se puede abrir: muestra la vista previa de los cruces.
  const proxima = paso.tipo === 'generar' ? paso.ronda : !ultima ? 'cuartos' : undefined
  const [elegida, setElegida] = useState<Ronda | null>(null)
  const ronda = elegida && (generadas.includes(elegida) || elegida === proxima) ? elegida : (proxima ?? ultima ?? 'cuartos')
  const [hoja, setHoja] = useState<HojaAbierta | null>(null)
  const cerrar = () => setHoja(null)
  const suyas = llaves.filter((l) => l.ronda === ronda)
  const generar = paso.tipo === 'generar' && paso.ronda === ronda ? paso : null

  return (
    <>
      <div className="adm-contadores adm-rondas" role="group" aria-label="Ronda">
        {RONDAS.map((r) => (
          <button key={r.id} type="button" aria-pressed={r.id === ronda} disabled={!generadas.includes(r.id) && r.id !== proxima} onClick={() => setElegida(r.id)}>
            {CORTOS[r.id]}
          </button>
        ))}
      </div>
      <div className="adm-lista">
        {terminado && <p className="adm-alerta">Torneo histórico. Resultados de consulta: para generar o borrar rondas, vuelve a ponerlo en curso en “Torneo y liguilla”.</p>}
        {paso.tipo === 'campeon' && (
          <section className="adm-tarjeta adm-campeon">
            <span>Campeón</span>
            <strong>{paso.campeon.equipo.nombre}</strong>
            {!terminado && (
              <button type="button" className="adm-dorado" onClick={() => setHoja('terminar')}>
                Terminar torneo
              </button>
            )}
          </section>
        )}
        {paso.tipo === 'imposible' && <p className="adm-alerta">{paso.motivo}</p>}
        {paso.tipo === 'sortear' &&
          paso.grupos.map((g) => (
            <section key={g.equipos.map((e) => e.id).join()} className="adm-tarjeta">
              <h3 className="adm-subtitulo">Falta el sorteo de la liga</h3>
              <p>{g.equipos.map((e) => e.nombre).join(', ')}</p>
              <p className="adm-nota">
                Estos {g.equipos.length} equipos siguen empatados después de todos los criterios y su orden cambia la liguilla. Registra el orden
                que salió en el sorteo de la liga; la app no lo decide.
              </p>
              {!terminado && (
                <button type="button" className="adm-dorado" onClick={() => setHoja(g)}>
                  Registrar sorteo
                </button>
              )}
            </section>
          ))}

        {generar && (
          <section className="adm-tarjeta">
            <div className="adm-fila">
              <h3 className="adm-subtitulo">{nombreRonda(ronda)}</h3>
              <Etiqueta tono="ambar">Vista previa</Etiqueta>
            </div>
            <div>
              {generar.cruces.map(([alto, bajo]) => (
                <Cruce key={alto.equipo.id} alto={alto} bajo={bajo} />
              ))}
            </div>
            <p className="adm-nota">
              {ronda === 'cuartos' ? 'Los ocho mejores de la tabla se enfrentan a ida y vuelta.' : 'Los ganadores se reacomodan por su lugar en la tabla: el mejor contra el peor.'}{' '}
              El equipo mejor ubicado recibe la vuelta.{' '}
              {ronda === 'final' ? 'Si empatan en el global, hay tiempo extra y penales.' : 'Si empatan en el global, avanza el mejor ubicado.'}
            </p>
            {generar.pendientes > 0 && <p className="adm-alerta">{faltanResultados(generar.pendientes)}; la tabla todavía puede cambiar.</p>}
            {!terminado && (
              <button type="button" className="adm-dorado" onClick={() => setHoja('generar')}>
                Generar {nombreRonda(ronda).toLowerCase()}
              </button>
            )}
            {!terminado && ronda === 'cuartos' && torneo.equipos.some((e) => e.sorteo) && (
              <button type="button" className="adm-plano" onClick={() => setHoja('sorteo')}>
                Rehacer sorteo
              </button>
            )}
          </section>
        )}

        {suyas.map((l) => (
          <LlaveAdmin key={l.numero} llave={l} />
        ))}
        {paso.tipo === 'esperar' && ronda === ultima && (
          <p className="adm-nota">
            {paso.faltan === 1 ? 'Falta definir 1 llave' : `Faltan definir ${paso.faltan} llaves`}. Cuando se publiquen la ida y la vuelta, aquí aparecerá la siguiente
            ronda.
          </p>
        )}
        {ultima && ronda === ultima && !terminado && (
          <>
            <button type="button" className="adm-peligro" onClick={() => setHoja('borrar')} disabled={conDatos(torneo, ultima)}>
              Borrar esta ronda
            </button>
            {conDatos(torneo, ultima) && <p className="adm-nota">Solo se puede borrar la última ronda si ninguno de sus partidos tiene resultado, goles ni tarjetas.</p>}
          </>
        )}
      </div>

      {hoja === 'generar' && generar && (
        <Confirmar
          titulo={`¿Generar ${nombreRonda(ronda).toLowerCase()}?`}
          confirmar={`Generar ${nombreRonda(ronda).toLowerCase()}`}
          onConfirmar={async () => {
            await modificarTorneo(torneo.id, (t) => {
              const cambio = generarRonda(t, generar, () => nuevoId('pa'))
              if (!cambio) throw new ErrorValidacion('La liguilla cambió: esa ronda ya se generó o los cruces ya no son los mismos. Revisa lo que aparece ahora.')
              return cambio
            })
            setElegida(ronda)
            avisar(`${nombreRonda(ronda)}: partidos generados`)
          }}
          onCerrar={cerrar}
        >
          <p>Se crearán {generar.cruces.length * 2} partidos de ida y vuelta. La fecha y la cancha se ponen después en cada uno.</p>
          {ronda === 'cuartos' && <p>El torneo pasa a liguilla.</p>}
          {generar.pendientes > 0 && (
            <p className="adm-alerta">
              {faltanResultados(generar.pendientes)}. Si se publican después, la tabla puede cambiar y los cruces no se ajustan solos.
            </p>
          )}
        </Confirmar>
      )}
      {hoja === 'sorteo' && (
        <Confirmar
          titulo="¿Rehacer el sorteo?"
          confirmar="Quitar el orden registrado"
          destructiva
          onConfirmar={async () => {
            await modificarTorneo(torneo.id, (t) => {
              if (t.partidos.some((p) => p.fase === 'liguilla')) throw new ErrorValidacion('Los cuartos ya se generaron; el sorteo ya no se puede cambiar.')
              return { equipos: t.equipos.map(({ sorteo: _sorteo, ...e }) => e) }
            })
            avisar('Sorteo quitado')
          }}
          onCerrar={cerrar}
        >
          <p>Tendrás que registrar el orden otra vez antes de generar los cuartos.</p>
        </Confirmar>
      )}
      {hoja === 'borrar' && ultima && (
        <Confirmar
          titulo={`¿Borrar ${nombreRonda(ultima).toLowerCase()}?`}
          confirmar="Borrar ronda"
          destructiva
          bloqueo={conDatos(torneo, ultima) && 'Un partido de esta ronda ya tiene resultado; no se puede borrar.'}
          onConfirmar={async () => {
            await modificarTorneo(torneo.id, (t) => {
              if (conDatos(t, ultima)) throw new ErrorValidacion('Un partido de esta ronda ya tiene resultado; no se puede borrar.')
              const siguientes = RONDAS.slice(RONDAS.findIndex((r) => r.id === ultima) + 1)
              if (siguientes.some((r) => deRonda(t, r.id).length)) throw new ErrorValidacion('Ya se generó la ronda siguiente; borra esa primero.')
              return {
                partidos: t.partidos.filter((p) => !(p.fase === 'liguilla' && p.ronda === ultima)),
                // Sin cuartos, el torneo vuelve a la fase regular.
                ...(ultima === 'cuartos' && t.estado === 'liguilla' && { estado: 'regular' as const }),
              }
            })
            setElegida(null)
            avisar(`${nombreRonda(ultima)}: partidos borrados`)
          }}
          onCerrar={cerrar}
        >
          <p>Se borran sus {cuantos(deRonda(torneo, ultima).length, 'partido')}, con sus fechas y canchas. Ninguno tiene resultado.</p>
          {ultima === 'cuartos' && <p>El torneo vuelve a la fase regular.</p>}
          {(capturas.datos ?? []).some((c) => deRonda(torneo, ultima).some((p) => p.id === c.partidoId)) && (
            <p className="adm-alerta">Hay capturas de delegados de esta ronda que ya no se podrán publicar.</p>
          )}
        </Confirmar>
      )}
      {hoja === 'terminar' && (
        <Confirmar
          titulo="¿Terminar el torneo?"
          confirmar="Terminar torneo"
          onConfirmar={async () => {
            await modificarTorneo(torneo.id, (t) => {
              if (siguientePaso(t, calcularTabla(t), armarLlaves(t)).tipo !== 'campeon') throw new ErrorValidacion('La final cambió y ya no hay un campeón definido. Revísala antes de terminar.')
              return { estado: 'terminado' }
            })
            avisar('Torneo terminado')
          }}
          onCerrar={cerrar}
        >
          <p>Las suspensiones pendientes se eliminan y el torneo queda como histórico.</p>
        </Confirmar>
      )}
      {hoja && typeof hoja === 'object' && <FormSorteo {...hoja} onCerrar={cerrar} />}
    </>
  )
}

const faltanResultados = (n: number) => (n === 1 ? 'Falta 1 partido de la fase regular sin resultado' : `Faltan ${n} partidos de la fase regular sin resultado`)

function Cruce({ alto, bajo, marcador }: { alto: Sembrado; bajo: Sembrado; marcador?: string }) {
  const lugar = (s: Sembrado) => (
    <span title={s.lugar ? undefined : 'Lugar sin confirmar'} aria-label={textoLugar(s)}>
      {s.lugar ? `${s.lugar}º` : '?'}
    </span>
  )
  return (
    <div className="adm-cruce">
      {lugar(alto)}
      <strong>{alto.equipo.nombre}</strong>
      {marcador ? <output aria-label={`Global ${marcador}`}>{marcador}</output> : <small>vs.</small>}
      <strong>{bajo.equipo.nombre}</strong>
      {lugar(bajo)}
    </div>
  )
}

/** Equipos empatados tras agotar los criterios de la tabla: el administrador registra el orden del sorteo de la liga (RN-002). */
function FormSorteo({ desde, equipos, onCerrar }: { desde: number; equipos: Equipo[]; onCerrar: () => void }) {
  const { torneo } = useTorneo()
  const { avisar } = useAdmin()
  const [orden, setOrden] = useState<string[]>(() => equipos.map(() => ''))
  return (
    <HojaForm
      titulo="Registrar sorteo"
      guardar="Registrar el sorteo"
      onEnviar={async () => {
        if (new Set(orden.filter(Boolean)).size !== equipos.length) throw new ErrorValidacion('Elige un equipo distinto para cada lugar.')
        await modificarTorneo(torneo.id, (t) => {
          const cambio = registrarSorteo(t, orden)
          if (!cambio) throw new ErrorValidacion('La tabla cambió y esos equipos ya no están empatados así. Revisa lo que aparece ahora.')
          return cambio
        })
        avisar('Sorteo registrado')
      }}
      onCerrar={onCerrar}
    >
      <p>Escribe el orden que salió en el sorteo real de la liga.</p>
      {orden.map((id, i) => (
        <label key={i} className="hoja-campo">
          <span>Lugar {desde + i}</span>
          <select value={id} onChange={(e) => setOrden(orden.map((o, k) => (k === i ? e.target.value : o)))}>
            <option value="">Elige equipo</option>
            {equipos.map((eq) => (
              <option key={eq.id} value={eq.id} disabled={eq.id !== id && orden.includes(eq.id)}>
                {eq.nombre}
              </option>
            ))}
          </select>
        </label>
      ))}
    </HojaForm>
  )
}

function LlaveAdmin({ llave: l }: { llave: Llave }) {
  const como = l.desempate === 'posicion' ? ' por posición en la tabla' : l.desempate === 'penales' && l.penales ? ` en penales ${l.penales.alto}–${l.penales.bajo}` : ''
  return (
    <section className="adm-lista" aria-label={`Llave ${l.numero}`}>
      <div className="adm-tarjeta">
        <div className="adm-meta">
          <span>Llave {l.numero}</span>
          <span>{l.global ? 'Global' : 'Por jugarse'}</span>
        </div>
        {l.registros ? (
          <strong>{l.registros.equipos.map((s) => `${s.equipo.nombre} (${textoLugar(s)})`).join(' vs ')}</strong>
        ) : (
          <Cruce alto={l.alto} bajo={l.bajo} marcador={l.global && `${l.global.alto} – ${l.global.bajo}`} />
        )}
        {l.revision ? (
          <p className="adm-problema">Pase pendiente de revisión: {l.revision}</p>
        ) : l.ganador ? (
          <p className="adm-avanza">
            {l.ronda === 'final' ? 'Campeón' : 'Avanza'} · {l.ganador.equipo.nombre}
            {como}
          </p>
        ) : paseSinConfirmar(l) ? (
          <p className="adm-alerta">Pase pendiente: no se puede comprobar quién quedó mejor en la tabla.</p>
        ) : (
          l.global && <p className="adm-alerta">Global empatado: falta capturar los penales en la vuelta.</p>
        )}
      </div>
      {(l.registros?.partidos ?? [l.ida, l.vuelta]).map((p) => p && <TarjetaPartidoAdmin key={p.id} partido={p} />)}
    </section>
  )
}
