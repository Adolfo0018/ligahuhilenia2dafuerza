import { useState } from 'react'
import { useTorneo } from '../lib/contexto'
import { faltanDe, rojasSinSuspension, type RojaPendiente } from '../lib/estadisticas'
import { etiquetaJugador, etiquetaPartido, fechaCorta, fechaSinHora, huella, porNumero } from '../lib/formato'
import { estaPublicado, juegaEn, porFecha } from '../lib/partidos'
import { hoyLocal } from '../lib/publicidad'
import { modificarTorneo } from '../lib/repositorio'
import type { Partido, Sancion, Suspension, Torneo } from '../types'
import { useAdmin } from './contexto'
import { Confirmar, Etiqueta, FilaEquipo, HojaForm, HojaMenu, LineaTorneo, OpcionesEquipo } from './piezas'
import { agregarSancion, sancionesIguales } from './SeccionPendientes'
import { ErrorValidacion } from './useGuardado'

/** Una suspensión se identifica por el partido donde se originó y el jugador. */
const misma = (a: Pick<Suspension, 'partidoId' | 'jugadorId'>, b: Pick<Suspension, 'partidoId' | 'jugadorId'>) =>
  a.partidoId === b.partidoId && a.jugadorId === b.jugadorId

/** Guarda la resolución sobre lo más reciente. `vista` es la que había al abrir el formulario, si había. */
function resolver(t: Torneo, nueva: Suspension, vista?: Suspension): Pick<Torneo, 'suspensiones'> {
  const p = t.partidos.find((x) => x.id === nueva.partidoId)
  if (!p || !estaPublicado(p)) throw new ErrorValidacion('El partido de origen ya no tiene resultado publicado.')
  if (!t.jugadores.some((j) => j.id === nueva.jugadorId)) throw new ErrorValidacion('Ese jugador ya no está en el plantel.')
  const actual = t.suspensiones.find((s) => misma(s, nueva))
  if (actual && huella(actual) !== huella(nueva) && (!vista || huella(actual) !== huella(vista)))
    throw new ErrorValidacion('Otra sesión ya registró una resolución para este jugador y partido. Cierra y revísala.')
  return { suspensiones: [...t.suspensiones.filter((s) => !misma(s, nueva)), nueva] }
}

type Vista = 'rojas' | 'activas' | 'sanciones'

