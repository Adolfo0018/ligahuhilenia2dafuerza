import { useMemo, useState, type FormEvent } from 'react'
import { useTorneo } from '../../lib/contexto'
import { guardarCaptura } from '../../lib/delegados'
import { suspendidosEn } from '../../lib/estadisticas'
import { etiquetaJugador, etiquetaPartido, huella } from '../../lib/formato'
import { estaPublicado } from '../../lib/partidos'
import type { Captura, Equipo, Evento } from '../../types'
import { normalizarTarjetas, type Gol, type Tarjeta } from '../CapturaResultado'
import { nuevoId } from '../utilidades'
import { borradorDe, enConflicto, esVueltaFinal, eventosDe, leerTanda, origenDe, problemaDelBorrador, sinEnviar, type Borrador } from './borrador'
import { Hoja } from './Hoja'
import { HojaConfirmar } from './HojaConfirmar'
import { HojaGol, OpcionesJugador, type DatosGol } from './HojaGol'
import type { PartidoDelegado } from './partidos'
import { useOperacion } from './useOperacion'

interface Props {
  dato: PartidoDelegado
  equipo: Equipo
  uid: string
  borrador?: Borrador
  onBorrador: (b: Borrador | undefined) => void
  onEnviada: () => void
}

/** `clave` null es un evento nuevo. */
type Abierta = { que: 'gol' | 'tarjeta'; clave: string | null } | { que: 'revision' | 'descartar' } | { que: 'comparar'; guardada?: Captura }

const NOMBRE_TARJETA = (t: Tarjeta) => (t.tipo === 'amarilla' ? 'Amarilla' : t.dobleAmarilla ? 'Roja por doble amarilla' : 'Roja')

