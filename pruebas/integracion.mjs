// H04, H05, H06, H11 y H12 con el emulador de Firestore y las reglas del proyecto. Uso: node integracion.mjs <liga-local>
import { comprobar, cuentas, definido, emu, fin, intento, sesion, torneo } from './arnes.mjs'
const [a, b, dA, dB, vis] = await Promise.all(['admin', 'admin2', 'dA', 'dB', ''].map((u) => sesion(u)))
const [ra, rb] = await Promise.all([a, b].map((s) => s.usar('lib/repositorio.ts')))
const resp = await a.usar('lib/respaldo.ts'), L = await a.usar('lib/liguilla.ts'), T = await a.usar('lib/tabla.ts')
const del = await dA.usar('lib/delegados.ts'), vivoA = await dA.usar('lib/envivo.ts')
const { aCaptura } = await a.usar('lib/delegados.ts'), { aEnVivo } = await a.usar('lib/envivo.ts')
const corte = (op) => { globalThis.fallo = op ? { [a.n]: (x) => { if (x === op) throw Error('interrupción simulada') } } : {} }
const reponer = async () => { corte(); await emu.limpiar(); await cuentas() }
const leer = async (s, ruta) => s.fs.getDocFromServer(s.fs.doc(s.db, ruta))

// ---------- H04
const programado = () => { const t = definido(3); Object.assign(t.partidos[0], { estado: 'programado', eventos: [], fecha: '2026-10-01T12:00' }); return t }
const captura = (s, e) => s.usar('lib/delegados.ts').then((m) => m.guardarCaptura({ torneoId: 'T', partidoId: 'p1', equipoId: e, eventos: [{ tipo: 'gol', equipoId: e }], enviadoPor: s.uid }))
// Una captura realmente nueva: repetir la misma no vuelve a escribir (OT-002-R02).
const corregir = async () => { const c = await leer(dA, 'capturas/T_p1_A'); await del.guardarCaptura({ torneoId: 'T', partidoId: 'p1', equipoId: 'A', eventos: [{ tipo: 'gol', equipoId: 'A' }, { tipo: 'gol', equipoId: 'A' }], enviadoPor: 'dA' }, del.versionDeCaptura(aCaptura(c.id, c.data()))) }
const mirar = async () => {
  const caps = await Promise.all(['A', 'B'].map((e) => leer(a, `capturas/T_p1_${e}`))), v = await leer(a, 'envivo/T_p1')
  return { partido: ra.aTorneo('T', (await leer(a, 'torneos/T')).data()).partidos[0], capturas: caps.filter((d) => d.exists()).map((d) => aCaptura(d.id, d.data())), vivo: v.exists() ? aEnVivo(v.id, v.data()) : undefined }
}
// Se relee desde otra sesión de administrador, no desde la que escribió.
const estado = async () => {
  const caps = (await Promise.all(['A', 'B'].map((e) => leer(b, `capturas/T_p1_${e}`)))).filter((d) => d.exists()).map((d) => d.data().cerrada)
  return JSON.stringify([(await leer(b, 'torneos/T')).data().partidos[0].estado, caps, (await leer(b, 'envivo/T_p1')).exists()])
}
const res = { estado: 'finalizado', eventos: [{ tipo: 'gol', equipoId: 'A' }] }
const preparar = async () => { await reponer(); await emu.poner('torneos/T', programado()); await vivoA.iniciarPartido('T', programado().partidos[0]); await captura(dA, 'A'); await captura(dB, 'B') }
await preparar(); let visto = await mirar(); const inicial = await estado()
for (const op of ['tx.update', 'tx.delete', 'confirmar']) {
  corte(op); const e = await intento(() => ra.publicarResultado('T', visto, res)); corte()
  comprobar('H04', `publicar cortado en ${op}: todo queda como estaba`, e !== 'ok' && (await estado()) === inicial, await estado())
}
comprobar('H04', 'reintento: publica, cierra ambas capturas y quita el vivo', (await intento(() => ra.publicarResultado('T', visto, res))) === 'ok' && (await estado()) === '["finalizado",[true,true],false]', await estado())
comprobar('H04', 'repetir la misma publicación es inocuo', (await intento(() => ra.publicarResultado('T', visto, res))) === 'ok' && (await estado()) === '["finalizado",[true,true],false]')
comprobar('H04', 'el delegado ya no puede cambiar su captura', /ya se publicó/.test(await intento(() => captura(dA, 'A'))))
visto = await mirar()
for (const op of ['tx.update', 'confirmar']) { corte(op); await intento(() => ra.quitarResultado('T', visto)); corte(); comprobar('H04', `quitar cortado en ${op}: sigue publicado y cerrado`, (await estado()) === '["finalizado",[true,true],false]') }
comprobar('H04', 'quitar: programado y capturas reabiertas', (await intento(() => ra.quitarResultado('T', visto))) === 'ok' && (await estado()) === '["programado",[false,false],false]', await estado())
comprobar('H04', 'el delegado puede volver a capturar', (await intento(() => captura(dA, 'A'))) === 'ok')
await preparar(); visto = await mirar(); await new Promise((r) => setTimeout(r, 20)); await corregir()
let e = await intento(() => ra.publicarResultado('T', visto, res))
comprobar('H04', 'captura nueva mientras se revisaba: se rechaza sin cambios', /delegados enviaron/.test(e) && (await estado()) === inicial, e)
visto = await mirar(); const v2 = await mirar()
const dos = await Promise.all([intento(() => ra.publicarResultado('T', visto, res)), intento(() => rb.publicarResultado('T', v2, { ...res, eventos: [] }))])
comprobar('H04', 'dos administradores con resultados distintos a la vez: gana uno y el otro recibe aviso', dos.filter((x) => x === 'ok').length === 1 && dos.some((x) => /otra sesión/.test(x)), dos)
await reponer(); await emu.poner('torneos/T', programado()); visto = await mirar()
comprobar('H04', 'sin capturas ni vivo: publica y quita', (await intento(() => ra.publicarResultado('T', visto, res))) === 'ok' && (await intento(async () => ra.quitarResultado('T', await mirar()))) === 'ok' && (await estado()) === '["programado",[],false]')
const rd = await dA.usar('lib/repositorio.ts')
comprobar('H04', 'un delegado no puede publicar', /permission|PERMISSION/i.test(await intento(() => rd.publicarResultado('T', visto, res))) && (await estado()) === '["programado",[],false]')

