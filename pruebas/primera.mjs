// OT-002-R02: creación simultánea de la primera captura (I2) y reintento idéntico (I3), contra el emulador.
// Uso: node primera.mjs <liga-local>. Compara el documento completo del servidor, incluida la hora de su última escritura.
import { anotar, comprobar, cuentas, definido, emu, fin, intento, sesion } from './arnes.mjs'
const [a, b, dB, nadie, nuevo] = await Promise.all(['dA', 'dA', 'dB', '', 'nuevo'].map((u) => sesion(u)))
const [A, B, R, N, P] = await Promise.all([a, b, dB, nadie, nuevo].map((s) => s.usar('lib/delegados.ts')))
const RUTA = 'capturas/T_p1_A', CAMBIO = /No se envió: tu captura guardada cambió/, INCIERTO = /no sabemos si se guardó/, CERRADO = /ya se publicó/
const torneo = (x = {}) => { const t = definido(3, { publicados: ['p2', 'p3'], ...x }); Object.assign(t.partidos[0], { estado: 'programado', eventos: [], fecha: '2026-10-01T12:00' }); return t }
const reponer = async () => { globalThis.fallo = {}; await emu.limpiar(); await cuentas(); await emu.poner('torneos/T', torneo()) }
const datos = (ids, x = {}) => ({ torneoId: 'T', partidoId: 'p1', equipoId: 'A', enviadoPor: 'dA', eventos: ids.map((jugadorId) => ({ tipo: 'gol', equipoId: 'A', jugadorId })), ...x })
const crudo = () => emu.crudo(RUTA), igual = (x, y) => JSON.stringify(x) === JSON.stringify(y)
const quien = async () => (await emu.ver(RUTA))?.eventos.map((e) => e.jugadorId).join() ?? null
const version = async () => { const d = await a.fs.getDocFromServer(a.fs.doc(a.db, RUTA)); return A.versionDeCaptura(A.aCaptura(d.id, d.data())) }
const DOS = ['a1', 'a2'], TRES = ['a1', 'a3', 'a3']

