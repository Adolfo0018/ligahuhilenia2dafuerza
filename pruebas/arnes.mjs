// Carga los módulos reales de src/ contra el emulador local de Firestore (proyecto demo-liga).
// El prefijo demo- impide que el SDK o el emulador lleguen a un proyecto real; src/lib/firebase.ts no se ejecuta.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export const RAIZ = resolve(process.argv[2] ?? '.')
const HOST = '127.0.0.1', PUERTO = Number(process.env.PUERTO ?? 8085), PROYECTO = process.env.PROYECTO ?? 'demo-liga'
if (!PROYECTO.startsWith('demo-')) throw Error('Solo proyectos demo-')
const requerir = createRequire(RAIZ + '/package.json')
const { createServer } = await import(pathToFileURL(requerir.resolve('vite').replace(/index\.cjs$/, 'dist/node/index.js')).href)

const FIREBASE = (uid, n) => `
import { initializeApp } from 'firebase/app'
import * as fs from '@firebase/firestore'
const { initializeFirestore, connectFirestoreEmulator, setLogLevel } = fs
export { fs }
setLogLevel('silent')
export const firebaseConfigurado = true
export const app = initializeApp({ projectId: '${PROYECTO}', apiKey: 'x' }, 's${n}')
export const SERVIDOR_FIRESTORE = 'http://${HOST}:${PUERTO}'
export const db = initializeFirestore(app, { ignoreUndefinedProperties: true })
connectFirestoreEmulator(db, '${HOST}', ${PUERTO}${uid ? `, { mockUserToken: { sub: '${uid}' } }` : ''})`

// Sesión ficticia para lo que se envía por la API: un token sin firma, que solo acepta el emulador.
const FICHA = (uid) => [{ alg: 'none', typ: 'JWT' }, { sub: uid, user_id: uid, aud: PROYECTO, iss: 'https://securetoken.google.com/' + PROYECTO, iat: 0, exp: 9e9, auth_time: 0, firebase: { sign_in_provider: 'custom', identities: {} } }].map((x) => Buffer.from(JSON.stringify(x)).toString('base64url')).join('.') + '.'
const SESION = (uid) => `export const auth = { currentUser: ${uid ? `{ uid: '${uid}', getIdToken: async () => '${FICHA(uid)}' }` : 'null'} }`
// La creación no pasa por runTransaction: su punto de interrupción "confirmar" va justo antes de la escritura real.
const ENVIO = (n) => `const fetch = async (...a) => { await globalThis.fallo?.['${n}']?.('confirmar', 'crear'); const r = await globalThis.fetch(...a); await globalThis.fallo?.['${n}']?.('respuesta', 'crear'); return r }\n`

// Envuelve el SDK para simular una interrupción: globalThis.fallo[n](operacion) puede lanzar un error.
const SDK = (n) => `
export { collection, deleteField, doc, getCountFromServer, getDocFromServer, getDocsFromServer, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where } from '@firebase/firestore'
import * as fs from '@firebase/firestore'
const paso = (op) => globalThis.fallo?.['${n}']?.(op)
export const deleteDoc = async (...a) => { paso('deleteDoc'); return fs.deleteDoc(...a) }
export const writeBatch = (db) => { const l = fs.writeBatch(db); const c = l.commit.bind(l); l.commit = async () => { paso('lote'); return c() }; return l }
export const runTransaction = (db, fn, opciones) => fs.runTransaction(db, async (tx) => {
  const r = await fn(new Proxy(tx, { get: (t, k) => ['set', 'update', 'delete'].includes(k) ? (...a) => { paso('tx.' + k); return t[k](...a) } : typeof t[k] === 'function' ? t[k].bind(t) : t[k] }))
  await paso('confirmar'); return r }, opciones).then(async (r) => { await paso('respuesta'); return r })`

/** Publica unas reglas en el emulador; si no está encendido, la prueba se detiene aquí. */
export async function reglas(archivo, cambio = (x) => x) {
  const r = await fetch(`http://${HOST}:${PUERTO}/emulator/v1/projects/${PROYECTO}:securityRules`, { method: 'PUT', body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: cambio(readFileSync(archivo, 'utf8')) }] } }) })
  if (!r.ok) throw Error('Reglas rechazadas: ' + (await r.text()))
}
if (!process.env.SIN_EMULADOR) await reglas(RAIZ + '/firestore.rules')

/** La pausa documentada en README: las reglas vigentes con la escritura de torneos, datos reservados y cobros cerrada. */
export const pausar = (raiz = RAIZ) => reglas(raiz + '/firestore.rules', (x) => {
  const y = x.replace(/(function cambiosAbiertos\(\) \{\s*return )true;/, '$1false;')
  if (y === x) throw Error('No se encontró la pausa en las reglas')
  return y
})

let n = 0
const servidores = []
/** Una sesión independiente: su propia copia de los módulos, su conexión y su identidad (uid vacío = visitante). */
export async function sesion(uid, raiz = RAIZ) {
  const yo = ++n
  const s = await createServer({
    root: raiz, configFile: false, logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] },
    plugins: [{
      name: 'emulador', enforce: 'pre',
      resolveId(id) {
        if (id === '/@sdk') return '\0sdk'
      },
      transform(codigo, id) { if (id.replaceAll('\\', '/').includes('/src/')) return (/\/src\/lib\/creacion\.ts$/.test(id.replaceAll('\\', '/').split('?')[0]) ? ENVIO(yo) : '') + codigo.replace(/from 'firebase\/firestore'/, "from '/@sdk'") },
      // Se sustituye por ruta, se importe como se importe: el archivo real nunca llega a ejecutarse.
      load(id) { return /\/src\/lib\/firebase\.ts$/.test(id.replaceAll('\\', '/').split('?')[0]) ? FIREBASE(uid, yo) : /\/src\/lib\/sesion\.ts$/.test(id.replaceAll('\\', '/').split('?')[0]) ? SESION(uid) : id === '\0sdk' ? SDK(yo) : undefined },
    }],
  })
  servidores.push(s)
  const usar = (ruta) => s.ssrLoadModule('/src/' + ruta)
  const { db } = await usar('lib/firebase.ts')
  if (db.app.options.projectId !== PROYECTO || !db._settings.host.startsWith(HOST)) throw Error('Prueba detenida: Firestore no apunta al emulador')
  return { uid, n: yo, usar, db, fs: await usar('lib/firebase.ts').then((m) => m.fs) }
}
export const cerrar = () => Promise.all(servidores.map((s) => s.close()))

