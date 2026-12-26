// H05: archivos inválidos y válidos, con la restauración real. Uso: node respaldos.mjs <liga-local>
import { comprobar, cuentas, definido, emu, fin, intento, sesion, torneo } from './arnes.mjs'
const [a, b] = await Promise.all(['admin', 'admin2'].map((u) => sesion(u)))
const [resp, ra, rb, T, L, E] = await Promise.all([a.usar('lib/respaldo.ts'), a.usar('lib/repositorio.ts'), b.usar('lib/repositorio.ts'), a.usar('lib/tabla.ts'), a.usar('lib/liguilla.ts'), a.usar('lib/estadisticas.ts')])
const { torneosDeEjemplo } = await a.usar('data/ejemplo.ts')
const jug = (id, equipoId, x) => ({ id, equipoId, nombre: 'Ficticio ' + id, ...x })
const gol = (equipoId, x) => ({ tipo: 'gol', equipoId, ...x })
const an = (id, estado = 'publicado') => ({ id, jornada: 1, tipo: 'regular', negocio: id, inicio: '2026-11-01', fin: '2026-11-02', orden: 1, estado })
const sano = (extra) => { const { creadoEn, actualizadoEn, ...t } = definido(3, { estado: 'terminado', nombre: 'Del respaldo', jugadores: [jug('a', 'A', { menor: true }), jug('a2', 'A', { menor: false }), jug('b', 'B'), jug('c', 'C')], anuncios: [an('viejo'), an('b1', 'borrador')], ...extra }); return t }
const archivo = (t, { formato = 1, privados, cobros } = {}) => JSON.stringify({ formato: 'respaldo-liga-' + formato, fecha: new Date().toISOString(), datos: { torneos: { T: t }, ...(privados !== undefined && { privados }), ...(cobros !== undefined && { cobros }) } })
const montar = async (con = true) => {
  await emu.limpiar(); await cuentas()
  if (con) {
    await emu.poner('torneos/T', { ...sano({ nombre: 'Actual', jugadores: [jug('a', 'A', { menor: false }), jug('b', 'B', { menor: true })] }), creadoEn: new Date(1.79e12), actualizadoEn: new Date() }); await ra.separarReservados('T')
    await emu.poner('cobros/T', { porAnuncio: { viejo: { importe: 100, pagado: true } }, actualizadoEn: new Date() })
  }
  await emu.poner('torneos/C', { ...definido(3, { estado: 'terminado', nombre: 'Control' }) }); await emu.poner('privados/C', { menores: { z: true }, anuncios: [], actualizadoEn: new Date(1.79e12) }); await emu.poner('cobros/C', { porAnuncio: { c: { importe: 7, pagado: true } }, actualizadoEn: new Date(1.79e12) })
}
const foto = async (id) => JSON.stringify(await Promise.all(['torneos', 'privados', 'cobros'].map((c) => emu.ver(`${c}/${id}`))))
// `acepta`: la segunda confirmación, que la pantalla solo pide cuando el plan afecta datos reservados.
const restaurar = async (txt, acepta = true) => { const f = resp.leerRespaldo(txt), plan = await resp.prepararRestauracion(f, 'T'); await resp.restaurarTorneo(f, 'T', plan, acepta); return plan }
const menores = async () => JSON.stringify((await emu.ver('privados/T'))?.menores ?? null)

