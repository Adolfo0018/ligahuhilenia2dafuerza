import { useEffect, useMemo, useState } from 'react'
import { Escudo } from '../components/Escudo'
import { useTorneo } from '../lib/contexto'
import { eventosParaRevision, useEnVivoTorneo, type EnVivo } from '../lib/envivo'
import { suspendidosEn } from '../lib/estadisticas'
import { etiquetaJugador, etiquetaPartido, huella } from '../lib/formato'
import { globalFinal } from '../lib/liguilla'
import { estaPublicado, marcador } from '../lib/partidos'
import { publicarResultado, quitarResultado, type VistoAlCapturar } from '../lib/repositorio'
import type { Evento, Partido } from '../types'
import { useAdmin } from './contexto'
import { HojaConfirmar } from './delegado/HojaConfirmar'
import { OpcionesJugador } from './delegado/HojaGol'
import { Confirmar, cuantos, Etiqueta, HojaForm } from './piezas'
import { ErrorValidacion } from './useGuardado'
import { nuevoId } from './utilidades'

/** Valor del selector de goleador que marca un autogol a favor. */
const AUTOGOL = 'autogol'

export type Gol = Extract<Evento, { tipo: 'gol' }>
export type Tarjeta = Extract<Evento, { tipo: 'amarilla' | 'roja' }>

/** Cada renglón lleva una clave local para que React no confunda renglones al borrar uno de en medio. */
export interface Renglon<T> {
  clave: string
  evento: T
}

function conClave<T>(evento: T): Renglon<T> {
  return { clave: nuevoId('r'), evento }
}

/**
 * Dos amarillas al mismo jugador en el partido se guardan como 1 amarilla y 1 roja por doble amarilla,
 * igual que en la Liga MX (RN-014).
 */
export function normalizarTarjetas(tarjetas: Tarjeta[]): Tarjeta[] {
  const resultado: Tarjeta[] = []
  const amonestados = new Set<string>()
  const conRoja = new Set(tarjetas.filter((t) => t.tipo === 'roja').map((t) => t.jugadorId))
  for (const t of tarjetas) {
    if (t.tipo === 'amarilla' && amonestados.has(t.jugadorId)) {
      if (!conRoja.has(t.jugadorId)) {
        resultado.push({ tipo: 'roja', equipoId: t.equipoId, jugadorId: t.jugadorId, dobleAmarilla: true })
        conRoja.add(t.jugadorId)
      }
      continue
    }
    if (t.tipo === 'amarilla') amonestados.add(t.jugadorId)
    resultado.push(t)
  }
  return resultado
}

type Lado = 'local' | 'visitante'

interface Borrador {
  goles: Renglon<Gol>[]
  tarjetas: Renglon<Tarjeta>[]
  /** Gana 2-0 el rival del responsable y no se cuentan goles a nadie (RN-007). */
  administrativo: { responsableId: string; motivo: string } | null
  /** Como se escribieron, para poder avisar si no son válidos. */
  penales: Record<Lado, string>
}

/** De dónde sale lo que se ve de un equipo. Es una sola fuente: la captura y los goles en vivo nunca se suman. */
type Fuente = 'publicado' | 'captura' | 'vivo' | null

const mismosEquipos = (p: Partido, v?: EnVivo) => (v && v.localId === p.localId && v.visitanteId === p.visitanteId ? v : undefined)

function fuenteDe({ partido, capturas, vivo }: VistoAlCapturar, equipoId: string): Fuente {
  if (estaPublicado(partido)) return 'publicado'
  if (capturas.some((c) => c.equipoId === equipoId)) return 'captura'
  return mismosEquipos(partido, vivo) ? 'vivo' : null
}

/** El punto de partida: el resultado publicado o, si no lo hay, lo que enviaron los delegados. */
function borradorInicial({ partido, capturas, vivo }: VistoAlCapturar): Borrador {
  const publicado = estaPublicado(partido)
  const eventos = publicado ? partido.eventos : eventosParaRevision(partido, capturas, mismosEquipos(partido, vivo))
  const tanda = (lado: Lado) =>
    String(partido.penales?.[lado] ?? (publicado ? undefined : capturas.find((c) => c.equipoId === (lado === 'local' ? partido.localId : partido.visitanteId))?.penales) ?? '')
  return {
    goles: eventos.filter((e): e is Gol => e.tipo === 'gol').map(conClave),
    tarjetas: eventos.filter((e): e is Tarjeta => e.tipo !== 'gol').map(conClave),
    administrativo: partido.administrativo ?? null,
    penales: { local: tanda('local'), visitante: tanda('visitante') },
  }
}

