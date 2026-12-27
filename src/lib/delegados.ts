import {
  collection,
  deleteField,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  type DocumentData,
} from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { ErrorValidacion } from '../admin/useGuardado'
import type { Captura, DatosJugador, Evento, Partido, Solicitud, Torneo, Usuario } from '../types'
import { crearSiNoExiste } from './creacion'
import { escribir, siSeNiega } from './escritura'
import { db } from './firebase'
import { huella } from './formato'

// Lo que escriben los delegados va en colecciones aparte del torneo: así las reglas de Firestore
// pueden limitar a cada uno a su equipo, y el torneo solo lo modifica el administrador.

function base() {
  if (!db) throw new Error('Firebase no está configurado (src/lib/firebase.ts)')
  return db
}

const CUENTA_BORRADA = 'Esta cuenta ya no existe: se borró en otra sesión.'

/** Cambia un documento sin mostrarlo como hecho hasta que el servidor confirma; `falta` explica que ya no existe. */
function cambiarSiExiste(coleccion: string, id: string, falta: string, cambio: Record<string, unknown>) {
  return escribir(async (tx) => {
    const ref = doc(base(), coleccion, id)
    if (!(await tx.get(ref)).exists()) throw new ErrorValidacion(falta)
    tx.update(ref, cambio)
  })
}

const milisegundos = (valor: unknown) => (valor as { toMillis?: () => number } | undefined)?.toMillis?.()

/** `datos` es null mientras carga. Si la consulta falla queda vacío y `error` en true, para no confundir "no hay" con "no se pudo leer". */
export interface Consulta<T> {
  datos: T[] | null
  error: boolean
}

/** Escucha una colección filtrada por igualdad. Con `filtros` en null no consulta nada (por ejemplo, sin torneo). */
function useConsultaConError<T>(ruta: string, filtros: Record<string, string> | null, convertir: (id: string, d: DocumentData) => T): Consulta<T> {
  const [datos, setDatos] = useState<T[] | null>(null)
  const [error, setError] = useState(false)
  const clave = JSON.stringify([ruta, filtros])
  useEffect(() => {
    if (!filtros) return
    const consulta = query(collection(base(), ruta), ...Object.entries(filtros).map(([campo, valor]) => where(campo, '==', valor)))
    return onSnapshot(
      consulta,
      (snap) => {
        setDatos(snap.docs.map((d) => convertir(d.id, d.data({ serverTimestamps: 'estimate' }))))
        setError(false)
      },
      (e) => {
        console.error(e)
        setDatos([])
        setError(true)
      },
    )
  }, [clave])
  return { datos, error }
}

// ---------- Cuentas ----------

const aUsuario = (uid: string, d: DocumentData): Usuario => ({ ...(d as Omit<Usuario, 'uid'>), uid, creadoEn: milisegundos(d.creadoEn) })

/** La ficha de una cuenta, en tiempo real: así el delegado entra en cuanto el administrador le asigna su equipo. */
export function escucharUsuario(uid: string, alCambiar: (u: Usuario | null) => void, alFallar: () => void) {
  return onSnapshot(
    doc(base(), 'usuarios', uid),
    (d) => alCambiar(d.exists() ? aUsuario(d.id, d.data({ serverTimestamps: 'estimate' })) : null),
    alFallar,
  )
}

/** Todas las cuentas; solo el administrador puede leerlas. */
export function useUsuarios() {
  return useConsultaConError('usuarios', {}, aUsuario)
}

/** Ficha de una cuenta recién registrada: queda pendiente hasta que el administrador le asigna un equipo. */
export async function solicitarCuenta(uid: string, datos: { nombre: string; correo: string; equipoSolicitado: string }) {
  await setDoc(doc(base(), 'usuarios', uid), { rol: 'pendiente', ...datos, creadoEn: serverTimestamp() })
}

export async function asignarEquipo(uid: string, equipoId: string, equipoNombre: string) {
  await cambiarSiExiste('usuarios', uid, CUENTA_BORRADA, { rol: 'delegado', equipoId, equipoNombre })
}

export async function quitarAcceso(uid: string) {
  await cambiarSiExiste('usuarios', uid, CUENTA_BORRADA, { rol: 'pendiente', equipoId: deleteField(), equipoNombre: deleteField() })
}

/** Borra la ficha de una solicitud de cuenta rechazada; la cuenta de Authentication queda sin acceso. */
export async function rechazarCuenta(uid: string) {
  await escribir((tx) => void tx.delete(doc(base(), 'usuarios', uid)))
}

// ---------- Capturas ----------

/** Una captura por equipo y partido, con id fijo para que el delegado la reemplace al corregirla. */
export function idCaptura(torneoId: string, partidoId: string, equipoId: string) {
  return `${torneoId}_${partidoId}_${equipoId}`
}

export const aCaptura = (id: string, d: DocumentData): Captura => ({ ...(d as Omit<Captura, 'id'>), id, enviadoEn: milisegundos(d.enviadoEn) })

export function useCapturas(torneoId: string | undefined) {
  return useConsultaConError('capturas', torneoId ? { torneoId } : null, aCaptura)
}

/** Las capturas de un equipo, para su delegado. */
export function useCapturasDeEquipo(torneoId: string, equipoId: string) {
  return useConsultaConError('capturas', { torneoId, equipoId }, aCaptura)
}

/** Identifica un envío concreto: cada guardado cambia la hora del servidor. `undefined` si no hay captura. */
export const versionDeCaptura = (c: Captura | undefined) => c && huella([c.enviadoEn, c.eventos, c.penales])

const YA_PUBLICADO = 'No se aceptó la captura: el resultado de este partido ya se publicó o tu cuenta cambió.'
const YA_NO_ESTA = 'No se envió: la captura que corregías ya no existe o tu cuenta cambió.'

