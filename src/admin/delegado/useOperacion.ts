import { useRef } from 'react'
import { useGuardado } from '../useGuardado'

/** Un doble toque accidental llega antes de este tiempo. */
const PAUSA_MS = 700

/**
 * `useGuardado` que atiende una operación a la vez. El estado de React tarda un instante en deshabilitar el botón;
 * la referencia lo bloquea desde el primer toque y lo libera cuando responde el servidor (y pasó el doble toque).
 */
export function useOperacion() {
  const { guardar, ...resto } = useGuardado()
  const ocupado = useRef(false)

  async function operar(accion: () => Promise<unknown>, exito?: string): Promise<boolean> {
    if (ocupado.current) return false
    ocupado.current = true
    const inicio = Date.now()
    const ok = await guardar(accion, exito)
    setTimeout(() => {
      ocupado.current = false
    }, Math.max(0, PAUSA_MS - (Date.now() - inicio)))
    return ok
  }

  return { operar, ...resto }
}
