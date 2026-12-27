import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Escudo } from '../components/Escudo'
import { useTorneo } from '../lib/contexto'
import { ESPERA_MS, SIN_CONEXION, SIN_CONFIRMAR } from '../lib/escritura'
import { nombreTorneo } from '../lib/formato'
import type { EstadoTorneo } from '../types'
import { useAvisoAlCerrar } from './contexto'
import { Hoja } from './delegado/Hoja'
import { HojaConfirmar } from './delegado/HojaConfirmar'
import { useOperacion } from './delegado/useOperacion'
import { ErrorValidacion } from './useGuardado'

const SIN_RESPUESTA = new Set(['unavailable', 'deadline-exceeded', 'cancelled', 'internal', 'unknown'])

/**
 * Sin señal no se intenta guardar. Si el servidor no contesta, se deja de esperar y se dice que no se sabe si se guardó:
 * ni se da por hecho ni se repite solo.
 */
export async function conLimite(accion: () => Promise<unknown> | void) {
  if (navigator.onLine === false) throw new ErrorValidacion(SIN_CONEXION)
  let reloj: ReturnType<typeof setTimeout> | undefined
  const limite = new Promise<never>((_, rechazar) => {
    reloj = setTimeout(() => rechazar(new ErrorValidacion(SIN_CONFIRMAR)), ESPERA_MS)
  })
  try {
    await Promise.race([accion(), limite])
  } catch (e) {
    const codigo = (e as { code?: string }).code
    if (codigo === 'permission-denied') throw new ErrorValidacion('El servidor no aceptó el cambio: tu cuenta ya no tiene permiso o los cambios están en pausa. No se guardó nada.')
    if (codigo === 'not-found') throw new ErrorValidacion('Eso ya no existe: otra sesión lo cambió. No se guardó nada.')
    if (SIN_RESPUESTA.has(codigo ?? '')) throw new ErrorValidacion(SIN_CONFIRMAR)
    throw e
  } finally {
    clearTimeout(reloj)
  }
}

/** Guarda una cosa a la vez, sin dobles toques y con límite de espera. */
export function useAccion() {
  const { operar, ...resto } = useOperacion()
  return { ...resto, operar: (accion: () => Promise<unknown> | void, exito?: string) => operar(() => conLimite(accion), exito) }
}

export function Confirmar({ onConfirmar, ...resto }: Parameters<typeof HojaConfirmar>[0]) {
  return <HojaConfirmar {...resto} onConfirmar={() => conLimite(onConfirmar)} />
}

interface PropsFormulario {
  titulo: string
  /** Texto del botón que guarda. */
  guardar: string
  cancelar?: string
  destructiva?: boolean
  bloqueo?: string | false
  /** Hay cambios que no pasaron por un campo (por ejemplo, los botones − y +). */
  sucio?: boolean
  /** Solo cambia el borrador en pantalla: no necesita conexión. */
  local?: boolean
  /** Lanza ErrorValidacion para explicar qué falta; la hoja sigue abierta con lo escrito. */
  onEnviar: () => Promise<unknown> | void
  onCerrar: () => void
  /** Al guardar, en lugar de cerrar. */
  onExito?: () => void
  children: ReactNode
  /** Otras acciones, debajo de guardar. */
  pie?: ReactNode
}

/** Formulario en un panel inferior. Si hay algo escrito, cerrar pregunta antes de descartarlo. */
export function HojaForm({ titulo, guardar, cancelar = 'Cancelar', destructiva, bloqueo, sucio = false, local, onEnviar, onCerrar, onExito = onCerrar, children, pie }: PropsFormulario) {
  const { operar, guardando, aviso } = useOperacion()
  const formulario = useRef<HTMLFormElement>(null)
  const [tocado, setTocado] = useState(false)
  const [preguntando, setPreguntando] = useState(false)
  const pendiente = tocado || sucio
  useAvisoAlCerrar(pendiente)
  const cerrar = () => (preguntando ? seguir() : pendiente ? setPreguntando(true) : onCerrar())
  const seguir = () => {
    setPreguntando(false)
    requestAnimationFrame(() => formulario.current?.querySelector<HTMLElement>('input, select, textarea')?.focus())
  }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (await operar(local ? async () => onEnviar() : () => conLimite(onEnviar))) onExito()
  }

  return (
    <Hoja titulo={preguntando ? '¿Descartar los cambios?' : titulo} ocupada={guardando} onCerrar={cerrar}>
      {preguntando && (
        <>
          <p>Lo que escribiste no se ha guardado.</p>
          <button type="button" className="hoja-principal" autoFocus onClick={seguir}>
            Seguir editando
          </button>
          <button type="button" className="hoja-quitar" onClick={onCerrar}>
            Descartar cambios
          </button>
        </>
      )}
      <form ref={formulario} className="hoja-formulario" hidden={preguntando} onSubmit={enviar} onChange={() => setTocado(true)} noValidate>
        {children}
        {bloqueo && !guardando && <p className="adm-alerta">{bloqueo}</p>}
        {aviso}
        <button type="submit" className={destructiva ? 'hoja-principal hoja-destructiva' : 'hoja-principal'} disabled={guardando || !!bloqueo}>
          {guardar}
        </button>
        <button type="button" className="hoja-secundario" onClick={cerrar} disabled={guardando}>
          {cancelar}
        </button>
        {pie}
      </form>
    </Hoja>
  )
}

