// Casos P01–P15 en un navegador real (Edge o Chrome instalado) contra el emulador, con datos ficticios.
// Uso: node interfaz.mjs <liga-local> [carpeta de capturas] [casos separados por coma]
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { comprobar, anotar, cuentas, definido, emu, RAIZ, fin } from './arnes.mjs'

const FOTOS = resolve(process.argv[3] ?? 'capturas'), SOLO = process.argv[4]?.split(',')
mkdirSync(FOTOS, { recursive: true })
const UI = Number(process.env.UI ?? 5190), URL_APP = `http://127.0.0.1:${UI}`
const vite = resolve(dirname(createRequire(RAIZ + '/package.json').resolve('vite/package.json')), 'bin/vite.js')
const servidor = spawn(process.execPath, [vite, '--config', 'servidor.config.mjs', '--configLoader', 'native'], { env: { ...process.env, RAIZ, UI }, stdio: 'ignore' })
process.on('exit', () => servidor.kill())
for (let i = 0; i < 60; i++) { if (await fetch(URL_APP).then((r) => r.ok, () => false)) break; await new Promise((s) => setTimeout(s, 250)) }
const nav = await chromium.launch({ channel: process.env.NAVEGADOR ?? 'msedge' })
anotar('--', 'navegador', nav.version())

// ---------- Datos ficticios
const min = (m) => { const d = new Date(Date.now() + m * 60000); return d.toLocaleDateString('sv-SE') + 'T' + d.toTimeString().slice(0, 5) }
const dia = 1440
const jug = (id, equipoId, nombre, numero, posicion) => ({ id, equipoId, nombre, ...(numero !== undefined && { numero }), ...(posicion && { posicion }) })
const CORTO = [jug('a1', 'A', 'Luis Can', 7, 'medio'), jug('a2', 'A', 'Joel Pech', 9, 'delantero'), jug('a3', 'A', 'Raúl May', 11, 'defensa'), jug('b1', 'B', 'Iván Tun', 10), jug('b2', 'B', 'Óscar Ek', 4), jug('c1', 'C', 'Mario Uc', 3)]
const LARGO = [...Array.from({ length: 30 }, (_, i) => jug('l' + i, 'A', i % 5 === 0 ? `Maximiliano Constantino Ficticio Etcheverrigaray ${i}` : `Jugador Ficticio ${i}`, i % 4 === 0 ? undefined : i, 'defensa')), jug('b1', 'B', 'Iván Tun', 10)]
const par = (id, jornada, fecha, x = {}) => ({ id, fase: 'regular', jornada, fecha, cancha: 'Cancha 1', localId: 'A', visitanteId: 'B', estado: 'programado', eventos: [], ...x })
async function torneo(partidos, x = {}) {
  const t = definido(4, { nombre: 'Ascenso 2026-2027', jugadores: CORTO, partidos, publicados: partidos.filter((p) => p.estado === 'finalizado').map((p) => p.id), guardadoEn: new Date(), ...x }); delete t.actualizadoEn
  t.equipos = [['A', 'Bodka', 'BOD', '#94448b'], ['B', 'Sirenas', 'SIR', '#087689'], ['C', 'Halcones', 'HAL', '#1f6f43'], ['D', 'Toros', 'TOR', '#8a4b08']].map(([id, nombre, corto, color]) => ({ id, nombre, corto, color, ...x.equipo?.[id] })); delete t.equipo
  await emu.poner('torneos/T', t); return t
}
const captura = (partidoId, eventos = [], x = {}) => emu.poner(`capturas/T_${partidoId}_A`, { torneoId: 'T', partidoId, equipoId: 'A', eventos, cerrada: false, enviadoPor: 'dA', enviadoEn: new Date(), ...x })
const vivo = (partidoId, estado, golesLocal = [], golesVisitante = [], x = {}) => emu.poner('envivo/T_' + partidoId, { torneoId: 'T', partidoId, localId: 'A', visitanteId: 'B', estado, inicioEn: new Date(), golesLocal, golesVisitante, actualizadoEn: new Date(), ...x })
const gol = (jugadorId, x = {}) => ({ tipo: 'gol', equipoId: 'A', jugadorId, ...x })

for (const u of ['admin', 'dA', 'dB']) await fetch('http://127.0.0.1:9095/identitytoolkit.googleapis.com/v1/projects/demo-liga/accounts', { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ localId: u, email: u + '@prueba.test', password: 'ficticia-' + u }) })