const contenido = (b: Borrador) => huella([b.goles.map((g) => g.evento), b.tarjetas.map((t) => t.evento), b.administrativo, b.penales])

/** Lo que haría rechazar la publicación si cambia en otra sesión. */
const version = ({ partido: p, capturas, vivo }: VistoAlCapturar) =>
  huella([
    [p.localId, p.visitanteId, p.estado, p.eventos, p.administrativo, p.penales],
    capturas.map((c) => [c.id, c.enviadoEn, c.eventos, c.penales]).sort(),
    vivo && [vivo.golesLocal, vivo.golesVisitante],
  ])

const esVueltaDeFinal = (p: Partido) => p.fase === 'liguilla' && p.ronda === 'final' && p.vuelta === 'vuelta'

/** Un entero de 0 a 30, o null. */
const leerPenales = (texto: string) => (/^\d{1,2}$/.test(texto.trim()) && Number(texto) <= 30 ? Number(texto) : null)

const TITULO_TARJETA = (t: Tarjeta) => (t.tipo === 'amarilla' ? 'Amarilla' : t.dobleAmarilla ? 'Doble amarilla' : 'Roja')

type HojaAbierta =
  | { que: 'gol'; equipoId: string; renglon?: Renglon<Gol> }
  | { que: 'tarjeta'; equipoId: string; renglon?: Renglon<Tarjeta> }
  | { que: 'administrativo' | 'confirmar' | 'quitar' | 'salir' | 'cambios' }

/** Revisión de un partido a pantalla completa. Se llega aquí desde Pendientes, Partidos o la liguilla; siempre es la misma. */
export function CapturaResultado({ partido, volverA, onCerrar }: { partido: Partido; volverA: string; onCerrar: () => void }) {
  const { capturas: consulta, marcarBorrador } = useAdmin()
  const vivos = useEnVivoTorneo()
  const actual = useMemo<VistoAlCapturar>(
    () => ({ partido, capturas: (consulta.datos ?? []).filter((c) => c.partidoId === partido.id), vivo: vivos.find((v) => v.partidoId === partido.id) }),
    [partido, consulta.datos, vivos],
  )
  // Sin saber si hay capturas no se puede distinguir "falta" de "todavía no carga".
  if (!consulta.datos) return <p className="adm-vacio">Cargando las capturas…</p>
  return <Revision actual={actual} volverA={volverA} onCerrar={onCerrar} marcarBorrador={marcarBorrador} />
}

interface PropsRevision {
  /** Lo que hay ahora en el servidor. */
  actual: VistoAlCapturar
  volverA: string
  onCerrar: () => void
  marcarBorrador: (hay: boolean) => void
}

