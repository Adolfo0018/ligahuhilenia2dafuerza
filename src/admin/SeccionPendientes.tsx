import { useState } from 'react'
import { useTorneo } from '../lib/contexto'
import { asignarEquipo, PLAZO_CAPTURA_HORAS, quitarAcceso, rechazarCuenta, rechazarSolicitud, venceCaptura, yaSeJugo } from '../lib/delegados'
import { idEnVivo, marcadorEnVivo, type EnVivo } from '../lib/envivo'
import { etiquetaPartido, fechaCorta, huella, iniciales, POSICIONES, textoEdad } from '../lib/formato'
import { estaPublicado, porFecha } from '../lib/partidos'
import { hoyLocal } from '../lib/publicidad'
import { aprobarSolicitudes, modificarTorneo } from '../lib/repositorio'
import type { Captura, Partido, Sancion, Solicitud, Torneo, Usuario } from '../types'
import { useAdmin } from './contexto'
import { inscritoEnOtro } from './listin'
import { Confirmar, cuantos, Etiqueta, FilaEquipo, Filtros, HojaForm, LineaTorneo, OpcionesEquipo } from './piezas'
import { ErrorValidacion } from './useGuardado'
import { normalizar, nuevoId } from './utilidades'

export interface PartidoPendiente {
  partido: Partido
  capturas: Captura[]
  vivo?: EnVivo
  /** Equipos sin captura. */
  faltan: string[]
  /** Pasó el plazo, falta alguna captura y no hay marcador en vivo (RF-022). */
  vencido: boolean
}

/** Lo que espera una acción del administrador. Un partido por revisar y además vencido aparece, y cuenta, una sola vez. */
export function pendientesDe(torneo: Torneo, capturas: Captura[], solicitudes: Solicitud[], usuarios: Usuario[], vivos: EnVivo[]) {
  const partidos: PartidoPendiente[] = []
  for (const partido of torneo.partidos) {
    if (estaPublicado(partido)) continue
    const lados = [partido.localId, partido.visitanteId]
    const suyas = capturas.filter((c) => c.partidoId === partido.id && lados.includes(c.equipoId))
    const vivo = vivos.find((v) => v.id === idEnVivo(torneo.id, partido.id) && v.localId === partido.localId && v.visitanteId === partido.visitanteId)
    const faltan = lados.filter((id) => !suyas.some((c) => c.equipoId === id))
    const jugado = yaSeJugo(partido)
    const vencido = jugado && (venceCaptura(partido, torneo) ?? Infinity) < Date.now() && faltan.length > 0 && !vivo
    if (vencido || (jugado && suyas.length > 0) || vivo?.estado === 'final') partidos.push({ partido, capturas: suyas, vivo, faltan, vencido })
  }
  partidos.sort((a, b) => porFecha(a.partido, b.partido))
  const plantel = solicitudes.filter((s) => s.estado === 'pendiente')
  const cuentas = usuarios.filter((u) => u.rol === 'pendiente')
  return { partidos, plantel, cuentas, total: partidos.length + plantel.length + cuentas.length }
}

type Pendientes = ReturnType<typeof pendientesDe>
type Filtro = 'todos' | 'partidos' | 'plantel' | 'cuentas'

const FILTROS: { id: Filtro; nombre: string }[] = [
  { id: 'todos', nombre: 'Todos' },
  { id: 'partidos', nombre: 'Partidos' },
  { id: 'plantel', nombre: 'Plantel' },
  { id: 'cuentas', nombre: 'Cuentas' },
]