// ---------- H12
const S = (id, x) => ({ id, torneoId: 'T', equipoId: 'A', estado: 'pendiente', creadoPor: 'dA', creadoEn: new Date(), ...x })
const alta = S('s1', { tipo: 'alta', datos: { nombre: 'Uno' } }), alta2 = S('s2', { tipo: 'alta', datos: { nombre: 'Dos' } }), baja = S('s3', { tipo: 'baja', jugadorId: 'j0' })
const { aplicarSolicitudes: aplicar } = await a.usar('admin/SeccionPendientes.tsx') // la función real del panel
const poner = async (l) => { await reponer(); await emu.poner('torneos/T', definido(3, { jugadores: [{ id: 'j0', equipoId: 'A', nombre: 'Cero' }] })); for (const { id, ...d } of l) await emu.poner('solicitudes/' + id, d) }
const plantel = async () => [(await leer(b, 'torneos/T')).data().jugadores.map((j) => j.nombre).join('+'), (await emu.lista('solicitudes')).length].join('/')
for (const [que, l, ini, fin_] of [['alta', [alta], 'Cero/1', 'Cero+Uno/0'], ['baja', [baja], 'Cero/1', '/0'], ['lote', [alta, alta2, baja], 'Cero/3', 'Uno+Dos/0']]) {
  await poner(l)
  for (const op of ['tx.delete', 'confirmar']) { corte(op); await intento(() => ra.aprobarSolicitudes('T', l, aplicar)); corte(); comprobar('H12', `${que} cortada en ${op}: plantel y solicitudes intactos`, (await plantel()) === ini, await plantel()) }
  comprobar('H12', `${que}: reintento correcto`, (await intento(() => ra.aprobarSolicitudes('T', l, aplicar))) === 'ok' && (await plantel()) === fin_, await plantel())
  e = await intento(() => ra.aprobarSolicitudes('T', l, aplicar)); comprobar('H12', `${que}: aprobar otra vez no duplica`, /ya se resolvió/.test(e) && (await plantel()) === fin_)
}
await poner([alta, { ...alta2, estado: 'rechazada' }]); e = await intento(() => ra.aprobarSolicitudes('T', [alta, alta2], aplicar))
comprobar('H12', 'lote con una ya rechazada: no aplica ninguna', (await plantel()) === 'Cero/2', e)

