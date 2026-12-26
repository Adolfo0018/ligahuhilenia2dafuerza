import { ErrorValidacion } from '../admin/useGuardado'
import { ESPERA_MS, SIN_CONEXION, SIN_CONFIRMAR } from './escritura'
import { app, SERVIDOR_FIRESTORE } from './firebase'

type Valor = string | number | boolean | Valor[] | { [campo: string]: Valor | undefined }

/** Un valor como lo pide la API de Firestore; los campos `undefined` se omiten, igual que en firebase.ts. */
export function aValor(v: Valor): object {
  if (typeof v === 'string') return { stringValue: v }
  if (typeof v === 'boolean') return { booleanValue: v }
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }
  if (Array.isArray(v)) return { arrayValue: { values: v.map(aValor) } }
  return { mapValue: { fields: aCampos(v) } }
}
const aCampos = (o: { [campo: string]: Valor | undefined }) =>
  Object.fromEntries(Object.entries(o).flatMap(([campo, v]) => (v === undefined ? [] : [[campo, aValor(v)]])))

/**
 * Crea un documento solo si todavía no existe y devuelve `false` si ya existía, sin tocarlo. Lo decide el servidor en el
 * momento de escribir. El SDK web no ofrece esta condición si las reglas niegan leer el documento ausente, así que se
 * llama a la misma API (`documents:commit`) que él usa, con la sesión del usuario y las mismas reglas.
 * `hora` es el campo que recibe la hora del servidor. No se repite sola.
 */
export async function crearSiNoExiste(ruta: string, datos: { [campo: string]: Valor | undefined }, hora: string): Promise<boolean> {
  if (!app) throw new Error('Firebase no está configurado (src/lib/firebase.ts)')
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new ErrorValidacion(SIN_CONEXION)
  // Se carga aquí porque este módulo también llega al sitio público, que no debe descargar Authentication.
  const { auth } = await import('./sesion')
  const usuario = auth?.currentUser
  if (!usuario) throw negado()

  const raiz = `projects/${app.options.projectId}/databases/(default)/documents`
  const escritura = {
    update: { name: `${raiz}/${ruta}`, fields: aCampos(datos) },
    updateTransforms: [{ fieldPath: hora, setToServerValue: 'REQUEST_TIME' }],
    currentDocument: { exists: false },
  }
  const corte = new AbortController()
  const vencido = new Promise<never>((_, rechazar) => corte.signal.addEventListener('abort', () => rechazar(new Error('Sin respuesta del servidor'))))
  const reloj = setTimeout(() => corte.abort(), ESPERA_MS)
  let enviada = false
  try {
    const ficha = await Promise.race([usuario.getIdToken(), vencido])
    enviada = true
    const r = await fetch(`${SERVIDOR_FIRESTORE}/v1/${raiz}:commit`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ficha}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ writes: [escritura] }),
      signal: corte.signal,
    })
    if (r.ok) return true
    const estado = (await r.json().catch(() => null))?.error?.status
    if (estado === 'ALREADY_EXISTS' || estado === 'FAILED_PRECONDITION') return false
    if (r.status === 401 || r.status === 403) throw negado()
    // Con cualquier otro 4xx es seguro que no se guardó; con un 5xx no.
    if (r.status < 500) throw new ErrorValidacion('El servidor no aceptó el envío. No se guardó; inténtalo de nuevo.')
    throw new Error(`Firestore respondió ${r.status}`)
  } catch (e) {
    if (e instanceof ErrorValidacion || (e as { code?: string }).code === 'permission-denied') throw e
    console.error(e)
    throw new ErrorValidacion(enviada ? SIN_CONFIRMAR : SIN_CONEXION)
  } finally {
    clearTimeout(reloj)
  }
}

const negado = () => Object.assign(new Error('Permiso denegado'), { code: 'permission-denied' })
