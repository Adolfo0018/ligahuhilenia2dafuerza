import { runTransaction, type Transaction } from 'firebase/firestore'
import { ErrorValidacion } from '../admin/useGuardado'
import { db } from './firebase'

/** Si el servidor no contesta en este tiempo, se deja de esperar. */
export const ESPERA_MS = 20_000
const INTENTOS = 5

/** El documento cambió, se creó o se borró entre la lectura y la escritura: es seguro que no se guardó. */
const CHOQUES = new Set(['aborted', 'failed-precondition', 'already-exists', 'not-found'])

export const SIN_CONEXION = 'Sin conexión: no se guardó nada. Inténtalo de nuevo cuando vuelva la señal.'
export const SIN_CONFIRMAR = 'Se cortó la conexión y no sabemos si se guardó. Revisa lo que aparece en pantalla antes de repetirlo.'

const pausa = (ms: number) => new Promise((listo) => setTimeout(listo, ms))

/**
 * Escribe directo en el servidor, para el panel del delegado. A diferencia de `setDoc` o `updateDoc`, no deja la operación
 * en cola ni la muestra como hecha mientras no hay señal: solo termina bien cuando el servidor la confirma.
 * Se repite sola únicamente si el servidor la rechazó porque otra persona escribió al mismo tiempo; si no se sabe
 * qué pasó (se cortó al enviarla) no se repite, porque un gol podría contarse dos veces.
 */
export async function escribir(operacion: (tx: Transaction) => Promise<void> | void): Promise<void> {
  if (!db) throw new Error('Firebase no está configurado (src/lib/firebase.ts)')
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new ErrorValidacion(SIN_CONEXION)
  for (let intento = 1; ; intento++) {
    let enviada = false
    let vencida = false
    let reloj: ReturnType<typeof setTimeout> | undefined
    try {
      const transaccion = runTransaction(
        db,
        async (tx) => {
          await operacion(tx)
          if (vencida) throw new Error('Se agotó el tiempo antes de enviar')
          enviada = true
        },
        { maxAttempts: 1 },
      )
      const limite = new Promise<never>((_, rechazar) => {
        reloj = setTimeout(() => {
          vencida = true
          rechazar(Object.assign(new Error('Sin respuesta del servidor'), { code: 'deadline-exceeded' }))
        }, ESPERA_MS)
      })
      return await Promise.race([transaccion, limite])
    } catch (e) {
      const codigo = (e as { code?: string }).code
      const choque = CHOQUES.has(codigo ?? '')
      if (choque && intento < INTENTOS) {
        await pausa(80 * intento + Math.random() * 120)
        continue
      }
      if (choque) throw new ErrorValidacion('Otra persona está cambiando este partido. No se guardó; inténtalo de nuevo.')
      if (['unavailable', 'deadline-exceeded', 'unknown', 'internal', 'cancelled'].includes(codigo ?? ''))
        throw new ErrorValidacion(enviada ? SIN_CONFIRMAR : SIN_CONEXION)
      throw e
    } finally {
      clearTimeout(reloj)
    }
  }
}

/** Cambia el "permiso denegado" de las reglas por una explicación. */
export function siSeNiega(texto: string) {
  return (e: { code?: string }): never => {
    if (e?.code === 'permission-denied') throw new ErrorValidacion(texto)
    throw e
  }
}
