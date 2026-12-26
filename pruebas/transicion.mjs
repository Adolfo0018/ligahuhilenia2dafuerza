// H09: paso real de los torneos al formato separado, con clientes anteriores, pausa y recuperación.
// Uso: node transicion.mjs <liga-local> <copia de OT-001 anterior a R01>
import { comprobar, cuentas, definido, emu, fin, intento, pausar, RAIZ, reglas, sesion } from './arnes.mjs'
const VIEJA = process.argv[3]
const [a, b, dA, vis] = await Promise.all(['admin', 'admin2', 'dA', ''].map((u) => sesion(u)))
const [va, vd] = await Promise.all(['admin', 'dA'].map((u) => sesion(u, VIEJA)))
const [ra, rb, pa, resp] = await Promise.all([a.usar('lib/repositorio.ts'), b.usar('lib/repositorio.ts'), a.usar('lib/publicidad.ts'), a.usar('lib/respaldo.ts')])
const rv = await va.usar('lib/repositorio.ts'), respV = await va.usar('lib/respaldo.ts')
const corte = (op) => { globalThis.fallo = op ? { [a.n]: (x) => { if (x === op) throw Error('interrupción simulada') } } : {} }
const an = (id, estado) => ({ id, jornada: 1, tipo: 'regular', negocio: 'Negocio ' + id, inicio: '2026-11-01', fin: '2026-11-02', orden: 1, estado })
const jug = (id, equipoId, x) => ({ id, equipoId, nombre: 'Ficticio ' + id, numero: 7, ...x })
const viejo = (estado, x) => definido(3, { estado, plazoCapturaHoras: 48, jugadores: [jug('v', 'A', { menor: true }), jug('f', 'A', { menor: false }), jug('x', 'B')], anuncios: [an('p', 'publicado'), an('b', 'borrador'), an('r', 'retirado')], ...x })
const montar = async () => { corte(); await emu.limpiar(); await cuentas(); await emu.poner('torneos/T', viejo('regular')); await emu.poner('torneos/U', viejo('terminado', { nombre: 'Histórico' })); await emu.poner('cobros/T', { porAnuncio: { b: { importe: 5, pagado: false } }, actualizadoEn: new Date() }) }
const ids = ['T', 'U']
const expuesto = async () => { const l = (await vis.fs.getDocsFromServer(vis.fs.collection(vis.db, 'torneos'))).docs; return l.filter((d) => /menor|borrador|retirado/.test(JSON.stringify(d.data()))).map((d) => d.id).join() }
const completo = async (id, r = ra) => { const [t, p] = await Promise.all([a.fs.getDocFromServer(a.fs.doc(a.db, 'torneos/' + id)), a.fs.getDocFromServer(a.fs.doc(a.db, 'privados/' + id))]); return r.aTorneo(id, t.data(), p.data()) }
const orden = (t) => ({ ...t, anuncios: [...t.anuncios].sort((x, y) => (x.id < y.id ? -1 : 1)) })
const huellas = async () => (await a.usar('lib/formato.ts')).huella(await Promise.all(ids.map(async (i) => orden(await completo(i)))))
const denegado = (e) => /permission|PERMISSION|false for|insufficient/i.test(e)

await montar(); const antes = await huellas()
comprobar('H09', 'punto de partida: los dos torneos exponen datos reservados', (await expuesto()) === 'T,U')
for (const op of ['tx.set', 'confirmar']) { corte(op); await intento(() => ra.separarReservados('T')); corte(); comprobar('H09', `separación cortada en ${op}: el torneo queda como estaba`, (await huellas()) === antes && !(await emu.ver('privados/T')) && (await expuesto()) === 'T,U') }
await ra.separarReservados('T'); comprobar('H09', 'interrupción entre torneos: uno separado, el otro intacto', (await expuesto()) === 'U' && (await huellas()) === antes)
for (const i of ids) await ra.separarReservados(i)
comprobar('H09', 'al reanudar: ninguno expone datos y no se perdió nada', (await expuesto()) === '' && (await huellas()) === antes)
const foto = async () => JSON.stringify(await Promise.all(ids.flatMap((i) => ['torneos/', 'privados/'].map(async (c) => { const { guardadoEn, ...d } = await emu.ver(c + i); return d }))))
const f1 = await foto(); for (const i of ids) await Promise.all([ra.separarReservados(i), rb.separarReservados(i)]); comprobar('H09', 'repetirla, incluso desde dos sesiones: mismos datos, sin duplicados', (await foto()) === f1)
comprobar('H09', 'las fechas de creación y los cobros no cambian', new Date((await emu.ver('torneos/T')).creadoEn).getTime() === 1.79e12 && (await emu.ver('cobros/T')).porAnuncio.b.importe === 5)