function Revision({ actual, volverA, onCerrar, marcarBorrador }: PropsRevision) {
  const { torneo, equipo, jugador } = useTorneo()
  const { avisar } = useAdmin()
  // El borrador salió de esto; al guardar se comprueba que siga igual.
  const [visto, setVisto] = useState(actual)
  const [borrador, setBorrador] = useState(() => borradorInicial(actual))
  const [hoja, setHoja] = useState<HojaAbierta | null>(null)
  const [error, setError] = useState('')
  const [guardado, setGuardado] = useState(false)

  const { partido } = visto
  const { goles, tarjetas, administrativo, penales } = borrador
  const publicado = estaPublicado(partido)
  const inicial = useMemo(() => contenido(borradorInicial(visto)), [visto])
  const sucio = !guardado && contenido(borrador) !== inicial
  const cambio = !guardado && version(actual) !== version(visto)
  const lados = [partido.localId, partido.visitanteId]
  const eventos: Evento[] = administrativo ? [] : goles.map((g) => g.evento)
  const m = marcador({ ...partido, estado: administrativo ? 'administrativo' : 'finalizado', administrativo: administrativo ?? undefined, eventos })
  // Vuelta de la final: si el global queda empatado tras el tiempo extra, se capturan los penales (RN-015).
  const vueltaFinal = esVueltaDeFinal(partido)
  const global = vueltaFinal && !administrativo ? globalFinal(torneo, partido, m) : null
  const empateGlobal = !!global && global.local === global.visitante
  const suspendidos = suspendidosEn(torneo, partido)
  const golesDe = (id: string) => (id === partido.localId ? m.local : m.visitante)
  /** Ni el delegado ni el administrador han dicho cuántos goles hizo: no es lo mismo que cero. */
  const sinDato = (id: string) => !administrativo && !fuenteDe(visto, id) && golesDe(id) === 0
  const faltan = publicado ? [] : lados.filter((id) => fuenteDe(visto, id) !== 'captura')
  const conTarjetas = normalizarTarjetas(tarjetas.map((t) => t.evento))

  useEffect(() => {
    marcarBorrador(sucio)
    return () => marcarBorrador(false)
  }, [sucio, marcarBorrador])

  const nombre = (id?: string) => {
    const j = id && jugador(id)
    return j ? etiquetaJugador(j) : id ? 'Jugador que ya no está en el plantel' : ''
  }
  const autor = (g: Gol) => (g.autogol ? 'Autogol a favor' : nombre(g.jugadorId) || 'Sin autor registrado')
  const detalle = (g: Gol) => [g.autogol ? '' : g.asistenciaId ? `Asistencia de ${nombre(g.asistenciaId)}` : 'Sin asistencia', g.tiempoExtra && 'Tiempo extra'].filter(Boolean).join(' · ')
  const estabanSuspendidos = (id: string) => {
    const usados = [...eventos, ...conTarjetas].filter((e) => e.equipoId === id).flatMap((e) => [e.jugadorId, e.tipo === 'gol' ? e.asistenciaId : undefined])
    return [...new Set(usados)].filter((j): j is string => !!j && suspendidos.has(j)).map((j) => jugador(j)?.nombre ?? 'Un jugador')
  }

  function cambiar(parte: Partial<Borrador>) {
    setBorrador({ ...borrador, ...parte })
    setError('')
  }

  function continuar() {
    if (cambio) return setHoja({ que: 'cambios' })
    // Un gol puede quedar sin autor (por ejemplo, un resultado anterior del que solo se conoce el marcador).
    if (tarjetas.some((t) => !t.evento.jugadorId)) return setError('Elige a qué jugador es cada tarjeta.')
    if (administrativo && !administrativo.motivo.trim()) return setError('Escribe el motivo del resultado administrativo.')
    if (empateGlobal) {
      const [a, b] = [leerPenales(penales.local), leerPenales(penales.visitante)]
      if (a === null || b === null) return setError('El global quedó empatado: escribe los penales que anotó cada equipo, de 0 a 30.')
      if (a === b) return setError('Los penales no pueden quedar empatados.')
    }
    setError('')
    setHoja({ que: 'confirmar' })
  }

  async function publicar() {
    const resultado: Partial<Partido> = administrativo
      ? { estado: 'administrativo', administrativo: { ...administrativo, motivo: administrativo.motivo.trim() }, eventos: conTarjetas }
      : { estado: 'finalizado', administrativo: undefined, eventos: [...eventos, ...conTarjetas] }
    resultado.penales = empateGlobal ? { local: leerPenales(penales.local)!, visitante: leerPenales(penales.visitante)! } : undefined
    await publicarResultado(torneo.id, visto, resultado)
    setGuardado(true)
    avisar(publicado ? 'Resultado actualizado' : 'Resultado publicado')
    onCerrar()
  }

  /** Se queda con lo escrito, ahora comparado contra lo más reciente. */
  const conservar = () => setVisto(actual)
  function usarNuevo() {
    setVisto(actual)
    setBorrador(borradorInicial(actual))
    setError('')
  }

  const resumen = (id: string) => (
    <section key={id}>
      <p className="adm-recuento">
        <span>{equipo(id).nombre}</span>
        <span>{golesDe(id)}</span>
      </p>
      {eventos
        .filter((e): e is Gol => e.tipo === 'gol' && e.equipoId === id)
        .map((g, i) => (
          <p key={i} className="adm-nota">
            Gol · {autor(g)}
            {detalle(g) && ` · ${detalle(g)}`}
          </p>
        ))}
      {conTarjetas
        .filter((t) => t.equipoId === id)
        .map((t, i) => (
          <p key={i} className="adm-nota">
            {TITULO_TARJETA(t)} · {nombre(t.jugadorId)}
          </p>
        ))}
    </section>
  )

  return (
    <div className="adm-revision">
      <div className="adm-regreso">
        <button type="button" className="adm-plano adm-volver" onClick={() => (sucio ? setHoja({ que: 'salir' }) : onCerrar())}>
          ‹ {volverA}
        </button>
        <span>{[partido.jornada ? `Jornada ${partido.jornada}` : etiquetaPartido(partido), partido.cancha].filter(Boolean).join(' · ')}</span>
      </div>

      <section className="adm-tarjeta adm-tablero" aria-label="Marcador">
        <div className="adm-fila">
          <h2 className="adm-titulo">{publicado ? 'Editar resultado' : 'Revisar resultado'}</h2>
          <Etiqueta tono={sucio || !publicado ? 'revisar' : 'publicado'}>{sucio || !publicado ? 'Borrador' : 'Publicado'}</Etiqueta>
        </div>
        {lados.map((id) => {
          const fuente = fuenteDe(visto, id)
          return (
            <div key={id} className="adm-equipo">
              <Escudo equipo={equipo(id)} />
              <div>
                <strong>{equipo(id).nombre}</strong>
              </div>
              {!publicado && <span className={fuente === 'captura' ? 'adm-bien' : 'adm-falta'}>{fuente === 'captura' ? 'Capturó' : 'Sin captura'}</span>}
              <span className="adm-goles" aria-label={sinDato(id) ? 'Sin información de goles' : undefined}>
                {sinDato(id) ? '—' : golesDe(id)}
              </span>
            </div>
          )
        })}
        {!publicado && faltan.length > 0 && (
          <p className="adm-alerta">
            Falta la captura de {faltan.map((id) => equipo(id).nombre).join(' y de ')}. Verifica el marcador y las tarjetas con el acta antes de publicar.
          </p>
        )}
        {administrativo && (
          <p className="adm-alerta">
            Resultado administrativo: {equipo(administrativo.responsableId)?.nombre} pierde 2–0. {administrativo.motivo}
          </p>
        )}
      </section>

      {cambio && (
        <section className="adm-tarjeta adm-tablero" role="alert">
          <p className="adm-alerta">Llegaron cambios de otra sesión a este partido. Tu borrador sigue aquí; revísalos antes de publicar.</p>
          <button type="button" className="adm-suave" onClick={() => setHoja({ que: 'cambios' })}>
            Revisar los cambios
          </button>
        </section>
      )}

      <div className="adm-lista">
        {lados.map((id) => {
          const suyos = goles.filter((g) => g.evento.equipoId === id)
          const suyas = tarjetas.filter((t) => t.evento.equipoId === id)
          const fuente = fuenteDe(visto, id)
          const avisados = estabanSuspendidos(id)
          return (
            <section key={id} className="adm-tarjeta" aria-label={equipo(id).nombre}>
              <div>
                <h3 className="adm-subtitulo">{equipo(id).nombre}</h3>
                {(fuente === 'captura' || fuente === 'vivo') && <p className="adm-nota">{fuente === 'captura' ? 'Captura del delegado' : 'Goles en vivo'}</p>}
              </div>
              {!administrativo &&
                suyos.map((g) => (
                  <button key={g.clave} type="button" className="adm-evento" onClick={() => setHoja({ que: 'gol', equipoId: id, renglon: g })}>
                    <span className="adm-insignia">Gol</span>
                    <div>
                      <strong>{autor(g.evento)}</strong>
                      <small>{detalle(g.evento)}</small>
                    </div>
                  </button>
                ))}
              {suyas.map((t) => (
                <button key={t.clave} type="button" className="adm-evento" onClick={() => setHoja({ que: 'tarjeta', equipoId: id, renglon: t })}>
                  <span className={`adm-insignia adm-insignia-${t.evento.tipo}`}>{TITULO_TARJETA(t.evento)}</span>
                  <div>
                    <strong>{nombre(t.evento.jugadorId) || 'Falta elegir al jugador'}</strong>
                  </div>
                </button>
              ))}
              {!suyas.length && (administrativo || !suyos.length) && <p className="adm-nota">{administrativo ? 'Sin tarjetas registradas' : 'Sin eventos registrados'}</p>}
              {avisados.length > 0 && (
                <p className="adm-problema" role="status">
                  {avisados.length === 1 ? `${avisados[0]} estaba suspendido` : `${avisados.join(', ')} estaban suspendidos`} para este partido. Puedes guardar de todos modos.
                </p>
              )}
              <div className="adm-acciones">
                {!administrativo && (
                  <button type="button" className="adm-suave" aria-label={`Agregar gol de ${equipo(id).nombre}`} onClick={() => setHoja({ que: 'gol', equipoId: id })}>
                    + Gol
                  </button>
                )}
                <button type="button" className="adm-suave" aria-label={`Agregar tarjeta de ${equipo(id).nombre}`} onClick={() => setHoja({ que: 'tarjeta', equipoId: id })}>
                  + Tarjeta
                </button>
              </div>
            </section>
          )
        })}

        {conTarjetas.length !== tarjetas.length || conTarjetas.some((t, i) => t.tipo !== tarjetas[i].evento.tipo) ? (
          <p className="adm-alerta">Dos amarillas al mismo jugador se guardan como 1 amarilla y 1 roja por doble amarilla.</p>
        ) : null}

        {vueltaFinal && !administrativo && (
          <section className="adm-tarjeta">
            <h3 className="adm-subtitulo">Global</h3>
            {global ? (
              <p>
                {equipo(partido.localId).nombre} {global.local} – {global.visitante} {equipo(partido.visitanteId).nombre}
              </p>
            ) : (
              <p className="adm-alerta">Publica primero la ida de la final; con ella se calcula el global y se sabe si hay penales.</p>
            )}
            {empateGlobal && (
              <>
                <p className="adm-alerta">El global quedó empatado tras el tiempo extra: registra los penales por separado.</p>
                <div className="adm-par">
                  {(['local', 'visitante'] as const).map((lado) => (
                    <label key={lado} className="hoja-campo">
                      <span>Penales de {equipo(lado === 'local' ? partido.localId : partido.visitanteId).nombre}</span>
                      <input inputMode="numeric" maxLength={2} value={penales[lado]} onChange={(e) => cambiar({ penales: { ...penales, [lado]: e.target.value } })} />
                    </label>
                  ))}
                </div>
              </>
            )}
          </section>
        )}

        <button type="button" className="adm-opcion" onClick={() => setHoja({ que: 'administrativo' })}>
          <span>Resultado administrativo</span>
          <span>{administrativo ? 'Sí' : 'No'} ›</span>
        </button>
        {publicado && (
          <button type="button" className="adm-peligro" onClick={() => setHoja({ que: 'quitar' })}>
            Quitar resultado
          </button>
        )}
      </div>

      <div className="adm-muelle">
        <p className="mensaje mensaje-error" role="alert" hidden={!error}>
          {error}
        </p>
        <button type="button" className="adm-dorado adm-ancho" onClick={continuar}>
          {publicado ? 'Revisar cambios' : 'Continuar a publicación'}
        </button>
      </div>

      {hoja?.que === 'gol' && (
        <HojaGolRevision
          equipoId={hoja.equipoId}
          gol={hoja.renglon?.evento}
          conTiempoExtra={vueltaFinal}
          suspendidos={suspendidos}
          onGuardar={(evento) => {
            const { renglon } = hoja
            cambiar({ goles: renglon ? goles.map((g) => (g.clave === renglon.clave ? { ...g, evento } : g)) : [...goles, conClave(evento)] })
          }}
          onEliminar={() => {
            cambiar({ goles: goles.filter((g) => g.clave !== hoja.renglon!.clave) })
            setHoja(null)
          }}
          onCerrar={() => setHoja(null)}
        />
      )}
      {hoja?.que === 'tarjeta' && (
        <HojaTarjetaRevision
          equipoId={hoja.equipoId}
          tarjeta={hoja.renglon?.evento}
          suspendidos={suspendidos}
          onGuardar={(evento) => {
            const { renglon } = hoja
            cambiar({ tarjetas: renglon ? tarjetas.map((t) => (t.clave === renglon.clave ? { ...t, evento } : t)) : [...tarjetas, conClave(evento)] })
          }}
          onEliminar={() => {
            cambiar({ tarjetas: tarjetas.filter((t) => t.clave !== hoja.renglon!.clave) })
            setHoja(null)
          }}
          onCerrar={() => setHoja(null)}
        />
      )}
      {hoja?.que === 'administrativo' && (
        <HojaAdministrativo
          lados={lados}
          actual={administrativo}
          onAplicar={(a) => cambiar({ administrativo: a })}
          onQuitar={() => {
            cambiar({ administrativo: null })
            setHoja(null)
          }}
          onCerrar={() => setHoja(null)}
        />
      )}
      {hoja?.que === 'confirmar' && (
        <Confirmar
          titulo={publicado ? 'Confirmar cambios' : 'Confirmar publicación'}
          confirmar={publicado ? 'Guardar cambios' : 'Publicar resultado'}
          cancelar="Volver a revisar"
          bloqueo={cambio && 'Llegaron cambios de otra sesión a este partido. Vuelve a revisar; tu borrador se conserva.'}
          onConfirmar={publicar}
          onCerrar={() => setHoja(null)}
        >
          <p className="adm-nota">{[partido.jornada ? `Jornada ${partido.jornada}` : etiquetaPartido(partido), partido.cancha].filter(Boolean).join(' · ')}</p>
          {administrativo && (
            <p className="adm-alerta">
              Resultado administrativo por {equipo(administrativo.responsableId).nombre}: {administrativo.motivo}. Los goles del 2–0 no se le cuentan a nadie.
            </p>
          )}
          {lados.map(resumen)}
          {empateGlobal && (
            <p>
              <strong>
                Penales: {penales.local} – {penales.visitante}
              </strong>
            </p>
          )}
          {lados.filter(sinDato).map((id) => (
            <p key={id} className="adm-alerta">
              Se publicará con 0 goles para {equipo(id).nombre}, que no tiene captura ni goles en vivo.
            </p>
          ))}
          {faltan
            .filter((id) => !sinDato(id))
            .map((id) => (
              <p key={id} className="adm-alerta">
                {equipo(id).nombre} no envió su captura. Verifica el acta antes de confirmar.
              </p>
            ))}
          {mismosEquipos(partido, visto.vivo) && visto.vivo!.estado !== 'final' && <p className="adm-alerta">El marcador en vivo sigue abierto: el partido no se ha terminado.</p>}
          <p>
            {publicado
              ? 'Se actualizan la tabla y las estadísticas del sitio.'
              : `Al publicar se cierran las capturas de ambos equipos.${visto.vivo ? ' Se retira el marcador en vivo.' : ''}`}
          </p>
        </Confirmar>
      )}
      {hoja?.que === 'quitar' && (
        <Confirmar
          titulo="¿Quitar el resultado?"
          confirmar="Quitar resultado"
          destructiva
          bloqueo={cambio && 'Llegaron cambios de otra sesión a este partido. Cierra y revísalos primero.'}
          onConfirmar={async () => {
            await quitarResultado(torneo.id, visto)
            setGuardado(true)
            avisar('Resultado quitado')
            onCerrar()
          }}
          onCerrar={() => setHoja(null)}
        >
          <p>El partido vuelve a programado y sale de la tabla y las estadísticas. Se borran sus goles y tarjetas, y los delegados pueden capturar de nuevo.</p>
        </Confirmar>
      )}
      {hoja?.que === 'salir' && (
        <HojaConfirmar titulo="¿Salir de la revisión?" confirmar="Salir sin guardar" cancelar="Seguir revisando" destructiva onConfirmar={onCerrar} onCerrar={() => setHoja(null)}>
          <p>Se perderán los cambios de este borrador.</p>
        </HojaConfirmar>
      )}
      {hoja?.que === 'cambios' && (
        <HojaConfirmar
          titulo="Cambios de otra sesión"
          confirmar="Usar lo más reciente"
          cancelar="Volver"
          otra={{
            texto: 'Conservar mi borrador',
            alTocar: () => {
              conservar()
              setHoja(null)
            },
          }}
          onConfirmar={usarNuevo}
          onCerrar={() => setHoja(null)}
        >
          <Reciente actual={actual} />
          <p>“Usar lo más reciente” reemplaza tu borrador. “Conservar mi borrador” deja lo que escribiste para que lo compares y publiques.</p>
        </HojaConfirmar>
      )}
    </div>
  )
}