const REST = `http://${HOST}:${PUERTO}`
const valor = (v) => v === null ? { nullValue: null } : v instanceof Date ? { timestampValue: v.toISOString() } : typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v }
  : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : Array.isArray(v) ? { arrayValue: { values: v.map(valor) } } : { mapValue: { fields: campos(v) } }
const campos = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, valor(v)]))
const leer = (v) => 'mapValue' in v ? objeto(v.mapValue.fields) : 'arrayValue' in v ? (v.arrayValue.values ?? []).map(leer) : 'integerValue' in v ? Number(v.integerValue) : Object.values(v)[0]
const objeto = (f = {}) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, leer(v)]))
const DOCS = `${REST}/v1/projects/${PROYECTO}/databases/(default)/documents`
const dueno = { Authorization: 'Bearer owner' }
/** Preparación y lectura directas en el emulador, sin pasar por las reglas ni por la app. */
export const emu = {
  limpiar: async () => { const r = await fetch(`${REST}/emulator/v1/projects/${PROYECTO}/databases/(default)/documents`, { method: 'DELETE' }); if (!r.ok) throw Error('No se pudo limpiar el emulador: ' + r.status + ' ' + await r.text()) },
  borrar: async (ruta) => { const r = await fetch(`${DOCS}/${ruta}`, { method: 'DELETE', headers: dueno }); if (!r.ok) throw Error(await r.text()) },
  poner: async (ruta, d) => { const r = await fetch(`${DOCS}/${ruta}`, { method: 'PATCH', headers: dueno, body: JSON.stringify({ fields: campos(d) }) }); if (!r.ok) throw Error(await r.text()) },
  ver: async (ruta) => { const r = await fetch(`${DOCS}/${ruta}`, { headers: dueno }); return r.ok ? objeto((await r.json()).fields) : null },
  /** El documento tal como está en el servidor, con la hora de su última escritura. */
  crudo: async (ruta) => { const r = await fetch(`${DOCS}/${ruta}`, { headers: dueno }); return r.ok ? r.json() : null },
  lista: async (col) => ((await (await fetch(`${DOCS}/${col}?pageSize=300`, { headers: dueno })).json()).documents ?? []).map((d) => ({ id: d.name.split('/').pop(), ...objeto(d.fields) })),
}

// ---------- Datos ficticios ----------
export const equiposDe = (k) => Array.from({ length: k }, (_, i) => ({ id: String.fromCharCode(65 + i), nombre: 'Equipo ' + String.fromCharCode(65 + i), corto: 'EQ' + String.fromCharCode(65 + i), color: '#123456' }))
/** Todos contra todos; `goles(i, j)` da los goles del local en cada partido. */
export function torneo(k, goles = () => 0, extra = {}) {
  const equipos = equiposDe(k); let id = 0
  return {
    tipo: 'liga', nombre: 'Prueba', estado: 'regular', equipos, jugadores: [], suspensiones: [], sanciones: [], anuncios: [], creadoEn: new Date(1.79e12), actualizadoEn: new Date(1.79e12),
    partidos: equipos.flatMap((a, i) => equipos.slice(i + 1).map((b, j) => ({
      id: 'p' + ++id, fase: 'regular', jornada: 1, fecha: '2026-10-01T12:00', cancha: '', estado: 'finalizado', localId: a.id, visitanteId: b.id,
      eventos: Array.from({ length: goles(i, i + 1 + j) }, () => ({ tipo: 'gol', equipoId: a.id })),
    }))), ...extra,
  }
}
/** A le gana a todos, B a todos menos A…: tabla sin empates y en orden alfabético. */
export const definido = (k, extra) => torneo(k, () => 1, extra)
export async function cuentas() {
  await emu.poner('usuarios/admin', { rol: 'admin' }); await emu.poner('usuarios/admin2', { rol: 'admin' })
  await emu.poner('usuarios/dA', { rol: 'delegado', equipoId: 'A' }); await emu.poner('usuarios/dB', { rol: 'delegado', equipoId: 'B' })
  await emu.poner('usuarios/nuevo', { rol: 'pendiente' })
}

let mal = 0, total = 0
export function comprobar(id, que, ok, visto = '') {
  total++; if (!ok) mal++
  console.log(`${ok ? 'OK   ' : 'FALLA'} ${id} ${que}${visto !== '' ? ' -> ' + (typeof visto === 'string' ? visto : JSON.stringify(visto)) : ''}`)
}
export const anotar = (id, que, visto) => console.log(`DATO  ${id} ${que} -> ${typeof visto === 'string' ? visto : JSON.stringify(visto)}`)
export const intento = (fn) => Promise.resolve().then(fn).then(() => 'ok', (e) => e.message.slice(0, 160))
export async function fin() { console.log(`\n${total - mal} de ${total} comprobaciones correctas`); await Promise.race([cerrar(), new Promise((r) => setTimeout(r, 3000))]); process.exit(mal ? 1 : 0) }
