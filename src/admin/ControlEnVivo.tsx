import { useState } from 'react'
import { Escudo } from '../components/Escudo'
import { useTorneo } from '../lib/contexto'
import {
  borrarEnVivo,
  cambiarEstado,
  cambiarGoles,
  GolIrreconocible,
  iniciarPartido,
  marcadorEnVivo,
  textoEnVivo,
  useAhora,
  useEnVivoDe,
  type EnVivo,
  type GolEnVivo,
} from '../lib/envivo'
import { suspendidosEn } from '../lib/estadisticas'
import { etiquetaJugador, etiquetaPartido } from '../lib/formato'
import { estaPublicado } from '../lib/partidos'
import type { Partido } from '../types'
import { useAdmin } from './contexto'
import { OpcionesJugador } from './delegado/HojaGol'
import { Confirmar, HojaForm, useAccion } from './piezas'
import { nuevoId } from './utilidades'

/** Un gol con la lista de su equipo como estaba al verlo: si cambió, no se toca. */
interface GolVisto {
  equipoId: string
  i: number
  visto: GolEnVivo[]
}

const golesDe = (v: EnVivo, equipoId: string) => (equipoId === v.localId ? v.golesLocal : v.golesVisitante)

/** Marcador en vivo de un partido, a pantalla completa. El administrador lleva los goles de los dos equipos. */
export function ControlEnVivo({ partido, volverA, onCerrar }: { partido: Partido; volverA: string; onCerrar: () => void }) {
  const { torneo, equipo, jugador } = useTorneo()
  const { abrir } = useAdmin()
  const vivo = useEnVivoDe(partido)
  const enJuego = !!vivo && vivo.estado !== 'final'
  const ahora = useAhora(enJuego)
  const { operar, guardando, aviso } = useAccion()
  const [hoja, setHoja] = useState<'iniciar' | 'terminar' | 'reabrir' | 'descartar' | null>(null)
  const [abierto, setAbierto] = useState<GolVisto | null>(null)
  /** El último gol que sumó esta sesión: es el único que se puede deshacer de un toque. */
  const [ultimo, setUltimo] = useState<{ equipoId: string; id: string } | null>(null)
  const m = vivo ? marcadorEnVivo(vivo) : { local: 0, visitante: 0 }
  const lados = [partido.localId, partido.visitanteId]
  const publicado = estaPublicado(partido)
  const nombre = (id: string) => {
    const j = jugador(id)
    return j ? etiquetaJugador(j) : 'Jugador que ya no está en el plantel'
  }
  const goles = vivo ? lados.flatMap((equipoId) => golesDe(vivo, equipoId).map((g, i) => ({ g, i, equipoId }))) : []
  const cerrarHoja = () => setHoja(null)

  const sumar = (v: EnVivo, equipoId: string) =>
    operar(async () => {
      const id = nuevoId('gol')
      // Si este no se confirma, tampoco se ofrece deshacer el anterior: parecería que es este.
      setUltimo(null)
      await cambiarGoles(v, equipoId, { tipo: 'sumar', gol: { id } })
      setUltimo({ equipoId, id })
    }, 'Gol sumado')
  const deshacer = (v: EnVivo, { equipoId, id }: { equipoId: string; id: string }) =>
    operar(async () => {
      await cambiarGoles(v, equipoId, { tipo: 'deshacer', id }).catch((e) => {
        if (e instanceof GolIrreconocible) setUltimo(null)
        throw e
      })
      setUltimo(null)
    }, 'Gol deshecho')

  return (
    <div className="adm-control">
      <div className="adm-regreso">
        <button type="button" className="adm-plano adm-volver" onClick={onCerrar}>
          ‹ {volverA}
        </button>
        <span>{[partido.jornada ? `Jornada ${partido.jornada}` : etiquetaPartido(partido), partido.cancha].filter(Boolean).join(' · ')}</span>
      </div>
      <h2 className="adm-titulo">Control en vivo</h2>

      <div className="adm-lista adm-bloque">
        <section className="adm-tarjeta adm-vivo" aria-label="Marcador en vivo">
          <span className={`adm-reloj${enJuego ? '' : ' adm-reloj-final'}`}>{vivo ? textoEnVivo(vivo, ahora) : publicado ? 'Resultado publicado' : 'Sin iniciar'}</span>
          <div className="adm-duelo">
            {lados.map((id, i) => (
              <div key={id} style={{ order: i * 2 }}>
                <Escudo equipo={equipo(id)} />
                <strong>{equipo(id).nombre}</strong>
              </div>
            ))}
            <output style={{ order: 1 }} aria-label={`Marcador: local ${m.local}, visitante ${m.visitante}`}>
              {m.local} – {m.visitante}
            </output>
          </div>
          {vivo && (
            <div className="adm-acciones">
              {lados.map((id) => (
                <button key={id} type="button" className="adm-dorado" onClick={() => sumar(vivo, id)} disabled={guardando}>
                  + Gol de {equipo(id).nombre}
                </button>
              ))}
            </div>
          )}
          <p className="adm-nota">
            {vivo
              ? 'Marcador provisional · Toca un gol para editarlo'
              : publicado
                ? 'Este partido ya tiene resultado publicado.'
                : 'Tú o cualquiera de los dos delegados pueden iniciarlo. Cada delegado suma los goles de su equipo.'}
          </p>
        </section>

        {aviso}
        {vivo && ultimo && (
          <div className="adm-deshacer" role="status">
            <span>Gol de {equipo(ultimo.equipoId).nombre}</span>
            <button type="button" className="adm-plano" onClick={() => deshacer(vivo, ultimo)} disabled={guardando}>
              Deshacer
            </button>
          </div>
        )}

        {vivo && (
          <section className="adm-tarjeta">
            <h3 className="adm-subtitulo">Goles del partido</h3>
            {!goles.length && <p className="adm-nota">Aún no hay goles.</p>}
            {goles.map(({ g, i, equipoId }) => (
              <button
                key={`${equipoId}${i}`}
                type="button"
                className="adm-evento"
                aria-label={`Editar gol ${i + 1} de ${equipo(equipoId).nombre}`}
                onClick={() => setAbierto({ equipoId, i, visto: golesDe(vivo, equipoId) })}
              >
                <Escudo equipo={equipo(equipoId)} />
                <div>
                  <strong>{g.jugadorId ? nombre(g.jugadorId) : 'Falta el goleador'}</strong>
                  <small>
                    {equipo(equipoId).nombre} · {g.asistenciaId ? `Asistencia de ${nombre(g.asistenciaId)}` : 'Sin asistencia'}
                  </small>
                </div>
              </button>
            ))}
          </section>
        )}

        {!vivo && !publicado && (
          <button type="button" className="adm-primario" onClick={() => setHoja('iniciar')}>
            Iniciar partido
          </button>
        )}
        {vivo?.estado === 'primer' && (
          <button type="button" className="adm-primario" disabled={guardando} onClick={() => operar(() => cambiarEstado(vivo, 'medio'), 'Medio tiempo')}>
            Medio tiempo
          </button>
        )}
        {vivo?.estado === 'medio' && (
          <button type="button" className="adm-primario" disabled={guardando} onClick={() => operar(() => cambiarEstado(vivo, 'segundo'), '2.º tiempo iniciado')}>
            Iniciar 2.º tiempo
          </button>
        )}
        {(vivo?.estado === 'primer' || vivo?.estado === 'segundo') && (
          <button type="button" className="adm-peligro" disabled={guardando} onClick={() => setHoja('terminar')}>
            Terminar partido
          </button>
        )}
        {vivo?.estado === 'final' && (
          <>
            <button type="button" className="adm-dorado" onClick={() => abrir({ partidoId: partido.id, que: 'revision' })}>
              Revisar y publicar
            </button>
            <button type="button" className="adm-suave" onClick={() => setHoja('reabrir')}>
              Reabrir en vivo
            </button>
          </>
        )}
        {vivo && (
          <button type="button" className="adm-plano adm-peligro" onClick={() => setHoja('descartar')}>
            Quitar en vivo
          </button>
        )}
      </div>

      {hoja === 'iniciar' && (
        <Confirmar titulo="¿Iniciar el partido?" confirmar="Iniciar partido" onConfirmar={() => iniciarPartido(torneo.id, partido)} onCerrar={cerrarHoja}>
          <p>El marcador en vivo se verá en el sitio desde este momento.</p>
        </Confirmar>
      )}
      {hoja === 'terminar' && vivo && (
        <Confirmar
          titulo="¿Terminar el partido?"
          confirmar={`Terminar ${m.local} – ${m.visitante}`}
          cancelar="Seguir jugando"
          destructiva
          bloqueo={!enJuego && 'El partido ya se terminó en otra sesión.'}
          onConfirmar={() => cambiarEstado(vivo, 'final')}
          onCerrar={cerrarHoja}
        >
          <p>El marcador quedará pendiente de revisión y los delegados ya no podrán cambiarlo. No se publica solo.</p>
        </Confirmar>
      )}
      {hoja === 'reabrir' && vivo && (
        <Confirmar titulo="¿Reabrir el partido?" confirmar="Reabrir en vivo" onConfirmar={() => cambiarEstado(vivo, 'segundo')} onCerrar={cerrarHoja}>
          <p>Vuelve al 2.º tiempo con los mismos goles y el sitio lo muestra en vivo otra vez. Los delegados podrán sumar goles.</p>
        </Confirmar>
      )}
      {hoja === 'descartar' && vivo && <ConfirmarQuitarVivo vivo={vivo} onCerrar={cerrarHoja} />}
      {abierto && vivo && <HojaGolEnVivo vivo={vivo} dato={abierto} partido={partido} onCambio={() => abierto.visto[abierto.i].id === ultimo?.id && setUltimo(null)} onCerrar={() => setAbierto(null)} />}
    </div>
  )
}