export function SeccionPendientes({ pendientes, cargando }: { pendientes: Pendientes; cargando: boolean }) {
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const ve = (f: Filtro) => filtro === 'todos' || filtro === f
  const partidos = ve('partidos') ? pendientes.partidos : []
  const plantel = ve('plantel') ? pendientes.plantel : []
  const cuentas = ve('cuentas') ? pendientes.cuentas : []
  const nada = !partidos.length && !plantel.length && !cuentas.length
  return (
    <>
      <LineaTorneo />
      <h2 className="adm-titulo">
        Pendientes <span className="adm-cuantos">{pendientes.total}</span>
      </h2>
      <Filtros etiqueta="Tipo de pendiente" opciones={FILTROS} valor={filtro} onCambiar={setFiltro} />
      <div className="adm-lista">
        {partidos.map((p) => (
          <TarjetaPendiente key={p.partido.id} dato={p} />
        ))}
        {/* Siempre montado: si la solicitud abierta se resuelve en otra sesión, la hoja se queda y lo dice. */}
        <SolicitudesPlantel solicitudes={plantel} />
        {cuentas.map((u) => (
          <TarjetaCuenta key={u.uid} usuario={u} />
        ))}
        {nada && <p className="adm-vacio">{cargando ? 'Cargando pendientes…' : 'Sin pendientes en esta vista.'}</p>}
        {partidos.length > 0 && <p className="adm-nota">Cada partido cuenta una sola vez, aunque falte una captura.</p>}
        {filtro === 'cuentas' ? (
          <Delegados />
        ) : (
          filtro === 'todos' && (
            <button type="button" className="adm-suave" onClick={() => setFiltro('cuentas')}>
              Delegados y accesos
            </button>
          )
        )}
      </div>
    </>
  )
}

function TarjetaPendiente({ dato: { partido, capturas, vivo, faltan, vencido } }: { dato: PartidoPendiente }) {
  const { torneo, equipo } = useTorneo()
  const { abrir } = useAdmin()
  const [sancionando, setSancionando] = useState<string | null>(null)
  const m = vivo && marcadorEnVivo(vivo)
  const sancionado = (id: string) => torneo.sanciones.some((s) => s.equipoId === id && s.descripcion === motivoTardanza(partido))
  return (
    <article className="adm-tarjeta">
      <div className="adm-meta">
        <span>
          {etiquetaPartido(partido)} · {fechaCorta(partido.fecha)}
        </span>
        {vencido ? <Etiqueta tono="vencido">Plazo vencido</Etiqueta> : <Etiqueta tono="revisar">{vivo ? 'Final · por confirmar' : 'Por revisar'}</Etiqueta>}
      </div>
      <div className="adm-separados">
        {[partido.localId, partido.visitanteId].map((id) => {
          const captura = capturas.find((c) => c.equipoId === id)
          const goles = captura ? captura.eventos.filter((e) => e.tipo === 'gol' && e.equipoId === id).length : m ? (id === vivo.localId ? m.local : m.visitante) : 0
          return (
            <FilaEquipo
              key={id}
              id={id}
              tono={captura ? 'bien' : 'falta'}
              detalle={captura ? cuantos(goles, 'gol capturado', 'goles capturados') : m ? `${cuantos(goles, 'gol', 'goles')} en vivo · Falta su captura` : 'Falta su captura'}
            />
          )
        })}
      </div>
      <button type="button" className="adm-dorado" onClick={() => abrir({ partidoId: partido.id, que: 'revision' })}>
        {capturas.length || vivo ? 'Revisar resultado' : 'Capturar resultado'} <span aria-hidden="true">→</span>
      </button>
      {vencido &&
        faltan.map((id) =>
          sancionado(id) ? (
            <p key={id} className="adm-nota">
              Sanción registrada a {equipo(id).nombre}.
            </p>
          ) : (
            <button key={id} type="button" className="adm-plano" onClick={() => setSancionando(id)}>
              Registrar sanción a {equipo(id).nombre}
            </button>
          ),
        )}
      {sancionando && <HojaSancionTardanza partido={partido} equipoId={sancionando} onCerrar={() => setSancionando(null)} />}
    </article>
  )
}

const motivoTardanza = (p: Partido) => `Captura tardía: ${etiquetaPartido(p)}`

/**
 * Agrega la sanción si no se guardó ya: si se perdió la respuesta y se repite el envío, no queda dos veces.
 * `habia` es cuántas iguales existían al abrir el formulario.
 */
