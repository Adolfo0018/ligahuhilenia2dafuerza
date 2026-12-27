// OT-003-R02: la identidad del gol que se deshace, con los servicios reales y sin navegador. Cada caso compara el documento del
// emulador y su updateTime. Uso: node identidad.mjs <liga-local>
import { comprobar, cuentas, definido, emu, fin, sesion } from './arnes.mjs'

const RUTA = 'envivo/T_p1', ID = 'gol-01234567'
const [a, b, d, rival] = await Promise.all(['admin', 'admin2', 'dA', 'dB'].map((u) => sesion(u)))
const [va, vb, vd, vr] = await Promise.all([a, b, d, rival].map((s) => s.usar('lib/envivo.ts')))
const t = definido(3, { publicados: ['p2', 'p3'] }); Object.assign(t.partidos[0], { estado: 'programado', eventos: [] })

const leer = async () => va.aEnVivo('T_p1', await emu.ver(RUTA))
const hora = async () => (await emu.crudo(RUTA)).updateTime
const lista = async (lado = 'golesLocal') => (await leer())[lado]
const iguales = (x, y) => JSON.stringify(x) === JSON.stringify(y)
/** Marcador recién abierto; `goles` se siembran directo en el emulador, como los habría dejado otra versión. */
async function abrir(goles = [], visitante = []) {
  await emu.limpiar(); await cuentas(); await emu.poner('torneos/T', t); await va.iniciarPartido('T', t.partidos[0])
  if (goles.length || visitante.length) await sembrar(goles, visitante)
}
async function sembrar(golesLocal, golesVisitante = []) { const v = await emu.ver(RUTA); await emu.poner(RUTA, { ...v, inicioEn: new Date(v.inicioEn), actualizadoEn: new Date(), golesLocal, golesVisitante }) }
/** Lo que pasó al intentarlo: 'ok' o el error, y si el documento quedó sin tocar. */
async function intentar(v, equipoId, cambio, funcion = 'cambiarGoles') {
  const antes = await emu.crudo(RUTA), e = await v[funcion](await leer(), equipoId, cambio).then(() => null, (x) => x), despues = await emu.crudo(RUTA)
  return { texto: e?.message ?? 'ok', irreconocible: e instanceof v.GolIrreconocible, intacto: iguales(antes, despues), horas: [antes.updateTime, despues.updateTime] }
}
const sumar = (id) => ({ tipo: 'sumar', gol: { id } }), deshacer = (id) => ({ tipo: 'deshacer', id })
const avisa = (r) => r.irreconocible && r.intacto && /No se quitó ninguno/.test(r.texto)

// ---------- Alta con un ID repetido
await abrir(); await va.cambiarGoles(await leer(), 'A', sumar(ID))
let r = await intentar(va, 'A', sumar(ID))
comprobar('ALTA', 'repetir el ID en la misma sesión: se rechaza sin escribir y queda un gol', r.texto !== 'ok' && r.intacto && (await lista()).length === 1, r)
r = await intentar(vb, 'A', sumar(ID))
comprobar('ALTA', 'repetirlo desde otra sesión: igual', r.texto !== 'ok' && r.intacto && (await lista()).length === 1, r)
r = await intentar(vd, 'A', sumar(ID), 'cambiarMisGoles')
comprobar('ALTA', 'repetirlo como delegado: igual', r.texto !== 'ok' && r.intacto && (await lista()).length === 1, r)
r = await intentar(va, 'B', sumar(ID))
comprobar('ALTA', 'el mismo ID en el otro equipo no es una repetición', r.texto === 'ok' && (await lista('golesVisitante')).length === 1, r.texto)
r = await intentar(va, 'B', deshacer(ID))
comprobar('ALTA', 'y deshacerlo ahí no toca al primero', r.texto === 'ok' && !(await lista('golesVisitante')).length && (await lista())[0].id === ID)

// Dos sesiones leen el marcador vacío. Una se detiene justo antes de confirmar y la otra confirma primero.
for (const [nombre, lenta, rapida, n] of [['A espera a B', va, vb, a.n], ['B espera a A', vb, va, b.n]]) {
  await abrir(); const visto = await leer(); let gano = 0
  globalThis.fallo = { [n]: async (paso) => { if (paso !== 'confirmar' || gano) return; gano = 1; await rapida.cambiarGoles(visto, 'A', sumar(ID)); gano = await hora() } }
  const e = await lenta.cambiarGoles(visto, 'A', sumar(ID)).then(() => 'ok', (x) => x.message); globalThis.fallo = undefined
  comprobar('ALTA', `a la vez, ${nombre}: un gol, una escritura y la segunda sesión recibe el aviso`, e !== 'ok' && (await lista()).length === 1 && await hora() === gano, { aviso: e, trasLaPrimera: gano, final: await hora() })
}
let sueltas = 0
for (let i = 0; i < 10; i++) { await abrir(); const visto = await leer(), rs = await Promise.all([va, vb].map((v) => v.cambiarGoles(visto, 'A', sumar(ID)).then(() => 1, () => 0))); if (rs[0] + rs[1] === 1 && (await lista()).length === 1) sueltas++ }
comprobar('ALTA', 'diez veces a la vez sin orden fijo: siempre una acepta y la otra no', sueltas === 10, sueltas)