// ---------- H06
const activos = async () => (await emu.lista('torneos')).filter((t) => t.estado !== 'terminado').map((t) => t.id === 'T' || t.id === 'U' ? t.id : t.nombre).sort().join()
const T_ = (estado) => definido(3, { estado }), abrir = (r, id, estado = 'regular') => intento(() => r.modificarTorneo(id, () => ({ estado })))
const dosT = async (x, y) => { await reponer(); await emu.poner('torneos/T', T_(x)); await emu.poner('torneos/U', T_(y)) }
await dosT('terminado', 'liguilla'); e = await abrir(ra, 'T'); comprobar('H06', 'reabrir con otro en liguilla se rechaza', /en curso/.test(e) && (await activos()) === 'U', e)
await dosT('terminado', 'terminado'); comprobar('H06', 'con cero activos se puede reabrir', (await abrir(ra, 'T', 'liguilla')) === 'ok' && (await activos()) === 'T')
comprobar('H06', 'editar el activo y pasarlo a liguilla o regular sigue permitido', (await abrir(ra, 'T', 'regular')) === 'ok' && (await activos()) === 'T')
for (let i = 1; i <= 3; i++) { await dosT('terminado', 'terminado'); const r = await Promise.all([abrir(ra, 'T'), abrir(rb, 'U')]); comprobar('H06', `dos reaperturas simultáneas (${i}): queda una`, r.filter((x) => x === 'ok').length === 1 && (await activos()).length === 1, await activos()) }
const crear = (r, nombre, terminar = []) => intento(() => r.crearTorneo({ tipo: 'liga', nombre, terminar }))
await reponer(); let r = await Promise.all([crear(ra, 'N1'), crear(rb, 'N2')]); comprobar('H06', 'dos altas simultáneas sin ninguno activo: queda una', r.filter((x) => x === 'ok').length === 1 && (await emu.lista('torneos')).length === 1, await activos())
await dosT('regular', 'terminado'); r = await Promise.all([crear(ra, 'N1', [{ id: 'T' }]), crear(rb, 'N2', [{ id: 'T' }])]); comprobar('H06', 'dos altas simultáneas que cierran el mismo: queda una y T terminado', r.filter((x) => x === 'ok').length === 1 && /^N\d$/.test(await activos()), await activos())
await dosT('regular', 'terminado'); e = await crear(ra, 'N1'); comprobar('H06', 'alta que no avisó de cerrar T: se rechaza y no lo cierra', /en curso/.test(e) && (await activos()) === 'T')
await dosT('terminado', 'terminado'); await emu.poner('configuracion/sitio', { ocultos: ['acceso'], actualizadoEn: new Date() }); await abrir(ra, 'T'); comprobar('H06', 'lo oculto del sitio no cambia', JSON.stringify((await emu.ver('configuracion/sitio')).ocultos) === '["acceso"]')
await reponer(); await emu.poner('torneos/T', definido(3)); const cop = { ...ra.aTorneo('T', (await leer(a, 'torneos/T')).data()) }; cop.equipos[0].sorteo = { lugar: 1, entre: ['A', 'B'] }
await ra.crearTorneo({ tipo: 'copa', nombre: 'Copia', copiarDe: cop, terminar: [{ id: 'T' }] }); comprobar('H01', 'copiar equipos a otro torneo no arrastra el sorteo', (await emu.lista('torneos')).find((t) => t.nombre === 'Copia').equipos.every((q) => !q.sorteo))