export function agregarSancion(t: Torneo, sancion: Sancion, habia: number): Pick<Torneo, 'sanciones'> {
  return { sanciones: sancionesIguales(t, sancion) > habia ? t.sanciones : [...t.sanciones, sancion] }
}

export const sancionesIguales = (t: Torneo, sancion: Sancion) => t.sanciones.filter((s) => huella(s) === huella(sancion)).length

function HojaSancionTardanza({ partido, equipoId, onCerrar }: { partido: Partido; equipoId: string; onCerrar: () => void }) {
  const { torneo, equipo } = useTorneo()
  const { avisar } = useAdmin()
  const [descripcion, setDescripcion] = useState(motivoTardanza(partido))
  const [alAbrir] = useState(torneo)

  async function registrar() {
    if (!descripcion.trim()) throw new ErrorValidacion('Escribe la descripción de la sanción.')
    const sancion = { equipoId, descripcion: descripcion.trim(), fecha: hoyLocal() }
    await modificarTorneo(torneo.id, (t) => agregarSancion(t, sancion, sancionesIguales(alAbrir, sancion)))
    avisar('Sanción registrada; se ve en Estadísticas')
  }

  return (
    <HojaForm titulo="Registrar sanción" guardar="Registrar sanción" onEnviar={registrar} onCerrar={onCerrar}>
      <FilaEquipo id={equipoId} detalle={etiquetaPartido(partido)} />
      <p className="adm-alerta">
        El plazo de {torneo.plazoCapturaHoras ?? PLAZO_CAPTURA_HORAS} horas venció. La sanción es opcional y no cambia la tabla de posiciones.
      </p>
      <label className="hoja-campo">
        <span>Sanción para {equipo(equipoId).nombre}</span>
        <input value={descripcion} onChange={(e) => setDescripcion(e.target.value)} maxLength={120} />
      </label>
    </HojaForm>
  )
}

/** Aplica al torneo las solicitudes aprobadas; las que ya no son válidas se reportan sin cambiar nada. */
export function aplicarSolicitudes(t: Torneo, solicitudes: Solicitud[]) {
  let jugadores = [...t.jugadores]
  for (const s of solicitudes) {
    if (s.tipo === 'alta' && s.datos) {
      const otro = inscritoEnOtro({ ...t, jugadores }, s.equipoId, s.datos.nombre)
      if (otro) throw new ErrorValidacion(`${s.datos.nombre} ya está inscrito en ${otro}.`)
      if (jugadores.some((j) => j.equipoId === s.equipoId && normalizar(j.nombre) === normalizar(s.datos!.nombre))) continue
      jugadores.push({ id: nuevoId(s.equipoId), equipoId: s.equipoId, ...s.datos })
    } else if (s.tipo === 'baja' && s.jugadorId) {
      const conEventos = t.partidos.some((p) =>
        p.eventos.some((e) => ('jugadorId' in e && e.jugadorId === s.jugadorId) || (e.tipo === 'gol' && e.asistenciaId === s.jugadorId)),
      )
      const nombre = t.jugadores.find((j) => j.id === s.jugadorId)?.nombre ?? 'El jugador'
      if (conEventos) throw new ErrorValidacion(`${nombre} tiene goles o tarjetas registrados; rechaza la baja.`)
      jugadores = jugadores.filter((j) => j.id !== s.jugadorId)
    }
  }
  return { jugadores }
}

/** Por qué no se puede aprobar, o undefined. */
function impedimento(t: Torneo, s: Solicitud): string | undefined {
  try {
    aplicarSolicitudes(t, [s])
  } catch (e) {
    return (e as Error).message
  }
}