export function SeccionDisciplina() {
  const { torneo, jugador } = useTorneo()
  const terminado = torneo.estado === 'terminado'
  const [elegida, setVista] = useState<Vista>('rojas')
  const [hoja, setHoja] = useState<'registrar' | 'suspension' | 'sancion' | null>(null)
  /** Aquí y no en la tarjeta: si otra sesión resuelve la roja, la tarjeta se va pero lo escrito se queda. */
  const [resolviendo, setResolviendo] = useState<{ roja: RojaPendiente; que: 'asignar' | 'sin' } | null>(null)
  const vista = terminado ? 'sanciones' : elegida
  const rojas = terminado ? [] : rojasSinSuspension(torneo)
  const filas = torneo.suspensiones
    .map((s) => ({ s, j: jugador(s.jugadorId), p: torneo.partidos.find((p) => p.id === s.partidoId), faltan: faltanDe(torneo, s) }))
    .filter((f): f is FilaSuspension => !!f.j && !!f.p)
    .sort((a, b) => b.faltan - a.faltan || a.j.nombre.localeCompare(b.j.nombre))
  const activas = filas.filter((f) => f.faltan > 0)
  const cumplidas = filas.filter((f) => f.s.partidos > 0 && f.faltan === 0)
  const sinSuspension = filas.filter((f) => f.s.partidos === 0)
  const cerrar = () => setHoja(null)

  return (
    <>
      <LineaTorneo />
      <div className="adm-fila">
        <h2 className="adm-titulo">Disciplina</h2>
        <button type="button" className="adm-suave" onClick={() => setHoja(terminado ? 'sancion' : 'registrar')}>
          + Registrar
        </button>
      </div>
      {terminado ? (
        <p className="adm-alerta adm-bloque">El torneo terminó; las suspensiones pendientes se eliminaron.</p>
      ) : (
        <div className="adm-contadores" role="group" aria-label="Vista de disciplina">
          {(
            [
              ['rojas', 'Rojas', rojas.length],
              ['activas', 'Activas', activas.length],
              ['sanciones', 'Sanciones', torneo.sanciones.length],
            ] as const
          ).map(([id, nombre, n]) => (
            <button key={id} type="button" aria-pressed={vista === id} onClick={() => setVista(id)}>
              <strong>{n}</strong> {nombre}
            </button>
          ))}
        </div>
      )}

      {vista === 'rojas' && (
        <div className="adm-lista">
          <h3 className="adm-subtitulo">Rojas por resolver</h3>
          <p className="adm-nota">Revisa la expulsión y decide si corresponde una suspensión.</p>
          {rojas.map((r) => (
            <TarjetaRoja key={`${r.partido.id}_${r.jugador.id}`} roja={r} onResolver={(que) => setResolviendo({ roja: r, que })} />
          ))}
          {!rojas.length && <p className="adm-vacio">No hay rojas pendientes. Cuando se publique un partido con una roja, aparecerá aquí.</p>}
        </div>
      )}
      {vista === 'activas' && (
        <div className="adm-lista">
          <h3 className="adm-subtitulo">Suspensiones activas</h3>
          <p className="adm-nota">Solo cuentan los partidos publicados del equipo posteriores al encuentro de origen. Si un delegado captura a un jugador suspendido, la app solo avisa.</p>
          {activas.map((f) => (
            <TarjetaSuspension key={`${f.s.partidoId}_${f.s.jugadorId}`} fila={f} />
          ))}
          {!activas.length && <p className="adm-vacio">Nadie está suspendido.</p>}
          {cumplidas.length > 0 && (
            <details>
              <summary>Suspensiones cumplidas ({cumplidas.length})</summary>
              <div className="adm-lista">
                {cumplidas.map((f) => (
                  <TarjetaSuspension key={`${f.s.partidoId}_${f.s.jugadorId}`} fila={f} />
                ))}
              </div>
            </details>
          )}
          {sinSuspension.length > 0 && (
            <details>
              <summary>Resueltas sin suspensión ({sinSuspension.length})</summary>
              <div className="adm-lista">
                {sinSuspension.map((f) => (
                  <TarjetaSuspension key={`${f.s.partidoId}_${f.s.jugadorId}`} fila={f} />
                ))}
              </div>
            </details>
          )}
        </div>
      )}
      {vista === 'sanciones' && <Sanciones />}

      {hoja === 'registrar' && (
        <HojaMenu
          titulo="Registrar"
          opciones={[
            { texto: 'Suspensión de jugador', alTocar: () => setHoja('suspension') },
            { texto: 'Sanción a equipo', alTocar: () => setHoja('sancion') },
          ]}
          onCerrar={cerrar}
        />
      )}
      {resolviendo?.que === 'asignar' && <FormSuspension roja={resolviendo.roja} onCerrar={() => setResolviendo(null)} />}
      {resolviendo?.que === 'sin' && <SinSuspension roja={resolviendo.roja} onCerrar={() => setResolviendo(null)} />}
      {hoja === 'suspension' && <FormSuspension onGuardada={() => setVista('activas')} onCerrar={cerrar} />}
      {hoja === 'sancion' && <FormSancion onGuardada={() => setVista('sanciones')} onCerrar={cerrar} />}
    </>
  )
}

interface FilaSuspension {
  s: Suspension
  j: RojaPendiente['jugador']
  p: Partido
  faltan: number
}

function useDescripcion() {
  const { equipo } = useTorneo()
  return (p: Partido, equipoId: string) => {
    const rival = equipo(p.localId === equipoId ? p.visitanteId : p.localId)
    return `${etiquetaPartido(p)} vs ${rival?.nombre ?? 'otro equipo'}${p.fecha ? ` · ${fechaCorta(p.fecha)}` : ' · Sin fecha'}`
  }
}

const motivoDe = (r: RojaPendiente) => (r.dobleAmarilla ? 'Doble amarilla' : 'Roja directa')

function TarjetaRoja({ roja: r, onResolver }: { roja: RojaPendiente; onResolver: (que: 'asignar' | 'sin') => void }) {
  const { equipo } = useTorneo()
  const describir = useDescripcion()
  const motivo = motivoDe(r)
  return (
    <article className="adm-tarjeta">
      <div className="adm-meta">
        <span>{describir(r.partido, r.jugador.equipoId)}</span>
        <Etiqueta tono="roja">{motivo}</Etiqueta>
      </div>
      <FilaEquipo id={r.jugador.equipoId} nombre={r.jugador.nombre} detalle={equipo(r.jugador.equipoId)?.nombre} />
      <div className="adm-acciones">
        <button type="button" className="adm-dorado adm-mayor" onClick={() => onResolver('asignar')}>
          Asignar suspensión
        </button>
        <button type="button" className="adm-suave" onClick={() => onResolver('sin')}>
          Sin suspensión
        </button>
      </div>
    </article>
  )
}

