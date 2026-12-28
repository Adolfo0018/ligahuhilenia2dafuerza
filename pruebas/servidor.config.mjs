// Sirve la app real en http://127.0.0.1:5190 con Firestore y Auth del emulador. Lo enciende interfaz.mjs.
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
const root = process.env.RAIZ
const react = (await import(pathToFileURL(createRequire(root + '/package.json').resolve('@vitejs/plugin-react')).href)).default
const FIREBASE = `import { initializeApp } from 'firebase/app'
import { initializeFirestore, connectFirestoreEmulator } from 'firebase/firestore'
export const firebaseConfigurado = true
export const app = initializeApp({ projectId: '${process.env.PROYECTO ?? 'demo-liga'}', apiKey: 'x' })
export const SERVIDOR_FIRESTORE = 'http://127.0.0.1:8085'
export const db = initializeFirestore(app, { ignoreUndefinedProperties: true })
connectFirestoreEmulator(db, '127.0.0.1', 8085)`
// Entra solo con la cuenta ficticia de ?cuenta= (creada por interfaz.mjs), sin escribir credenciales a mano.
const SESION = `import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from 'firebase/auth'
import { app } from './firebase'
export const auth = getAuth(app)
connectAuthEmulator(auth, 'http://127.0.0.1:9095', { disableWarnings: true })
const c = new URLSearchParams(location.search).get('cuenta')
if (c) signInWithEmailAndPassword(auth, c + '@prueba.test', 'ficticia-' + c)`
// Cuenta escuchas y documentos recibidos del servidor.
const SDK = `import * as fs from '@firebase/firestore'
const c = window.__consumo = { escuchas: 0, abiertas: 0, documentos: 0, conteos: 0, detalle: [] }
export const { addDoc, collection, deleteDoc, deleteField, doc, getDocFromServer, getDocsFromServer, orderBy, query, runTransaction, serverTimestamp, setDoc, updateDoc, where, writeBatch, initializeFirestore, connectFirestoreEmulator } = fs
export const getCountFromServer = (...a) => { c.conteos++; return fs.getCountFromServer(...a) }
export const onSnapshot = (ref, ...a) => { c.escuchas++; c.abiertas++; const ruta = ref.path ?? ref._query.path.toString(), opciones = typeof a[0] === 'function' ? {} : a.shift(), [ok, mal] = a; let ultimo
  // Con includeMetadataChanges llegan avisos de conexión que no traen documentos: solo se cuenta lo que cambió.
  const fin = fs.onSnapshot(ref, opciones, (s) => { let n; if (s.docChanges) n = s.docChanges().length; else { const datos = JSON.stringify(s.data() ?? null); n = Number(!opciones.includeMetadataChanges || (!s.metadata.fromCache && datos !== ultimo)); if (n) ultimo = datos } c.documentos += n; if (n || !opciones.includeMetadataChanges) c.detalle.push(ruta + ':' + n)
    // Carga lenta: window.__retener detiene la entrega de una ruta hasta que la prueba la suelta.
    if (window.__retener === ruta) (window.__retenidos ??= []).push(() => ok(s)); else ok(s) }, mal)
  return () => { c.abiertas--; fin() } }`
export default {
  root, configFile: false, cacheDir: tmpdir() + '/ot002-vite-' + (process.env.UI ?? 5190), server: { host: '127.0.0.1', port: Number(process.env.UI ?? 5190), strictPort: true, fs: { strict: false }, hmr: false, watch: null },
  plugins: [{
    name: 'emulador', enforce: 'pre',
    resolveId: (id) => (id === '/@sdk' ? '\0sdk' : undefined),
    transform(codigo, id) { if (id.replaceAll('\\', '/').includes('/src/')) { if (process.env.SIN_ESTRICTO && id.includes('/src/main.tsx')) codigo = codigo.replace(/<\/?StrictMode>/g, ''); return codigo.replace(/from 'firebase\/firestore'/, "from '/@sdk'") } },
    load(id) {
      const ruta = id.replaceAll('\\', '/').split('?')[0]
      if (id === '\0sdk') return SDK
      if (ruta.endsWith('/src/lib/firebase.ts')) return FIREBASE
      if (ruta.endsWith('/src/lib/sesion.ts')) return SESION
    },
  }, react()],
}