// ---------- Sesiones
const externos = new Set(), errores = []
async function abrir(cuenta, ancho = 375, alto = 860, x = {}) {
  const ctx = await nav.newContext({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 1, hasTouch: ancho < 700, ...x })
  // Aislamiento: solo se deja salir a la máquina local y a las tipografías.
  await ctx.route((u) => !['127.0.0.1', 'localhost'].includes(u.hostname), (r) => { const h = new URL(r.request().url()).hostname; if (r.request().url().includes('google.com/images/cleardot.gif')) return r.abort(); if (/fonts\.(googleapis|gstatic)\.com$/.test(h)) return r.continue(); externos.add(h); return r.abort() })
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.setDefaultNavigationTimeout(40000)
  p.escrituras = []; p.on('request', (r) => { if (/:(commit|batchWrite)|\/Write\/channel/.test(r.url())) p.escrituras.push(r.url().replace(/.*\//, '').slice(0, 60)) })
  p.on('pageerror', (e) => errores.push(`${cuenta}: ${e.message}`))
  await p.goto(`${URL_APP}/admin?cuenta=${cuenta}`)
  await p.locator(cuenta === 'admin' ? '.admin-seccion' : '.dlg-cuerpo').first().waitFor()
  p.cerrar = () => ctx.close(); p.ctx = ctx
  return p
}
const boton = (p, n, exact = false) => p.getByRole('button', { name: n, exact })
const tocar = (p, n, exact) => boton(p, n, exact).first().click()
// OT-003: las secciones del administrador se abren desde el panel «Secciones».
const seccion = async (p, n) => { await tocar(p, 'Secciones'); await hoja(p).getByRole('button', { name: n }).click(); await cerrada(p) }
const hoja = (p) => p.getByRole('dialog')
const cerrada = (p) => hoja(p).waitFor({ state: 'detached' })
const texto = (p) => p.locator('.delegado').innerText()
const hay = (p, t, ms = 4000) => p.getByText(t).filter({ visible: true }).first().waitFor({ timeout: ms }).then(() => true, () => false)
const espera = (ms) => new Promise((s) => setTimeout(s, ms))
async function hasta(fn, ms = 4000) { for (const f = Date.now() + ms; Date.now() < f; await espera(60)) if (await fn()) return true; return false }
const marcadorDe = (p) => p.locator('.dlg-goles').first().innerText()
const foto = (p, n, x) => p.screenshot({ path: `${FOTOS}/${n}.png`, ...x })
const goles = async (lado = 'golesLocal') => (await emu.ver('envivo/T_p1'))[lado]
const reponer = async () => { await emu.limpiar(); await cuentas() }

const CASOS = {
  async P01() {
    await torneo([par('p1', 2, min(-5)), par('p2', 1, min(-7 * dia), { visitanteId: 'C' }), par('p3', 3, min(-3 * dia), { estado: 'finalizado', eventos: [gol('a1'), { tipo: 'gol', equipoId: 'B' }] })])
    await captura('p2', [gol('a1')])
    const p = await abrir('dA'); await hay(p, 'En revisión'); const t = await texto(p)
    comprobar('P01', 'hoy, cinco minutos después de la hora: «Sin iniciar» y nunca «Falta tu captura»', /Sin iniciar/.test(t) && !/Falta tu captura/.test(t))
    comprobar('P01', 'la enviada dice «En revisión» y ofrece corregir', /En revisión/.test(t) && await boton(p, 'Corregir mi captura').count() === 1)
    const pub = p.locator('article', { hasText: 'Publicado' })
    comprobar('P01', 'la publicada muestra el resultado y no tiene botones', /1 – 1/.test(await pub.innerText()) && await pub.getByRole('button').count() === 0)
    await foto(p, '01-Inicio-A')
    await tocar(p, 'Cuenta'); const menu = await p.locator('#menu-cuenta').innerText()
    comprobar('P01', 'menú de cuenta con correo, Ver sitio y Salir; Escape lo cierra y devuelve el foco', /dA@prueba\.test[\s\S]*Ver sitio[\s\S]*Salir/i.test(menu) && await p.keyboard.press('Escape').then(() => p.locator('#menu-cuenta').isHidden()) && await p.evaluate(() => document.activeElement.textContent) === 'Cuenta', menu)
    await p.cerrar()
  },
  async P02() {
    await torneo([par('p1', 2, min(-60)), par('p2', 2, min(-5).slice(0, 11) + '23:59', { localId: 'C', visitanteId: 'A' }), par('p3', 3, min(5 * dia)), par('p4', 4, '')])
    const p = await abrir('dA'); let t = await texto(p)
    comprobar('P02', 'dos partidos hoy, cada uno con su control', await boton(p, 'Iniciar marcador en vivo').count() === 2 && await p.locator('.dlg-destacado').count() === 2)
    comprobar('P02', 'el que no ha empezado no ofrece capturar', await boton(p, /Capturar sin marcador/).count() === 1)
    comprobar('P02', 'futuro y sin fecha en Próximos, sin duplicados ni fechas inválidas', await p.locator('article').count() === 4 && /Fecha por definir/.test(t) && !/Invalid|NaN|undefined/.test(t))
    await foto(p, 'P02-dos-partidos', { fullPage: true })
    await torneo([par('p3', 3, min(5 * dia))]); await hay(p, 'Hoy no tienes partido'); t = await texto(p)
    comprobar('P02', 'día sin partidos', /Hoy no tienes partido/.test(t) && await p.locator('article').count() === 1)
    await p.cerrar()
  },
  async P03() {
    await torneo([par('p1', 1, min(-5))])
    const [a, b, ad] = await Promise.all([abrir('dA'), abrir('dB'), abrir('admin', 1100)])
    await tocar(a, 'Iniciar marcador en vivo'); await hoja(a).getByRole('button', { name: 'Todavía no' }).click(); await cerrada(a)
    comprobar('P03', 'iniciar pide confirmación; cancelar no escribe', await emu.ver('envivo/T_p1') === null)
    await tocar(a, 'Iniciar marcador en vivo'); await hoja(a).getByRole('button', { name: 'Iniciar marcador en vivo' }).click()
    await boton(a, '7 · Luis Can').waitFor(); await tocar(b, 'Abrir marcador en vivo')
    await Promise.all([tocar(a, '7 · Luis Can'), tocar(b, '10 · Iván Tun')])
    comprobar('P03', 'local y visitante anotan a la vez y los dos ven 1 – 1', await hasta(async () => await marcadorDe(a) === '1 – 1' && await marcadorDe(b) === '1 – 1'))
    comprobar('P03', 'cada quien ve solo los goles de su equipo para editar', !/Luis Can/.test(await texto(b)) && !/Iván Tun/.test(await texto(a)))
    await espera(800); await tocar(b, 'Medio tiempo'); await boton(a, 'Iniciar 2.º tiempo').waitFor()
    await tocar(a, 'Iniciar 2.º tiempo'); await boton(b, 'Terminar partido').waitFor()
    comprobar('P03', 'cualquiera cambia el periodo y el otro lo ve', /2\.º tiempo/i.test(await texto(b)))
    await tocar(a, 'Plantel', true); await tocar(a, 'Partidos', true)
    comprobar('P03', 'al volver del plantel sigue en el mismo marcador', await boton(a, 'Terminar partido').isVisible())
    await tocar(b, 'Terminar partido'); comprobar('P03', 'el final muestra el marcador que se confirma', await hoja(b).getByRole('button', { name: 'Terminar 1 – 1' }).count() === 1)
    await hoja(b).getByRole('button', { name: 'Terminar 1 – 1' }).click(); await boton(a, 'Completar captura').waitFor()
    comprobar('P03', 'el final bloquea a los dos delegados: sin sumar, editar ni reabrir', await a.locator('.dlg-anotadores').count() === 0 && await boton(a, /Editar|Reabrir/).count() === 0 && await boton(b, /Editar|Reabrir/).count() === 0)
    await seccion(ad, /^Partidos/); await tocar(ad, 'Ver cierre'); await tocar(ad, 'Reabrir en vivo'); await hoja(ad).getByRole('button', { name: 'Reabrir en vivo' }).click(); comprobar('P03', 'el administrador reabre y el delegado recupera los controles', await boton(a, '7 · Luis Can').waitFor({ timeout: 4000 }).then(() => true, () => false))
    await Promise.all([a, b, ad].map((x) => x.cerrar()))
  },
  async P04() {
    await torneo([par('p1', 2, min(-5))]); await vivo('p1', 'primer')
    const p = await abrir('dA'); await tocar(p, 'Abrir marcador en vivo')
    await boton(p, '7 · Luis Can').dblclick(); await espera(900)
    comprobar('P04', 'doble toque: un solo gol', (await goles()).length === 1)
    await tocar(p, '7 · Luis Can'); await hasta(async () => (await goles()).length === 2)
    comprobar('P04', 'segundo toque intencional: segundo gol del mismo jugador', (await goles()).length === 2 && await hasta(async () => await marcadorDe(p) === '2 – 0'))
    await espera(800); await tocar(p, 'Sin identificar'); await hay(p, '1 por identificar'); await espera(300)
    const orden = await p.locator('.dlg-evento .dlg-orden').allInnerTexts()
    comprobar('P04', 'del más reciente al más antiguo, con su número; cuenta los no identificados', orden.join() === '3,2,1' && await hay(p, '1 por identificar'), orden)
    await espera(600); await tocar(p, 'Editar gol 1'); await hoja(p).getByLabel('Anotador').selectOption('a2'); await hoja(p).getByRole('button', { name: 'Cancelar' }).click(); await cerrada(p)
    comprobar('P04', 'cancelar la edición deja el gol igual', JSON.stringify(await goles()) === '[{"jugadorId":"a1"},{"jugadorId":"a1"},{}]')
    await tocar(p, 'Editar gol 1'); await tocar(p, 'Quitar gol'); await hoja(p).getByRole('button', { name: 'Volver' }).click(); await hoja(p).getByRole('button', { name: 'Cancelar' }).click(); await cerrada(p)
    comprobar('P04', 'quitar pide confirmación', (await goles()).length === 3)
    await tocar(p, 'Editar gol 1'); await tocar(p, 'Quitar gol'); await tocar(p, 'Sí, quitar gol'); await cerrada(p)
    comprobar('P04', 'quitar el gol 1 conserva los otros dos', JSON.stringify(await goles()) === '[{"jugadorId":"a1"},{}]' && await hasta(async () => await marcadorDe(p) === '2 – 0'))
    await p.cerrar()
  },
  async P05() {
    await torneo([par('p1', 2, min(-5))]); await vivo('p1', 'primer', [{ jugadorId: 'a1', asistenciaId: 'a2' }, {}])
    const p = await abrir('dA'); await tocar(p, 'Abrir marcador en vivo'); await boton(p, 'Completar gol 2').waitFor()
    await foto(p, '02-Marcador-B')
    await tocar(p, 'Editar gol 1'); await espera(300); await foto(p, '05-Modal-A')
    await hoja(p).getByLabel('Anotador').selectOption('a2')
    comprobar('P05', 'elegir de goleador a quien asistió quita la autoasistencia', await hoja(p).getByLabel('Asistencia').inputValue() === '' && await hoja(p).getByLabel('Asistencia').locator('option[value=a2]').count() === 0)
    await tocar(p, 'Guardar cambios'); await cerrada(p)
    comprobar('P05', 'cambio de goleador guardado sin asistencia', JSON.stringify((await goles())[0]) === '{"jugadorId":"a2"}')
    await tocar(p, 'Terminar partido'); await tocar(p, 'Terminar 2 – 0'); await cerrada(p); await tocar(p, 'Completar captura')
    comprobar('P05', 'los goles pasan una sola vez a la captura', await hay(p, 'Goles · 2') && await p.locator('.dlg-evento').count() === 2)
    await tocar(p, /Revisar captura/); comprobar('P05', 'no deja revisar con un gol sin anotador', await hay(p, 'Falta elegir quién anotó un gol') && await hoja(p).count() === 0)
    await tocar(p, 'Completar gol 2'); await hoja(p).getByLabel('Anotador').selectOption('a3'); await tocar(p, 'Guardar cambios'); await cerrada(p)
    await tocar(p, /Revisar captura/); await tocar(p, 'Enviar captura'); await hay(p, /Captura enviada/)
    const c = await emu.ver('capturas/T_p1_A')
    comprobar('P05', 'se guardan los dos goles, con anotador', c.eventos.map((e) => e.jugadorId).join() === 'a2,a3', c.eventos)
    await p.cerrar()
  },
  async P06() {
    await torneo([par('p1', 2, min(-5))]); const p = await abrir('dA')
    await tocar(p, /Capturar sin marcador en vivo/); await tocar(p, 'No, volver'); await cerrada(p)
    comprobar('P06', 'pregunta si ya terminó; «No» regresa al inicio', await boton(p, 'Iniciar marcador en vivo').isVisible())
    await tocar(p, /Capturar sin marcador en vivo/); await tocar(p, 'Sí, ya terminó'); await tocar(p, /Revisar captura/)
    const r = await hoja(p).innerText(); comprobar('P06', 'la revisión dice sin goles y sin tarjetas', /Sin goles[\s\S]*Sin tarjetas/.test(r))
    await tocar(p, 'Enviar captura'); await hay(p, /^Captura enviada/)
    { const v = await texto(p); comprobar('P06', 'queda en revisión y sale de pendientes', /En revisión/.test(v) && !/Iniciar marcador en vivo/.test(v), v.slice(0, 400)) }
    await tocar(p, 'Corregir mi captura'); await tocar(p, '+ Gol'); await hoja(p).getByLabel('Anotador').selectOption('a1'); await tocar(p, 'Agregar gol'); await cerrada(p)
    await tocar(p, 'Todos los partidos'); comprobar('P06', 'la corrección sin enviar se distingue de lo enviado', /En revisión[\s\S]*Enviaste 0 goles[\s\S]*corrección sin enviar/.test(await texto(p)) && (await emu.ver('capturas/T_p1_A')).eventos.length === 0)
    await tocar(p, 'Continuar corrección'); await tocar(p, /Revisar captura/); await tocar(p, 'Enviar corrección'); await hay(p, /Enviaste 1 gol/)
    const l = await emu.lista('capturas'), t = await emu.ver('torneos/T')
    comprobar('P06', 'una sola captura, sin publicar y sin marcador artificial', l.length === 1 && l[0].eventos.length === 1 && t.partidos[0].estado === 'programado' && (await emu.lista('envivo')).length === 0)
    await p.cerrar()
  },
  async P07() {
    await torneo([par('p0', 1, min(-8 * dia), { estado: 'finalizado', eventos: [{ tipo: 'roja', equipoId: 'A', jugadorId: 'a3' }] }), par('p1', 2, min(-dia))], { suspensiones: [{ jugadorId: 'a3', partidoId: 'p0', partidos: 1, motivo: 'Roja' }] })
    const p = await abrir('dA'); await tocar(p, 'Capturar resultado'); await tocar(p, 'Sí, ya terminó')
    await tocar(p, '+ Gol'); await tocar(p, 'Agregar gol'); comprobar('P07', 'gol sin anotador: no se agrega', await hay(p, 'Elige quién anotó el gol'))
    await hoja(p).getByLabel('Anotador').selectOption('autogol'); comprobar('P07', 'autogol a favor no pide asistencia', await hoja(p).getByLabel('Asistencia').count() === 0); await tocar(p, 'Agregar gol'); await cerrada(p)
    const tarjeta = async (tipo, j) => { await tocar(p, '+ Tarjeta'); await hoja(p).getByLabel(tipo, { exact: true }).check(); if (j) await hoja(p).getByLabel('Jugador').selectOption(j); await tocar(p, 'Agregar tarjeta') }
    await tarjeta('Amarilla'); comprobar('P07', 'tarjeta sin jugador: no se agrega', await hay(p, 'Elige a qué jugador es la tarjeta')); await tocar(p, 'Cancelar'); await cerrada(p)
    for (const [t, j] of [['Amarilla', 'a1'], ['Amarilla', 'a1'], ['Roja', 'a3']]) { await tarjeta(t, j); await cerrada(p) }
    comprobar('P07', 'avisa del suspendido sin impedir', await hay(p, /Raúl May estaba suspendido/))
    await tocar(p, /Revisar captura/); const r = await hoja(p).innerText(); await espera(400); await foto(p, 'P07-revision')
    comprobar('P07', 'la revisión ya muestra la doble amarilla normalizada', /1 gol[\s\S]*Autogol a favor[\s\S]*3 tarjetas[\s\S]*Luis Can\s*Amarilla[\s\S]*Luis Can\s*Roja por doble amarilla[\s\S]*Raúl May\s*Roja/.test(r) && /se guardan como 1 amarilla y 1 roja/.test(r))
    await tocar(p, 'Enviar captura'); await hay(p, /Captura enviada/); const e = (await emu.ver('capturas/T_p1_A')).eventos
    comprobar('P07', 'lo guardado es lo que se revisó', JSON.stringify(e.map((x) => [x.tipo, x.jugadorId ?? '', !!x.autogol, !!x.dobleAmarilla])) === JSON.stringify([['gol', '', true, false], ['amarilla', 'a1', false, false], ['roja', 'a1', false, true], ['roja', 'a3', false, false]]), e)
    await p.cerrar()
  },
  async P08() {
    const l = (id, vuelta, fecha) => par(id, undefined, fecha, { fase: 'liguilla', ronda: 'final', vuelta, llave: 1, jornada: undefined })
    await torneo([par('p1', 2, min(-2 * dia)), { ...l('f1', 'ida', min(-3 * dia)) }, l('f2', 'vuelta', min(-dia))], { estado: 'liguilla' })
    const p = await abrir('dA'), abrirCaptura = async (t) => { await p.locator('article', { hasText: t }).getByRole('button', { name: /Capturar resultado|Continuar|Corregir/ }).click(); if (await hoja(p).count()) await tocar(p, 'Sí, ya terminó') }
    for (const t of ['Jornada 2', 'Final · ida']) { await abrirCaptura(t); await tocar(p, '+ Gol'); comprobar('P08', `${t}: sin tanda ni tiempo extra`, await p.getByLabel(/Penales que anotó/).count() === 0 && await hoja(p).getByLabel('Gol en tiempo extra').count() === 0); await tocar(p, 'Cancelar'); await cerrada(p); await tocar(p, 'Todos los partidos') }
    await abrirCaptura('Final · vuelta'); await tocar(p, '+ Gol'); await hoja(p).getByLabel('Anotador').selectOption('a1'); await hoja(p).getByLabel('Gol en tiempo extra').check(); await tocar(p, 'Agregar gol'); await cerrada(p)
    const tanda = p.getByLabel(/Penales que anotó/), prueba = async (v) => { await tanda.fill(v); await tocar(p, /Revisar captura/); await espera(120); const ok = await hoja(p).count() === 1; const r = ok ? (await hoja(p).innerText()).match(/Tanda de penales:\s*(.*)/)[1] : 'rechazada'; if (ok) { await tocar(p, 'Volver a editar'); await cerrada(p) } return r }
    const v = {}; for (const x of ['', '0', '30', '31', '2.5']) v[x || 'vacía'] = await prueba(x)
    comprobar('P08', 'vacía, 0 y 30 pasan; 31 y 2.5 se rechazan', JSON.stringify(v) === JSON.stringify({ 0: '0', 30: '30', 31: 'rechazada', 'vacía': 'no hubo', 2.5: 'rechazada' }), v)
    await tanda.fill('0'); await foto(p, 'P08-final-de-vuelta'); await tocar(p, /Revisar captura/); await tocar(p, 'Enviar captura'); await hay(p, /Captura enviada/)
    const c = await emu.ver('capturas/T_f2_A'); comprobar('P08', 'tanda 0 y tiempo extra guardados aparte de los goles', c.penales === 0 && c.eventos.length === 1 && c.eventos[0].tiempoExtra === true, c)
    await p.cerrar()
  },
  async P09() {
    await torneo([par('p1', 2, min(-dia)), par('p2', 3, min(-2 * dia), { visitanteId: 'C' })])
    const p = await abrir('dA'), entrar = async (j) => { await p.locator('article', { hasText: j }).getByRole('button', { name: /Capturar resultado|Continuar captura|Corregir/ }).click(); await espera(100); if (await hoja(p).count()) await tocar(p, 'Sí, ya terminó') }
    const agregar = async (j) => { await tocar(p, '+ Gol'); await hoja(p).getByLabel('Anotador').selectOption(j); await tocar(p, 'Agregar gol'); await cerrada(p) }
    await entrar('Jornada 2'); await agregar('a1'); await tocar(p, 'Plantel', true); await tocar(p, 'Partidos', true)
    comprobar('P09', 'el borrador sobrevive a ir al plantel y volver', await hay(p, 'Goles · 1'))
    await tocar(p, 'Todos los partidos'); await entrar('Jornada 3'); comprobar('P09', 'el otro partido empieza vacío', await hay(p, 'Goles · 0')); await agregar('a2'); await agregar('a3')
    await tocar(p, 'Todos los partidos'); await entrar('Jornada 2'); comprobar('P09', 'cada partido conserva lo suyo', await hay(p, 'Goles · 1') && !/Joel Pech/.test(await p.locator('.dlg-lista').first().innerText()))
    comprobar('P09', 'nada en el almacenamiento del navegador', await p.evaluate(() => !/a1|gol|Luis/.test(JSON.stringify({ ...localStorage, ...sessionStorage }).replace(/firebase:[^"]*"[^}]*}/g, ''))))
    await captura('p1', [gol('a3'), gol('a3'), gol('a3')]); comprobar('P09', 'avisa si la captura guardada cambió mientras editaba', await hay(p, 'Tu captura guardada cambió mientras editabas'))
    await tocar(p, 'Usar la guardada'); await tocar(p, 'Descartar cambios'); await cerrada(p); comprobar('P09', 'la guardada prevalece, sin sumarse', await hay(p, 'Goles · 3'))
    await tocar(p, 'Cuenta'); await tocar(p, 'Salir'); comprobar('P09', 'salir con un borrador pendiente avisa', await hay(p, '¿Salir sin enviar?')); await tocar(p, 'Salir y perder los cambios')
    await p.getByLabel('Correo').fill('dB@prueba.test'); await p.getByLabel('Contraseña').fill('ficticia-dB'); await tocar(p, 'Entrar', true); await hay(p, /Delegado · Sirenas/); await hay(p, 'Jornadas anteriores')
    const t = await texto(p); await entrar('Jornada 2'); comprobar('P09', 'la otra cuenta no ve borradores ni capturas ajenas', !/sin enviar|En revisión/.test(t) && await hay(p, 'Goles · 0'))
    await p.cerrar()
  },
  async R01() {
    await torneo([par('p1', 2, min(-dia)), par('p2', 1, min(-9 * dia), { visitanteId: 'C' })]); await captura('p1', [gol('a1')])
    const [a, b] = await Promise.all([abrir('dA'), abrir('dA')]), quien = async (x) => { const c = await emu.ver('capturas/T_p1_A'); return x ? c : c.eventos.map((e) => e.jugadorId).join() }
    const agregar = async (p, ids) => { for (const j of ids) { await tocar(p, '+ Gol'); await hoja(p).getByLabel('Anotador').selectOption(j); await tocar(p, 'Agregar gol'); await cerrada(p) } }
    const enviar = (p) => hoja(p).getByRole('button', { name: 'Enviar corrección' })
    for (const [p, ids] of [[a, ['a2']], [b, ['a3', 'a3']]]) { await tocar(p, 'Corregir mi captura'); await agregar(p, ids); await tocar(p, /Revisar captura/) }
    await enviar(b).click(); await cerrada(b); comprobar('A01.1', 'B guardó sus tres goles', await quien() === 'a1,a3,a3', await quien())
    comprobar('A01.1', 'A ve el conflicto dentro de la hoja y el envío queda deshabilitado', await hoja(a).getByText(/Otra sesión cambió tu captura/).waitFor().then(() => true, () => false) && await enviar(a).isDisabled())
    comprobar('A01.1', 'la hoja conserva la versión de A', /2 goles[\s\S]*Luis Can[\s\S]*Joel Pech/.test(await hoja(a).innerText()) && !/Raúl/.test(await hoja(a).innerText())); await espera(400); await foto(a, 'A01-conflicto')
    await tocar(a, 'Comparar con la guardada'); await espera(400); const t = await hoja(a).innerText(); await foto(a, 'A01-comparar')
    comprobar('A01.3', 'la comparación muestra las dos versiones completas, sin mezclarlas', /Guardada[\s\S]*3 goles[\s\S]*Luis Can[\s\S]*Raúl May[\s\S]*Raúl May[\s\S]*La tuya, sin enviar[\s\S]*2 goles[\s\S]*Luis Can[\s\S]*Joel Pech/.test(t))
    await hoja(a).getByRole('button', { name: 'Volver a editar' }).click(); await cerrada(a); comprobar('A01.1', 'el borrador de A sigue completo', await hay(a, 'Goles · 2') && await hay(a, '9 · Joel Pech') && await quien() === 'a1,a3,a3')
    await tocar(a, /Revisar captura/); comprobar('A01.3', 'sin resolver, «Revisar» lleva a comparar y no a enviar', await hay(a, 'Tu captura cambió') && await enviar(a).count() === 0)
    await tocar(a, 'Seguir con la mía'); await cerrada(a); comprobar('A01.3', 'elegir la propia no guarda todavía', await quien() === 'a1,a3,a3' && await hay(a, 'Goles · 2'))
    await agregar(a, ['a3']); await tocar(a, /Revisar captura/); await enviar(a).click(); await cerrada(a)
    comprobar('A01.3', 'tras editar y revisar de nuevo, reemplaza a conciencia: un documento y tres goles', await quien() === 'a1,a2,a3' && (await emu.lista('capturas')).length === 1, await quien())
    // El cambio llega cuando el envío ya salió: la pantalla no alcanza a avisar.
    await tocar(a, 'Corregir mi captura'); await agregar(a, ['a1']); await tocar(a, /Revisar captura/); let veces = 0
    await a.route(/:commit/, async (r) => { if (!veces++) await captura('p1', [gol('a3')]); await r.continue() }); await enviar(a).click()
    comprobar('A01.2', 'cambio después de tocar «Enviar»: se rechaza, avisa y no pisa lo nuevo', await hay(a, /No se envió: tu captura guardada cambió/, 9000) && await quien() === 'a3' && !/Captura enviada/.test(await texto(a)), { envios: veces }); await a.unroute(/:commit/)
    await tocar(a, 'Comparar con la guardada'); await hoja(a).getByRole('button', { name: 'Usar la guardada' }).click(); await tocar(a, 'Descartar cambios'); await cerrada(a); comprobar('A01.3', 'usar la guardada recupera la versión vigente', await hay(a, 'Goles · 1') && await hay(a, '11 · Raúl May'))
    // Hoja de gol abierta sin borrador: lo que llega no se mezcla con lo que se edita.
    await tocar(a, 'Editar gol 1'); await captura('p1', [gol('a1'), gol('a1')]); await espera(500); await hoja(a).getByLabel('Anotador').selectOption('a2'); await tocar(a, 'Guardar cambios'); await cerrada(a)
    comprobar('A01.1', 'editar un gol mientras llega otra versión: no mezcla y marca el conflicto', await hay(a, 'Goles · 1') && await hay(a, '9 · Joel Pech') && await hay(a, 'Tu captura guardada cambió mientras editabas') && await quien() === 'a1,a1')
    await tocar(a, 'Todos los partidos'); await a.locator('article', { hasText: 'Jornada 1' }).getByRole('button').click(); await tocar(a, 'Sí, ya terminó'); await tocar(a, /Revisar captura/)
    comprobar('A01.4', 'el conflicto de un partido no afecta a otro', await hoja(a).getByRole('button', { name: 'Enviar captura' }).isEnabled())
    // Primera captura: mientras A la revisa, B la envía.
    await b.locator('article', { hasText: 'Jornada 1' }).getByRole('button').click(); await tocar(b, 'Sí, ya terminó'); await agregar(b, ['a2']); await tocar(b, /Revisar captura/); await tocar(b, 'Enviar captura'); await cerrada(b)
    comprobar('A01.4', 'primera captura enviada en otra sesión: la revisión vieja se bloquea', await hay(a, /Otra sesión cambió tu captura/) && await hoja(a).getByRole('button', { name: 'Enviar captura' }).isDisabled() && (await emu.ver('capturas/T_p2_A')).eventos.length === 1)
    await a.cerrar(); await b.cerrar()
  },
  async R02() {
    const ruta = 'capturas/T_p1_A', quien = async () => (await emu.ver(ruta))?.eventos.map((e) => e.jugadorId).join() ?? null
    const preparar = async (p, ids) => { await tocar(p, /Capturar resultado/); await tocar(p, 'Sí, ya terminó'); for (const j of ids) { await tocar(p, '+ Gol'); await hoja(p).getByLabel('Anotador').selectOption(j); await tocar(p, 'Agregar gol'); await cerrada(p) } await tocar(p, /Revisar captura/) }
    const NOMBRE = { a1: 'Luis Can', a2: 'Joel Pech', a3: 'Raúl May' }
    for (const [cual, l, r] of [['A lenta', ['a1', 'a2'], ['a1', 'a3', 'a3']], ['B lenta', ['a1', 'a3', 'a3'], ['a1', 'a2']]]) {
      await reponer(); await torneo([par('p1', 2, min(-dia))]); const [x, y] = await Promise.all([abrir('dA'), abrir('dA')]); await Promise.all([preparar(x, l), preparar(y, r)])
      let antes = 'sin envío', condicion = ''
      await x.route(/:commit/, async (ruta) => { if (antes === 'sin envío') { condicion = JSON.stringify(ruta.request().postDataJSON().writes?.[0]?.currentDocument); antes = await quien(); await tocar(y, 'Enviar captura'); await hay(y, /^Captura enviada/) } await ruta.continue() })
      await tocar(x, 'Enviar captura'); const aviso = await hay(x, /No se envió: tu captura guardada cambió/, 9000)
      comprobar('I2', `${cual}: ambas partieron sin captura y la otra confirmó antes`, antes === null && condicion === '{"exists":false}' && aviso, { antes, condicion })
      await hoja(x).getByText(/Otra sesión cambió tu captura/).waitFor(); await espera(300); const t = await hoja(x).innerText(); if (cual === 'A lenta') await foto(x, 'I2-conflicto')
      comprobar('I2', `${cual}: se conserva la captura que ganó, sin éxito falso y con el borrador intacto`, await quien() === r.join() && l.every((j) => t.includes(NOMBRE[j])) && t.includes(`${l.length} goles`) && await hoja(x).getByRole('button', { name: 'Enviar captura' }).isDisabled(), await quien())
      await x.unroute(/:commit/); await tocar(x, 'Comparar con la guardada'); await espera(300); const c = await hoja(x).innerText(); if (cual === 'A lenta') await foto(x, 'I2-comparar')
      comprobar('I2', `${cual}: compara las dos versiones`, c.indexOf(`${r.length} goles`) > 0 && c.lastIndexOf(`${l.length} goles`) > c.indexOf('La tuya, sin enviar'))
      await tocar(x, 'Seguir con la mía'); await cerrada(x); const intacta = await quien() === r.join(); await tocar(x, /Revisar captura/); await tocar(x, 'Enviar corrección'); await hay(x, /^Captura enviada/)
      comprobar('I2', `${cual}: solo tras revisar de nuevo la reemplaza, en un único documento`, intacta && await quien() === l.join() && (await emu.lista('capturas')).length === 1); await x.cerrar(); await y.cerrar()
    }
    // I3: el envío llega, la respuesta no. El delegado vuelve a tocar «Enviar».
    await reponer(); await torneo([par('p1', 2, min(-dia))]); const p = await abrir('dA')
    for (const que of ['Enviar captura', 'Enviar corrección']) {
      if (que === 'Enviar captura') await preparar(p, ['a1']); else { await tocar(p, 'Corregir mi captura'); await tocar(p, '+ Gol'); await hoja(p).getByLabel('Anotador').selectOption('a2'); await tocar(p, 'Agregar gol'); await cerrada(p); await tocar(p, /Revisar captura/) }
      await p.route(/:commit/, async (r) => { await r.fetch(); await r.abort() }); await tocar(p, que); const incierto = await hay(p, /no sabemos si se guardó/, 25000); await p.unroute(/:commit/)
      const antes = JSON.stringify(await emu.crudo(ruta)), pedidos = []; const oir = (r) => { if (/:commit/.test(r.url())) pedidos.push(r.postDataJSON().writes?.length ? (r.postDataJSON().writes[0].currentDocument?.exists === false ? 'crear si no existe' : 'escribir') : 'sin escrituras') }; p.on('request', oir)
      await espera(800); await tocar(p, que); const bien = await hay(p, /^Captura enviada/, 9000); p.off('request', oir)
      comprobar('I3', `${que}: respuesta perdida, reintento reconocido y documento completo idéntico`, incierto && bien && antes === JSON.stringify(await emu.crudo(ruta)) && !pedidos.includes('escribir'), { pedidos, goles: await quien() })
    }
    await p.cerrar()
  },
  async P10() {
    await torneo([par('p1', 2, min(-5))], { jugadores: LARGO }); await vivo('p1', 'primer')
    const p = await abrir('dA', 320, 700); await tocar(p, 'Abrir marcador en vivo')
    comprobar('P10', '30 anotadores, con «Sin identificar» siempre a la vista', await p.locator('.dlg-anotadores button').count() === 30 && await boton(p, 'Sin identificar').isVisible())
    await boton(p, /^29 · /).click(); comprobar('P10', 'el último de la lista también anota', await hasta(async () => (await goles())[0]?.jugadorId === 'l29')); await foto(p, 'P10-30-jugadores-320')
    await tocar(p, 'Plantel', true); const b = p.getByRole('searchbox'), n = () => p.locator('.dlg-evento').filter({ visible: true }).count()
    const r = {}; for (const q of ['etcheverri', '29', 'ZZZ', '']) { await b.fill(q); r[q || 'todo'] = await n() }
    comprobar('P10', 'búsqueda por nombre, número y sin resultados', JSON.stringify(r) === JSON.stringify({ 29: 1, etcheverri: 6, ZZZ: 0, todo: 30 }), r)
    await b.fill('zzz'); comprobar('P10', 'sin resultados lo dice', await hay(p, /Ningún jugador coincide/)); await b.fill('')
    await tocar(p, '+ Pedir alta'); const h = hoja(p), alta = async (nombre, num) => { await h.getByLabel('Nombre y apellidos').fill(nombre); await h.getByLabel('Número').fill(num); await h.getByRole('button', { name: 'Pedir alta' }).click(); await espera(150); return await h.count() ? (await h.locator('.mensaje').innerText()) : 'pedida' }
    const m = [await alta('', ''), await alta('Nuevo Ficticio', '100'), await alta('IVAN  TUN', '5'), await alta('jugador ficticio 1', '')]
    comprobar('P10', 'alta individual: nombre, número y repetidos se validan', /Escribe el nombre/.test(m[0]) && /0 a 99/.test(m[1]) && /ya está en Sirenas/.test(m[2]) && /ya está en el plantel/.test(m[3]), m)
    await h.getByLabel('Es menor de edad').check(); await alta('Nuevo Ficticio', '0'); await cerrada(p)
    await tocar(p, 'Pegar lista'); await h.getByRole('textbox').fill('1\tUno Nuevo (M)\tPortero\n2\tDos Nuevo\n3\tuno nuevo\n4\tIvan Tun\n5\tNuevo Ficticio\nMédico: Persona Ficticia'); await espera(400); await foto(p, 'P10-lista-320')
    const v = await h.innerText(); comprobar('P10', 'vista previa: 2 altas y 4 omitidos con su motivo', /Se piden 2 altas/.test(v) && /Se omiten 4 renglones/.test(v) && ['Repetido en la lista', 'Ya está en Sirenas', 'Ya está pedida', 'Cuerpo técnico'].every((x) => v.includes(x)))
    await tocar(p, 'Pedir 2 altas'); await cerrada(p); await tocar(p, /^Solicitudes/); await hay(p, 'Dos Nuevo')
    const s = await emu.lista('solicitudes'); comprobar('P10', 'tres altas, ninguna duplicada; número 0 y edad llegan al administrador', s.length === 3 && new Set(s.map((x) => x.datos.nombre)).size === 3 && s.filter((x) => x.datos.menor).length === 2 && s.some((x) => x.datos.numero === 0))
    comprobar('P10', 'el resumen de solicitudes no menciona la edad', !/menor|edad/i.test(await texto(p)))
    comprobar('P10', '320 px sin desborde horizontal', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.cerrar()
  },
  async P11() {
    await torneo([par('p1', 2, min(5 * dia))]); const sol = (id, x) => emu.poner('solicitudes/' + id, { torneoId: 'T', equipoId: 'A', estado: 'pendiente', creadoPor: 'dA', creadoEn: new Date(), ...x })
    await sol('s1', { tipo: 'alta', datos: { nombre: 'Diego Tun', menor: true } }); await sol('s2', { tipo: 'baja', jugadorId: 'a3' }); await sol('s3', { tipo: 'alta', estado: 'rechazada', datos: { nombre: 'Iván Chan' } })
    const [p, ad] = await Promise.all([abrir('dA'), abrir('admin', 1100)]); await tocar(p, 'Plantel', true)
    comprobar('P11', 'contadores separados', await hay(p, /2 pendientes · 1 rechazada/) && await hay(p, 'Plantel aprobado · 3')); await foto(p, '04-Plantel-A')
    await tocar(p, 'Ver ficha de Luis Can'); await tocar(p, 'Confirmar solicitud de baja'); await cerrada(p)
    comprobar('P11', 'baja pedida desde la ficha: sigue en el plantel como «Baja pendiente»', await hay(p, /3 pendientes · 1 rechazada/) && await boton(p, 'Baja pendiente de Luis Can').count() === 1 && await hay(p, 'Plantel aprobado · 3'))
    await tocar(p, 'Baja pendiente de Luis Can'); comprobar('P11', 'no deja pedir otra baja igual', await hoja(p).getByRole('button', { name: 'Confirmar solicitud de baja' }).count() === 0)
    await tocar(p, 'Cancelar solicitud de baja'); await tocar(p, 'Sí, cancelar solicitud'); await cerrada(p); comprobar('P11', 'cancelar la quita', await hay(p, /2 pendientes · 1 rechazada/) && (await emu.lista('solicitudes')).length === 3)
    await tocar(p, /^Solicitudes/); await tocar(p, 'Descartar alta de Iván Chan'); await tocar(p, 'Descartar', true); await cerrada(p); comprobar('P11', 'descartar el rechazo', await hay(p, /2 pendientes · 0 rechazadas/))
    await foto(p, 'P11-solicitudes')
    await tocar(p, 'Cancelar alta de Diego Tun')
    await tocar(ad, 'Aprobar todas'); await hoja(ad).getByRole('button', { name: 'Aprobar 2' }).click()
    comprobar('P11', 'si el administrador la resuelve con la hoja abierta, se bloquea y lo dice', await hay(p, 'El administrador ya la resolvió') && await boton(p, 'Sí, cancelar solicitud').isDisabled()); await tocar(p, 'Volver'); await cerrada(p)
    await tocar(p, /^Jugadores/); const t = await texto(p); comprobar('P11', 'plantel y contadores se actualizan solos: entra el alta y sale la baja', /Diego Tun/.test(t) && !/Raúl May/.test(t) && /Plantel aprobado · 3/.test(t) && !/pendientes ·/.test(t))
    comprobar('P11', 'el delegado no tiene cómo aprobar ni ve la edad', await boton(p, /Aprobar|Rechazar/).count() === 0 && !/menor de edad/i.test(t) && !JSON.stringify(await emu.ver('torneos/T')).includes('menor'))
    await Promise.all([p, ad].map((x) => x.cerrar()))
  },
  async P12() {
    await torneo([par('p1', 2, min(-5)), par('p2', 1, min(-dia))]); await vivo('p1', 'primer'); const p = await abrir('dA'); await tocar(p, 'Abrir marcador en vivo'); await boton(p, '7 · Luis Can').waitFor()
    await p.ctx.setOffline(true); await hay(p, /Sin conexión\. Lo que ves/); await tocar(p, '7 · Luis Can'); comprobar('P12', 'sin conexión: avisa y no cuenta el gol', await hay(p, /no se guardó nada/) && await marcadorDe(p) === '0 – 0')
    await p.ctx.setOffline(false); await espera(1500); comprobar('P12', 'al volver la señal no se envía solo', (await goles()).length === 0)
    await p.route(/:commit/, (r) => r.abort()); await tocar(p, '7 · Luis Can'); comprobar('P12', 'se corta al enviar: dice que no sabe si se guardó', await hay(p, /no sabemos si se guardó/, 25000) && (await goles()).length === 0); await p.unroute(/:commit/)
    let envios = 0; await p.route(/:commit/, async (r) => { envios++; await r.fetch(); await r.abort() }); await espera(800); await tocar(p, '9 · Joel Pech')
    comprobar('P12', 'se guardó pero la respuesta se perdió: un solo envío, avisa y la pantalla se pone al día', await hay(p, /no sabemos si se guardó/, 25000) && envios === 1 && (await goles()).length === 1 && await hasta(async () => await marcadorDe(p) === '1 – 0', 8000), { envios, goles: (await goles()).length }); await p.unroute(/:commit/)
    await espera(800); await tocar(p, '7 · Luis Can'); comprobar('P12', 'después se puede seguir anotando', await hasta(async () => (await goles()).length === 2))
    await tocar(p, 'Todos los partidos'); await tocar(p, 'Capturar resultado'); await tocar(p, 'Sí, ya terminó'); await tocar(p, '+ Gol'); await hoja(p).getByLabel('Anotador').selectOption('a1'); await tocar(p, 'Agregar gol'); await cerrada(p); await tocar(p, /Revisar captura/)
    await p.route(/:commit/, (r) => r.fulfill({ status: 503, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"error":{"status":"UNAVAILABLE","message":"simulado"}}' })); await tocar(p, 'Enviar captura')
    comprobar('P12', 'error al enviar la captura: sin éxito falso y el borrador sigue', await hay(p, /no sabemos si se guardó/, 25000) && (await emu.lista('capturas')).length === 0 && !/Captura enviada/.test(await texto(p))); await p.unroute(/:commit/)
    const t = await emu.ver('torneos/T'); t.partidos[1].estado = 'finalizado'; t.publicados = ['p2']; await emu.poner('torneos/T', { ...t, creadoEn: new Date(), guardadoEn: new Date() })
    comprobar('P12', 'publicado durante la revisión: el envío se bloquea', await hay(p, /ya publicó el resultado\. Ya no se puede enviar/) && await boton(p, 'Enviar captura').isDisabled()); await tocar(p, 'Volver a editar'); await cerrada(p)
    comprobar('P12', 'lo escrito queda a la vista, en lectura', await hay(p, /sigue aquí para consultarlo/) && await hay(p, '7 · Luis Can') && await boton(p, /Editar|Revisar|\+ Gol/).count() === 0 && (await emu.lista('capturas')).length === 0)
    await p.cerrar()
  },
  async P13() {
    const L = 'Deportivo Independiente San Miguel Norte'
    await torneo([par('p1', 2, min(-5)), par('p2', 1, min(-dia)), par('p3', 3, min(-9 * dia), { estado: 'finalizado', eventos: [gol('l1')] })], { jugadores: LARGO, equipo: { A: { nombre: L }, B: { nombre: 'Anticonstitucionalmente' } } }); await vivo('p1', 'primer', [{ jugadorId: 'l0', asistenciaId: 'l5' }, {}]); await captura('p2', [gol('l0'), { tipo: 'amarilla', equipoId: 'A', jugadorId: 'l5' }]); await emu.poner('solicitudes/s2', { torneoId: 'T', equipoId: 'A', tipo: 'baja', jugadorId: 'l0', estado: 'pendiente', creadoPor: 'dA', creadoEn: new Date() })
    const medir = (p) => p.evaluate(() => { const v = (e) => { const r = e.getBoundingClientRect(); return r.width && r.height && getComputedStyle(e).visibility !== 'hidden' ? r : null }; const raiz = document.querySelector('dialog[open]') ?? document.querySelector('.delegado')
      const chicos = [...raiz.querySelectorAll('button,select,input:not([type=checkbox],[type=radio]),textarea,label:has(input[type=checkbox],input[type=radio]),a')].filter((e) => { const r = v(e); return r && (r.height < 43.5 || r.width < 43.5) }).map((e) => (e.innerText || e.type).slice(0, 20))
      const cortados = [...raiz.querySelectorAll('strong,h1,h2,h3,button,p,span')].filter((e) => v(e) && !e.closest('.sr-only') && (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline')).map((e) => e.innerText.slice(0, 24))
      return { desborde: Math.max(0, document.documentElement.scrollWidth - innerWidth, raiz.scrollWidth - raiz.clientWidth), chicos, cortados } })
    for (const [w, h] of [[320, 568], [360, 740], [390, 844], [768, 1024], [1280, 800]]) {
      const p = await abrir('dA', w, h), r = {}; r.inicio = await medir(p); await tocar(p, 'Abrir marcador en vivo'); r.marcador = await medir(p); if (w !== 390) await foto(p, `P13-marcador-${w}`)
      await tocar(p, 'Editar gol 1'); await espera(350); r.modal = await medir(p); const caja = await hoja(p).boundingBox(); r.abajo = Math.abs(caja.y + caja.height - h) < 2 && (w <= 480 ? caja.width === w : caja.width === 480 && Math.abs(caja.x - (w - 480) / 2) < 2)
      await tocar(p, 'Cancelar'); await cerrada(p); await tocar(p, 'Todos los partidos'); await tocar(p, 'Corregir mi captura'); r.captura = await medir(p); await tocar(p, /Revisar captura/); r.revision = await medir(p); await tocar(p, 'Volver a editar'); await cerrada(p)
      await tocar(p, 'Plantel', true); await hay(p, /1 pendiente/); r.plantel = await medir(p); await tocar(p, 'Pegar lista'); await hoja(p).getByRole('textbox').fill(Array.from({ length: 25 }, (_, i) => `Persona Ficticia Número ${'x'.repeat(i)}`).join('\n')); r.lista = await medir(p)
      await espera(350); r.cabecera = await hoja(p).evaluate((d) => d.scrollHeight <= d.clientHeight + 1); if (w === 320) await foto(p, 'P13-lista-larga-320')
      await hoja(p).getByRole('button', { name: 'Cancelar' }).scrollIntoViewIfNeeded(); r.alcanza = await hoja(p).getByRole('button', { name: 'Cancelar' }).evaluate((e) => { const x = e.getBoundingClientRect(); return x.bottom <= innerHeight + 1 && x.top >= 0 })
      const pantallas = Object.values(r).filter((x) => typeof x === 'object'); comprobar('P13', `${w} px: sin desborde, textos completos, objetivos de 44 px, hoja abajo y final del formulario alcanzable`, r.abajo && r.alcanza && r.cabecera && pantallas.every((x) => !x.desborde && !x.chicos.length && !x.cortados.length), { abajo: r.abajo, caja, alcanza: r.alcanza, ...Object.fromEntries(Object.entries(r).filter(([, x]) => x.desborde || x.chicos?.length || x.cortados?.length)) })
      await p.cerrar()
    }
    const p = await abrir('dA', 390, 844); await tocar(p, 'Abrir marcador en vivo'); await boton(p, 'Editar gol 1').focus(); await p.keyboard.press('Enter'); await hoja(p).waitFor()
    comprobar('P13', 'teclado: el foco entra al Anotador', await p.evaluate(() => document.activeElement.tagName) === 'SELECT'); let dentro = true; for (let i = 0; i < 14; i++) { await p.keyboard.press(i < 8 ? 'Tab' : 'Shift+Tab'); dentro &&= await p.evaluate(() => !!document.activeElement.closest('dialog')) }
    comprobar('P13', 'el foco no sale de la hoja', dentro); await p.mouse.click(195, 40); await espera(100); comprobar('P13', 'tocar el fondo ni cierra ni confirma', await hoja(p).count() === 1 && (await goles()).length === 2)
    const fondo = await p.evaluate(() => { const s = getComputedStyle(document.querySelector('dialog'), '::backdrop'), c = (e) => getComputedStyle(document.querySelector(e)); return [s.backgroundColor, c('.hoja').backgroundColor, c('.hoja-cabecera').backgroundColor, c('.hoja').color, c('.hoja-principal').backgroundColor] })
    comprobar('P13', 'colores aprobados de la hoja', fondo.join('|') === 'rgba(236, 217, 243, 0.43)|rgb(255, 255, 255)|rgb(245, 232, 248)|rgb(66, 32, 63)|rgb(112, 36, 98)' || /236, 217, 243/.test(fondo[0]) && fondo.slice(1).join('|') === 'rgb(255, 255, 255)|rgb(245, 232, 248)|rgb(66, 32, 63)|rgb(112, 36, 98)', fondo)
    await p.keyboard.press('Escape'); await cerrada(p); comprobar('P13', 'Escape cierra y el foco vuelve al botón de origen', await p.evaluate(() => document.activeElement.getAttribute('aria-label')) === 'Editar gol 1'); await p.cerrar()
    const q = await abrir('dA', 390, 844, { reducedMotion: 'reduce' }); await tocar(q, 'Abrir marcador en vivo'); await tocar(q, 'Editar gol 1'); comprobar('P13', 'con movimiento reducido no hay animación', await hoja(q).evaluate((e) => getComputedStyle(e).animationName) === 'none')
    await q.cerrar()
  },
  async P14() {
    await torneo([par('p1', 2, min(-5)), par('p2', 1, min(-7 * dia), { estado: 'finalizado', eventos: [gol('a1')] })]); await emu.poner('privados/T', { menores: { a1: true }, anuncios: [], actualizadoEn: new Date() }); await captura('p1', [gol('a1')]); await vivo('p1', 'segundo', [{ jugadorId: 'a1' }], [{ jugadorId: 'b1' }])
    const v = await nav.newContext({ viewport: { width: 390, height: 844 } }), s = await v.newPage(); s.on('pageerror', (e) => errores.push('público: ' + e.message)); await s.goto(URL_APP); await s.getByText(/Bodka/).first().waitFor(); const r = []
    for (const ver of ['partidos', 'clasificacion', 'estadisticas']) { await s.goto(`${URL_APP}/?ver=${ver}`); await s.getByText(/Bodka|Luis Can/).first().waitFor(); r.push(await s.locator('body').innerText()) }
    comprobar('P14', 'sitio público: tres secciones, sin edad ni reservados', r.every((x) => x.length > 80 && !/menor de edad|undefined|NaN/i.test(x)) && await s.evaluate(() => !document.querySelector('[class*=dlg-],[class*=hoja]'))); await v.close()
    const ad = await abrir('admin', 1100), menu = {}; for (const b of [/^Pendientes/, /^Partidos$/, /^Disciplina/, /^Equipos y/, /^Publicidad$/, /^Torneo y/, /^Sitio$/]) { await seccion(ad, b); await espera(150); menu[b.source] = (await ad.locator('.admin-seccion').innerText()).length }
    comprobar('P14', 'administrador: siete secciones', Object.values(menu).every((x) => x > 60), menu); await seccion(ad, /^Pendientes/); await tocar(ad, 'Revisar resultado'); const c = (await ad.locator('.adm-tablero .adm-goles').allInnerTexts()).join(' – ')
    comprobar('P14', 'revisión del administrador: captura de A y vivo de B, sin duplicar', /1\s*–\s*1/.test(c), c.slice(0, 80).replace(/\s+/g, ' ')); await tocar(ad, 'Continuar a publicación'); await hoja(ad).getByRole('button', { name: 'Publicar resultado' }).click()
    comprobar('P14', 'publicar cierra la captura y retira el marcador', await hasta(async () => (await emu.ver('capturas/T_p1_A')).cerrada === true && await emu.ver('envivo/T_p1') === null)); await ad.cerrar()
    const p = await abrir('dA'); comprobar('P14', 'el delegado ve los dos resultados, en lectura', await p.locator('article', { hasText: 'Publicado' }).count() === 2 && await p.locator('article button').count() === 0)
    comprobar('P14', 'el delegado nunca pide datos reservados', !(await p.evaluate(() => window.__consumo.detalle.join())).match(/privados|cobros|usuarios:[2-9]/)); await p.cerrar()
  },
  async P15() {
    await torneo([par('p1', 2, min(-5)), par('p2', 1, min(-dia))], { jugadores: LARGO }); await vivo('p1', 'primer', [{ jugadorId: 'l1' }]); await captura('p2', [])
    const p = await abrir('dA'), c = () => p.evaluate(() => { const { escuchas, abiertas, conteos, detalle } = window.__consumo; return { escuchas, abiertas, conteos, documentos: detalle.length, rutas: [...new Set(detalle.map((x) => x.split(':')[0]))].join() } }); await hay(p, 'En revisión'); const antes = await c()
    await tocar(p, 'Abrir marcador en vivo'); await tocar(p, 'Editar gol 1'); await p.keyboard.press('Escape'); await cerrada(p); await tocar(p, 'Terminar partido'); await p.keyboard.press('Escape'); await cerrada(p); await tocar(p, 'Todos los partidos'); await tocar(p, 'Corregir mi captura'); await tocar(p, '+ Tarjeta'); await tocar(p, 'Cancelar'); await cerrada(p); const partidos = await c()
    await tocar(p, 'Plantel', true); await p.getByRole('searchbox').waitFor(); await espera(400); const plantel = await c(); for (const q of ['j', 'ju', 'jug', '1', '']) await p.getByRole('searchbox').fill(q)
    for (let i = 0; i < 4; i++) { await tocar(p, 'Partidos', true); await tocar(p, 'Plantel', true) } await tocar(p, 'Ver ficha de Jugador Ficticio 1'); await p.keyboard.press('Escape'); await cerrada(p); await tocar(p, '+ Pedir alta'); await p.keyboard.press('Escape'); await cerrada(p); const final = await c()
    comprobar('P15', 'navegar, abrir hojas y buscar: ninguna escritura', p.escrituras.length === 0, p.escrituras)
    comprobar('P15', 'modales y vistas de partidos no abren consultas', JSON.stringify(antes) === JSON.stringify(partidos), partidos); comprobar('P15', 'el plantel abre una sola consulta (solicitudes) y no se repite al cambiar de pestaña', plantel.abiertas - partidos.abiertas === 1 && JSON.stringify(plantel) === JSON.stringify(final), final); await p.cerrar()
    // Vista de captura equivalente a la referencia 03.
    await reponer(); await torneo([par('p1', 2, min(-5))]); await vivo('p1', 'final', [{ jugadorId: 'a1', asistenciaId: 'a2' }, { jugadorId: 'a3' }]); const q = await abrir('dA'); await tocar(q, 'Completar captura'); await tocar(q, '+ Tarjeta'); await hoja(q).getByLabel('Jugador').selectOption('a2'); await tocar(q, 'Agregar tarjeta'); await cerrada(q); await foto(q, '03-Captura-A'); await q.cerrar()
  },
}
for (const [id, caso] of Object.entries(CASOS)) {
  if (SOLO && !SOLO.includes(id)) continue
  await reponer(); const inicio = Date.now()
  await caso().catch(async (e) => { comprobar(id, 'el caso terminó', false, e.message.split('\n').slice(0, 4).join(' | ')); for (const c of nav.contexts()) { for (const p of c.pages()) await p.screenshot({ path: `${FOTOS}/FALLA-${id}.png` }).catch(() => {}); await c.close() } })
  anotar(id, 'segundos', String(Math.round((Date.now() - inicio) / 100) / 10))
}
comprobar('P14', 'sin errores de JavaScript en ninguna sesión', !errores.length, errores)
comprobar('P14', 'ninguna petición a un servidor externo salvo tipografías (la imagen con que el SDK de Firestore revisa la red se bloquea)', !externos.size, [...externos])
await nav.close(); servidor.kill(); await fin()
