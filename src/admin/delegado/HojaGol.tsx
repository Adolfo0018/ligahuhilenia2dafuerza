import { useState, type FormEvent } from 'react'
import { useTorneo } from '../../lib/contexto'
import { etiquetaJugador, porNumero } from '../../lib/formato'
import { Hoja } from './Hoja'
import { useOperacion } from './useOperacion'

const AUTOGOL = 'autogol'

export interface DatosGol {
  jugadorId?: string
  asistenciaId?: string
  autogol?: boolean
  tiempoExtra?: boolean
}

interface Props {
  /** "Gol 1 de Bodka". */
  titulo: string
  equipoId: string
  gol: DatosGol
  /** Un gol nuevo no se puede quitar. */
  nuevo?: boolean
  /** En vivo el gol puede quedar sin goleador; en la captura no, salvo un autogol a favor. */
  enVivo?: boolean
  tiempoExtra?: boolean
  suspendidos?: Set<string>
  onGuardar: (gol: DatosGol) => Promise<unknown> | void
  onQuitar?: () => Promise<unknown> | void
  onCerrar: () => void
}

/** Jugadores del equipo para un selector. Si el elegido ya no está en el plantel se conserva, con un aviso. */
export function OpcionesJugador({ equipoId, elegido, excluir, suspendidos }: { equipoId: string; elegido?: string; excluir?: string; suspendidos?: Set<string> }) {
  const { torneo } = useTorneo()
  const plantel = torneo.jugadores.filter((j) => j.equipoId === equipoId).sort(porNumero)
  return (
    <>
      {elegido && !plantel.some((j) => j.id === elegido) && <option value={elegido}>Jugador que ya no está en el plantel</option>}
      {plantel
        .filter((j) => j.id !== excluir)
        .map((j) => (
          <option key={j.id} value={j.id}>
            {etiquetaJugador(j)}
            {suspendidos?.has(j.id) ? ' · SUSPENDIDO' : ''}
          </option>
        ))}
    </>
  )
}

export function HojaGol({ titulo, equipoId, gol, nuevo, enVivo, tiempoExtra, suspendidos, onGuardar, onQuitar, onCerrar }: Props) {
  const [datos, setDatos] = useState(gol)
  const [quitando, setQuitando] = useState(false)
  const { operar, fallar, guardando, aviso } = useOperacion()
  const terminar = async (accion: () => Promise<unknown> | void) => {
    if (await operar(async () => accion())) onCerrar()
  }

  function elegirGoleador(valor: string) {
    if (valor === AUTOGOL) return setDatos({ ...datos, autogol: true, jugadorId: undefined, asistenciaId: undefined })
    const jugadorId = valor || undefined
    // Nadie se asiste a sí mismo: si el nuevo goleador era quien asistió, el gol queda sin asistencia.
    setDatos({ ...datos, autogol: undefined, jugadorId, asistenciaId: datos.asistenciaId === jugadorId ? undefined : datos.asistenciaId })
  }

  function enviar(e: FormEvent) {
    e.preventDefault()
    if (!enVivo && !datos.jugadorId && !datos.autogol) return fallar('Elige quién anotó el gol.')
    terminar(() => onGuardar(datos))
  }

  if (quitando && onQuitar) {
    return (
      <Hoja key="quitar" titulo={`¿Quitar ${titulo[0].toLowerCase()}${titulo.slice(1)}?`} ocupada={guardando} onCerrar={onCerrar}>
        <p>{enVivo ? 'El marcador bajará un gol para tu equipo.' : 'El gol sale de tu captura.'}</p>
        {aviso}
        <button type="button" className="hoja-principal hoja-destructiva" onClick={() => terminar(onQuitar)} disabled={guardando}>
          Sí, quitar gol
        </button>
        <button type="button" className="hoja-secundario" onClick={() => setQuitando(false)} disabled={guardando}>
          Volver
        </button>
      </Hoja>
    )
  }

  return (
    <Hoja key="editar" titulo={titulo} ocupada={guardando} onCerrar={onCerrar}>
      <form className="hoja-formulario" onSubmit={enviar}>
        <label className="hoja-campo">
          <span>Anotador</span>
          <select data-foco value={datos.autogol ? AUTOGOL : (datos.jugadorId ?? '')} onChange={(e) => elegirGoleador(e.target.value)}>
            <option value="">{enVivo ? 'Sin identificar' : 'Elige quién anotó'}</option>
            <OpcionesJugador equipoId={equipoId} elegido={datos.jugadorId} suspendidos={suspendidos} />
            {!enVivo && <option value={AUTOGOL}>Autogol a favor</option>}
          </select>
        </label>
        {!datos.autogol && (
          <label className="hoja-campo">
            <span>Asistencia (opcional)</span>
            <select value={datos.asistenciaId ?? ''} onChange={(e) => setDatos({ ...datos, asistenciaId: e.target.value || undefined })}>
              <option value="">Sin asistencia</option>
              <OpcionesJugador equipoId={equipoId} elegido={datos.asistenciaId} excluir={datos.jugadorId} suspendidos={suspendidos} />
            </select>
          </label>
        )}
        {tiempoExtra && (
          <label className="hoja-casilla">
            <input type="checkbox" checked={!!datos.tiempoExtra} onChange={(e) => setDatos({ ...datos, tiempoExtra: e.target.checked || undefined })} />
            Gol en tiempo extra
          </label>
        )}
        {aviso}
        <button type="submit" className="hoja-principal" disabled={guardando}>
          {nuevo ? 'Agregar gol' : 'Guardar cambios'}
        </button>
        <div className="hoja-fila">
          <button type="button" className="hoja-secundario" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </button>
          {!nuevo && onQuitar && (
            <button type="button" className="hoja-quitar" onClick={() => setQuitando(true)} disabled={guardando}>
              Quitar gol
            </button>
          )}
        </div>
      </form>
    </Hoja>
  )
}
