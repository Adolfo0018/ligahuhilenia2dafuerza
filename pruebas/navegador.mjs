// Navegador real y datos ficticios que comparten administrador.mjs y comparar.mjs. Mismo aislamiento que interfaz.mjs.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { anotar, definido, emu, RAIZ } from './arnes.mjs'

const UI = Number(process.env.UI ?? 5190)
export const URL_APP = `http://127.0.0.1:${UI}`
export const FOTOS = resolve(process.argv[3] ?? 'capturas')
mkdirSync(FOTOS, { recursive: true })
const vite = resolve(dirname(createRequire(RAIZ + '/package.json').resolve('vite/package.json')), 'bin/vite.js')
const servidor = spawn(process.execPath, [vite, '--config', 'servidor.config.mjs', '--configLoader', 'native'], { env: { ...process.env, RAIZ, UI }, stdio: 'ignore' })
process.on('exit', () => servidor.kill())
for (let i = 0; i < 60; i++) { if (await fetch(URL_APP).then((r) => r.ok, () => false)) break; await new Promise((s) => setTimeout(s, 250)) }
export const nav = await chromium.launch({ channel: process.env.NAVEGADOR ?? 'msedge' })
anotar('--', 'navegador', nav.version())
export const terminar = async () => { await nav.close(); servidor.kill() }

for (const u of ['admin', 'admin2', 'dA', 'dB', 'nuevo']) await fetch(`http://127.0.0.1:9095/identitytoolkit.googleapis.com/v1/projects/demo-liga/accounts`, { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ localId: u, email: u + '@prueba.test', password: 'ficticia-' + u }) })