await montar(); const antes = await foto('T'), control = await foto('C')
const con = (c) => { const t = sano(); c(t); return t }
const ev = (...e) => con((t) => { t.partidos[0].eventos = e }) // p1: A contra B
for (const [que, t, patron] of [
  ['sorteo sin participantes', con((t) => t.equipos.forEach((e, i) => { e.sorteo = { lugar: i + 1 } })), /sorteo de Equipo A está incompleto/],
  ['sorteo sin lugar', con((t) => { t.equipos[0].sorteo = { entre: ['A', 'B'] } }), /incompleto/],
  ['sorteo con lugar fuera de rango', con((t) => { t.equipos[0].sorteo = { lugar: 3, entre: ['A', 'B'] } }), /incompleto/],
  ['sorteo que no incluye al propio equipo', con((t) => { t.equipos[0].sorteo = { lugar: 1, entre: ['B', 'C'] } }), /no corresponden/],
  ['sorteo con un equipo inexistente', con((t) => { t.equipos[0].sorteo = { lugar: 1, entre: ['A', 'Z'] } }), /no corresponden/],
  ['dos equipos con el mismo lugar en el sorteo', con((t) => { t.equipos[0].sorteo = t.equipos[1].sorteo = { lugar: 1, entre: ['A', 'B'] } }), /mismo lugar/],
  ['gol de un jugador de un tercer equipo', ev(gol('A', { jugadorId: 'c' })), /no es de ese equipo/],
  ['gol de un jugador del rival sin ser autogol', ev(gol('A', { jugadorId: 'b' })), /no es de ese equipo/],
  ['asistencia de un tercer equipo', ev(gol('A', { jugadorId: 'a', asistenciaId: 'c' })), /no es de ese equipo/],
  ['tarjeta de un jugador del rival', ev({ tipo: 'roja', equipoId: 'A', jugadorId: 'b' }), /no es de ese equipo/],
  ['tarjeta sin jugador', ev({ tipo: 'roja', equipoId: 'A' }), /tarjetas sin jugador/],
  ['autogol de un jugador del equipo beneficiado', ev(gol('A', { autogol: true, jugadorId: 'a' })), /no es de ese equipo/],
  ['evento de un equipo que no jugó', ev(gol('C')), /no jugó/],
  ['evento de tipo desconocido', ev({ tipo: 'otro', equipoId: 'A' }), /no jugó/],
  ['suspensión sin partido de origen', con((t) => { t.suspensiones = [{ jugadorId: 'a', partidoId: 'X', partidos: 1, motivo: '' }] }), /partido de origen no existe/],
  ['suspensión de un jugador inexistente', con((t) => { t.suspensiones = [{ jugadorId: 'X', partidoId: 'p1', partidos: 1, motivo: '' }] }), /jugador que no existe/],
  ['suspensión de un partido que su equipo no jugó', con((t) => { t.suspensiones = [{ jugadorId: 'c', partidoId: 'p1', partidos: 1, motivo: '' }] }), /no jugó el equipo/],
  ['suspensión sin número de partidos', con((t) => { t.suspensiones = [{ jugadorId: 'a', partidoId: 'p1', motivo: '' }] }), /sin número/],
  ['marca de menor ilegible', con((t) => { t.jugadores[0].menor = 'sí' }), /marca de menor/],
  ['evento nulo', con((t) => { t.partidos[0].eventos = [null] }), /lista de goles/],
]) { const e = await intento(() => restaurar(archivo(t, { cobros: {} }))); comprobar('H05', `rechaza ${que}`, patron.test(e) && (await foto('T')) === antes, e) }
for (const [que, txt, patron] of [
  ['formato nuevo sin los datos reservados', archivo(sano(), { formato: 2 }), /le falta la colección de datos reservados/],
  ['datos reservados dañados', archivo(sano(), { formato: 2, privados: { T: { menores: { a: 'x' }, anuncios: [] } } }), /marca de menor/],
  ['jugadores nulos', archivo(sano({ jugadores: [null] })), /no es un respaldo/],
]) { const e = await intento(() => restaurar(txt)); comprobar('H05', `rechaza ${que}`, patron.test(e) && (await foto('T')) === antes, e) }
const fMalo = { formato: 'respaldo-liga-1', fecha: '', datos: { torneos: { T: ev(gol('A', { jugadorId: 'c' })) } } }, planBueno = await resp.prepararRestauracion(resp.leerRespaldo(archivo(sano())), 'T')
comprobar('H05', 'la escritura final también valida, aunque se le dé un plan bueno', /no es de ese equipo/.test(await intento(() => resp.restaurarTorneo(fMalo, 'T', planBueno))) && (await foto('T')) === antes)