// ---------- H05
const an = (id) => ({ id, jornada: 1, tipo: 'regular', negocio: id, inicio: '2026-11-01', fin: '2026-11-02', orden: 1, estado: 'publicado' })
const cobro = (importe, pagado = true) => ({ importe, pagado })
const { creadoEn, actualizadoEn, ...copia } = definido(3, { estado: 'terminado', nombre: 'Del respaldo', anuncios: [an('viejo')] })
const archivo = (t, cobros) => JSON.stringify({ formato: 'respaldo-liga-1', fecha: new Date().toISOString(), datos: { torneos: { T: t }, usuarios: {}, capturas: {}, ...(cobros !== undefined && { cobros }) } })
const cob = async (id = 'T') => JSON.stringify((await emu.ver('cobros/' + id))?.porAnuncio ?? null)
const nombre = async () => (await emu.ver('torneos/T'))?.nombre ?? null
const montar = async ({ sinTorneo, sinCobros } = {}) => {
  await reponer(); if (!sinTorneo) await emu.poner('torneos/T', definido(3, { nombre: 'Actual', anuncios: [an('viejo'), an('posterior')] }))
  if (!sinCobros) await emu.poner('cobros/T', { porAnuncio: { viejo: cobro(50, false), posterior: cobro(100) }, actualizadoEn: new Date() })
  await emu.poner('torneos/C', T_('terminado')); await emu.poner('cobros/C', { porAnuncio: { c: cobro(7) }, actualizadoEn: new Date() })
}
const restaurar = async (txt) => { const f = resp.leerRespaldo(txt); const plan = await resp.prepararRestauracion(f, 'T'); await resp.restaurarTorneo(f, 'T', plan, true); return plan.avisos }
const conCobro = archivo(copia, { T: { porAnuncio: { viejo: cobro(200) } } })
await montar(); const f = resp.leerRespaldo(conCobro), plan = await resp.prepararRestauracion(f, 'T')
comprobar('H05', 'avisa del cobro que se borra y del que cambia, antes de escribir', /BORRAN: 1, por \$100/.test(plan.avisos.join()) && /CAMBIAN: 1/.test(plan.avisos.join()), plan.avisos)
comprobar('H05', 'cancelar tras el aviso: nada cambió', (await nombre()) === 'Actual' && (await cob()).includes('posterior'))
for (const op of ['tx.set', 'confirmar']) { corte(op); await intento(() => resp.restaurarTorneo(f, 'T', plan)); corte(); comprobar('H05', `corte en ${op}: torneo y cobros intactos`, (await nombre()) === 'Actual' && (await cob()).includes('posterior')) }
await emu.poner('cobros/T', { porAnuncio: { viejo: cobro(50, false), posterior: cobro(300) }, actualizadoEn: new Date() })
e = await intento(() => resp.restaurarTorneo(f, 'T', plan)); comprobar('H05', 'si un cobro cambia tras el aviso, no restaura', /cambiaron/.test(e) && (await nombre()) === 'Actual', e)
await restaurar(conCobro); comprobar('H05', 'existente con cobros: quedan los del respaldo', (await nombre()) === 'Del respaldo' && (await cob()) === '{"viejo":{"pagado":true,"importe":200}}' || (await cob()) === '{"viejo":{"importe":200,"pagado":true}}', await cob())
await montar(); let av = await restaurar(archivo(copia, {})); comprobar('H05', 'colección vacía: avisa y deja sin cobros', /BORRAN: 2, por \$150/.test(av.join()) && (await cob()) === 'null', av)
await montar(); av = await restaurar(archivo(copia)); comprobar('H05', 'colección ausente: avisa y conserva los cobros', /no incluye información de cobros/.test(av.join()) && (await cob()).includes('posterior') && (await nombre()) === 'Del respaldo', av)
await montar({ sinTorneo: true, sinCobros: true }); av = await restaurar(conCobro); comprobar('H05', 'torneo eliminado: vuelve con el mismo id y sus cobros', (await nombre()) === 'Del respaldo' && (await cob()).includes('200') && !av.length, av)
await montar({ sinTorneo: true }); av = await restaurar(archivo(copia, {})); comprobar('H05', 'eliminado con cobros que quedaron: avisa antes de borrarlos', /BORRAN: 2/.test(av.join()))
await montar(); const malo = (c) => { const x = structuredClone(copia); c(x); return x }
for (const [que, txt, patron] of [
  ['partido con equipo inexistente', archivo(malo((x) => { x.partidos[0].localId = 'ZZ' }), {}), /equipo que no existe/],
  ['jugador de equipo inexistente', archivo(malo((x) => { x.jugadores = [{ id: 'q', equipoId: 'ZZ', nombre: 'Q' }] }), {}), /jugadores de un equipo/],
  ['gol de jugador inexistente', archivo(malo((x) => { x.partidos[0].eventos = [{ tipo: 'gol', equipoId: 'A', jugadorId: 'nadie' }] }), {}), /alguien que no existe/],
  ['cobro sin importe', archivo(copia, { T: { porAnuncio: { viejo: { pagado: true } } } }), /cobros no se pueden leer/],
  ['cobros sin porAnuncio', archivo(copia, { T: {} }), /cobros no se pueden leer/],
]) { e = await intento(() => restaurar(txt)); comprobar('H05', `rechaza ${que}`, patron.test(e) && (await nombre()) === 'Actual' && (await cob()).includes('posterior'), e) }
comprobar('H05', 'torneo de control y sus cobros intactos', (await cob('C')).includes('7') && (await emu.ver('torneos/C')).estado === 'terminado')
await montar(); await emu.poner('torneos/T', T_('terminado')); await emu.poner('torneos/C', T_('regular')); e = await intento(() => restaurar(archivo({ ...copia, estado: 'regular' }, {})))
comprobar('H06', 'restaurar como activo con otro en curso se rechaza y no toca cobros', /en curso/.test(e) && (await cob()).includes('posterior') && (await activos()) === 'Prueba', e)
await montar(); comprobar('H06', 'restaurar el propio torneo activo se permite', (await intento(() => restaurar(archivo({ ...copia, estado: 'regular' }, {})))) === 'ok' && (await activos()) === 'T')
await dosT('terminado', 'terminado'); { const f2 = resp.leerRespaldo(archivo({ ...copia, estado: 'regular' }, {})), p2 = await resp.prepararRestauracion(f2, 'T'); r = await Promise.all([intento(() => resp.restaurarTorneo(f2, 'T', p2)), abrir(rb, 'U')]); comprobar('H06', 'restaurar y reabrir a la vez: queda uno', r.filter((x) => x === 'ok').length === 1 && (await activos()).length === 1, await activos()) }