/** Cómo quedó el partido en el servidor. */
function Reciente({ actual }: { actual: VistoAlCapturar }) {
  const { equipo } = useTorneo()
  const { partido, capturas, vivo } = actual
  const b = borradorInicial(actual)
  const m = marcador({ ...partido, estado: b.administrativo ? 'administrativo' : 'finalizado', eventos: b.goles.map((g) => g.evento) })
  return (
    <>
      <p>
        {estaPublicado(partido)
          ? 'El resultado está publicado.'
          : [cuantos(capturas.length, 'captura enviada', 'capturas enviadas'), vivo && 'marcador en vivo abierto'].filter(Boolean).join(' y ') + '.'}
      </p>
      {[partido.localId, partido.visitanteId].map((id, i) => (
        <p key={id} className="adm-recuento">
          <span>{equipo(id).nombre}</span>
          <span>{fuenteDe(actual, id) || b.administrativo ? (i ? m.visitante : m.local) : '—'}</span>
        </p>
      ))}
    </>
  )
}

interface PropsGol {
  equipoId: string
  /** Sin él, es un gol nuevo. */
  gol?: Gol
  conTiempoExtra: boolean
  suspendidos: Set<string>
  onGuardar: (gol: Gol) => void
  onEliminar: () => void
  onCerrar: () => void
}