// Copias válidas
const revisar = async (que, txt, esperado, ok = () => true) => {
  const r = await intento(() => restaurar(txt)); const d = await emu.ver('torneos/T'), t = r === 'ok' && ra.aTorneo('T', { ...d, creadoEn: undefined }, await emu.ver('privados/T'))
  const calculos = t && (await intento(() => { T.calcularTabla(t); L.armarLlaves(t); L.siguientePaso(t, T.calcularTabla(t), L.armarLlaves(t)); E.suspendidos(t); E.rojasSinSuspension(t) }))
  comprobar('H05', que, r === 'ok' && calculos === 'ok' && (await menores()) === esperado && !/menor|borrador/.test(JSON.stringify(d)) && ok(t), r === 'ok' ? await menores() : r)
}
const marcas = '{"a":true,"a2":false}'
for (const existe of [true, false]) {
  await montar(existe); await revisar(`formato anterior, torneo ${existe ? 'existente' : 'eliminado'}: separa las marcas al restaurar`, archivo(sano()), marcas, (t) => t.nombre === 'Del respaldo' && t.anuncios.length === 2)
}
await montar(); const nuevo = await (async () => { await restaurar(archivo(sano())); return archivo(await emu.ver('torneos/T'), { formato: 2, privados: { T: await emu.ver('privados/T') }, cobros: {} }) })()
for (const existe of [true, false]) { await montar(existe); await revisar(`formato nuevo, torneo ${existe ? 'existente' : 'eliminado'}: mismas marcas`, nuevo, marcas, (t) => t.anuncios.length === 2) }
await montar(); const sinPriv = JSON.parse(nuevo); sinPriv.formato = 'respaldo-liga-1'; delete sinPriv.datos.privados; delete sinPriv.datos.cobros
const f3 = resp.leerRespaldo(JSON.stringify(sinPriv)); comprobar('H05', 'copia de una app anterior ya sin marcas: lo avisa', /no incluye qué jugadores son menores/.test((await resp.prepararRestauracion(f3, 'T')).avisos.join()))
await revisar('… y conserva las marcas actuales', JSON.stringify(sinPriv), '{"a":false,"b":true}'); comprobar('H05', 'cobros ausentes en el archivo: se conservan', (await emu.ver('cobros/T')).porAnuncio.viejo.importe === 100)
await montar(); await revisar('autogol sin autor, autogol del rival, gol sin autor y sin campos opcionales', archivo(ev(gol('A', { autogol: true }), gol('A', { autogol: true, jugadorId: 'b' }), gol('B'), gol('A', { jugadorId: 'a', asistenciaId: 'a2' })), { cobros: {} }), marcas); comprobar('H05', 'colección de cobros vacía: se borran', (await emu.ver('cobros/T')) === null)
await montar(); await revisar('sorteo histórico bien formado cuyo empate ya no existe', archivo(con((t) => { t.equipos[0].sorteo = { lugar: 2, entre: ['A', 'B'] }; t.equipos[1].sorteo = { lugar: 1, entre: ['A', 'B'] } })), marcas, (t) => T.calcularTabla(t)[0].equipo.id === 'A')
await montar(); await revisar('sorteo de tres con un nuevo sorteo entre dos de ellos', archivo(con((t) => { t.equipos[0].sorteo = { lugar: 1, entre: ['A', 'B'] }; t.equipos[1].sorteo = { lugar: 2, entre: ['A', 'B'] }; t.equipos[2].sorteo = { lugar: 3, entre: ['A', 'B', 'C'] } })), marcas)
await montar(); await revisar('suspensión válida', archivo(con((t) => { t.suspensiones = [{ jugadorId: 'a', partidoId: 'p1', partidos: 2, motivo: 'Roja' }]; t.estado = 'regular' })), marcas, (t) => E.suspendidos(t).length === 1)
for (const ej of torneosDeEjemplo) { await montar(); const { id: _, creadoEn: __, ...t } = structuredClone(ej); await revisar(`datos de ejemplo del proyecto (${ej.tipo})`, archivo(t), '{}') }
await montar(); const f = resp.leerRespaldo(archivo(sano())), plan = await resp.prepararRestauracion(f, 'T'); comprobar('H05', 'cancelar tras revisar: nada cambia', (await emu.ver('torneos/T')).nombre === 'Actual')
await rb.modificarTorneo('T', (t) => ({ jugadores: t.jugadores.map((j) => j.id === 'b' ? { ...j, menor: false } : j) }))
const cambio = await intento(() => resp.restaurarTorneo(f, 'T', plan)); comprobar('H05', 'otra sesión cambia solo un dato reservado: no restaura', /cambiaron/.test(cambio) && (await menores()) === '{"a":false,"b":false}', cambio)
comprobar('H05', 'segundo torneo, sus cobros y sus datos reservados intactos', (await foto('C')) === control)

