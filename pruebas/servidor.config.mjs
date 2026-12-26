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
export const onSnapshot = (ref, ok, mal) => { c.escuchas++; c.abiertas++; const ruta = ref.path ?? ref._query.path.toString()
  const fin = fs.onSnapshot(ref, (s) => { const n = s.docChanges ? s.docChanges().length : 1; c.documentos += n; c.detalle.push(ruta + ':' + n); ok(s) }, mal)
  return () => { c.abiertas--; fin() } }`
export default {
  root, configFile: false, cacheDir: tmpdir() + '/ot002-vite-' + (process.env.UI ?? 5190), server: { host: '127.0.0.1', port: Number(process.env.UI ?? 5190), strictPort: true, fs: { strict: false }, hmr: false, watch: null },
  plugins: [{
    name: 'emulador', enforce: 'pre',
    resolveId: (id) => (id === '/@sdk' ? '\0sdk' : undefined),
    transform(codigo, id) { if (id.replaceAll('\\', '/').includes('/src/')) return codigo.replace(/from 'firebase\/firestore'/, "from '/@sdk'") },
    load(id) {
      const ruta = id.replaceAll('\\', '/').split('?')[0]
      if (id === '\0sdk') return SDK
      if (ruta.endsWith('/src/lib/firebase.ts')) return FIREBASE
      if (ruta.endsWith('/src/lib/sesion.ts')) return SESION
    },
  }, react()],
}