// La escucha real del panel y la del sitio
// Lo último recibido tras un segundo: la primera entrega puede venir de la memoria del SDK.
const ultimo = (abrir) => new Promise((ok, mal) => { let l; const dejar = abrir((x) => { l = x }, mal); setTimeout(() => { dejar(); ok(l) }, 1000) })
const escuchar = (r, priv) => ultimo((si, no) => r.escucharTorneos(true, priv, si, no))
const panel = (await escuchar(ra, true)).find((t) => t.id === 'T'), sitio = (await escuchar(await vis.usar('lib/repositorio.ts'), false)).find((t) => t.id === 'T')
comprobar('H09', 'panel: verdadero, falso y sin dato; sitio: ninguno', JSON.stringify([panel, sitio].map((t) => t.jugadores.map((j) => j.menor ?? '-'))) === '[[true,false,"-"],["-","-","-"]]' && panel.anuncios.length === 3 && sitio.anuncios.map((x) => x.id).join() === 'p' && !panel.porSeparar)
comprobar('H09', 'un delegado no puede abrir la escucha del panel', denegado(await intento(async () => escuchar(await dA.usar('lib/repositorio.ts'), true))))

// Todas las rutas de escritura del panel
const limpio = async (que, ok = true) => comprobar('H09', `${que}: sin reexposición`, ok && (await expuesto()) === '')
await ra.modificarTorneo('T', (t) => ({ jugadores: [...t.jugadores.map((j) => j.id === 'f' ? { ...j, menor: true } : j), jug('n', 'C', { menor: false })] })); await limpio('editar y agregar jugadores', JSON.stringify((await emu.ver('privados/T')).menores) === '{"f":true,"n":false,"v":true}' || Object.keys((await emu.ver('privados/T')).menores).length === 3)
await emu.poner('solicitudes/s', { torneoId: 'T', equipoId: 'A', tipo: 'alta', datos: { nombre: 'Alta ficticia', menor: true }, estado: 'pendiente', creadoPor: 'dA', creadoEn: new Date() })
const { aplicarSolicitudes } = await a.usar('admin/SeccionPendientes.tsx'); await ra.aprobarSolicitudes('T', [{ id: 's', torneoId: 'T', equipoId: 'A', tipo: 'alta', datos: { nombre: 'Alta ficticia', menor: true }, estado: 'pendiente' }], aplicarSolicitudes)
await limpio('aprobar un alta con la marca', (await completo('T')).jugadores.find((j) => j.nombre === 'Alta ficticia').menor === true)
await pa.cambiarEstadoAnuncio('T', 'b', 'publicado'); await limpio('publicar un borrador', (await emu.ver('torneos/T')).anuncios.length === 2)
await pa.cambiarEstadoAnuncio('T', 'b', 'borrador'); await pa.cambiarEstadoAnuncio('T', 'p', 'retirado'); await limpio('despublicar y retirar', (await emu.ver('torneos/T')).anuncios.length === 0 && (await completo('T')).anuncios.length === 3)
await pa.guardarAnuncio('T', an('n1', 'borrador'), { importe: 9, pagado: true }); await limpio('crear un borrador con su cobro', (await emu.ver('cobros/T')).porAnuncio.n1.importe === 9)
await pa.borrarAnuncio('T', 'n1'); await limpio('borrar un borrador', !(await emu.ver('cobros/T')).porAnuncio.n1 && !(await completo('T')).anuncios.some((x) => x.id === 'n1'))
const id = await ra.crearTorneo({ tipo: 'copa', nombre: 'Copia', copiarDe: await completo('T'), terminar: [{ id: 'T' }] }); await limpio('copiar planteles a otro torneo', (await completo(id)).jugadores.find((j) => j.id === 'v').menor === true && !(await completo(id)).anuncios.length && (await completo('T')).jugadores.find((j) => j.id === 'v').menor === true)
await ra.borrarTorneo(id); comprobar('H09', 'borrar un torneo borra también sus datos reservados', !(await emu.ver('torneos/' + id)) && !(await emu.ver('privados/' + id)))

