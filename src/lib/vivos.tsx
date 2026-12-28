import { collection, onSnapshot, query, where } from 'firebase/firestore'
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Torneo } from '../types'
import { aEnVivo, type EnVivo } from './envivo'
import { db } from './firebase'
import type { Espacio } from './publicidad'
import { espacioVigente } from './situacion'

/**
 * Marcadores en vivo del sitio público: la misma consulta de siempre, una sola por página, que además dice si lo que se ve
 * sigue llegando del servidor. Sin conexión el SDK avisa que los datos son de su memoria y, al volver, reanuda esta misma escucha.
 */
interface Vivos {
  vivos: EnVivo[]
  /** Ya respondió el servidor (o no hay nada que escuchar). */
  listo: boolean
  conectado: boolean
  /** Última vez que el servidor confirmó los marcadores. */
  ultima?: number
  fallo: boolean
  reintentar: () => void
  ahora: number
  /** La hora de los marcadores: se detiene mientras no hay conexión. */
  reloj: number
  /** Jornada o ronda que toca. */
  vigente?: Espacio
}

const Contexto = createContext<Vivos | null>(null)

function useEnLinea() {
  const [enLinea, setEnLinea] = useState(() => navigator.onLine)
  useEffect(() => {
    const leer = () => setEnLinea(navigator.onLine)
    window.addEventListener('online', leer)
    window.addEventListener('offline', leer)
    return () => {
      window.removeEventListener('online', leer)
      window.removeEventListener('offline', leer)
    }
  }, [])
  return enLinea
}

export function ProveedorVivos({ torneo, children }: { torneo: Torneo; children: ReactNode }) {
  const escucha = !!db && torneo.estado !== 'terminado'
  const [datos, setDatos] = useState<{ vivos: EnVivo[]; listo: boolean; deMemoria: boolean; ultima?: number; fallo: boolean }>({ vivos: [], listo: !escucha, deMemoria: false, fallo: false })
  const [intento, setIntento] = useState(0)
  const [ahora, setAhora] = useState(() => Date.now())
  const enLinea = useEnLinea()

  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 30000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    if (!db || !escucha) return
    return onSnapshot(
      query(collection(db, 'envivo'), where('torneoId', '==', torneo.id)),
      { includeMetadataChanges: true },
      (snap) => {
        const deMemoria = snap.metadata.fromCache
        const cambio = snap.docChanges().length > 0
        setAhora(Date.now())
        setDatos((d) => ({
          vivos: cambio ? snap.docs.map((x) => aEnVivo(x.id, x.data({ serverTimestamps: 'estimate' }))) : snap.empty ? [] : d.vivos,
          listo: d.listo || !deMemoria,
          deMemoria,
          ultima: deMemoria ? d.ultima : Date.now(),
          fallo: false,
        }))
      },
      (error) => {
        console.error(error)
        // Se conserva lo último que se vio, marcado como no actualizado.
        setDatos((d) => ({ ...d, listo: true, fallo: true }))
      },
    )
  }, [escucha, torneo.id, intento])

  const conectado = enLinea && !datos.fallo && !(datos.listo && datos.deMemoria)
  const detenido = useRef(ahora)
  if (conectado) detenido.current = ahora
  const reloj = detenido.current
  const { vivos, listo, ultima, fallo } = datos
  const vigente = useMemo(() => espacioVigente(torneo, vivos, ahora, reloj), [torneo, vivos, ahora, reloj])

  return (
    <Contexto.Provider value={{ vivos, listo, conectado, ultima, fallo, reintentar: () => setIntento((n) => n + 1), ahora, reloj, vigente }}>{children}</Contexto.Provider>
  )
}

export function useVivos(): Vivos {
  const valor = useContext(Contexto)
  if (!valor) throw new Error('useVivos debe usarse dentro de ProveedorVivos')
  return valor
}
