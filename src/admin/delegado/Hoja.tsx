import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react'

interface Props {
  titulo: string
  /** Mientras se guarda no se puede cerrar, para no perder el resultado. */
  ocupada?: boolean
  onCerrar: () => void
  children: ReactNode
}

const ENFOCABLES = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]'

/**
 * Panel inferior del delegado y del administrador. Usa <dialog>, que ya deja inactivo lo de atrás. Se cierra con la X, con Escape o con el
 * botón de cancelar de cada formulario; tocar el fondo no hace nada, para no perder lo escrito.
 */
export function Hoja({ titulo, ocupada = false, onCerrar, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()

  useEffect(() => {
    const hoja = ref.current!
    const origen = document.activeElement
    hoja.showModal()
    ;(hoja.querySelector<HTMLElement>('[data-foco]') ?? hoja.querySelector('h2'))?.focus()

    // El teclado del celular tapa lo que está pegado abajo: la hoja se sube a la parte que sigue visible.
    const visible = window.visualViewport
    const ajustar = () => {
      if (!visible) return
      hoja.style.setProperty('--hoja-abajo', `${Math.max(0, window.innerHeight - visible.height - visible.offsetTop)}px`)
      hoja.style.setProperty('--hoja-alto', `${visible.height}px`)
    }
    ajustar()
    visible?.addEventListener('resize', ajustar)
    visible?.addEventListener('scroll', ajustar)
    return () => {
      visible?.removeEventListener('resize', ajustar)
      visible?.removeEventListener('scroll', ajustar)
      hoja.close()
      // Si el botón que la abrió ya no existe (por ejemplo, un gol quitado), el foco va al contenido.
      const destino = origen instanceof HTMLElement && origen.isConnected && origen !== document.body ? origen : document.querySelector<HTMLElement>('.delegado main, .administrador main')
      destino?.focus({ preventScroll: true })
    }
  }, [])

  function alTeclear(e: KeyboardEvent) {
    if (e.key !== 'Tab') return
    const lista = [...ref.current!.querySelectorAll<HTMLElement>(ENFOCABLES)]
    const [primero, ultimo] = [lista[0], lista[lista.length - 1]]
    const actual = document.activeElement
    if (e.shiftKey ? actual === primero || actual?.tagName === 'H2' : actual === ultimo) {
      e.preventDefault()
      ;(e.shiftKey ? ultimo : primero)?.focus()
    }
  }

  return (
    <dialog
      ref={ref}
      className="hoja"
      aria-labelledby={id}
      onKeyDown={alTeclear}
      onCancel={(e) => {
        e.preventDefault()
        if (!ocupada) onCerrar()
      }}
    >
      <div className="hoja-cabecera">
        <h2 id={id} tabIndex={-1}>
          {titulo}
        </h2>
        <button type="button" className="hoja-cerrar" aria-label="Cerrar" onClick={onCerrar} disabled={ocupada}>
          ✕
        </button>
      </div>
      <div className="hoja-cuerpo">{children}</div>
    </dialog>
  )
}
