// Lógica y servicios del panel de delegados contra el emulador, con dos delegados en sesiones independientes.
// Uso: node servicios.mjs <liga-local>
import { comprobar, cuentas, definido, emu, fin, intento, sesion } from './arnes.mjs'
const [a, dA, dB, dA2] = await Promise.all(['admin', 'dA', 'dB', 'dA'].map((u) => sesion(u)))
const [vA, vB, vA2, vAd] = await Promise.all([dA, dB, dA2, a].map((s) => s.usar('lib/envivo.ts')))
const [cA, cB] = await Promise.all([dA, dB].map((s) => s.usar('lib/delegados.ts')))
const { escribir } = await dA.usar('lib/escritura.ts')
const B = await dA.usar('admin/delegado/borrador.ts'), P = await dA.usar('admin/delegado/partidos.ts'), A = await dA.usar('admin/delegado/altas.ts')
const { normalizarTarjetas } = await dA.usar('admin/CapturaResultado.tsx')
const igual = (x, y) => JSON.stringify(x) === JSON.stringify(y)
const falla = (fn) => { try { fn(); return '' } catch (e) { return e.message } }

// ---------- P01 y P02: clasificación
const min = (m) => { const d = new Date(Date.now() + m * 60000); return d.toLocaleDateString('sv-SE') + 'T' + d.toTimeString().slice(0, 5) }
const hoy = P.diaLocal(Date.now())
const par = (id, fecha, x = {}) => ({ id, fase: 'regular', jornada: 1, fecha, cancha: '', localId: 'A', visitanteId: 'B', estado: 'programado', eventos: [], ...x })
const cap = (partidoId) => ({ id: 'c' + partidoId, torneoId: 'T', partidoId, equipoId: 'A', eventos: [], cerrada: false, enviadoPor: 'dA' })
const viv = (partidoId, estado) => ({ id: 'T_' + partidoId, torneoId: 'T', partidoId, localId: 'A', visitanteId: 'B', estado, golesLocal: [], golesVisitante: [] })
const sit = (p, c = [], v = []) => { const r = P.revisarPartido(p, c, v, hoy); return [r.situacion, r.puedeCapturar] }
comprobar('P01', 'hoy, empezó hace 5 min sin marcador: sin iniciar y con captura directa', igual(sit(par('h', min(-5))), ['hoy', true]))
comprobar('P01', 'hoy, empieza en 5 min: sin iniciar y sin captura', igual(sit(par('h', min(5))), ['hoy', false]))
comprobar('P01', 'enviada: fuera de pendientes y se puede corregir', igual(sit(par('e', min(-3000)), [cap('e')]), ['enviada', true]))
comprobar('P01', 'publicada: sin captura aunque haya vivo y captura', igual(sit(par('p', min(-3000), { estado: 'finalizado' }), [cap('p')], [viv('p', 'primer')]), ['publicado', false]))
comprobar('P01', 'final en vivo antes de la hora programada: se puede capturar', igual(sit(par('f', min(60)), [], [viv('f', 'final')]), ['final', true]))
comprobar('P01', 'captura cerrada: no se puede corregir', igual(sit(par('e', min(-3000)), [{ ...cap('e'), cerrada: true }]), ['enviada', false]))
{
  const lista = [par('1', hoy + 'T00:05'), par('2', hoy + 'T23:55'), par('3', min(4000)), par('4', ''), par('5', min(-4000)), par('6', min(-5000), { estado: 'finalizado' }), par('7', min(-6000)), par('8', min(-7000)), par('9', hoy + 'T00:10', { estado: 'finalizado' })]
  const s = P.repartir(lista, [cap('8')], [viv('7', 'segundo')], hoy), ids = (x) => x.map((y) => y.partido.id).join()
  comprobar('P02', 'dos hoy, futuro y sin fecha en próximos, sin duplicados', ids(s.hoy) === '1,2' && ids(s.proximos) === '3,4' && ids(s.abiertos) === '7' && ids(s.anteriores) === '5,8' && ids(s.publicados) === '9,6' && Object.values(s).flat().length === 9, Object.fromEntries(Object.entries(s).map(([k, v]) => [k, ids(v)])))
  comprobar('P02', 'día sin partidos', P.repartir([par('3', min(4000))], [], [], hoy).hoy.length === 0)
}