// ---------- Marcador que ya trae el ID repetido
for (const [nombre, goles] of [['dos iguales', [{ id: ID }, { id: ID }]], ['dos con autores distintos', [{ id: ID, jugadorId: 'a1' }, { id: ID, jugadorId: 'a2' }]], ['tres, con otro en medio', [{ id: ID }, { jugadorId: 'a1' }, { id: ID }, { id: ID }]]]) {
  await abrir(goles); r = await intentar(va, 'A', deshacer(ID))
  comprobar('AMBIGUO', `${nombre}: avisa, no escribe y siguen todos`, avisa(r) && (await lista()).length === goles.length, r)
}
r = await intentar(va, 'A', sumar('gol-nuevo')); const s = await intentar(va, 'A', deshacer('gol-nuevo'))
comprobar('AMBIGUO', 'aun así se puede sumar y deshacer un gol con otro ID', r.texto === 'ok' && s.texto === 'ok' && (await lista()).length === 4)
await abrir([{ id: ID }, { id: ID }]); await va.cambiarGoles(await leer(), 'A', { tipo: 'quitar', i: 1, visto: await lista() })
comprobar('AMBIGUO', 'quitar uno a mano desde la lista sigue funcionando y resuelve la repetición', (await lista()).length === 1 && (await intentar(va, 'A', deshacer(ID))).texto === 'ok' && !(await lista()).length)

// ---------- ID ausente o que no está
for (const id of [undefined, null, '']) {
  await abrir([{ jugadorId: 'a1' }, {}]); r = await intentar(va, 'A', deshacer(id))
  comprobar('AUSENTE', `deshacer con ID ${JSON.stringify(id) ?? 'sin definir'}: no toca los goles que nunca tuvieron ID`, avisa(r) && (await lista()).length === 2, r)
  await abrir([{}]); r = await intentar(va, 'A', deshacer(id))
  comprobar('AUSENTE', `y tampoco si solo hay uno (${JSON.stringify(id) ?? 'sin definir'})`, avisa(r) && (await lista()).length === 1)
}
await abrir([{ id: 'gol-otro' }, { jugadorId: 'a1' }]); r = await intentar(va, 'A', deshacer(ID))
comprobar('AUSENTE', 'cero coincidencias: avisa y no escribe', avisa(r) && (await lista()).length === 2, r)
await abrir([], [{ id: ID }]); r = await intentar(va, 'A', deshacer(ID))
comprobar('AUSENTE', 'si el ID solo está en el otro equipo, tampoco', avisa(r) && (await lista('golesVisitante')).length === 1)

// ---------- El gol propio entre otros
await abrir(); await va.cambiarGoles(await leer(), 'A', sumar('gol-1')); await vb.cambiarGoles(await leer(), 'A', sumar('gol-2')); await va.cambiarGoles(await leer(), 'A', deshacer('gol-1'))
comprobar('PROPIO', 'dos sin autor con IDs distintos: quita el propio y deja el otro', iguales(await lista(), [{ id: 'gol-2' }]), await lista())
await abrir(); await va.cambiarGoles(await leer(), 'A', sumar(ID)); await vd.cambiarMisGoles(await leer(), 'A', { tipo: 'sumar', gol: { jugadorId: 'a2' } }); await va.cambiarGoles(await leer(), 'A', deshacer(ID))
comprobar('PROPIO', 'un gol posterior del delegado se conserva', iguales(await lista(), [{ jugadorId: 'a2' }]), await lista())
await abrir(); await va.cambiarGoles(await leer(), 'A', sumar(ID)); await vd.cambiarMisGoles(await leer(), 'A', { tipo: 'quitar', i: 0, visto: await lista() }); await vd.cambiarMisGoles(await leer(), 'A', { tipo: 'sumar', gol: {} }); r = await intentar(va, 'A', deshacer(ID))
comprobar('PROPIO', 'sustituido por el delegado: avisa y conserva el suyo', avisa(r) && iguales(await lista(), [{}]), r)
await abrir(); await va.cambiarGoles(await leer(), 'A', sumar(ID)); await vd.cambiarMisGoles(await leer(), 'A', { tipo: 'cambiar', i: 0, visto: await lista(), gol: { jugadorId: 'a1' } }); r = await intentar(va, 'A', deshacer(ID))
comprobar('PROPIO', 'completado por el delegado: avisa y conserva el anotador', avisa(r) && iguales(await lista(), [{ jugadorId: 'a1' }]), r)
await abrir(); await va.cambiarGoles(await leer(), 'A', sumar(ID)); await vb.borrarEnVivo('T_p1'); await vb.iniciarPartido('T', t.partidos[0]); await vb.cambiarGoles(await leer(), 'A', sumar('gol-nuevo')); r = await intentar(va, 'A', deshacer(ID))
comprobar('PROPIO', 'marcador reiniciado: avisa y conserva el gol nuevo', avisa(r) && iguales(await lista(), [{ id: 'gol-nuevo' }]), r)

// ---------- Lo que no cambia
await abrir([{ jugadorId: 'a1' }, {}]); await vd.cambiarMisGoles(await leer(), 'A', { tipo: 'sumar', gol: {} }); await va.cambiarGoles(await leer(), 'A', { tipo: 'sumar', gol: {} })
comprobar('IGUAL', 'los goles sin ID se pueden repetir, como antes', iguales(await lista(), [{ jugadorId: 'a1' }, {}, {}, {}]), await lista())
r = await intentar(vr, 'A', { tipo: 'sumar', gol: {} }, 'cambiarMisGoles')
comprobar('IGUAL', 'el delegado rival sigue sin poder tocar esos goles', r.texto !== 'ok' && r.intacto, r.texto)
await va.cambiarEstado(await leer(), 'final'); r = await intentar(vd, 'A', { tipo: 'sumar', gol: {} }, 'cambiarMisGoles')
comprobar('IGUAL', 'y el propio, sin poder tocar un partido terminado', r.texto !== 'ok' && r.intacto, r.texto)
await fin()