function HojaGolRevision({ equipoId, gol, conTiempoExtra, suspendidos, onGuardar, onEliminar, onCerrar }: PropsGol) {
  const { equipo } = useTorneo()
  const [g, setG] = useState<Gol>(gol ?? { tipo: 'gol', equipoId })
  function elegir(valor: string) {
    if (valor === AUTOGOL) return setG({ ...g, autogol: true, jugadorId: undefined, asistenciaId: undefined })
    const jugadorId = valor || undefined
    // Nadie se asiste a sí mismo.
    setG({ ...g, autogol: undefined, jugadorId, asistenciaId: g.asistenciaId === jugadorId ? undefined : g.asistenciaId })
  }
  return (
    <HojaForm
      titulo={gol ? 'Editar gol' : 'Agregar gol'}
      guardar={gol ? 'Guardar gol' : 'Agregar gol'}
      local
      onEnviar={() => onGuardar(g)}
      onCerrar={onCerrar}
      pie={
        gol && (
          <button type="button" className="hoja-quitar" onClick={onEliminar}>
            Eliminar gol
          </button>
        )
      }
    >
      <p>
        <strong>{equipo(equipoId).nombre}</strong>
      </p>
      <label className="hoja-campo">
        <span>Anotó</span>
        <select data-foco value={g.autogol ? AUTOGOL : (g.jugadorId ?? '')} onChange={(e) => elegir(e.target.value)}>
          <option value="">Sin autor registrado</option>
          <OpcionesJugador equipoId={equipoId} elegido={g.jugadorId} suspendidos={suspendidos} />
          <option value={AUTOGOL}>Autogol a favor</option>
        </select>
      </label>
      {!g.autogol && (
        <label className="hoja-campo">
          <span>Asistencia</span>
          <select value={g.asistenciaId ?? ''} onChange={(e) => setG({ ...g, asistenciaId: e.target.value || undefined })}>
            <option value="">Sin asistencia</option>
            <OpcionesJugador equipoId={equipoId} elegido={g.asistenciaId} excluir={g.jugadorId} suspendidos={suspendidos} />
          </select>
        </label>
      )}
      {conTiempoExtra && (
        <label className="hoja-casilla">
          <input type="checkbox" checked={!!g.tiempoExtra} onChange={(e) => setG({ ...g, tiempoExtra: e.target.checked || undefined })} />
          Gol en tiempo extra
        </label>
      )}
    </HojaForm>
  )
}