function SinSuspension({ roja: r, onCerrar }: { roja: RojaPendiente; onCerrar: () => void }) {
  const { torneo } = useTorneo()
  const { avisar } = useAdmin()
  return (
    <Confirmar
      titulo="¿Resolver sin suspensión?"
      confirmar="Resolver sin suspensión"
      onConfirmar={async () => {
        const nueva = { partidoId: r.partido.id, jugadorId: r.jugador.id, partidos: 0, motivo: `${motivoDe(r)} (sin suspensión)` }
        await modificarTorneo(torneo.id, (t) => resolver(t, nueva))
        avisar('Roja resuelta sin suspensión')
      }}
      onCerrar={onCerrar}
    >
      <p>
        <strong>{r.jugador.nombre}</strong>
      </p>
      <p>Se conserva la tarjeta roja y se cierra el pendiente sin asignar partidos.</p>
    </Confirmar>
  )
}

function TarjetaSuspension({ fila: { s, j, p, faltan } }: { fila: FilaSuspension }) {
  const { torneo, equipo } = useTorneo()
  const { avisar } = useAdmin()
  const describir = useDescripcion()
  const [quitando, setQuitando] = useState(false)
  // Lo que pasaría al quitarla: si el partido tiene su roja, vuelve a pendientes.
  const vuelve = rojasSinSuspension({ ...torneo, suspensiones: torneo.suspensiones.filter((x) => !misma(x, s)) }).some((r) => r.partido.id === s.partidoId && r.jugador.id === s.jugadorId)
  return (
    <article className="adm-tarjeta">
      <div className="adm-meta">
        <span>{describir(p, j.equipoId)}</span>
        {s.partidos === 0 ? <Etiqueta>Sin suspensión</Etiqueta> : faltan ? <Etiqueta tono="roja">{faltan === 1 ? 'Falta 1' : `Faltan ${faltan}`}</Etiqueta> : <Etiqueta tono="publicado">Cumplida</Etiqueta>}
      </div>
      <FilaEquipo id={j.equipoId} nombre={j.nombre} detalle={`${equipo(j.equipoId)?.nombre ?? ''} · ${s.motivo}`} />
      {s.partidos > 0 && (
        <div>
          <p className="adm-nota">
            {s.partidos - faltan} de {s.partidos} cumplidos
          </p>
          <progress aria-label="Partidos cumplidos" value={s.partidos - faltan} max={s.partidos} />
        </div>
      )}
      {faltan > 0 && !p.fecha && <p className="adm-alerta">El partido de origen no tiene fecha: no se descuenta ninguno hasta que se la pongas.</p>}
      <button type="button" className="adm-plano adm-peligro" onClick={() => setQuitando(true)}>
        {s.partidos ? 'Quitar suspensión' : 'Quitar resolución'}
      </button>
      {quitando && (
        <Confirmar
          titulo={s.partidos ? '¿Quitar suspensión?' : '¿Quitar resolución?'}
          confirmar={s.partidos ? 'Quitar suspensión' : 'Quitar resolución'}
          destructiva
          onConfirmar={async () => {
            await modificarTorneo(torneo.id, (t) => {
              const actual = t.suspensiones.find((x) => misma(x, s))
              if (actual && huella(actual) !== huella(s)) throw new ErrorValidacion('Otra sesión cambió esta suspensión. Cierra y revísala.')
              return { suspensiones: t.suspensiones.filter((x) => !misma(x, s)) }
            })
            avisar(s.partidos ? 'Suspensión quitada' : 'Resolución quitada')
          }}
          onCerrar={() => setQuitando(false)}
        >
          <p>
            <strong>{j.nombre}</strong>
          </p>
          {faltan > 0 && <p>Deja de aparecer como suspendido.</p>}
          <p>{vuelve ? 'La tarjeta roja volverá a pendientes.' : 'Se eliminará este registro de suspensión.'}</p>
        </Confirmar>
      )}
    </article>
  )
}