// ---------- R02: qué dice el archivo sobre los datos reservados
const otra = await sesion('admin2'), verOtra = async (id) => JSON.stringify(await Promise.all(['torneos', 'privados', 'cobros'].map(async (c) => (await otra.fs.getDocFromServer(otra.fs.doc(otra.db, c + '/' + id))).data() ?? null)))
const vis = await sesion(''), publico = async () => (await vis.fs.getDocFromServer(vis.fs.doc(vis.db, 'torneos/T'))).data()
const destino = async () => { // tres marcas (verdadero, falso, falso), un jugador sin dato y dos anuncios sin publicar
  await montar(false); await emu.poner('torneos/T', { ...sano({ nombre: 'Actual', jugadores: [jug('a', 'A', { menor: true }), jug('a2', 'A', { menor: false }), jug('b', 'B', { menor: false }), jug('c', 'C')], anuncios: [an('viejo'), an('b1', 'borrador'), an('r1', 'retirado')] }), creadoEn: new Date(1.79e12), actualizadoEn: new Date() })
  await ra.separarReservados('T'); await emu.poner('cobros/T', { porAnuncio: { viejo: { importe: 100, pagado: true }, r1: { importe: 50, pagado: false } }, actualizadoEn: new Date() })
}
await destino(); const pub = await emu.ver('torneos/T'), priv = await emu.ver('privados/T'), cob = { T: await emu.ver('cobros/T') }, vacio = { menores: {}, anuncios: [] }
const v2 = (privados, t = pub) => archivo(t, { formato: 2, privados, cobros: cob }), v1 = (privados) => archivo(pub, { formato: 1, privados, cobros: cob })
const reservado = async () => { const p = await emu.ver('privados/T'); return JSON.stringify([p?.menores ?? {}, (p?.anuncios ?? []).map((x) => x.id)]) }, todo = '[{"a":true,"a2":false,"b":false},["b1","r1"]]'
const limpio = async () => !/menor|borrador|retirado/.test(JSON.stringify(await publico()))
for (const [que, txt] of [['formato 2 con el mapa vacío', v2({})], ['formato 2 con datos de otro torneo, no de este', v2({ U: vacio })], ['formato 1 sin la colección', v1()], ['formato 1 con la colección pero sin este torneo', v1({ U: vacio })]]) {
  await destino(); const p = await restaurar(txt, false)
  comprobar('H05', `${que}: conserva 3 marcas y 2 anuncios, y lo avisa`, (await reservado()) === todo && p.reservados.length === 0 && /se conservan los que hay ahora/.test(p.avisos.join()) && (await limpio()), await reservado())
}
await destino(); let fijo = await verOtra('T'), fijoC = await verOtra('C')
for (const [que, p] of [['sin las marcas', { anuncios: [] }], ['sin los anuncios', { menores: {} }], ['vacío por completo', {}], ['nulo', null]]) {
  const e = await intento(() => restaurar(v2({ T: p }))); comprobar('H05', `documento reservado ${que}: rechazo con motivo y sin escrituras`, /reservados (están incompletos|no se pueden leer)/.test(e) && (await verOtra('T')) === fijo, e)
}
const perder = resp.leerRespaldo(v2({ T: vacio })), planPerder = await resp.prepararRestauracion(perder, 'T')
comprobar('H05', 'vacío intencional: informa categorías y cantidades, sin nombres', planPerder.reservados.join(' | ') === 'Marcas de menor o mayor de edad que se borran: 3 | Anuncios sin publicar que se borran: 2' && !/Ficticio|b1|r1/.test(planPerder.reservados.join()), planPerder.reservados)
let e2 = await intento(() => resp.restaurarTorneo(perder, 'T', planPerder)); comprobar('H05', 'vacío intencional sin la confirmación aparte: no escribe nada', /falta confirmarlo/.test(e2) && (await verOtra('T')) === fijo, e2)
await resp.restaurarTorneo(perder, 'T', planPerder, true); comprobar('H05', 'vacío intencional confirmado: queda vacío y explícito', (await reservado()) === '[{},[]]' && (await emu.ver('privados/T')) !== null && (await limpio()))
await destino(); const integra = await restaurar(v2({ T: priv }), false); comprobar('H05', 'copia íntegra: conserva verdadero, falso y sin dato, sin pedir otra confirmación', (await reservado()) === todo && !integra.reservados.length && ra.aTorneo('T', { ...(await emu.ver('torneos/T')), creadoEn: undefined }, await emu.ver('privados/T')).jugadores.find((j) => j.id === 'c').menor === undefined)
await destino(); const mezcla = await resp.prepararRestauracion(resp.leerRespaldo(v2({ T: { menores: { a: false, a2: false }, anuncios: [an('b1', 'retirado')] } }, { ...pub, anuncios: [an('viejo'), an('r1')] })), 'T')
comprobar('H05', 'pérdidas parciales: cuenta cada categoría', mezcla.reservados.join(' | ') === 'Marcas de menor o mayor de edad que se borran: 1 | Marcas de menor o mayor de edad que cambian: 1 | Anuncios sin publicar que quedarán publicados: 1 | Anuncios sin publicar que cambian: 1', mezcla.reservados)
const sinJug = { ...pub, jugadores: pub.jugadores.filter((j) => j.id !== 'a') }, pj = await resp.prepararRestauracion(resp.leerRespaldo(v2({}, sinJug)), 'T')
comprobar('H05', 'archivo sin datos reservados y sin un jugador: la marca de ese jugador se cuenta como pérdida', pj.reservados.join() === 'Marcas de menor o mayor de edad que se borran: 1', pj.reservados)
fijo = await verOtra('T'); const pc = resp.leerRespaldo(v2({ T: vacio })), planC = await resp.prepararRestauracion(pc, 'T')
await rb.modificarTorneo('T', (t) => ({ jugadores: t.jugadores.map((j) => j.id === 'c' ? { ...j, menor: true } : j) })); fijo = await verOtra('T'); e2 = await intento(() => resp.restaurarTorneo(pc, 'T', planC, true))
comprobar('H05', 'otra sesión captura una marca tras confirmar: no restaura nada', /cambiaron/.test(e2) && (await verOtra('T')) === fijo, e2)
for (const op of ['tx.set', 'confirmar']) { globalThis.fallo = { [a.n]: (x) => { if (x === op) throw Error('interrupción simulada') } }; const x = await intento(async () => resp.restaurarTorneo(pc, 'T', await resp.prepararRestauracion(pc, 'T'), true)); globalThis.fallo = {}; comprobar('H05', `corte en ${op} de una restauración confirmada: tres documentos intactos`, /simulada/.test(x) && (await verOtra('T')) === fijo) }
for (const [que, txt, esperado, aviso] of [['copia íntegra', v2({ T: priv }), todo, false], ['mapa vacío', v2({}), '[{},[]]', true]]) {
  await montar(false); const p = await restaurar(txt, false); comprobar('H05', `torneo eliminado, ${que}: ${aviso ? 'avisa que quedarán sin dato' : 'recupera todo'}`, (await reservado()) === esperado && /tampoco hay/.test(p.avisos.join()) === aviso && (await limpio()), await reservado())
}
await montar(false); await ra.modificarTorneo('C', (t) => ({ nombre: 'Control' })); fijoC = await verOtra('C')
const id = await ra.crearTorneo({ tipo: 'liga', nombre: 'Sin reservados', terminar: [] }); comprobar('H05', 'un torneo sin datos reservados guarda su documento vacío: el respaldo ya no es ambiguo', JSON.stringify([(await emu.ver('privados/' + id))?.menores, (await emu.ver('privados/' + id))?.anuncios]) === '[{},[]]')