function useDatosSolicitud() {
  const { torneo, jugador } = useTorneo()
  return (s: Solicitud) => {
    const j = s.jugadorId ? jugador(s.jugadorId) : undefined
    const repetido = s.tipo === 'alta' && s.datos?.numero !== undefined && torneo.jugadores.find((x) => x.equipoId === s.equipoId && x.numero === s.datos!.numero)
    return {
      nombre: s.tipo === 'alta' ? (s.datos?.nombre ?? 'Jugador') : (j?.nombre ?? 'Jugador que ya no está en el plantel'),
      ficha: s.tipo === 'alta' ? (s.datos?.numero ?? '+') : '−',
      detalle:
        s.tipo === 'alta'
          ? ['Alta', s.datos?.posicion && POSICIONES[s.datos.posicion], textoEdad(s.datos?.menor)].filter(Boolean).join(' · ')
          : 'Baja',
      aviso: repetido ? `El dorsal ${s.datos!.numero} ya lo tiene ${repetido.nombre}. Puedes aprobarla y cambiarlo después en Equipos.` : undefined,
    }
  }
}

function SolicitudesPlantel({ solicitudes }: { solicitudes: Solicitud[] }) {
  const { equipo } = useTorneo()
  const datos = useDatosSolicitud()
  const [abierta, setAbierta] = useState<Solicitud | null>(null)
  const [lote, setLote] = useState<Solicitud[] | null>(null)
  const porEquipo = new Map<string, Solicitud[]>()
  for (const s of solicitudes) porEquipo.set(s.equipoId, [...(porEquipo.get(s.equipoId) ?? []), s])
  return (
    <>
      {[...porEquipo].map(([equipoId, lista]) => (
        <article key={equipoId} className="adm-tarjeta">
          <div className="adm-fila">
            <span className="adm-ceja">Plantel · {equipo(equipoId)?.nombre ?? 'Equipo que ya no está'}</span>
          </div>
          <div className="adm-separados">
            {lista.map((s) => {
              const d = datos(s)
              return (
                <div key={s.id} className="adm-equipo">
                  <span className="escudo adm-ficha">{d.ficha}</span>
                  <div>
                    <strong>{d.nombre}</strong>
                    <small>{d.detalle}</small>
                  </div>
                  <button type="button" className="adm-suave" aria-label={`Revisar ${s.tipo} de ${d.nombre}`} onClick={() => setAbierta(s)}>
                    Revisar
                  </button>
                </div>
              )
            })}
          </div>
          {lista.length > 1 && (
            <button type="button" className="adm-dorado" onClick={() => setLote(lista)}>
              Aprobar todas
            </button>
          )}
        </article>
      ))}
      {abierta && <HojaSolicitud solicitud={abierta} vigente={solicitudes.some((s) => s.id === abierta.id)} onCerrar={() => setAbierta(null)} />}
      {lote && <HojaLote solicitudes={lote} vigentes={solicitudes} onCerrar={() => setLote(null)} />}
    </>
  )
}

function HojaSolicitud({ solicitud: s, vigente, onCerrar }: { solicitud: Solicitud; vigente: boolean; onCerrar: () => void }) {
  const { torneo } = useTorneo()
  const { avisar } = useAdmin()
  const [rechazando, setRechazando] = useState(false)
  const d = useDatosSolicitud()(s)
  const problema = impedimento(torneo, s)
  const alta = s.tipo === 'alta'
  const resuelta = !vigente && 'Esta solicitud ya se resolvió o se retiró.'
  if (rechazando)
    return (
      <Confirmar
        key="rechazar"
        titulo="¿Rechazar la solicitud?"
        confirmar="Rechazar"
        destructiva
        bloqueo={resuelta}
        onConfirmar={async () => {
          await rechazarSolicitud(s.id)
          avisar('Solicitud rechazada')
        }}
        onCerrar={onCerrar}
      >
        <p>
          {d.nombre}: {alta ? 'no se agrega al plantel' : 'sigue en el plantel'}. El delegado verá la solicitud como rechazada.
        </p>
      </Confirmar>
    )
  return (
    <Confirmar
      key="aprobar"
      titulo={alta ? 'Alta de jugador' : 'Baja de jugador'}
      confirmar={alta ? 'Aprobar alta' : 'Aprobar baja'}
      destructiva={!alta}
      bloqueo={resuelta || problema}
      otra={{ texto: 'Rechazar solicitud', alTocar: () => setRechazando(true) }}
      onConfirmar={async () => {
        await aprobarSolicitudes(torneo.id, [s], aplicarSolicitudes)
        avisar('Solicitud aprobada')
      }}
      onCerrar={onCerrar}
    >
      <FilaEquipo id={s.equipoId} />
      <p>
        <strong>{d.nombre}</strong>
        <br />
        {[alta && s.datos?.numero !== undefined && `Dorsal ${s.datos.numero}`, d.detalle].filter(Boolean).join(' · ')}
      </p>
      {d.aviso && <p className="adm-alerta">{d.aviso}</p>}
      <p>{alta ? 'Al aprobarla, el jugador queda inscrito en el plantel.' : 'Al aprobarla, el jugador sale del plantel.'}</p>
    </Confirmar>
  )
}