export function ConfirmarQuitarVivo({ vivo, onCerrar }: { vivo: EnVivo; onCerrar: () => void }) {
  const { avisar } = useAdmin()
  const m = marcadorEnVivo(vivo)
  return (
    <Confirmar
      titulo="¿Quitar el marcador en vivo?"
      confirmar="Quitar en vivo"
      destructiva
      onConfirmar={async () => {
        await borrarEnVivo(vivo.id)
        avisar('Marcador en vivo quitado')
      }}
      onCerrar={onCerrar}
    >
      <p>
        Se borran los goles del marcador ({m.local} – {m.visitante}) y deja de verse en el sitio. Las capturas de los delegados se conservan.
      </p>
    </Confirmar>
  )
}

function HojaGolEnVivo({ vivo, dato, partido, onCambio, onCerrar }: { vivo: EnVivo; dato: GolVisto; partido: Partido; onCambio: () => void; onCerrar: () => void }) {
  const { torneo, equipo } = useTorneo()
  const { equipoId, i, visto } = dato
  const [gol, setGol] = useState<GolEnVivo>(visto[i])
  const [quitando, setQuitando] = useState(false)
  const suspendidos = suspendidosEn(torneo, partido)
  if (quitando)
    return (
      <Confirmar
        key="quitar"
        titulo={`¿Quitar el gol ${i + 1}?`}
        confirmar="Quitar gol"
        destructiva
        onConfirmar={async () => {
          await cambiarGoles(vivo, equipoId, { tipo: 'quitar', i, visto })
          onCambio()
        }}
        onCerrar={onCerrar}
      >
        <p>El marcador bajará un gol para {equipo(equipoId).nombre}.</p>
      </Confirmar>
    )
  return (
    <HojaForm
      key="editar"
      titulo="Editar gol"
      guardar="Guardar cambios"
      onEnviar={async () => {
        await cambiarGoles(vivo, equipoId, { tipo: 'cambiar', i, visto, gol })
        onCambio()
      }}
      onCerrar={onCerrar}
      pie={
        <button type="button" className="hoja-quitar" onClick={() => setQuitando(true)}>
          Quitar gol
        </button>
      }
    >
      <p>
        <strong>{equipo(equipoId).nombre}</strong>
      </p>
      <label className="hoja-campo">
        <span>Goleador</span>
        <select
          data-foco
          value={gol.jugadorId ?? ''}
          onChange={(e) => {
            const jugadorId = e.target.value || undefined
            setGol({ jugadorId, asistenciaId: gol.asistenciaId === jugadorId ? undefined : gol.asistenciaId })
          }}
        >
          <option value="">Sin identificar</option>
          <OpcionesJugador equipoId={equipoId} elegido={gol.jugadorId} suspendidos={suspendidos} />
        </select>
      </label>
      <label className="hoja-campo">
        <span>Asistencia</span>
        <select value={gol.asistenciaId ?? ''} onChange={(e) => setGol({ ...gol, asistenciaId: e.target.value || undefined })}>
          <option value="">Sin asistencia</option>
          <OpcionesJugador equipoId={equipoId} elegido={gol.asistenciaId} excluir={gol.jugadorId} suspendidos={suspendidos} />
        </select>
      </label>
    </HojaForm>
  )
}