// ---------- R02: llaves contradictorias en el archivo
await destino(); fijo = await verOtra('T'); fijoC = await verOtra('C')
const ocho = definido(8, { estado: 'terminado' }); let k = 0; const { creadoEn: _c, actualizadoEn: _u, ...cuadro } = ocho
cuadro.partidos = [...cuadro.partidos, ...L.partidosDeRonda('cuartos', L.cruzar(L.sembrar(T.calcularTabla(ocho), 8)), () => 'q' + ++k).map(({ lugarLocal, lugarVisitante, ...p }) => ({ ...p, estado: 'finalizado' }))]
const [ida, vuelta] = cuadro.partidos.filter((p) => p.llave === 1), conMas = (...p) => ({ ...cuadro, partidos: [...cuadro.partidos, ...p] })
for (const [que, t, motivo] of [
  ['ida duplicada con el mismo resultado', conMas({ ...ida, id: 'z' }), /Cuartos de final, llave 1, hay más de una ida/],
  ['ida duplicada contradictoria', conMas({ ...ida, id: 'z', eventos: [gol(ida.localId)] }), /llave 1, hay más de una ida/],
  ['vuelta duplicada con el mismo resultado', conMas({ ...vuelta, id: 'z' }), /llave 1, hay más de una vuelta/],
  ['vuelta duplicada contradictoria', conMas({ ...vuelta, id: 'z', eventos: [gol(vuelta.visitanteId)] }), /llave 1, hay más de una vuelta/],
  ['ida y vuelta con rivales distintos', { ...cuadro, partidos: cuadro.partidos.map((p) => p === ida ? { ...p, localId: 'G' } : p) }, /llave 1, la ida y la vuelta no son entre los mismos equipos/],
  ['una llave que no existe en la ronda', conMas({ ...ida, id: 'z', llave: 5 }), /llave 5, esa llave no existe/],
  ['un partido de liguilla sin llave', conMas({ ...ida, id: 'z', llave: undefined }), /sin ronda o sin llave/],
]) {
  const es = []; for (const partidos of [t.partidos, [...t.partidos].reverse()]) es.push(await intento(() => restaurar(archivo({ ...t, partidos }))))
  comprobar('H05', `llaves, ${que}: rechazo con motivo en los dos órdenes y sin escrituras`, es.every((e) => motivo.test(e)) && (await verOtra('T')) === fijo, es[0])
}
const uno = conMas(...L.partidosDeRonda('semifinal', [[{ equipo: { id: 'A' }, lugar: 1 }, { equipo: { id: 'H' }, lugar: 8 }]], () => 's' + ++k))
for (const [que, t] of [['cuadro válido completo', cuadro], ['cuadro en curso, solo con idas publicadas', { ...cuadro, partidos: cuadro.partidos.map((p) => p.vuelta === 'vuelta' ? { ...p, estado: 'programado' } : p) }], ['el mismo cruce en cuartos y en semifinal', uno]]) {
  await destino(); const x = await intento(() => restaurar(archivo(t))); comprobar('H05', `llaves, ${que}: se restaura`, x === 'ok' && (await emu.ver('torneos/T')).partidos.length === t.partidos.length, x)
}
comprobar('H05', 'torneo de control, visto desde otra sesión: intacto tras todos los casos', JSON.stringify(JSON.parse(await verOtra('C'))[0].partidos.length) === '3' && JSON.parse(await verOtra('C'))[1].menores.z === true)

// Origen de las suspensiones huérfanas: borrar el partido o el jugador.
await montar(); await rb.modificarTorneo('T', () => ({ suspensiones: [{ jugadorId: 'a', partidoId: 'p1', partidos: 1, motivo: '' }, { jugadorId: 'b', partidoId: 'p3', partidos: 1, motivo: '' }] }))
await ra.modificarTorneo('T', (t) => ({ partidos: t.partidos.filter((p) => p.id !== 'p1') })); comprobar('H05', 'borrar un partido quita solo sus suspensiones: el respaldo siguiente sigue siendo válido', (await emu.ver('torneos/T')).suspensiones.map((s) => s.partidoId).join() === 'p3')
await fin()