// ---------- Datos
const base = () => { const t = definido(3, { jugadores: [['a1', 'A'], ['a2', 'A'], ['a3', 'A'], ['b1', 'B']].map(([id, equipoId], i) => ({ id, equipoId, nombre: 'Ficticio ' + id, numero: i + 1 })), publicados: ['p2', 'p3'] }); Object.assign(t.partidos[0], { estado: 'programado', eventos: [], fecha: min(-5) }); return t }
const t = base(), p1 = t.partidos[0]
const reponer = async () => { globalThis.fallo = {}; await emu.limpiar(); await cuentas(); await emu.poner('torneos/T', base()) }
const vivo = async () => vA.aEnVivo('T_p1', await emu.ver('envivo/T_p1'))
const sumar = (m, v, eq, gol = {}) => m.cambiarMisGoles(v, eq, { tipo: 'sumar', gol })

// ---------- P03
await reponer()
{
  const r = await Promise.all([intento(() => vA.iniciarComoDelegado('T', p1)), intento(() => vB.iniciarComoDelegado('T', p1))])
  comprobar('P03', 'los dos inician a la vez: solo uno abre el marcador', r.filter((x) => x === 'ok').length === 1 && r.some((x) => /ya estaba abierto/.test(x)), r)
  const v = await vivo()
  const s = await Promise.all([sumar(vA, v, 'A', { jugadorId: 'a1' }), sumar(vB, v, 'B', { jugadorId: 'b1' }), sumar(vA2, v, 'A'), sumar(vB, v, 'B')].map((x) => x.then(() => 'ok', (e) => e.message)))
  const d = await vivo()
  comprobar('P03', 'cuatro goles a la vez desde tres sesiones con la misma pantalla vieja: ninguno se pierde', s.every((x) => x === 'ok') && d.golesLocal.length === 2 && d.golesVisitante.length === 2, { s, local: d.golesLocal.length, visitante: d.golesVisitante.length })
  comprobar('P03', 'volver a iniciar no borra los goles', /ya estaba abierto/.test(await intento(() => vB.iniciarComoDelegado('T', p1))) && (await vivo()).golesLocal.length === 2)
  comprobar('P03', 'un delegado no puede tocar los goles del rival (reglas)', /publicó|terminó/.test(await intento(() => sumar(vA, v, 'B'))) && (await vivo()).golesVisitante.length === 2)
  await vB.cambiarPeriodo(d, 'medio')
  comprobar('P03', 'pantalla vieja no cambia un periodo que ya cambió', /ya cambió el periodo/.test(await intento(() => vA.cambiarPeriodo(d, 'medio'))) && (await vivo()).estado === 'medio')
  await vA.cambiarPeriodo(await vivo(), 'segundo')
  const visto = await vivo(); await sumar(vB, visto, 'B')
  comprobar('P03', 'terminar con un marcador que ya cambió pide confirmar otra vez', /cambió a 2-3/.test(await intento(() => vA.cambiarPeriodo(visto, 'final'))) && (await vivo()).estado === 'segundo')
  await vA.cambiarPeriodo(await vivo(), 'final')
  const f = await vivo()
  comprobar('P03', 'final: ningún delegado suma, edita ni reabre', /ya se terminó/.test(await intento(() => sumar(vA, f, 'A'))) && /ya se terminó/.test(await intento(() => vB.cambiarPeriodo(f, 'segundo'))) && (await intento(() => vA.cambiarEstado(f, 'segundo'))) !== 'ok' && (await vivo()).estado === 'final')
  comprobar('P03', 'el administrador sí reabre', (await intento(() => vAd.cambiarEstado(f, 'segundo'))) === 'ok' && (await vivo()).estado === 'segundo')
}
// ---------- P04
{
  const G = [{ jugadorId: 'a1' }, {}, { jugadorId: 'a2', asistenciaId: 'a1' }]
  comprobar('P04', 'editar y quitar conservan la identidad de los demás', igual(vA.aplicarCambio(G, { tipo: 'cambiar', i: 1, visto: G, gol: { jugadorId: 'a3' } }), [G[0], { jugadorId: 'a3' }, G[2]]) && igual(vA.aplicarCambio(G, { tipo: 'quitar', i: 0, visto: G }), [G[1], G[2]]))
  comprobar('P04', 'un gol sumado después en otra sesión no estorba la edición', igual(vA.aplicarCambio([...G, {}], { tipo: 'quitar', i: 2, visto: G }), [G[0], G[1], {}]))
  comprobar('P04', 'si otra sesión quitó un gol anterior, no se edita el equivocado', /otro dispositivo/.test(falla(() => vA.aplicarCambio(G.slice(1), { tipo: 'cambiar', i: 2, visto: G, gol: {} }))) && /otro dispositivo/.test(falla(() => vA.aplicarCambio(G.slice(1), { tipo: 'quitar', i: 0, visto: G }))))
  comprobar('P04', 'tope de 30 goles que ponen las reglas', /hasta 30/.test(falla(() => vA.aplicarCambio(Array(30).fill({}), { tipo: 'sumar', gol: {} }))))
}
// ---------- P05 y P09: de dónde parte la captura
{
  const v = { ...viv('p1', 'final'), golesLocal: [{ jugadorId: 'a1', asistenciaId: 'a2' }, {}], golesVisitante: [{ jugadorId: 'b1' }] }
  const o = B.origenDe('A', undefined, v), b = B.borradorDe(o)
  comprobar('P05', 'los goles propios del vivo pasan una vez, sin los del rival', o.de === 'vivo' && b.goles.length === 2 && igual(b, B.borradorDe(B.origenDe('A', undefined, v))))
  comprobar('P05', 'no se puede enviar con un gol sin anotador', /Falta elegir quién anotó un gol/.test(B.problemaDelBorrador(b, false)))
  const c = { ...cap('p1'), eventos: [{ tipo: 'gol', equipoId: 'A', jugadorId: 'a3' }] }
  comprobar('P09', 'la captura guardada prevalece sobre el vivo, sin sumarse', igual(B.origenDe('A', c, v).eventos, c.eventos))
  comprobar('P09', 'sin captura ni vivo, vacía', B.origenDe('A').de === 'vacio')
  const e = B.borradorDe(B.origenDe('A', c))
  comprobar('P09', 'un borrador igual a lo guardado no cuenta como cambio; uno distinto sí', !B.sinEnviar(e, c) && B.sinEnviar({ ...e, goles: [] }, c) && !B.sinEnviar(undefined, c))
}
// ---------- P07 y P08
{
  const am = (j) => ({ tipo: 'amarilla', equipoId: 'A', jugadorId: j })
  const b = (x) => ({ goles: [], tarjetas: [], penales: '', base: '', ...x }), r = (evento, i) => ({ clave: 'k' + i, evento })
  const doble = b({ tarjetas: [am('a1'), am('a1'), { tipo: 'roja', equipoId: 'A', jugadorId: 'a2' }].map(r) })
  comprobar('P07', 'dos amarillas quedan como 1 amarilla y 1 roja por doble amarilla', igual(B.eventosDe(doble), normalizarTarjetas(doble.tarjetas.map((x) => x.evento))) && B.eventosDe(doble).map((x) => x.tipo + (x.dobleAmarilla ? '*' : '')).join() === 'amarilla,roja*,roja', B.eventosDe(doble).map((x) => x.tipo))
  comprobar('P07', 'autogol a favor vale sin goleador; tarjeta sin jugador no', !B.problemaDelBorrador(b({ goles: [r({ tipo: 'gol', equipoId: 'A', autogol: true }, 1)] }), false) && /a qué jugador/.test(B.problemaDelBorrador(b({ tarjetas: [r(am(''), 1)] }), false)))
  comprobar('P06', 'cero goles y cero tarjetas es válido', B.problemaDelBorrador(b({}), false) === undefined)
  const v = Object.fromEntries(['', ' ', '0', '30', '31', '2.5', '2,5', '-1', 'abc', '1e1'].map((x) => [x, B.leerTanda(x)]))
  comprobar('P08', 'tanda: vacía, 0 y 30 valen; 31, decimales, negativos y letras no', igual(v, { 0: 0, 30: 30, 31: null, '': undefined, ' ': undefined, '2.5': null, '2,5': null, '-1': null, abc: null, '1e1': null }), Object.entries(v).map(([k, x]) => `"${k}"=${x}`).join(' '))
  comprobar('P08', 'fuera de la vuelta de la final no se valida tanda', !B.problemaDelBorrador(b({ penales: '99' }), false) && /0 a 30/.test(B.problemaDelBorrador(b({ penales: '99' }), true)))
  const l = (ronda, vuelta) => B.esVueltaFinal({ fase: 'liguilla', ronda, vuelta })
  comprobar('P08', 'solo la vuelta de la final lleva tiempo extra y tanda', l('final', 'vuelta') && !l('final', 'ida') && !l('semifinal', 'vuelta') && !B.esVueltaFinal(p1))
}
// Versión de la captura guardada, leída por el delegado como lo hace el panel.
const version = async (s = dA, m = cA) => { const d = await s.fs.getDocFromServer(s.fs.doc(s.db, 'capturas/T_p1_A')); return m.versionDeCaptura(m.aCaptura(d.id, d.data())) }
// ---------- P06: captura directa
await reponer()
{
  const datos = (n) => ({ torneoId: 'T', partidoId: 'p1', equipoId: 'A', eventos: Array.from({ length: n }, () => ({ tipo: 'gol', equipoId: 'A', jugadorId: 'a1' })), enviadoPor: 'dA' })
  await cA.guardarCaptura(datos(0)); const c0 = await emu.lista('capturas')
  await cA.guardarCaptura(datos(2), await version()); const c1 = await emu.lista('capturas')
  comprobar('P06', 'captura vacía y su corrección: un solo documento, reemplazado', c0.length === 1 && c0[0].eventos.length === 0 && c1.length === 1 && c1[0].id === 'T_p1_A' && c1[0].eventos.length === 2)
  comprobar('P06', 'no publica ni crea un marcador en vivo', (await emu.lista('envivo')).length === 0 && (await emu.ver('torneos/T')).partidos[0].estado === 'programado')
  comprobar('P06', 'no puede capturar por el rival', (await intento(() => cA.guardarCaptura({ ...datos(1), equipoId: 'B' }))) !== 'ok' && (await emu.lista('capturas')).length === 1)
  await emu.poner('torneos/T', { ...base(), publicados: ['p1', 'p2', 'p3'] })
  comprobar('P12', 'publicado en remoto: la corrección se rechaza y la captura queda como estaba', /ya se publicó/.test(await intento(async () => cA.guardarCaptura(datos(5), await version()))) && (await emu.ver('capturas/T_p1_A')).eventos.length === 2)
  comprobar('P12', 'publicado en remoto: no se puede iniciar el marcador', /ya se publicó/.test(await intento(() => vA.iniciarComoDelegado('T', p1))))
}
// ---------- A01: dos sesiones de la misma cuenta corrigen la misma captura
{
  const cA2 = await dA2.usar('lib/delegados.ts')
  const quien = async () => { const c = await emu.ver('capturas/T_p1_A'); return c && c.eventos.map((e) => e.jugadorId ?? e.tipo).join() }
  const datos = (ids, x = {}) => ({ torneoId: 'T', partidoId: 'p1', equipoId: 'A', eventos: ids.map((jugadorId) => ({ tipo: 'gol', equipoId: 'A', jugadorId })), enviadoPor: 'dA', ...x })
  const B3 = ['a1', 'a3', 'a3'], CAMBIO = /No se envió: tu captura guardada cambió/
  const empezar = async () => { await reponer(); await cA.guardarCaptura(datos(['a1'])); return version() }

  let v = await empezar(); await cA2.guardarCaptura(datos(B3), v)
  let r = await intento(() => cA.guardarCaptura(datos(['a1', 'a2']), v))
  comprobar('A01.1', 'la versión revisada ya no es la guardada: se rechaza y los tres goles siguen', CAMBIO.test(r) && await quien() === 'a1,a3,a3', r)
  r = await intento(() => cA.guardarCaptura(datos(['a1', 'a2']), v))
  comprobar('A01.1', 'repetir el envío viejo sigue fallando', CAMBIO.test(r) && await quien() === 'a1,a3,a3')

  v = await empezar(); let n = 0
  globalThis.fallo = { [dA.n]: async (op) => { if (op === 'confirmar') { n++; if (n === 1) await cA2.guardarCaptura(datos(B3), v) } } }
  r = await intento(() => cA.guardarCaptura(datos(['a1', 'a2']), v)); globalThis.fallo = {}
  comprobar('A01.2', 'otra sesión guarda entre la lectura y la confirmación: el servidor rechaza, el reintento no la pisa', CAMBIO.test(r) && n === 1 && await quien() === 'a1,a3,a3', { r, confirmaciones: n })

  const dobles = []
  for (let i = 0; i < 12; i++) { v = await empezar(); const s = await Promise.all([[cA, ['a1', 'a2']], [cA2, B3]].map(([m, ids]) => m.guardarCaptura(datos(ids), v).then(() => ids.join(), (e) => (CAMBIO.test(e.message) ? 'conflicto' : e.message)))); dobles.push(s.filter((x) => x === 'conflicto').length === 1 && s.includes(await quien())) }
  comprobar('A01.2', 'doce envíos simultáneos con la misma versión: siempre gana uno y el otro recibe el conflicto', dobles.every(Boolean), dobles.length)

  v = await empezar(); await cA2.guardarCaptura(datos(['a3']), v); await cA2.guardarCaptura(datos(['a1']), await version(dA2, cA2))
  comprobar('A01.2', 'cambió y volvió al mismo contenido: también cuenta como otra versión', CAMBIO.test(await intento(() => cA.guardarCaptura(datos(['a1', 'a2']), v))) && await quien() === 'a1')

  v = await empezar(); await emu.borrar('capturas/T_p1_A')
  r = await intento(() => cA.guardarCaptura(datos(['a1', 'a2']), v))
  comprobar('A01.2', 'dejó de existir: se avisa y no se vuelve a crear', /ya no existe/.test(r) && await quien() === null, r)

  v = await empezar(); const c = await emu.ver('capturas/T_p1_A'); await emu.poner('capturas/T_p1_A', { ...c, enviadoEn: new Date(c.enviadoEn), cerrada: true })
  r = await intento(() => cA.guardarCaptura(datos(['a1', 'a2']), v))
  comprobar('A01.2', 'se cerró: se rechaza sin cambios', /ya se publicó/.test(r) && await quien() === 'a1', r)

  v = await empezar(); await emu.poner('torneos/T', { ...base(), publicados: ['p1', 'p2', 'p3'] })
  r = await intento(() => cA.guardarCaptura(datos(['a1', 'a2']), v))
  comprobar('A01.2', 'se publicó durante la revisión: las reglas lo rechazan', /ya se publicó/.test(r) && await quien() === 'a1', r)

  await reponer(); await cA2.guardarCaptura(datos(B3))
  r = await intento(() => cA.guardarCaptura(datos(['a1', 'a2'])))
  comprobar('A01.4', 'primera captura cuando otra sesión ya la envió: no la reemplaza', CAMBIO.test(r) && await quien() === 'a1,a3,a3', r)

  v = await empezar(); await cA2.guardarCaptura(datos(B3), v); const eventos = [...datos(['a1', 'a2']).eventos, { tipo: 'amarilla', equipoId: 'A', jugadorId: 'a1' }]
  await cA.guardarCaptura(datos([], { eventos, penales: 4 }), await version()); const l = await emu.lista('capturas')
  comprobar('A01.3', 'con la versión vigente sí reemplaza: un documento, sin mezclar goles, tarjetas ni tanda', l.length === 1 && l[0].eventos.map((e) => e.tipo + e.jugadorId).join() === 'gola1,gola2,amarillaa1' && l[0].penales === 4, l[0].eventos)
  await cA.guardarCaptura(datos([]), await version())
  comprobar('A01.4', 'corregir a cero goles, sin conflicto', await quien() === '' && (await emu.ver('capturas/T_p1_A')).penales === undefined)
  v = await empezar(); await cA.guardarCaptura(datos(['a2']), v)
  comprobar('A01.4', 'repetir un envío que sí llegó (se perdió la respuesta) termina bien', (await intento(() => cA.guardarCaptura(datos(['a2']), v))) === 'ok' && await quien() === 'a2')
}
// ---------- P12: conexión
await reponer()
{
  await vA.iniciarComoDelegado('T', p1); const v = await vivo(); let n = 0
  const codigo = (c) => { throw Object.assign(Error(c), { code: c }) }
  const cortar = async (paso) => { n = 0; globalThis.fallo = { [dA.n]: (op) => { if (op === paso) { n++; codigo('unavailable') } } }; const r = await intento(() => sumar(vA, v, 'A')); globalThis.fallo = {}; return r }
  let r = await cortar('tx.update')
  comprobar('P12', 'sin red antes de enviar: dice que no se guardó, sin reintentar', /no se guardó nada/.test(r) && n === 1 && (await vivo()).golesLocal.length === 0, r)
  r = await cortar('confirmar')
  comprobar('P12', 'corte al enviar: no asegura nada ni reintenta', /no sabemos si se guardó/.test(r) && n === 1 && (await vivo()).golesLocal.length === 0, r)
  let k = 0; await escribir(() => { if (++k < 3) codigo('aborted') })
  comprobar('P12', 'choque con otra escritura: se repite solo', k === 3, k)
  k = 0; const q = await intento(() => escribir(() => { k++; codigo('aborted') }))
  comprobar('P12', 'choque que no cede: se detiene y avisa', k === 5 && /No se guardó/.test(q), q)
}
// ---------- P10
{
  const T = { ...base(), id: 'T' }, eq = T.equipos[0]; const sol = [{ id: 's1', tipo: 'alta', estado: 'pendiente', datos: { nombre: 'Pedido Ya' } }, { id: 's2', tipo: 'alta', estado: 'rechazada', datos: { nombre: 'Rechazado Antes' } }]
  const texto = ['No.\tNombre\tPosición', '1\tNuevo Uno (M)\tPortero\t7', '2\tNuevo Dos\tMedio', '3\tNUEVO  UNO\tDefensa', '4\tFicticio b1', '5\tFICTICIO A1', '6\tPedido Ya', '7\tRechazado Antes', 'Director técnico\tPersona Técnica', '', '8\t' + 'x'.repeat(51)].join('\n')
  const e = A.revisarLista(texto, true, T, eq, sol)
  comprobar('P10', 'solo se piden los dos nuevos', e.filter((x) => !x.problema).map((x) => x.datos.nombre).join() === 'Nuevo Uno,Nuevo Dos')
  comprobar('P10', 'cada omitido dice por qué', e.filter((x) => x.problema).length === 8, e.filter((x) => x.problema).map((x) => x.problema))
  comprobar('P10', 'con número lee el dorsal; sin número no lo inventa', e[1].datos.numero === 7 && A.revisarLista(texto, false, T, eq, sol)[1].datos.numero === undefined && A.revisarLista('10 Juan Ficticio', true, T, eq, [])[0].datos.numero === 10)
  const J = [{ nombre: 'José Ángel Pérez', numero: 7 }, { nombre: 'Ana Tun' }, { nombre: 'Leo Can', numero: 17 }], q = (x) => J.filter((j) => A.coincide(j, x)).length
  comprobar('P10', 'búsqueda por nombre sin acentos, por número y vacía', q('perez jose') === 1 && q('7') === 1 && q('1') === 1 && q('') === 3 && q('zzz') === 0)
  comprobar('P10', 'número: 0 y 99 valen; 100, decimal y negativo no', igual(['0', '99', '', '100', '1.5', '-1'].map(A.leerNumero), [0, 99, undefined, null, null, null]))
}
// ---------- P11
await reponer()
{
  await cA.pedirBaja('T', 'A', 'dA', 'a1'); await cA.pedirAltas('T', 'A', 'dA', [{ nombre: 'Nuevo', menor: true }])
  const s = await emu.lista('solicitudes')
  comprobar('P11', 'baja y alta quedan pendientes; el plantel no cambia', s.length === 2 && s.every((x) => x.estado === 'pendiente') && (await emu.ver('torneos/T')).jugadores.length === 4)
  comprobar('P11', 'el rival no puede quitarlas', (await intento(() => cB.borrarSolicitudes([s[0].id]))) !== 'ok')
  await cA.borrarSolicitudes([s[0].id])
  comprobar('P11', 'cancelar borra solo esa', (await emu.lista('solicitudes')).length === 1)
  comprobar('P11', 'cancelar una que ya se resolvió avisa', /ya la resolvió/.test(await intento(() => cA.borrarSolicitudes([s[0].id]))))
}
await fin()