function HojaTarjetaRevision({
  equipoId,
  tarjeta,
  suspendidos,
  onGuardar,
  onEliminar,
  onCerrar,
}: Pick<PropsGol, 'equipoId' | 'suspendidos' | 'onEliminar' | 'onCerrar'> & { tarjeta?: Tarjeta; onGuardar: (t: Tarjeta) => void }) {
  const { equipo } = useTorneo()
  const [t, setT] = useState<Tarjeta>(tarjeta ?? { tipo: 'amarilla', equipoId, jugadorId: '' })
  return (
    <HojaForm
      titulo={tarjeta ? 'Editar tarjeta' : 'Agregar tarjeta'}
      guardar={tarjeta ? 'Guardar tarjeta' : 'Agregar tarjeta'}
      local
      onEnviar={() => {
        if (!t.jugadorId) throw new ErrorValidacion('Elige a qué jugador es la tarjeta.')
        onGuardar(t)
      }}
      onCerrar={onCerrar}
      pie={
        tarjeta && (
          <button type="button" className="hoja-quitar" onClick={onEliminar}>
            Eliminar tarjeta
          </button>
        )
      }
    >
      <p>
        <strong>{equipo(equipoId).nombre}</strong>
      </p>
      <label className="hoja-campo">
        <span>Tarjeta</span>
        <select value={t.tipo} onChange={(e) => setT({ tipo: e.target.value as Tarjeta['tipo'], equipoId, jugadorId: t.jugadorId })}>
          <option value="amarilla">Amarilla</option>
          <option value="roja">{t.tipo === 'roja' && t.dobleAmarilla ? 'Roja (doble amarilla)' : 'Roja'}</option>
        </select>
      </label>
      <label className="hoja-campo">
        <span>Jugador</span>
        <select data-foco value={t.jugadorId} onChange={(e) => setT({ ...t, jugadorId: e.target.value })}>
          <option value="">¿A quién?</option>
          <OpcionesJugador equipoId={equipoId} elegido={t.jugadorId} suspendidos={suspendidos} />
        </select>
      </label>
    </HojaForm>
  )
}

