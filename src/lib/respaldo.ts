import { collection, doc, getDocsFromServer, runTransaction, serverTimestamp, type DocumentData } from 'firebase/firestore'
import { ErrorValidacion } from '../admin/useGuardado'
import { db } from './firebase'

/** Todo lo que guarda la liga. Las cuentas y contraseñas de Authentication no están aquí: no se pueden leer desde la app. */
const COLECCIONES = ['torneos', 'usuarios', 'capturas', 'solicitudes', 'envivo', 'cobros', 'configuracion'] as const

const FORMATO = 'respaldo-liga-1'

export interface Respaldo {
  formato: typeof FORMATO
  fecha: string
  datos: Record<string, Record<string, DocumentData>>
}

function base() {
  if (!db) throw new Error('Firebase no está configurado (src/lib/firebase.ts)')
  return db
}

/** Lee todo del servidor (no de la caché) y descarga un archivo JSON. Si una colección falla, no descarga nada. */
export async function descargarRespaldo(): Promise<void> {
  const colecciones = await Promise.all(
    COLECCIONES.map(async (nombre) => {
      const snap = await getDocsFromServer(collection(base(), nombre))
      return [nombre, Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]))] as const
    }),
  )
  const respaldo: Respaldo = { formato: FORMATO, fecha: new Date().toISOString(), datos: Object.fromEntries(colecciones) }
  const url = URL.createObjectURL(new Blob([JSON.stringify(respaldo)], { type: 'application/json' }))
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = `respaldo-liga-${new Date().toLocaleString('sv-SE').replace(' ', '-').replaceAll(':', '')}.json`
  enlace.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function leerRespaldo(texto: string): Respaldo {
  let r: Partial<Respaldo> | null = null
  try {
    r = JSON.parse(texto)
  } catch {
    // Se informa abajo, igual que cualquier otro archivo que no sea un respaldo.
  }
  const torneos = r?.datos?.torneos
  const completo =
    r?.formato === FORMATO &&
    !!torneos &&
    Object.values(torneos).every((t) => [t.equipos, t.jugadores, t.partidos, t.suspensiones, t.sanciones].every(Array.isArray))
  if (!completo) throw new ErrorValidacion('Ese archivo no es un respaldo de la liga.')
  return r as Respaldo
}

/** Deja el torneo y sus cobros como estaban en el respaldo; si el torneo se había borrado, lo crea con el mismo id. */
export async function restaurarTorneo(respaldo: Respaldo, id: string): Promise<void> {
  const { creadoEn: _creado, actualizadoEn: _actualizado, ...torneo } = respaldo.datos.torneos[id]
  const cobros = respaldo.datos.cobros?.[id]
  await runTransaction(base(), async (tx) => {
    const ref = doc(base(), 'torneos', id)
    const actual = await tx.get(ref)
    // Las reglas no dejan cambiar creadoEn de un torneo existente y, al crearlo, piden la hora del servidor.
    tx.set(ref, { ...torneo, creadoEn: actual.data()?.creadoEn ?? serverTimestamp(), actualizadoEn: serverTimestamp() })
    if (cobros) tx.set(doc(base(), 'cobros', id), { porAnuncio: cobros.porAnuncio, actualizadoEn: serverTimestamp() })
  })
}