/** Solo se aprueban las marcadas. */
function HojaLote({ solicitudes, vigentes, onCerrar }: { solicitudes: Solicitud[]; vigentes: Solicitud[]; onCerrar: () => void }) {
  const { torneo, equipo } = useTorneo()
  const { avisar } = useAdmin()
  const datos = useDatosSolicitud()
  const [quitadas, setQuitadas] = useState<Set<string>>(() => new Set(solicitudes.filter((s) => impedimento(torneo, s)).map((s) => s.id)))
  const elegidas = solicitudes.filter((s) => !quitadas.has(s.id))
  return (
    <HojaForm
      titulo={`Solicitudes de ${equipo(solicitudes[0].equipoId)?.nombre ?? 'un equipo'}`}
      guardar={`Aprobar ${elegidas.length}`}
      bloqueo={
        !elegidas.length
          ? 'Marca al menos una solicitud.'
          : elegidas.some((s) => !vigentes.some((v) => v.id === s.id)) && 'Alguna de las marcadas ya se resolvió o se retiró. Desmárcala o cierra y revisa la lista.'
      }
      onEnviar={async () => {
        await aprobarSolicitudes(torneo.id, elegidas, aplicarSolicitudes)
        avisar(elegidas.length === 1 ? 'Solicitud aprobada' : `${elegidas.length} solicitudes aprobadas`)
      }}
      onCerrar={onCerrar}
    >
      <p>Se aprueban solo las marcadas; las demás siguen pendientes.</p>
      {solicitudes.map((s) => {
        const d = datos(s)
        const problema = impedimento(torneo, s)
        return (
          <div key={s.id} className="adm-previa-fila">
            <label className="hoja-casilla">
              <input
                type="checkbox"
                checked={!quitadas.has(s.id)}
                onChange={(e) => {
                  const nuevas = new Set(quitadas)
                  if (e.target.checked) nuevas.delete(s.id)
                  else nuevas.add(s.id)
                  setQuitadas(nuevas)
                }}
              />
              <span>
                {d.nombre} · {d.detalle}
              </span>
            </label>
            {(problema || d.aviso) && <p className={problema ? 'adm-problema' : 'adm-alerta'}>{problema ?? d.aviso}</p>}
          </div>
        )
      })}
    </HojaForm>
  )
}

const nombreDe = (u: Usuario) => u.nombre || u.correo || 'Sin nombre'