interface PropsAdministrativo {
  lados: string[]
  actual: Borrador['administrativo']
  onAplicar: (a: NonNullable<Borrador['administrativo']>) => void
  onQuitar: () => void
  onCerrar: () => void
}

function HojaAdministrativo({ lados, actual, onAplicar, onQuitar, onCerrar }: PropsAdministrativo) {
  const { equipo } = useTorneo()
  const [responsableId, setResponsableId] = useState(actual?.responsableId ?? lados[0])
  const [motivo, setMotivo] = useState(actual?.motivo ?? '')
  return (
    <HojaForm
      titulo="Resultado administrativo"
      guardar="Aplicar al borrador"
      local
      onEnviar={() => {
        if (!motivo.trim()) throw new ErrorValidacion('Escribe el motivo del resultado administrativo.')
        onAplicar({ responsableId, motivo: motivo.trim() })
      }}
      onCerrar={onCerrar}
      pie={
        actual && (
          <button type="button" className="hoja-quitar" onClick={onQuitar}>
            Volver al marcador de campo
          </button>
        )
      }
    >
      <p>El rival gana 2–0. Se conservan las tarjetas y se excluyen los goles individuales.</p>
      <label className="hoja-campo">
        <span>Equipo responsable</span>
        <select value={responsableId} onChange={(e) => setResponsableId(e.target.value)}>
          {lados.map((id) => (
            <option key={id} value={id}>
              {equipo(id).nombre}
            </option>
          ))}
        </select>
      </label>
      <label className="hoja-campo">
        <span>Motivo</span>
        <input data-foco value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={80} placeholder="Ej. No se presentó" />
      </label>
    </HojaForm>
  )
}