export const externos = new Set(), errores = []
/** `antes(p)` prepara la página antes de cargarla. */
export async function abrir(cuenta, ancho = 375, alto = 812, { antes, ...x } = {}, ruta) {
  const ctx = await nav.newContext({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 1, hasTouch: ancho < 700, ...x })
  await ctx.route((u) => !['127.0.0.1', 'localhost'].includes(u.hostname), (r) => { const h = new URL(r.request().url()).hostname; if (r.request().url().includes('google.com/images/cleardot.gif')) return r.abort(); if (/fonts\.(googleapis|gstatic)\.com$/.test(h)) return r.continue(); externos.add(h); return r.abort() })
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.setDefaultNavigationTimeout(40000)
  p.escrituras = []; p.on('request', (r) => { if (/:(commit|batchWrite)|\/Write\/channel/.test(r.url())) p.escrituras.push(r.url().replace(/.*\//, '').slice(0, 60)) })
  p.dialogos = 0; p.on('dialog', (d) => { p.dialogos++; d.dismiss().catch(() => {}) })
  p.on('pageerror', (e) => errores.push(`${cuenta || 'público'}: ${e.message}`))
  p.ctx = ctx; p.cerrar = () => ctx.close()
  await antes?.(p)
  await p.goto(URL_APP + (ruta ?? (cuenta ? `/admin?cuenta=${cuenta}` : '/')))
  await p.locator(ruta ? 'body' : !cuenta ? '.pie' : /^admin/.test(cuenta) ? '.administrador main, .admin-seccion' : '.dlg-cuerpo').first().waitFor()
  await p.evaluate(() => document.fonts.ready)
  return p
}
export const boton = (p, n, exact = false) => p.getByRole('button', { name: n, exact })
export const tocar = (p, n, exact) => boton(p, n, exact).filter({ visible: true }).first().click()
export const hoja = (p) => p.getByRole('dialog')
export const cerrada = (p) => hoja(p).waitFor({ state: 'detached' })
export const hay = (p, t, ms = 4000) => p.getByText(t).filter({ visible: true }).first().waitFor({ timeout: ms }).then(() => true, () => false)
export const espera = (ms) => new Promise((s) => setTimeout(s, ms))
export async function hasta(fn, ms = 5000) { for (const f = Date.now() + ms; Date.now() < f; await espera(60)) if (await fn()) return true; return false }
export const foto = async (p, n, x) => { await espera(280); await p.screenshot({ path: `${FOTOS}/${n}.png`, ...x }) }

// ---------- Datos ficticios
export const min = (m) => { const d = new Date(Date.now() + m * 60000); return d.toLocaleDateString('sv-SE') + 'T' + d.toTimeString().slice(0, 5) }
export const dia = 1440
export const jug = (id, equipoId, nombre, numero, posicion) => ({ id, equipoId, nombre, ...(numero !== undefined && { numero }), ...(posicion && { posicion }) })
export const PLANTEL = [jug('a1', 'A', 'Luis Can', 7, 'medio'), jug('a2', 'A', 'Joel Pech', 9, 'delantero'), jug('a3', 'A', 'Raúl May', 11, 'defensa'), jug('b1', 'B', 'Iván Tun', 10), jug('b2', 'B', 'Óscar Ek', 4), jug('c1', 'C', 'Mario Uc', 3)]
export const NOMBRES = [['A', 'Bodka', 'BOD', '#94448b'], ['B', 'Sirenas', 'SIR', '#087689'], ['C', 'Halcones', 'HAL', '#1f6f43'], ['D', 'Toros', 'TOR', '#8a4b08']]
export const par = (id, jornada, fecha, x = {}) => ({ id, fase: 'regular', jornada, fecha, cancha: 'Cancha 1', localId: 'A', visitanteId: 'B', estado: 'programado', eventos: [], ...x })
export const gol = (jugadorId, x = {}) => ({ tipo: 'gol', equipoId: 'A', ...(jugadorId && { jugadorId }), ...x })
export async function torneo(partidos, x = {}, id = 'T') {
  const t = definido(4, { nombre: 'Ascenso 2026-2027', jugadores: PLANTEL, partidos, publicados: partidos.filter((p) => ['finalizado', 'administrativo'].includes(p.estado)).map((p) => p.id), guardadoEn: new Date(), ...x }); delete t.actualizadoEn
  t.equipos = x.equipos ?? NOMBRES.map(([i, nombre, corto, color]) => ({ id: i, nombre, corto, color, ...x.equipo?.[i] })); delete t.equipo
  await emu.poner('torneos/' + id, t); await emu.poner('privados/' + id, { menores: {}, anuncios: [], actualizadoEn: new Date(), ...x.privado }); return t
}
export const captura = (partidoId, equipoId = 'A', eventos = [], x = {}) => emu.poner(`capturas/T_${partidoId}_${equipoId}`, { torneoId: 'T', partidoId, equipoId, eventos, cerrada: false, enviadoPor: 'd' + equipoId, enviadoEn: new Date(), ...x })
export const vivo = (partidoId, estado, golesLocal = [], golesVisitante = [], x = {}) => emu.poner('envivo/T_' + partidoId, { torneoId: 'T', partidoId, localId: 'A', visitanteId: 'B', estado, inicioEn: new Date(), golesLocal, golesVisitante, actualizadoEn: new Date(), ...x })
export const LARGOS = { A: { nombre: 'Deportivo Independiente San Miguel Norte' }, B: { nombre: 'Anticonstitucionalmente Unidos de la Ribera' } }

/** Desborde real: cuánto sobresale del ancho pedido el documento o cualquier elemento visible, aunque un contenedor lo recorte. */
export const medir = (p, ancho) => p.evaluate((w) => {
  const raiz = document.querySelector('dialog[open]') ?? document.body
  const visibles = [...raiz.querySelectorAll('*')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height && !e.closest('.sr-only,[hidden]') && getComputedStyle(e).visibility !== 'hidden' })
  const deslizable = (e) => { for (let x = e.parentElement; x && x !== document.body; x = x.parentElement) if (['auto', 'scroll'].includes(getComputedStyle(x).overflowX) && x.scrollWidth > x.clientWidth && x.matches('[data-desliza]')) return true; return false }
  const nombre = (e) => `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]} «${(e.innerText || '').slice(0, 24)}»`
  const fuera = visibles.filter((e) => { const r = e.getBoundingClientRect(); return (r.right > w + 1 || r.left < -1) && !deslizable(e) })
  const chicos = visibles.filter((e) => e.matches('button,select,input:not([type=checkbox],[type=radio]),textarea,summary,label:has(input[type=checkbox],input[type=radio]),a')).filter((e) => { const r = e.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5 })
  const cortados = visibles.filter((e) => e.matches('strong,b,h1,h2,h3,h4,button,p,span,small,label') && getComputedStyle(e).display !== 'inline' && e.scrollWidth > e.clientWidth + 1)
  return { documento: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth), maximo: Math.round(Math.max(0, ...visibles.filter((e) => !deslizable(e)).map((e) => e.getBoundingClientRect().right))), fuera: fuera.slice(0, 4).map(nombre), chicos: chicos.slice(0, 4).map(nombre), cortados: cortados.slice(0, 4).map(nombre) }
}, ancho)