function TarjetaCuenta({ usuario }: { usuario: Usuario }) {
  const { torneo, equipo } = useTorneo()
  const { avisar } = useAdmin()
  const [hoja, setHoja] = useState<'revisar' | 'rechazar' | null>(null)
  const [equipoId, setEquipoId] = useState(() => torneo.equipos.find((e) => e.nombre === usuario.equipoSolicitado)?.id ?? '')

  return (
    <article className="adm-tarjeta">
      <span className="adm-ceja">Cuenta de delegado</span>
      <div className="adm-equipo">
        <span className="escudo adm-ficha" aria-hidden="true">
          {iniciales(nombreDe(usuario))}
        </span>
        <div>
          <strong>{nombreDe(usuario)}</strong>
          <small>{usuario.equipoSolicitado ? `Solicita representar a ${usuario.equipoSolicitado}` : 'No indicó equipo'}</small>
        </div>
        <button type="button" className="adm-suave" aria-label={`Revisar cuenta de ${nombreDe(usuario)}`} onClick={() => setHoja('revisar')}>
          Revisar
        </button>
      </div>
      {hoja === 'revisar' && (
        <HojaForm
          titulo="Cuenta de delegado"
          guardar="Dar acceso"
          onEnviar={async () => {
            if (!equipoId) throw new ErrorValidacion('Elige el equipo.')
            await asignarEquipo(usuario.uid, equipoId, equipo(equipoId).nombre)
            avisar(`${nombreDe(usuario)} ya es delegado de ${equipo(equipoId).nombre}`)
          }}
          onCerrar={() => setHoja(null)}
          pie={
            <button type="button" className="hoja-quitar" onClick={() => setHoja('rechazar')}>
              Rechazar cuenta
            </button>
          }
        >
          <p>
            <strong>{nombreDe(usuario)}</strong>
            <br />
            {usuario.correo} · pidió {usuario.equipoSolicitado || 'sin equipo'}
          </p>
          <label className="hoja-campo">
            <span>Equipo que representa</span>
            <select value={equipoId} onChange={(e) => setEquipoId(e.target.value)}>
              <option value="">Elige el equipo</option>
              <OpcionesEquipo />
            </select>
          </label>
        </HojaForm>
      )}
      {hoja === 'rechazar' && (
        <Confirmar
          titulo="¿Rechazar la cuenta?"
          confirmar="Rechazar cuenta"
          destructiva
          onConfirmar={async () => {
            await rechazarCuenta(usuario.uid)
            avisar('Cuenta rechazada')
          }}
          onCerrar={() => setHoja(null)}
        >
          <p>{usuario.correo ?? nombreDe(usuario)} no tendrá acceso y su solicitud se borra.</p>
        </Confirmar>
      )}
    </article>
  )
}

function Delegados() {
  const { torneo } = useTorneo()
  const { usuarios, avisar } = useAdmin()
  const [quitando, setQuitando] = useState<Usuario | null>(null)
  const delegados = (usuarios.datos ?? []).filter((u) => u.rol === 'delegado').sort((a, b) => (a.equipoNombre ?? '').localeCompare(b.equipoNombre ?? ''))
  const sinDelegado = torneo.equipos.filter((e) => !delegados.some((d) => d.equipoId === e.id))
  return (
    <section className="adm-bloque">
      <h3 className="adm-subtitulo">
        Delegados · {torneo.equipos.length - sinDelegado.length} de {cuantos(torneo.equipos.length, 'equipo')}
      </h3>
      {delegados.length ? (
        <div className="adm-tarjeta">
          <div className="adm-separados">
            {delegados.map((d) => (
              <div key={d.uid} className="adm-equipo">
                <div>
                  <strong>{d.equipoNombre}</strong>
                  <small>{[d.nombre, d.correo].filter(Boolean).join(' · ')}</small>
                </div>
                <button type="button" className="adm-plano adm-peligro" aria-label={`Quitar acceso a ${nombreDe(d)}`} onClick={() => setQuitando(d)}>
                  Quitar acceso
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="adm-vacio">Todavía no hay delegados. Cada uno se registra en esta misma página con “Soy delegado: crear cuenta”.</p>
      )}
      {delegados.length > 0 && sinDelegado.length > 0 && <p className="adm-nota">Sin delegado: {sinDelegado.map((e) => e.nombre).join(', ')}.</p>}
      {quitando && (
        <Confirmar
          titulo="¿Quitar el acceso?"
          confirmar="Quitar acceso"
          destructiva
          onConfirmar={async () => {
            await quitarAcceso(quitando.uid)
            avisar('Acceso quitado')
          }}
          onCerrar={() => setQuitando(null)}
        >
          <p>
            {nombreDe(quitando)} dejará de ver y capturar los partidos de {quitando.equipoNombre}. Lo que ya envió se conserva y la cuenta vuelve a Pendientes.
          </p>
        </Confirmar>
      )}
    </section>
  )
}