// ---------- H11 y H01 con persistencia
let k = 0
const orden = async (s) => { const t = ra.aTorneo('T', (await leer(s, 'torneos/T')).data()); return L.siguientePaso(t, T.calcularTabla(t), L.armarLlaves(t)) }
const generar = (rx, paso) => intento(() => rx.modificarTorneo('T', (t) => { const c = L.generarRonda(t, paso, () => 'g' + ++k); if (!c) throw Error('obsoleta'); return c }))
const cuantos = async (ronda) => (await emu.ver('torneos/T')).partidos.filter((p) => p.ronda === ronda)
const publicarRonda = async (ronda) => { for (const p of await cuantos(ronda)) await ra.modificarTorneo('T', (t) => ({ partidos: t.partidos.map((q) => q.id === p.id ? { ...q, estado: 'finalizado', eventos: q.vuelta === 'vuelta' ? [{ tipo: 'gol', equipoId: q.localId }] : [] } : q) })) }
await reponer(); await emu.poner('torneos/T', definido(8))
for (const [ronda, n] of [['cuartos', 8], ['semifinal', 4], ['final', 2]]) {
  const [o1, o2] = [await orden(a), await orden(b)]
  r = await Promise.all([generar(ra, o1), generar(rb, o2)]); const rep = await generar(ra, o1), ps = await cuantos(ronda)
  const porLlave = new Set(ps.map((p) => p.llave + p.vuelta)).size
  comprobar('H11', `${ronda}: dos sesiones y un reintento dejan ${n} partidos, una ida y una vuelta por llave`, ps.length === n && porLlave === n && rep === 'obsoleta' && r.filter((x) => x === 'ok').length === 1, [ps.length, r, rep])
  await publicarRonda(ronda); await generar(rb, o2)
  comprobar('H11', `${ronda}: con resultados guardados, repetir la orden no los pierde`, (await cuantos(ronda)).length === n && (await cuantos(ronda)).every((p) => p.estado === 'finalizado'))
}
comprobar('H02', 'la siembra queda guardada y las reglas actuales la aceptan', (await cuantos('final')).every((p) => p.lugarLocal && p.lugarVisitante), (await cuantos('final')).map((p) => [p.lugarLocal, p.lugarVisitante]))
await reponer(); await emu.poner('torneos/T', torneo(9)); const s1 = await intento(() => ra.modificarTorneo('T', (t) => L.registrarSorteo(t, [...'IHGFEDCBA'])))
comprobar('H01', 'las reglas actuales aceptan guardar el sorteo', s1 === 'ok' && (await generar(ra, await orden(a))) === 'ok' && !(await cuantos('cuartos')).some((p) => [p.localId, p.visitanteId].includes('A')))
await fin()