export interface Opcion {
  texto: string
  alTocar: () => void
  peligro?: boolean
  actual?: boolean
}

/** Lista de acciones en un panel inferior. Cada una abre lo suyo. */
export function HojaMenu({ titulo, opciones, onCerrar, children }: { titulo: string; opciones: (Opcion | false | undefined)[]; onCerrar: () => void; children?: ReactNode }) {
  return (
    <Hoja titulo={titulo} onCerrar={onCerrar}>
      {children}
      <div className="adm-menu">
        {opciones.map(
          (o) =>
            o && (
              <button
                key={o.texto}
                type="button"
                className={o.peligro ? 'adm-peligro' : o.actual ? 'adm-primario' : 'adm-suave'}
                aria-current={o.actual || undefined}
                onClick={() => {
                  onCerrar()
                  o.alTocar()
                }}
              >
                {o.texto}
              </button>
            ),
        )}
      </div>
    </Hoja>
  )
}

export function BotonMas({ de, onClick }: { de: string; onClick: () => void }) {
  return (
    <button type="button" className="adm-mas" aria-label={`Más opciones de ${de}`} onClick={onClick}>
      •••
    </button>
  )
}

export type TonoEtiqueta = 'revisar' | 'vivo' | 'aplazado' | 'publicado' | 'vencido' | 'roja' | 'ambar'

export function Etiqueta({ tono, children }: { tono?: TonoEtiqueta; children: ReactNode }) {
  return <span className={`adm-etiqueta${tono ? ` adm-etiqueta-${tono}` : ''}`}>{children}</span>
}

/** Escudo y nombre de un equipo; debajo, un detalle, y a la derecha lo que se pase. */
export function FilaEquipo({ id, nombre, detalle, tono, grande, children }: { id: string; nombre?: string; detalle?: ReactNode; tono?: 'bien' | 'falta'; grande?: boolean; children?: ReactNode }) {
  const { equipo } = useTorneo()
  const e = equipo(id)
  return (
    <div className={grande ? 'adm-equipo adm-equipo-grande' : 'adm-equipo'}>
      {e && <Escudo equipo={e} />}
      <div>
        <strong>{nombre ?? e?.nombre ?? 'Equipo que ya no está'}</strong>
        {detalle && <small className={tono && `adm-${tono}`}>{detalle}</small>}
      </div>
      {children}
    </div>
  )
}

export function Filtros<T extends string>({ etiqueta, opciones, valor, onCambiar }: { etiqueta: string; opciones: { id: T; nombre: string }[]; valor: T; onCambiar: (v: T) => void }) {
  return (
    <div className="adm-filtros" role="group" aria-label={etiqueta}>
      {opciones.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === valor} onClick={() => onCambiar(o.id)}>
          {o.nombre}
        </button>
      ))}
    </div>
  )
}

export const FASES: Record<EstadoTorneo, string> = { regular: 'Fase regular', liguilla: 'Liguilla', terminado: 'Torneo terminado' }

export function LineaTorneo() {
  const { torneo } = useTorneo()
  return (
    <p className="adm-contexto">
      {nombreTorneo(torneo)} · {FASES[torneo.estado]}
    </p>
  )
}

/** Opciones de los equipos en orden alfabético. */
export function OpcionesEquipo() {
  const { torneo } = useTorneo()
  return [...torneo.equipos]
    .sort((a, b) => a.nombre.localeCompare(b.nombre))
    .map((e) => (
      <option key={e.id} value={e.id}>
        {e.nombre}
      </option>
    ))
}

export const cuantos = (n: number, uno: string, varios = `${uno}s`) => `${n} ${n === 1 ? uno : varios}`
