// H09: permisos por rol y datos que recibe el público, con las reglas del proyecto en el emulador. Uso: node permisos.mjs <liga-local>
import { comprobar, cuentas, definido, emu, fin, sesion } from './arnes.mjs'
const [adm, dA, dB, pen, vis] = await Promise.all(['admin', 'dA', 'dB', 'nuevo', ''].map((u) => sesion(u)))
const t = definido(3, { jugadores: [{ id: 'm', equipoId: 'A', nombre: 'Ficticio Uno', menor: true }, { id: 'f', equipoId: 'A', nombre: 'Ficticio Dos', menor: false }, { id: 'x', equipoId: 'B', nombre: 'Ficticio Tres' }], anuncios: [{ id: 'b', jornada: 2, tipo: 'regular', negocio: 'Borrador ficticio', inicio: '2026-11-01', fin: '2026-11-02', orden: 1, estado: 'borrador' }, { id: 'p', jornada: 2, tipo: 'regular', negocio: 'Publicado ficticio', inicio: '2026-11-01', fin: '2026-11-02', orden: 2, estado: 'publicado' }] })
t.partidos[0].estado = 'programado'
await emu.limpiar(); await cuentas(); await emu.poner('torneos/T', t)
await (await adm.usar('lib/repositorio.ts')).separarReservados('T') // transición real, con las reglas nuevas
await emu.poner('cobros/T', { porAnuncio: { b: { importe: 100, pagado: false } }, actualizadoEn: new Date() })
await emu.poner('configuracion/sitio', { ocultos: [], actualizadoEn: new Date() })
const cap = (e, uid) => ({ torneoId: 'T', partidoId: 'p1', equipoId: e, eventos: [], cerrada: false, enviadoPor: uid, enviadoEn: new Date() })
await emu.poner('capturas/T_p1_A', cap('A', 'dA')); await emu.poner('capturas/T_p1_B', cap('B', 'dB'))
await emu.poner('envivo/T_p1', { torneoId: 'T', partidoId: 'p1', localId: 'A', visitanteId: 'B', estado: 'primer', inicioEn: new Date(), golesLocal: [], golesVisitante: [], actualizadoEn: new Date() })
await emu.poner('solicitudes/sA', { torneoId: 'T', equipoId: 'A', tipo: 'baja', jugadorId: 'm', estado: 'pendiente', creadoPor: 'dA', creadoEn: new Date() })
const puede = async (f) => { try { await f(); return true } catch (e) { if (!/permission|insufficient|false for/i.test(e.code + e.message)) throw e; return false } }
const R = { admin: adm, delegadoA: dA, delegadoB: dB, pendiente: pen, visitante: vis }
const leer = (r) => (s) => s.fs.getDocFromServer(s.fs.doc(s.db, r)), listar = (c, ...f) => (s) => s.fs.getDocsFromServer(s.fs.query(s.fs.collection(s.db, c), ...f.map((x) => s.fs.where(...x))))
const ya = (s) => s.fs.serverTimestamp(), ref = (s, r) => s.fs.doc(s.db, r)
const todos = 'admin delegadoA delegadoB pendiente visitante'
for (const [que, f, quien] of [
  ['leer torneo', leer('torneos/T'), todos], ['leer configuración', leer('configuracion/sitio'), todos], ['leer en vivo', listar('envivo', ['torneoId', '==', 'T']), todos],
  ['leer datos reservados', leer('privados/T'), 'admin'], ['listar datos reservados', listar('privados'), 'admin'],
  ['modificar datos reservados', (s) => s.fs.updateDoc(ref(s, 'privados/T'), { actualizadoEn: ya(s) }), 'admin'],
  ['leer cobros', leer('cobros/T'), 'admin'], ['listar cobros', listar('cobros'), 'admin'], ['listar cuentas', listar('usuarios'), 'admin'],
  ['leer la ficha del delegado A', leer('usuarios/dA'), 'admin delegadoA'], ['leer captura de A', leer('capturas/T_p1_A'), 'admin delegadoA'],
  ['listar todas las capturas', listar('capturas', ['torneoId', '==', 'T']), 'admin'], ['listar capturas de A', listar('capturas', ['torneoId', '==', 'T'], ['equipoId', '==', 'A']), 'admin delegadoA'],
  ['leer solicitud de A', leer('solicitudes/sA'), 'admin delegadoA'],
  ['modificar torneo', (s) => s.fs.updateDoc(ref(s, 'torneos/T'), { guardadoEn: ya(s) }), 'admin'], ['guardar un torneo como lo hacía la versión anterior', (s) => s.fs.updateDoc(ref(s, 'torneos/T'), { actualizadoEn: ya(s) }), ''], ['modificar cobros', (s) => s.fs.setDoc(ref(s, 'cobros/T'), { porAnuncio: {}, actualizadoEn: ya(s) }), 'admin'],
  ['modificar configuración', (s) => s.fs.setDoc(ref(s, 'configuracion/sitio'), { ocultos: [], actualizadoEn: ya(s) }), 'admin'],
  ['enviar captura de A', (s) => s.fs.setDoc(ref(s, 'capturas/T_p1_A'), { ...cap('A', s.uid), enviadoEn: ya(s) }), 'delegadoA'],
  ['cambiar goles de A en vivo', (s) => s.fs.updateDoc(ref(s, 'envivo/T_p1'), { golesLocal: [{ jugadorId: s.uid + Math.random() }], actualizadoEn: ya(s) }), 'admin delegadoA'],
  ['pedir alta para A', (s) => s.fs.setDoc(s.fs.doc(s.fs.collection(s.db, 'solicitudes')), { torneoId: 'T', equipoId: 'A', tipo: 'alta', datos: { nombre: 'Q' }, estado: 'pendiente', creadoPor: s.uid, creadoEn: ya(s) }), 'delegadoA'],
  ['cambiarse el rol a admin', (s) => s.fs.updateDoc(ref(s, `usuarios/${s.uid || 'nadie'}`), { rol: 'admin' }), 'admin'],
]) {
  const si = (await Promise.all(Object.entries(R).map(async ([n, s]) => ((await puede(() => f(s))) ? n : '')))).filter(Boolean).join(' ')
  comprobar('H09', que, si === quien, si)
}
const pub = (await vis.fs.getDocFromServer(vis.fs.doc(vis.db, 'torneos/T'))).data()
comprobar('H09', 'el documento público no trae importes ni estado de pago', !/importe|pagado|porAnuncio/.test(JSON.stringify(pub)))
for (const [n, s] of Object.entries(R)) if (n !== 'admin') {
  const d = JSON.stringify((await s.fs.getDocsFromServer(s.fs.collection(s.db, 'torneos'))).docs.map((x) => x.data()))
  comprobar('H09', `${n}: el torneo que recibe no trae la marca de menor ni anuncios sin publicar`, /Ficticio Uno/.test(d) && /Publicado ficticio/.test(d) && !/menor|Borrador ficticio|borrador/.test(d))
}
const priv = (await adm.fs.getDocFromServer(adm.fs.doc(adm.db, 'privados/T'))).data()
comprobar('H09', 'el administrador conserva verdadero, falso y sin dato, y el borrador', JSON.stringify([priv.menores.m, priv.menores.f, 'x' in priv.menores, priv.anuncios[0].id]) === '[true,false,false,"b"]', priv.menores)
const enviar = (p) => puede(() => dA.fs.setDoc(dA.fs.doc(dA.db, `capturas/T_${p}_A`), { ...cap('A', 'dA'), partidoId: p, enviadoEn: dA.fs.serverTimestamp() }))
comprobar('H04', 'primera captura de un partido ya publicado: rechazada', (await enviar('p2')) === false)
comprobar('H04', 'captura de un partido sin publicar: aceptada', (await enviar('p1')) === true)
const iniciar = (p, v) => puede(() => dA.fs.setDoc(dA.fs.doc(dA.db, `envivo/T_${p}`), { torneoId: 'T', partidoId: p, localId: 'A', visitanteId: v, estado: 'primer', inicioEn: dA.fs.serverTimestamp(), golesLocal: [], golesVisitante: [], actualizadoEn: dA.fs.serverTimestamp() }))
comprobar('H04', 'iniciar en vivo un partido ya publicado: rechazado', (await iniciar('p2', 'C')) === false)
await fin()