// Clientes anteriores con las reglas nuevas
await montar(); const nuevoJugador = (t) => ({ jugadores: [...t.jugadores, jug('z', 'A', { menor: true })] })
comprobar('H09', 'administrador con la app anterior, torneo sin separar: su escritura se rechaza', denegado(await intento(() => rv.modificarTorneo('T', nuevoJugador))))
for (const i of ids) await ra.separarReservados(i)
const f2 = await foto(); comprobar('H09', 'administrador con la app anterior, torneo separado: se rechaza y no reexpone', denegado(await intento(() => rv.modificarTorneo('T', nuevoJugador))) && (await foto()) === f2 && (await expuesto()) === '')
const arch = respV.leerRespaldo(JSON.stringify({ formato: 'respaldo-liga-1', fecha: '', datos: { torneos: { T: (({ creadoEn, actualizadoEn, ...t }) => t)(viejo('regular')) } } }))
comprobar('H09', 'restaurar un archivo con la app anterior: se rechaza', denegado(await intento(async () => respV.restaurarTorneo(arch, 'T', await respV.prepararRestauracion(arch, 'T')))) && (await expuesto()) === '')
const capt = (s, p) => s.usar('lib/delegados.ts').then((m) => m.guardarCaptura({ torneoId: 'T', partidoId: p, equipoId: 'A', eventos: [], enviadoPor: 'dA' }))
await ra.modificarTorneo('T', (t) => ({ partidos: t.partidos.map((p) => p.id === 'p1' ? { ...p, estado: 'programado', eventos: [] } : p) }))
comprobar('H09', 'delegado con la app anterior: captura lo pendiente y no lo publicado', (await intento(() => capt(vd, 'p1'))) === 'ok' && denegado(await intento(() => capt(vd, 'p2'))))
const sitioViejo = await ultimo((si, no) => rv.escucharTorneos(true, si, no)); comprobar('H09', 'sitio anterior abierto en una pestaña: sigue leyendo los torneos separados', sitioViejo.length === 2 && sitioViejo.every((t) => t.equipos.length === 3 && t.jugadores.length === 3), sitioViejo.map((t) => [t.id, t.jugadores.length]))

// ---------- R02: contingencia. Un visitante vigila todo el tiempo: ninguna versión ya separada vuelve a traer datos reservados.
// Solo cuenta lo que llega del servidor: la primera entrega puede ser memoria de la sección anterior.
const reservadosA = (d) => (d.jugadores ?? []).some((j) => 'menor' in j) || (d.anuncios ?? []).some((x) => x.estado !== 'publicado')
const vigilar = () => { const vistos = [], separados = new Set(); let fallas = 0
  const dejar = vis.fs.onSnapshot(vis.fs.collection(vis.db, 'torneos'), { includeMetadataChanges: true }, (s) => s.metadata.fromCache || s.docs.forEach((d) => { const m = reservadosA(d.data()); vistos.push(d.id + (m ? '!' : '')); if (m && separados.has(d.id)) fallas++; if (!m) separados.add(d.id) }), () => { fallas = -1 })
  return { cerrar: async () => { await new Promise((r) => setTimeout(r, 400)); dejar(); return { fallas, versiones: vistos.length, orden: vistos.join(' '), separados: [...separados].sort().join() } } } }
const crudo = async () => JSON.stringify(await Promise.all(['T', 'U'].flatMap((i) => ['torneos/', 'privados/', 'cobros/'].map((c) => emu.ver(c + i)))))
await montar(); const h0 = await huellas(); let vigia = vigilar()
// Pestañas abiertas desde antes: el cliente anterior ya leyó los dos torneos y conserva esa lectura.
const abierta = await ultimo((si, no) => rv.escucharTorneos(true, si, no)); comprobar('H09', 'pestaña anterior abierta antes de separar: tenía los dos torneos', abierta.length === 2)
// La segunda separación falla: el proceso no se da por terminado.
let sets = 0; globalThis.fallo = { [a.n]: (x) => { if (x === 'tx.set' && ++sets > 2) throw Error('interrupción simulada') } }
let parcial = await intento(() => ra.separarPendientes()); corte()
comprobar('H09', 'interrupción parcial: informa cuántos quedan y no se declara terminado', /Queda 1 torneo por separar/.test(parcial) && (await expuesto()).length === 1, parcial)
comprobar('H09', 'el panel sigue mostrando el pendiente', (await escuchar(ra, true)).filter((t) => t.porSeparar).length === 1)