/** Lo que se confirma ya está guardado: se termina bien sin escribir. */
class YaGuardada extends Error {}

/**
 * Guarda la captura solo si en el servidor sigue lo que el delegado revisó; `version` es `undefined` cuando envía la
 * primera, que se crea únicamente si nadie la creó antes. Las correcciones se comparan dentro de la transacción: si otra
 * sesión guarda antes de que esta termine, se vuelve a comparar contra la misma versión revisada y falla.
 * Repetir un envío que ya llegó (se perdió la respuesta) no vuelve a escribir, para no invalidar lo que otra sesión revisa.
 */
export async function guardarCaptura(
  datos: { torneoId: string; partidoId: string; equipoId: string; eventos: Evento[]; enviadoPor: string; penales?: number },
  version?: string,
) {
  const id = idCaptura(datos.torneoId, datos.partidoId, datos.equipoId)
  const captura = { ...datos, cerrada: false }
  // Las reglas no aceptan capturas de un partido ya publicado, ni siquiera la primera (RN-013).
  if (version === undefined && (await crearSiNoExiste(`capturas/${id}`, captura, 'enviadoEn').catch(siSeNiega(YA_PUBLICADO)))) return

  const ref = doc(base(), 'capturas', id)
  await escribir(async (tx) => {
    // Las reglas niegan igual una captura ajena y una que no existe. En ninguno de los dos casos se escribe.
    const d = await tx.get(ref).catch(siSeNiega(YA_NO_ESTA))
    if (!d.exists()) throw new ErrorValidacion(YA_NO_ESTA)
    const guardada = aCaptura(d.id, d.data())
    if (guardada.cerrada) throw new ErrorValidacion(YA_PUBLICADO)
    if (huella([guardada.eventos, guardada.penales]) === huella([datos.eventos, datos.penales])) {
      // Sin escritura las reglas no revisan si el partido se publicó; se revisa aquí.
      const torneo = await tx.get(doc(base(), 'torneos', datos.torneoId))
      if (torneo.data()?.publicados?.includes(datos.partidoId)) throw new ErrorValidacion(YA_PUBLICADO)
      throw new YaGuardada()
    }
    if (versionDeCaptura(guardada) !== version) throw new ErrorValidacion('No se envió: tu captura guardada cambió en otro dispositivo.')
    tx.set(ref, { ...captura, enviadoEn: serverTimestamp() })
  })
    .catch((e) => {
      if (!(e instanceof YaGuardada)) throw e
    })
    .catch(siSeNiega(YA_PUBLICADO))
}

/**
 * Junta lo que capturó cada delegado. De cada captura solo se toman los eventos de su propio equipo
 * (sus goles, incluidos los autogoles a favor, y sus tarjetas), aunque alguien manipule los datos.
 */
export function eventosDeCapturas(capturas: Captura[]): Evento[] {
  return capturas.flatMap((c) => c.eventos.filter((e) => e.equipoId === c.equipoId))
}

export const PLAZO_CAPTURA_HORAS = 24

export function yaSeJugo(p: Partido): boolean {
  return !!p.fecha && new Date(p.fecha).getTime() <= Date.now()
}

/** Hora límite para que los delegados capturen (RN-017); sin fecha no hay plazo. */
export function venceCaptura(p: Partido, t: Torneo): number | undefined {
  if (!p.fecha) return undefined
  return new Date(p.fecha).getTime() + (t.plazoCapturaHoras ?? PLAZO_CAPTURA_HORAS) * 3_600_000
}

// ---------- Solicitudes de jugadores ----------

const aSolicitud = (id: string, d: DocumentData): Solicitud => ({ ...(d as Omit<Solicitud, 'id'>), id, creadoEn: milisegundos(d.creadoEn) })

export function useSolicitudes(torneoId: string | undefined) {
  return useConsultaConError('solicitudes', torneoId ? { torneoId } : null, aSolicitud)
}

/** Las solicitudes de un equipo, para su delegado. */
export function useSolicitudesDeEquipo(torneoId: string, equipoId: string) {
  return useConsultaConError('solicitudes', { torneoId, equipoId }, aSolicitud)
}

export async function pedirAltas(torneoId: string, equipoId: string, creadoPor: string, jugadores: DatosJugador[]) {
  await escribir((tx) => {
    for (const datos of jugadores) {
      tx.set(doc(collection(base(), 'solicitudes')), {
        torneoId,
        equipoId,
        tipo: 'alta',
        datos,
        estado: 'pendiente',
        creadoPor,
        creadoEn: serverTimestamp(),
      })
    }
  }).catch(siSeNiega('No se aceptó la solicitud: revisa tus datos o pregunta al administrador si tu cuenta cambió.'))
}

export async function pedirBaja(torneoId: string, equipoId: string, creadoPor: string, jugadorId: string) {
  await escribir((tx) => {
    tx.set(doc(collection(base(), 'solicitudes')), {
      torneoId,
      equipoId,
      tipo: 'baja',
      jugadorId,
      estado: 'pendiente',
      creadoPor,
      creadoEn: serverTimestamp(),
    })
  }).catch(siSeNiega('No se aceptó la solicitud: pregunta al administrador si tu cuenta cambió.'))
}

export async function borrarSolicitudes(ids: string[]) {
  await escribir((tx) => {
    for (const id of ids) tx.delete(doc(base(), 'solicitudes', id))
  }).catch(siSeNiega('Esa solicitud ya no se puede quitar: el administrador ya la resolvió.'))
}

/** El delegado ve la solicitud rechazada hasta que la descarta. */
export async function rechazarSolicitud(id: string) {
  await cambiarSiExiste('solicitudes', id, 'Esta solicitud ya se resolvió o se retiró.', { estado: 'rechazada' })
}