export function CapturaDelegado({ dato, equipo, uid, borrador, onBorrador, onEnviada }: Props) {
  const { torneo, equipo: buscarEquipo, jugador } = useTorneo()
  const { partido, captura, vivo } = dato
  const [abierta, setAbierta] = useState<(Abierta & { con: Borrador }) | null>(null)
  const [error, setError] = useState('')

  const origen = origenDe(equipo.id, captura, vivo)
  const base = huella(origen)
  // Mientras no edite nada, se ve siempre lo último guardado o marcado en vivo.
  const inicial = useMemo(() => borradorDe(origen), [base])
  // Con una hoja abierta queda fijo lo que se veía al abrirla, aunque llegue otra versión.
  const b = abierta?.con ?? borrador ?? inicial
  const conTanda = esVueltaFinal(partido)
  const publicado = estaPublicado(partido)
  const bloqueada = publicado || !!captura?.cerrada
  const pendiente = sinEnviar(borrador, captura)
  const conflicto = !bloqueada && enConflicto(b, captura)
  const suspendidos = useMemo(() => suspendidosEn(torneo, partido), [torneo, partido])
  const rival = buscarEquipo(partido.localId === equipo.id ? partido.visitanteId : partido.localId)

  const nombre = (id?: string) => {
    if (!id) return ''
    const j = jugador(id)
    return j ? etiquetaJugador(j) : 'Jugador que ya no está en el plantel'
  }
  const quienAnoto = (g: Gol) => (g.autogol ? 'Autogol a favor' : nombre(g.jugadorId) || 'Falta anotador')
  const detalleGol = (g: Gol) =>
    [g.autogol ? 'Del equipo rival' : g.asistenciaId ? `Asistencia de ${nombre(g.asistenciaId)}` : 'Sin asistencia', g.tiempoExtra && 'Tiempo extra'].filter(Boolean).join(' · ')

  const abrir = (a: Abierta) => setAbierta({ ...a, con: b })
  function cambiar(cambio: Partial<Borrador>) {
    setError('')
    onBorrador({ ...b, ...cambio })
  }
  function guardarGol(clave: string | null, datos: DatosGol) {
    const evento: Gol = { tipo: 'gol', equipoId: equipo.id, ...datos }
    cambiar({ goles: clave ? b.goles.map((g) => (g.clave === clave ? { clave, evento } : g)) : [...b.goles, { clave: nuevoId('r'), evento }] })
  }
  function guardarTarjeta(clave: string | null, evento: Tarjeta) {
    cambiar({ tarjetas: clave ? b.tarjetas.map((t) => (t.clave === clave ? { clave, evento } : t)) : [...b.tarjetas, { clave: nuevoId('r'), evento }] })
  }
  function revisar() {
    if (conflicto) return abrir({ que: 'comparar', guardada: captura })
    const problema = problemaDelBorrador(b, conTanda)
    setError(problema ?? '')
    if (!problema) abrir({ que: 'revision' })
  }

  const usados = new Set(eventosDe(b).flatMap((e) => [e.jugadorId, e.tipo === 'gol' ? e.asistenciaId : undefined]))
  const conSuspension = torneo.jugadores.filter((j) => suspendidos.has(j.id) && usados.has(j.id)).map((j) => j.nombre)
  const avisoSuspendidos = conSuspension.length > 0 && (
    <p className="mensaje mensaje-error" role="status">
      {conSuspension.length === 1 ? `${conSuspension[0]} estaba suspendido` : `${conSuspension.join(', ')} estaban suspendidos`} para este partido. Puedes enviar de todos modos.
    </p>
  )

  const golAbierto = abierta?.que === 'gol' ? b.goles.findIndex((g) => g.clave === abierta.clave) : -1
  const tarjetaAbierta = abierta?.que === 'tarjeta' ? b.tarjetas.find((t) => t.clave === abierta.clave) : undefined

  return (
    <>
      <h2 className="dlg-banda">
        {etiquetaPartido(partido)} · {buscarEquipo(partido.localId).nombre} vs. {buscarEquipo(partido.visitanteId).nombre} · Captura
      </h2>
      <div className="dlg-cuerpo">
        {publicado ? (
          <p className="mensaje mensaje-error" role="status">
            El administrador ya publicó el resultado de este partido, así que la captura quedó cerrada.
            {pendiente && ' Lo que habías escrito sigue aquí para consultarlo, pero no se envió.'}
          </p>
        ) : (
          <p className="nota">
            Registra solo los datos de tu equipo. El delegado de {rival.nombre} captura los suyos.
            {origen.de === 'vivo' && !borrador && ' Los goles vienen del marcador en vivo.'}
          </p>
        )}
        {!bloqueada && pendiente && borrador.base !== base && (
          <div className="mensaje mensaje-info dlg-cambio" role="status">
            {captura
              ? 'Tu captura guardada cambió mientras editabas.'
              : borrador.version
                ? 'La captura que corregías ya no existe.'
                : 'El marcador en vivo cambió mientras editabas.'}
            {conflicto && (
              <button type="button" className="dlg-enlace" onClick={() => abrir({ que: 'comparar', guardada: captura })}>
                Comparar
              </button>
            )}
            <button type="button" className="dlg-enlace" onClick={() => abrir({ que: 'descartar' })}>
              Usar {captura ? 'la guardada' : 'el marcador'}
            </button>
          </div>
        )}
        {!bloqueada && vivo && vivo.estado !== 'final' && (
          <p className="nota">El marcador en vivo sigue abierto. Enviar tu captura no lo termina.</p>
        )}

        <section>
          <div className="dlg-fila-titulo">
            <h3 className="dlg-titulo">Goles · {b.goles.length}</h3>
            {!bloqueada && (
              <button type="button" className="dlg-suave" onClick={() => abrir({ que: 'gol', clave: null })}>
                + Gol
              </button>
            )}
          </div>
          {!b.goles.length && <p className="nota">Sin goles de tu equipo.</p>}
          <ul className="dlg-lista">
            {b.goles.map(({ clave, evento }, i) => {
              const falta = !evento.jugadorId && !evento.autogol
              return (
                <li key={clave} className="dlg-evento">
                  <span className={falta ? 'dlg-orden dlg-orden-pendiente' : 'dlg-orden'}>{i + 1}</span>
                  <div>
                    <strong>{quienAnoto(evento)}</strong>
                    <span>{detalleGol(evento)}</span>
                  </div>
                  {!bloqueada && (
                    <button type="button" className="dlg-enlace" aria-label={`${falta ? 'Completar' : 'Editar'} gol ${i + 1}`} onClick={() => abrir({ que: 'gol', clave })}>
                      {falta ? 'Completar' : 'Editar'}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </section>

        <section>
          <div className="dlg-fila-titulo">
            <h3 className="dlg-titulo">Tarjetas · {b.tarjetas.length}</h3>
            {!bloqueada && (
              <button type="button" className="dlg-suave" onClick={() => abrir({ que: 'tarjeta', clave: null })}>
                + Tarjeta
              </button>
            )}
          </div>
          {!b.tarjetas.length && <p className="nota">Sin tarjetas de tu equipo.</p>}
          <ul className="dlg-lista">
            {b.tarjetas.map(({ clave, evento }, i) => (
              <li key={clave} className="dlg-evento">
                <span className={`dlg-tarjeta dlg-tarjeta-${evento.tipo}`} aria-hidden="true" />
                <div>
                  <strong>{nombre(evento.jugadorId) || 'Falta jugador'}</strong>
                  <span>{NOMBRE_TARJETA(evento)}</span>
                </div>
                {!bloqueada && (
                  <button type="button" className="dlg-enlace" aria-label={`Editar tarjeta ${i + 1}`} onClick={() => abrir({ que: 'tarjeta', clave })}>
                    Editar
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>

        {conTanda && (
          <label className="dlg-campo">
            <span>Penales que anotó tu equipo en la tanda</span>
            <input inputMode="numeric" maxLength={6} value={b.penales} disabled={bloqueada} onChange={(e) => cambiar({ penales: e.target.value })} aria-describedby="ayuda-tanda" />
            <small id="ayuda-tanda">De 0 a 30. Déjalo vacío si no hubo tanda. No se suman a los goles.</small>
          </label>
        )}

        {avisoSuspendidos}
        {error && (
          <p className="mensaje mensaje-error" role="alert">
            {error}
          </p>
        )}
        {!bloqueada && (
          <>
            <button type="button" className="dlg-dorado dlg-principal" onClick={revisar}>
              Revisar captura <span aria-hidden="true">→</span>
            </button>
            {pendiente && (
              <button type="button" className="dlg-peligro" onClick={() => abrir({ que: 'descartar' })}>
                Descartar mis cambios
              </button>
            )}
            <p className="nota">La liga publica el resultado después de revisar ambas capturas.</p>
          </>
        )}
      </div>

      {abierta?.que === 'gol' && !bloqueada && (
        <HojaGol
          titulo={abierta.clave ? `Gol ${golAbierto + 1} de ${equipo.nombre}` : 'Nuevo gol'}
          equipoId={equipo.id}
          gol={b.goles[golAbierto]?.evento ?? {}}
          nuevo={!abierta.clave}
          tiempoExtra={conTanda}
          suspendidos={suspendidos}
          onGuardar={({ jugadorId, asistenciaId, autogol, tiempoExtra }) => guardarGol(abierta.clave, { jugadorId, asistenciaId, autogol, tiempoExtra })}
          onQuitar={() => cambiar({ goles: b.goles.filter((g) => g.clave !== abierta.clave) })}
          onCerrar={() => setAbierta(null)}
        />
      )}
      {abierta?.que === 'tarjeta' && !bloqueada && (
        <HojaTarjeta
          equipoId={equipo.id}
          tarjeta={tarjetaAbierta?.evento}
          suspendidos={suspendidos}
          onGuardar={(t) => guardarTarjeta(abierta.clave, t)}
          onQuitar={() => cambiar({ tarjetas: b.tarjetas.filter((t) => t.clave !== abierta.clave) })}
          onCerrar={() => setAbierta(null)}
        />
      )}
      {abierta?.que === 'descartar' && (
        <HojaConfirmar
          titulo="¿Descartar tus cambios?"
          confirmar="Descartar cambios"
          cancelar="Seguir editando"
          destructiva
          onConfirmar={() => onBorrador(undefined)}
          onCerrar={() => setAbierta(null)}
        >
          <p>
            {origen.de === 'captura'
              ? 'Vuelves a ver la captura que ya enviaste. El administrador la sigue teniendo.'
              : origen.de === 'vivo'
                ? 'Vuelves a los goles del marcador en vivo.'
                : 'La captura queda vacía.'}
          </p>
        </HojaConfirmar>
      )}
      {abierta?.que === 'comparar' && (
        <HojaConfirmar
          titulo="Tu captura cambió"
          confirmar="Seguir con la mía"
          cancelar="Volver a editar"
          otra={{ texto: 'Usar la guardada', alTocar: () => abrir({ que: 'descartar' }) }}
          bloqueo={bloqueada && 'El administrador ya publicó el resultado. Ya no se puede enviar.'}
          onConfirmar={() => {
            const visto = origenDe(equipo.id, abierta.guardada, vivo)
            onBorrador({ ...b, base: huella(visto), version: visto.version })
          }}
          onCerrar={() => setAbierta(null)}
        >
          <p>Otra sesión guardó una versión distinta. No se mezclan: elige con cuál seguir.</p>
          <section className="hoja-version" aria-label="Guardada">
            <strong>Guardada</strong>
            {abierta.guardada ? (
              <>
                <Resumen eventos={abierta.guardada.eventos} quienAnoto={quienAnoto} detalleGol={detalleGol} nombre={nombre} />
                {conTanda && <Tanda penales={abierta.guardada.penales} />}
              </>
            ) : (
              <p>Ya no hay una captura guardada.</p>
            )}
          </section>
          <section className="hoja-version" aria-label="La tuya, sin enviar">
            <strong>La tuya, sin enviar</strong>
            <Resumen eventos={eventosDe(b)} quienAnoto={quienAnoto} detalleGol={detalleGol} nombre={nombre} />
            {conTanda && <Tanda penales={leerTanda(b.penales)} />}
          </section>
          <p>Si sigues con la tuya, la revisas otra vez antes de enviarla.</p>
        </HojaConfirmar>
      )}
      {abierta?.que === 'revision' && (
        <HojaConfirmar
          titulo="Revisa antes de enviar"
          confirmar={b.version ? 'Enviar corrección' : 'Enviar captura'}
          cancelar="Volver a editar"
          otra={conflicto && { texto: 'Comparar con la guardada', alTocar: () => abrir({ que: 'comparar', guardada: captura }) }}
          bloqueo={
            bloqueada
              ? 'El administrador ya publicó el resultado. Ya no se puede enviar.'
              : conflicto && 'Otra sesión cambió tu captura mientras revisabas. Tu versión sigue aquí; compárala con la guardada antes de enviar.'
          }
          onConfirmar={async () => {
            const penales = conTanda ? leerTanda(b.penales) : undefined
            const datos = { torneoId: torneo.id, partidoId: partido.id, equipoId: equipo.id, eventos: eventosDe(b), enviadoPor: uid }
            await guardarCaptura({ ...datos, ...(typeof penales === 'number' && { penales }) }, b.version)
            onEnviada()
          }}
          onCerrar={() => setAbierta(null)}
        >
          <Resumen eventos={eventosDe(b)} quienAnoto={quienAnoto} detalleGol={detalleGol} nombre={nombre} />
          {conTanda && <Tanda penales={leerTanda(b.penales)} />}
          {huella(normalizarTarjetas(b.tarjetas.map((t) => t.evento))) !== huella(b.tarjetas.map((t) => t.evento)) && (
            <p className="mensaje mensaje-info">Dos amarillas al mismo jugador se guardan como 1 amarilla y 1 roja.</p>
          )}
          {avisoSuspendidos}
          {!conflicto && <p>{b.version ? 'Reemplaza la captura que ya enviaste.' : 'Queda en revisión.'} El administrador la revisa y publica el resultado.</p>}
        </HojaConfirmar>
      )}
    </>
  )
}

function Tanda({ penales }: { penales?: number | null }) {
  return (
    <p>
      <strong>Tanda de penales:</strong> {penales ?? 'no hubo'}
    </p>
  )
}

/** Lo que se va a guardar, ya con las tarjetas normalizadas. */
function Resumen({ eventos, quienAnoto, detalleGol, nombre }: {
  eventos: Evento[]
  quienAnoto: (g: Gol) => string
  detalleGol: (g: Gol) => string
  nombre: (id?: string) => string
}) {
  const goles = eventos.filter((e): e is Gol => e.tipo === 'gol')
  const tarjetas = eventos.filter((e): e is Tarjeta => e.tipo !== 'gol')
  return (
    <div className="hoja-resumen">
      <h3>{goles.length === 1 ? '1 gol' : goles.length ? `${goles.length} goles` : 'Sin goles'}</h3>
      {goles.length > 0 && (
        <ol>
          {goles.map((g, i) => (
            <li key={i}>
              <strong>{quienAnoto(g)}</strong> <span>{detalleGol(g)}</span>
            </li>
          ))}
        </ol>
      )}
      <h3>{tarjetas.length === 1 ? '1 tarjeta' : tarjetas.length ? `${tarjetas.length} tarjetas` : 'Sin tarjetas'}</h3>
      {tarjetas.length > 0 && (
        <ul>
          {tarjetas.map((t, i) => (
            <li key={i}>
              <strong>{nombre(t.jugadorId)}</strong> <span>{NOMBRE_TARJETA(t)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function HojaTarjeta({ equipoId, tarjeta, suspendidos, onGuardar, onQuitar, onCerrar }: {
  equipoId: string
  tarjeta?: Tarjeta
  suspendidos: Set<string>
  onGuardar: (t: Tarjeta) => void
  onQuitar: () => void
  onCerrar: () => void
}) {
  const [tipo, setTipo] = useState<Tarjeta['tipo']>(tarjeta?.tipo ?? 'amarilla')
  const [jugadorId, setJugadorId] = useState(tarjeta?.jugadorId ?? '')
  const [quitando, setQuitando] = useState(false)
  const { fallar, aviso } = useOperacion()

  function enviar(e: FormEvent) {
    e.preventDefault()
    if (!jugadorId) return fallar('Elige a qué jugador es la tarjeta.')
    // Si no cambió el tipo se conserva la marca de doble amarilla.
    onGuardar(tarjeta?.tipo === tipo ? { ...tarjeta, jugadorId } : { tipo, equipoId, jugadorId })
    onCerrar()
  }

  if (quitando)
    return (
      <HojaConfirmar key="quitar" titulo="¿Quitar esta tarjeta?" confirmar="Sí, quitar tarjeta" cancelar="Volver" destructiva onConfirmar={onQuitar} onCerrar={onCerrar}>
        <p>La tarjeta sale de tu captura.</p>
      </HojaConfirmar>
    )

  return (
    <Hoja key="editar" titulo={tarjeta ? 'Editar tarjeta' : 'Nueva tarjeta'} onCerrar={onCerrar}>
      <form className="hoja-formulario" onSubmit={enviar}>
        <fieldset className="hoja-tipos">
          <legend>Tarjeta</legend>
          {(['amarilla', 'roja'] as const).map((t) => (
            <label key={t}>
              <input type="radio" name="tipo" checked={tipo === t} onChange={() => setTipo(t)} data-foco={tipo === t || undefined} />
              <span className={`dlg-tarjeta dlg-tarjeta-${t}`} aria-hidden="true" />
              {t === 'amarilla' ? 'Amarilla' : tarjeta?.tipo === 'roja' ? NOMBRE_TARJETA(tarjeta) : 'Roja'}
            </label>
          ))}
        </fieldset>
        <label className="hoja-campo">
          <span>Jugador</span>
          <select value={jugadorId} onChange={(e) => setJugadorId(e.target.value)}>
            <option value="">Elige al jugador</option>
            <OpcionesJugador equipoId={equipoId} elegido={jugadorId} suspendidos={suspendidos} />
          </select>
        </label>
        {aviso}
        <button type="submit" className="hoja-principal">
          {tarjeta ? 'Guardar cambios' : 'Agregar tarjeta'}
        </button>
        <div className="hoja-fila">
          <button type="button" className="hoja-secundario" onClick={onCerrar}>
            Cancelar
          </button>
          {tarjeta && (
            <button type="button" className="hoja-quitar" onClick={() => setQuitando(true)}>
              Quitar tarjeta
            </button>
          )}
        </div>
      </form>
    </Hoja>
  )
}