// Pausa a media transición
await pausar(); let antesP = await crudo(); const enP = await expuesto()
const alta = (m) => (t) => ({ jugadores: [...t.jugadores, jug('z' + m, 'A', { menor: m })] }), borrador = (t) => ({ anuncios: [...(t.anuncios ?? []), an('nuevo', 'borrador')] })
const permiso = async (fn) => { try { await fn(); return 'ok' } catch (e) { return e.code ?? e.message } }
for (const [quien, r] of [['app anterior', rv], ['app nueva', ra]]) for (const i of ids) for (const [que, c] of [['alta con marca verdadera', alta(true)], ['alta con marca falsa', alta(false)], ['anuncio en borrador', borrador]]) {
  const x = await permiso(() => r.modificarTorneo(i, c)); comprobar('H09', `pausa, ${quien}, ${i === 'T' ? 'torneo actual' : 'histórico'}, ${que}: rechazo por permiso y nada cambia`, x === 'permission-denied' && (await crudo()) === antesP && (await expuesto()) === enP, x)
}
for (const [que, fn] of [['crear un torneo', () => ra.crearTorneo({ tipo: 'copa', nombre: 'X', terminar: [{ id: 'T' }] })], ['crear un torneo con la app anterior', () => rv.crearTorneo({ tipo: 'copa', nombre: 'X', terminar: [{ id: 'T' }] })], ['borrar un torneo', () => ra.borrarTorneo('T')], ['cambiar un cobro', () => pa.guardarAnuncio('T', an('n', 'borrador'), { importe: 1, pagado: false })], ['separar', () => ra.separarReservados(enP)]])
  { const x = await permiso(fn); comprobar('H09', `pausa: ${que} se rechaza por permiso`, x === 'permission-denied' && (await crudo()) === antesP, x) }
comprobar('H09', 'pausa: el sitio se sigue leyendo y los datos reservados siguen cerrados', (await vis.fs.getDocsFromServer(vis.fs.collection(vis.db, 'torneos'))).size === 2 && denegado(await intento(() => vis.fs.getDocFromServer(vis.fs.doc(vis.db, 'privados/T')))) && denegado(await intento(() => dA.fs.getDocFromServer(dA.fs.doc(dA.db, 'privados/T')))) && denegado(await intento(() => vis.fs.getDocFromServer(vis.fs.doc(vis.db, 'cobros/T')))))
comprobar('H09', 'pausa: el administrador conserva verdadero, falso y sin dato, y sus anuncios y cobros', (await huellas()) === h0 && (await emu.ver('cobros/T')).porAnuncio.b.importe === 5)

// Recuperación
await reglas(RAIZ + '/firestore.rules'); await ra.separarPendientes()
comprobar('H09', 'al quitar la pausa y reintentar: no queda ninguno y no se perdió nada', (await expuesto()) === '' && (await huellas()) === h0 && !(await escuchar(ra, true)).some((t) => t.porSeparar))
const antesR = await crudo(); await ra.separarPendientes(); comprobar('H09', 'repetir sin pendientes no escribe', (await crudo()) === antesR)
for (const i of ids) for (const [que, c] of [['alta con marca verdadera', alta(true)], ['alta con marca falsa', alta(false)], ['anuncio en borrador', borrador]]) {
  const previo = await crudo(), x = await permiso(() => rv.modificarTorneo(i, c)); comprobar('H09', `tras recuperar, app anterior, ${i === 'T' ? 'torneo actual' : 'histórico'}, ${que}: rechazo por permiso y nada cambia`, x === 'permission-denied' && (await crudo()) === previo, x)
  await ra.modificarTorneo(i, c); comprobar('H09', `tras recuperar, app nueva, ${i === 'T' ? 'torneo actual' : 'histórico'}, ${que}: se guarda protegido`, (await expuesto()) === '')
  await ra.modificarTorneo(i, (t) => ({ jugadores: t.jugadores.filter((j) => !j.id.startsWith('z')), anuncios: t.anuncios.filter((x) => x.id !== 'nuevo') }))
}
const v = await vigia.cerrar(); comprobar('H09', 'el visitante vigiló todo el proceso: ningún torneo separado volvió a exponer datos', v.fallas === 0 && v.versiones > 10 && v.separados === 'T,U', v)

// Un dato reservado puesto a la vista por otra vía (escritura directa en la base) también se detecta
await emu.poner('torneos/T', { ...(await emu.ver('torneos/T')), creadoEn: new Date(1.79e12), guardadoEn: new Date(), jugadores: [jug('v', 'A', { menor: true })] }); comprobar('H09', 'una marca escrita a mano en el documento público se detecta como pendiente', (await escuchar(ra, true)).filter((t) => t.porSeparar).map((t) => t.id).join() === 'T'); await ra.separarPendientes(); comprobar('H09', 'y se vuelve a separar', (await expuesto()) === '')
await fin()
