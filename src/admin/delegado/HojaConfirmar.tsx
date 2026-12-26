import type { ReactNode } from 'react'
import { Hoja } from './Hoja'
import { useOperacion } from './useOperacion'

interface Props {
  titulo: string
  confirmar: string
  cancelar?: string
  /** Quita o termina algo: el botón va en rojo. */
  destructiva?: boolean
  /** Por qué ya no se puede confirmar (por ejemplo, el partido se publicó mientras tanto). */
  bloqueo?: string | false
  /** Si falla, la hoja sigue abierta con el motivo. */
  onConfirmar: () => Promise<unknown> | void
  onCerrar: () => void
  children?: ReactNode
  /** Otra salida, además de confirmar y cancelar. */
  otra?: { texto: string; alTocar: () => void } | false
}

export function HojaConfirmar({ titulo, confirmar, cancelar = 'Cancelar', destructiva, bloqueo, onConfirmar, onCerrar, children, otra }: Props) {
  const { operar, guardando, aviso } = useOperacion()
  return (
    <Hoja titulo={titulo} ocupada={guardando} onCerrar={onCerrar}>
      {children}
      {/* Mientras se guarda, el cambio que llega es el propio. */}
      {bloqueo && !guardando && (
        <p className="mensaje mensaje-info" role="status">
          {bloqueo}
        </p>
      )}
      {aviso}
      {otra && (
        <button type="button" className="hoja-secundario" onClick={otra.alTocar} disabled={guardando}>
          {otra.texto}
        </button>
      )}
      <button
        type="button"
        className={destructiva ? 'hoja-principal hoja-destructiva' : 'hoja-principal'}
        disabled={guardando || !!bloqueo}
        onClick={async () => {
          if (await operar(async () => onConfirmar())) onCerrar()
        }}
      >
        {confirmar}
      </button>
      <button type="button" className="hoja-secundario" onClick={onCerrar} disabled={guardando}>
        {cancelar}
      </button>
    </Hoja>
  )
}
