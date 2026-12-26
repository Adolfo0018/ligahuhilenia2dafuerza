import { useState } from 'react'
import { useTorneo } from '../../lib/contexto'
import { cambiarMisGoles, cambiarPeriodo, marcadorEnVivo, textoEnVivo, useAhora, type EnVivo, type GolEnVivo } from '../../lib/envivo'
import { etiquetaJugador, porNumero } from '../../lib/formato'
import type { Equipo } from '../../types'
import { tituloPartido, type PartidoDelegado } from './partidos'
import { HojaConfirmar } from './HojaConfirmar'
import { HojaGol } from './HojaGol'
import { Marcador } from './Marcador'
import { useOperacion } from './useOperacion'

/** Con más jugadores, los botones se desplazan dentro de su recuadro para no alejar los goles ni el cambio de periodo. */
const JUGADORES_A_LA_VISTA = 10

interface Props {
  dato: PartidoDelegado
  vivo: EnVivo
  equipo: Equipo
  onCapturar: () => void
}

export function MarcadorDelegado({ dato, vivo, equipo, onCapturar }: Props) {
  const { torneo, jugador } = useTorneo()
  const { partido, captura, puedeCapturar } = dato
  const terminado = vivo.estado === 'final'
  const ahora = useAhora(!terminado)
  const { operar, guardando, aviso } = useOperacion()
  /** El gol abierto, con la lista como estaba al abrirlo. */
  const [abierto, setAbierto] = useState<{ i: number; visto: GolEnVivo[] } | null>(null)
  const [terminando, setTerminando] = useState(false)

  const m = marcadorEnVivo(vivo)
  const goles = equipo.id === vivo.localId ? vivo.golesLocal : vivo.golesVisitante
  const plantel = torneo.jugadores.filter((j) => j.equipoId === equipo.id).sort(porNumero)
  const porIdentificar = goles.filter((g) => !g.jugadorId).length
  const nombre = (id: string) => {
    const j = jugador(id)
    return j ? etiquetaJugador(j) : 'Jugador que ya no está en el plantel'
  }
  const sumar = (gol: GolEnVivo, quien: string) => operar(() => cambiarMisGoles(vivo, equipo.id, { tipo: 'sumar', gol }), `Gol sumado: ${quien}`)

  return (
    <>
      <section className="dlg-destacado dlg-destacado-plano" aria-label="Marcador en vivo">
        <p className="dlg-periodo">
          {!terminado && <span aria-hidden="true">● </span>}
          {terminado ? '' : 'En vivo · '}
          {textoEnVivo(vivo, ahora)}
        </p>
        <Marcador partido={partido}>
          <span className="dlg-goles" role="status" aria-label={`Marcador: local ${m.local}, visitante ${m.visitante}`}>
            {m.local} – {m.visitante}
          </span>
        </Marcador>
        <p className="dlg-pie">{[tituloPartido(partido), partido.cancha, 'Marcador provisional'].filter(Boolean).join(' · ')}</p>
      </section>

      <div className="dlg-cuerpo">
        {!terminado && (
          <section>
            <h2 className="dlg-subtitulo">¿Quién anotó para {equipo.nombre}?</h2>
            <div className={plantel.length > JUGADORES_A_LA_VISTA ? 'dlg-anotadores dlg-anotadores-largo' : 'dlg-anotadores'}>
              {plantel.map((j) => (
                <button key={j.id} type="button" className="dlg-dorado" disabled={guardando} onClick={() => sumar({ jugadorId: j.id }, etiquetaJugador(j))}>
                  {etiquetaJugador(j)}
                </button>
              ))}
              {plantel.length <= JUGADORES_A_LA_VISTA && <SinIdentificar disabled={guardando} onClick={() => sumar({}, 'sin identificar')} />}
            </div>
            {plantel.length > JUGADORES_A_LA_VISTA && <SinIdentificar disabled={guardando} onClick={() => sumar({}, 'sin identificar')} />}
            {/* Siempre ocupa su lugar: si apareciera de golpe, movería los botones bajo el dedo. */}
            <div className="dlg-aviso">{aviso ?? <p className="nota">Cada toque suma un gol. Puedes editar la asistencia.</p>}</div>
          </section>
        )}

        <section>
          <div className="dlg-fila-titulo">
            <h2 className="dlg-titulo">
              Goles de {equipo.nombre} · {goles.length}
            </h2>
            {porIdentificar > 0 && <span className="dlg-chip dlg-chip-pendiente">{porIdentificar} por identificar</span>}
          </div>
          {!goles.length && <p className="nota">Todavía no hay goles de tu equipo.</p>}
          <ul className="dlg-lista">
            {goles
              .map((g, i) => ({ g, i }))
              .reverse()
              .map(({ g, i }) => (
                <li key={i} className="dlg-evento">
                  <span className={g.jugadorId ? 'dlg-orden' : 'dlg-orden dlg-orden-pendiente'}>{i + 1}</span>
                  <div>
                    <strong>{g.jugadorId ? nombre(g.jugadorId) : 'Falta anotador'}</strong>
                    <span>{g.asistenciaId ? `Asistencia de ${nombre(g.asistenciaId)}` : 'Sin asistencia'}</span>
                  </div>
                  {!terminado && (
                    <button type="button" className="dlg-enlace" aria-label={`${g.jugadorId ? 'Editar' : 'Completar'} gol ${i + 1}`} onClick={() => setAbierto({ i, visto: goles })}>
                      {g.jugadorId ? 'Editar' : 'Completar'}
                    </button>
                  )}
                </li>
              ))}
          </ul>
        </section>

        {terminado ? (
          <section className="dlg-bloque">
            {captura ? (
              <p className="nota">Ya enviaste tu captura; el administrador la revisa y publica el resultado.</p>
            ) : (
              <p className="nota">Final confirmado. Completa los goles, agrega las tarjetas y envía tu captura. Solo el administrador puede reabrir el marcador.</p>
            )}
            {puedeCapturar && (
              <button type="button" className="dlg-dorado dlg-ancho" onClick={onCapturar}>
                {captura ? 'Corregir mi captura' : 'Completar captura'}
              </button>
            )}
          </section>
        ) : (
          <div className="dlg-periodos">
            {vivo.estado === 'primer' && (
              <button type="button" className="dlg-suave" disabled={guardando} onClick={() => operar(() => cambiarPeriodo(vivo, 'medio'), 'Medio tiempo')}>
                Medio tiempo
              </button>
            )}
            {vivo.estado === 'medio' && (
              <button type="button" className="dlg-suave" disabled={guardando} onClick={() => operar(() => cambiarPeriodo(vivo, 'segundo'), 'Segundo tiempo iniciado')}>
                Iniciar 2.º tiempo
              </button>
            )}
            {vivo.estado !== 'medio' && (
              <button type="button" className="dlg-peligro" disabled={guardando} onClick={() => setTerminando(true)}>
                Terminar partido
              </button>
            )}
          </div>
        )}
      </div>

      {abierto && (
        <HojaGol
          titulo={`Gol ${abierto.i + 1} de ${equipo.nombre}`}
          equipoId={equipo.id}
          gol={abierto.visto[abierto.i]}
          enVivo
          onGuardar={({ jugadorId, asistenciaId }) => cambiarMisGoles(vivo, equipo.id, { tipo: 'cambiar', ...abierto, gol: { jugadorId, asistenciaId } })}
          onQuitar={() => cambiarMisGoles(vivo, equipo.id, { tipo: 'quitar', ...abierto })}
          onCerrar={() => setAbierto(null)}
        />
      )}
      {terminando && (
        <HojaConfirmar
          titulo="¿Terminar el partido?"
          confirmar={`Terminar ${m.local} – ${m.visitante}`}
          cancelar="Seguir jugando"
          destructiva
          bloqueo={terminado && 'El otro delegado ya terminó el partido.'}
          onConfirmar={() => cambiarPeriodo(vivo, 'final')}
          onCerrar={() => setTerminando(false)}
        >
          <Marcador partido={partido}>
            <span className="dlg-goles">
              {m.local} – {m.visitante}
            </span>
          </Marcador>
          <p>El marcador en vivo se cierra para los dos delegados y solo el administrador puede reabrirlo. Después completas tu captura.</p>
        </HojaConfirmar>
      )}
    </>
  )
}

const SinIdentificar = (props: { disabled: boolean; onClick: () => void }) => (
  <button type="button" className="dlg-suave dlg-sin-identificar" {...props}>
    Sin identificar
  </button>
)