// ---------- I2: otra sesión crea entre el envío y la confirmación, en los dos órdenes
for (const [nombre, lento, L, rapido, l, r] of [['A lenta, B gana', a, A, B, DOS, TRES], ['B lenta, A gana', b, B, A, TRES, DOS]]) {
  await reponer(); const orden = []; let ganador
  globalThis.fallo = { [lento.n]: async (op) => {
    if (op !== 'confirmar' || orden.length) return
    orden.push(`lenta por escribir, documento: ${await quien()}`); await rapido.guardarCaptura(datos(r)); ganador = await crudo(); orden.push(`la otra guardó: ${await quien()}`)
  } }
  const e = await intento(() => L.guardarCaptura(datos(l))); globalThis.fallo = {}
  comprobar('I2', `${nombre}: partieron sin captura y la otra guardó antes`, orden.length === 2 && /null/.test(orden[0]) && orden[1].endsWith(r.join()), orden)
  comprobar('I2', `${nombre}: la lenta recibe conflicto y el documento ganador queda idéntico`, CAMBIO.test(e) && igual(ganador, await crudo()) && (await emu.lista('capturas')).length === 1, { e, final: await quien() })
}
{
  const vistos = []
  for (let i = 0; i < 20; i++) {
    await reponer(); const pares = i % 2 ? [[A, DOS], [B, TRES]] : [[B, TRES], [A, DOS]]
    const s = await Promise.all(pares.map(([m, ids]) => m.guardarCaptura(datos(ids)).then(() => ids.join(), (e) => (CAMBIO.test(e.message) ? 'conflicto' : e.message))))
    const c = await crudo(); vistos.push(s.filter((x) => x === 'conflicto').length === 1 && s.includes(await quien()) && c.createTime === c.updateTime && (await emu.lista('capturas')).length === 1)
  }
  comprobar('I2', 'veinte primeras capturas en paralelo: un éxito, un conflicto y una sola escritura', vistos.every(Boolean), `${vistos.filter(Boolean).length} de ${vistos.length}`)
  await reponer(); const s = await Promise.all([A, B].map((m) => intento(() => m.guardarCaptura(datos(DOS))))), c = await crudo()
  comprobar('I2', 'dos primeras capturas iguales en paralelo: ambas terminan bien con una sola escritura', s.join() === 'ok,ok' && c.createTime === c.updateTime, s)
  await reponer(); await B.guardarCaptura(datos(TRES)); await intento(() => A.guardarCaptura(datos(DOS)))
  comprobar('I2', 'tras el conflicto, corregir a conciencia con la versión vigente sí guarda', (await intento(async () => A.guardarCaptura(datos(DOS), await version()))) === 'ok' && await quien() === 'a1,a2')
}
// ---------- Lo creado por la API es igual a lo que guarda el SDK
const completo = { eventos: [{ tipo: 'gol', equipoId: 'A', jugadorId: 'a1', asistenciaId: 'a2', tiempoExtra: true }, { tipo: 'gol', equipoId: 'A', autogol: true, jugadorId: undefined }, { tipo: 'amarilla', equipoId: 'A', jugadorId: 'a2' }, { tipo: 'roja', equipoId: 'A', jugadorId: 'a2', dobleAmarilla: true }], penales: 0 }
{
  await reponer(); await A.guardarCaptura(datos([], completo)); const api = (await crudo()).fields
  await a.fs.setDoc(a.fs.doc(a.db, RUTA), { ...datos([], completo), cerrada: false, enviadoEn: a.fs.serverTimestamp() }); const sdk = (await crudo()).fields
  const orden = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).sort(([x], [y]) => (x < y ? -1 : 1)).map(([k, v]) => [k, orden(v)])) : Array.isArray(o) ? o.map(orden) : o)
  const hora = [api, sdk].map((x) => { const h = 'timestampValue' in x.enviadoEn; delete x.enviadoEn; return h })
  comprobar('I2', 'mismos campos y tipos que con el SDK, tanda 0 incluida', hora.every(Boolean) && igual(orden(api), orden(sdk)) && api.penales.integerValue === '0', Object.keys(api))
}
// ---------- I3: la respuesta se pierde después de confirmar
const perder = (s) => { globalThis.fallo = { [s.n]: (op) => { if (op === 'respuesta') throw Object.assign(TypeError('red cortada (simulado)'), { code: 'unavailable' }) } } }
for (const [nombre, previa] of [['primera captura', false], ['corrección', true]]) {
  await reponer(); let v; if (previa) { await A.guardarCaptura(datos(['a3'])); v = await version() }
  perder(a); const e = await intento(() => A.guardarCaptura(datos([], completo), v)); globalThis.fallo = {}
  const antes = await crudo(), vista = await version()
  comprobar('I3', `${nombre}: la respuesta se pierde y no se afirma nada`, INCIERTO.test(e) && antes.fields.eventos.arrayValue.values.length === 4, e)
  await new Promise((r) => setTimeout(r, 60)); let escrituras = 0
  globalThis.fallo = { [a.n]: (op, via) => { if (op.startsWith('tx.') || (op === 'confirmar' && via !== 'crear')) escrituras++ } }
  const r = [await intento(() => A.guardarCaptura(datos([], completo), v)), await intento(() => A.guardarCaptura(datos([], completo), v))]; globalThis.fallo = {}
  comprobar('I3', `${nombre}: dos reintentos terminan bien y el documento completo no cambia`, r.join() === 'ok,ok' && escrituras === 0 && igual(antes, await crudo()), { r, escrituras, antes: antes.updateTime, despues: (await crudo()).updateTime })
  comprobar('I3', `${nombre}: el reintento no invalida lo que otra sesión ya revisaba`, (await intento(() => B.guardarCaptura(datos(['a2']), vista))) === 'ok')
}
{
  // Cualquier diferencia de contenido cuenta: ninguna pasa por reintento.
  const quitar = (i, k) => completo.eventos.map((e, j) => (j === i ? { ...e, [k]: undefined } : e))
  const otros = { 'sin tanda en vez de 0': { eventos: completo.eventos }, 'tanda 1': { ...completo, penales: 1 }, 'sin asistencia': { ...completo, eventos: quitar(0, 'asistenciaId') }, 'sin tiempo extra': { ...completo, eventos: quitar(0, 'tiempoExtra') }, 'sin marca de autogol': { ...completo, eventos: quitar(1, 'autogol') }, 'sin doble amarilla': { ...completo, eventos: quitar(3, 'dobleAmarilla') }, 'una tarjeta menos': { ...completo, eventos: completo.eventos.slice(0, 3) } }
  await reponer(); await A.guardarCaptura(datos([], completo)); const antes = await crudo(), r = {}
  for (const [k, x] of Object.entries(otros)) r[k] = CAMBIO.test(await intento(() => A.guardarCaptura(datos([], x), 'version vieja')))
  comprobar('I3', 'asistencia, autogol, tiempo extra, doble amarilla, tarjetas y tanda ausente o 0 distinguen el contenido', Object.values(r).every(Boolean) && igual(antes, await crudo()), r)
}
// ---------- Permisos, cierre y red: igual que antes, también en un reintento idéntico
{
  await reponer()
  for (const [q, m] of [['cuenta de otro equipo', R], ['cuenta sin acceso', P], ['sin sesión', N]]) comprobar('PER', `${q}: no crea`, CERRADO.test(await intento(() => m.guardarCaptura(datos(DOS)))) && await crudo() === null)
  await A.guardarCaptura(datos(DOS)); const v = await version(), antes = await crudo()
  for (const [q, m] of [['cuenta de otro equipo', R], ['cuenta sin acceso', P], ['sin sesión', N]]) { const r = [await intento(() => m.guardarCaptura(datos(DOS))), await intento(() => m.guardarCaptura(datos(DOS), v))]; comprobar('PER', `${q}: repetir el mismo contenido no es un éxito`, !r.includes('ok') && igual(antes, await crudo()), r) }
  await emu.poner('torneos/T', torneo({ publicados: ['p1'] }))
  let r = [await intento(() => A.guardarCaptura(datos(DOS))), await intento(() => A.guardarCaptura(datos(DOS), v)), await intento(() => A.guardarCaptura(datos(TRES), v))]
  comprobar('PER', 'partido publicado: ni reintento idéntico ni corrección', r.every((x) => CERRADO.test(x)) && igual(antes, await crudo()), r)
  await emu.poner('torneos/T', torneo()); const c = await emu.ver(RUTA); await emu.poner(RUTA, { ...c, enviadoEn: new Date(c.enviadoEn), cerrada: true }); const cerrada = await crudo()
  r = [await intento(() => A.guardarCaptura(datos(DOS))), await intento(() => A.guardarCaptura(datos(DOS), v)), await intento(() => A.guardarCaptura(datos(TRES), v))]
  comprobar('PER', 'captura cerrada: ni reintento idéntico ni corrección', r.every((x) => CERRADO.test(x)) && igual(cerrada, await crudo()), r)
  await emu.borrar(RUTA); r = await intento(() => A.guardarCaptura(datos(DOS), v))
  comprobar('PER', 'captura borrada: la corrección no la recrea', /ya no existe/.test(r) && await crudo() === null, r)
  let envios = 0; globalThis.fallo = { [a.n]: (op) => { if (op === 'confirmar') { envios++; throw TypeError('red cortada (simulado)') } } }
  r = await intento(() => A.guardarCaptura(datos(DOS))); globalThis.fallo = {}
  comprobar('RED', 'corte al crear: no afirma nada y no repite solo', INCIERTO.test(r) && envios === 1 && await crudo() === null, r)
  const real = globalThis.fetch, responder = async (estado, status) => { globalThis.fetch = (u, o) => (String(u).endsWith(':commit') && o?.signal ? Promise.resolve(new Response(JSON.stringify({ error: { status } }), { status: estado })) : real(u, o)); const x = await intento(() => A.guardarCaptura(datos(DOS))); globalThis.fetch = real; return x }
  r = [await responder(503, 'UNAVAILABLE'), await responder(429, 'RESOURCE_EXHAUSTED'), await responder(403, 'PERMISSION_DENIED')]
  comprobar('RED', 'error 503 incierto, 429 no guardado, 403 permiso', INCIERTO.test(r[0]) && /No se guardó/.test(r[1]) && CERRADO.test(r[2]), r)
}
anotar('--', 'base', 'emulador local, datos ficticios')
await fin()