/** Suspensión por una roja pendiente o, sin ella, registrada a mano. */
function FormSuspension({ roja, onGuardada, onCerrar }: { roja?: RojaPendiente; onGuardada?: () => void; onCerrar: () => void }) {
  const { torneo } = useTorneo()
  const { avisar } = useAdmin()
  const describir = useDescripcion()
  const [equipoId, setEquipoId] = useState(roja?.jugador.equipoId ?? '')
  const [jugadorId, setJugadorId] = useState(roja?.jugador.id ?? '')
  const [partidoId, setPartidoId] = useState(roja?.partido.id ?? '')
  const [partidos, setPartidos] = useState('1')
  const [motivo, setMotivo] = useState(roja ? motivoDe(roja) : '')
  const plantel = torneo.jugadores.filter((j) => j.equipoId === equipoId).sort(porNumero)
  const jugadosDe = (id: string) => torneo.partidos.filter((p) => estaPublicado(p) && juegaEn(p, id)).sort(porFecha).reverse()
  const jugados = jugadosDe(equipoId)
  const n = Number(partidos)
  const valido = Number.isInteger(n) && n >= 1 && n <= 30
  const nueva: Suspension = { partidoId, jugadorId, partidos: n, motivo: motivo.trim() }
  const origen = torneo.partidos.find((p) => p.id === partidoId)
  const anterior = torneo.suspensiones.find((s) => misma(s, nueva))
  const faltan = valido && jugadorId && partidoId ? faltanDe(torneo, nueva) : null
  const mover = (d: number) => setPartidos(String(Math.min(30, Math.max(1, (Number.isInteger(n) ? n : 1) + d))))

  return (
    <HojaForm
      titulo="Asignar suspensión"
      guardar="Guardar suspensión"
      sucio={partidos !== '1'}
      onEnviar={async () => {
        if (!jugadorId) throw new ErrorValidacion('Elige al jugador.')
        if (!partidoId) throw new ErrorValidacion('Elige el partido en que se originó.')
        if (!valido) throw new ErrorValidacion('Los partidos de suspensión deben ser un número de 1 a 30.')
        if (!motivo.trim()) throw new ErrorValidacion('Escribe el motivo.')
        await modificarTorneo(torneo.id, (t) => resolver(t, nueva, anterior))
        onGuardada?.()
        avisar('Suspensión asignada')
      }}
      onCerrar={onCerrar}
    >
      {roja ? (
        <FilaEquipo id={equipoId} nombre={roja.jugador.nombre} detalle={`${motivoDe(roja)} · ${describir(roja.partido, equipoId)}`} />
      ) : (
        <>
          <label className="hoja-campo">
            <span>Equipo</span>
            <select
              value={equipoId}
              onChange={(e) => {
                setEquipoId(e.target.value)
                setJugadorId('')
                setPartidoId(jugadosDe(e.target.value)[0]?.id ?? '')
              }}
            >
              <option value="">Elige equipo</option>
              <OpcionesEquipo />
            </select>
          </label>
          <label className="hoja-campo">
            <span>Jugador</span>
            <select value={jugadorId} onChange={(e) => setJugadorId(e.target.value)} disabled={!equipoId}>
              <option value="">{equipoId && !plantel.length ? 'Este equipo no tiene jugadores' : 'Elige jugador'}</option>
              {plantel.map((j) => (
                <option key={j.id} value={j.id}>
                  {etiquetaJugador(j)}
                </option>
              ))}
            </select>
          </label>
          <label className="hoja-campo">
            <span>Partido en que se originó</span>
            <select value={partidoId} onChange={(e) => setPartidoId(e.target.value)} disabled={!equipoId}>
              <option value="">{equipoId && !jugados.length ? 'Sin partidos publicados' : 'Elige partido'}</option>
              {jugados.map((p) => (
                <option key={p.id} value={p.id}>
                  {describir(p, equipoId)}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <div className="hoja-campo">
        <span id="cuantos-partidos">Partidos de suspensión</span>
        <div className="adm-paso">
          <button type="button" aria-label="Un partido menos" onClick={() => mover(-1)} disabled={n <= 1}>
            −
          </button>
          <input type="number" inputMode="numeric" min={1} max={30} aria-labelledby="cuantos-partidos" value={partidos} onChange={(e) => setPartidos(e.target.value)} />
          <button type="button" aria-label="Un partido más" onClick={() => mover(1)} disabled={n >= 30}>
            +
          </button>
        </div>
      </div>
      <label className="hoja-campo">
        <span>Motivo</span>
        <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={80} placeholder="Ej. Agresión al árbitro" />
      </label>
      {anterior && <p className="adm-alerta">Se reemplazará el registro anterior de este jugador y partido.</p>}
      {origen && !origen.fecha && <p className="adm-alerta">El partido de origen no tiene fecha: no se descuenta ninguno hasta que se la pongas.</p>}
      {faltan !== null && (
        <p className="adm-nota" role="status">
          {faltan ? `${faltan === 1 ? 'Queda 1 partido' : `Quedan ${faltan} partidos`} por cumplir.` : 'Ya cumplida con los partidos publicados.'}
        </p>
      )}
    </HojaForm>
  )
}

function Sanciones() {
  const { torneo } = useTorneo()
  const { avisar } = useAdmin()
  const [quitando, setQuitando] = useState<Sancion | null>(null)
  return (
    <div className="adm-lista">
      <h3 className="adm-subtitulo">Sanciones de equipo</h3>
      <p className="adm-nota">Son informativas: no cambian la tabla ni bloquean al delegado. Se ven en Estadísticas si ese apartado está visible en “Sitio”.</p>
      {torneo.sanciones.map((s, i) => (
        <article key={i} className="adm-tarjeta">
          <FilaEquipo id={s.equipoId} detalle={`${s.descripcion} · ${fechaSinHora(s.fecha)}`} />
          <button type="button" className="adm-plano adm-peligro" onClick={() => setQuitando(s)}>
            Quitar sanción
          </button>
        </article>
      ))}
      {!torneo.sanciones.length && <p className="adm-vacio">No hay sanciones registradas.</p>}
      {quitando && (
        <Confirmar
          titulo="¿Quitar la sanción?"
          confirmar="Quitar sanción"
          destructiva
          onConfirmar={async () => {
            const habia = sancionesIguales(torneo, quitando)
            await modificarTorneo(torneo.id, (t) => {
              // Si hay dos iguales se quita solo una; si ya se quitó en un intento anterior, no se quita otra.
              if (sancionesIguales(t, quitando) < habia) return {}
              const i = t.sanciones.findIndex((s) => huella(s) === huella(quitando))
              return { sanciones: t.sanciones.filter((_, k) => k !== i) }
            })
            avisar('Sanción quitada')
          }}
          onCerrar={() => setQuitando(null)}
        >
          <FilaEquipo id={quitando.equipoId} detalle={quitando.descripcion} />
          <p>Deja de verse en el sitio.</p>
        </Confirmar>
      )}
    </div>
  )
}

function FormSancion({ onGuardada, onCerrar }: { onGuardada: () => void; onCerrar: () => void }) {
  const { torneo } = useTorneo()
  const { avisar } = useAdmin()
  const [equipoId, setEquipoId] = useState('')
  const [descripcion, setDescripcion] = useState('')
  const [alAbrir] = useState(torneo)
  return (
    <HojaForm
      titulo="Sanción a equipo"
      guardar="Registrar sanción"
      onEnviar={async () => {
        if (!equipoId) throw new ErrorValidacion('Elige el equipo.')
        if (!descripcion.trim()) throw new ErrorValidacion('Escribe la sanción.')
        const sancion = { equipoId, descripcion: descripcion.trim(), fecha: hoyLocal() }
        await modificarTorneo(torneo.id, (t) => agregarSancion(t, sancion, sancionesIguales(alAbrir, sancion)))
        onGuardada()
        avisar('Sanción registrada')
      }}
      onCerrar={onCerrar}
    >
      <label className="hoja-campo">
        <span>Equipo</span>
        <select value={equipoId} onChange={(e) => setEquipoId(e.target.value)}>
          <option value="">Elige equipo</option>
          <OpcionesEquipo />
        </select>
      </label>
      <label className="hoja-campo">
        <span>Sanción</span>
        <input value={descripcion} onChange={(e) => setDescripcion(e.target.value)} maxLength={120} placeholder="Ej. Multa por captura tardía, jornada 4" />
      </label>
      <p className="adm-nota">La sanción es informativa: no cambia la tabla ni bloquea al delegado.</p>
    </HojaForm>
  )
}
