// H01, H02, H03, H11 (cálculo) y regresión. Funciones reales, sin base de datos. Uso: node logica.mjs <liga-local>
import { comprobar, definido, fin, sesion, torneo } from './arnes.mjs'
const s = await sesion('')
const { calcularTabla } = await s.usar('lib/tabla.ts')
const L = await s.usar('lib/liguilla.ts')
const E = await s.usar('lib/estadisticas.ts')
const orden = (t) => calcularTabla(t).map((f) => f.equipo.id).join('')
const paso = (t) => L.siguientePaso(t, calcularTabla(t), L.armarLlaves(t))
const cruces = (p) => p.cruces?.map(([a, b]) => a.equipo.id + b.equipo.id).join(' ')
let k = 0; const id = () => 'l' + ++k
const generar = (t) => ({ ...t, ...L.generarRonda(t, paso(t), id) })
/** Publica todos los partidos de la ronda; por defecto gana el local de la vuelta (mejor colocado). */
const jugar = (t, ronda, goles = (p) => (p.vuelta === 'vuelta' ? 1 : 0)) => ({ ...t, partidos: t.partidos.map((p) => p.ronda === ronda ? { ...p, estado: 'finalizado', eventos: Array.from({ length: goles(p) }, () => ({ tipo: 'gol', equipoId: p.localId })) } : p) })
const ganadores = (t, ronda) => L.armarLlaves(t).filter((l) => l.ronda === ronda).map((l) => l.ganador?.equipo.id ?? '?').join('')

// ---------- H01
const nueve = torneo(9)
const p1 = paso(nueve)
comprobar('H01', '36 empates: no genera cuartos, pide el sorteo de los 9', p1.tipo === 'sortear' && p1.grupos[0].equipos.length === 9, p1.tipo)
comprobar('H01', 'generarRonda se niega aunque se le pidan cruces', L.generarRonda(nueve, { tipo: 'generar', ronda: 'cuartos', cruces: [], pendientes: 0 }, id) === null)
const sorteado = { ...nueve, ...L.registrarSorteo(nueve, [...'IHGFEDCBA']) }
comprobar('H01', 'con sorteo I..A pasa I y queda fuera A', cruces(paso(sorteado)) === 'IB HC GD FE', cruces(paso(sorteado)))
comprobar('H01', 'un sorteo de equipos que no son los empatados se rechaza', L.registrarSorteo(nueve, ['A', 'B']) === null)
comprobar('H01', 'si cambia el grupo empatado, el sorteo anterior deja de valer', paso({ ...sorteado, partidos: sorteado.partidos.map((p, i) => i ? p : { ...p, eventos: [{ tipo: 'amarilla', equipoId: 'A', jugadorId: 'x' }] }) }).tipo === 'sortear')
comprobar('H01', 'tabla sin empates sigue igual', cruces(paso(definido(9))) === 'AH BG CF DE', cruces(paso(definido(9))))
const abajo = torneo(10, (i) => (i < 8 ? 1 : 0))
comprobar('H01', 'empate total entre 9.º y 10.º no detiene los cuartos', paso(abajo).tipo === 'generar' && calcularTabla(abajo)[8].faltaSorteo?.length === 2)
const corte = torneo(9, (i) => (i < 7 ? 1 : 0)), pc = paso(corte)
comprobar('H01', 'empate total entre 8.º y 9.º pide solo ese sorteo', pc.tipo === 'sortear' && pc.grupos.length === 1 && pc.grupos[0].desde === 8 && pc.grupos[0].equipos.map((e) => e.id).join('') === 'HI')
const siembra = torneo(9, (i, j) => (i === 0 && j === 1 ? 0 : 1)); // A y B empatan entre sí y ganan lo demás
comprobar('H01', 'empate dentro de los 8 que cambia el cruce también pide sorteo', paso(siembra).tipo === 'sortear' && paso(siembra).grupos[0].equipos.map((e) => e.id).join('') === 'AB', paso(siembra).tipo)

// ---------- H02
let t = jugar(generar(definido(8)), 'cuartos', () => 0)
const antes = ganadores(t, 'cuartos')
const corregida = (x) => ({ ...x, partidos: x.partidos.map((p) => p.fase === 'regular' ? { ...p, eventos: p.eventos.map(() => ({ tipo: 'gol', equipoId: p.visitanteId })) } : p) })
comprobar('H02', 'la corrección invierte la tabla', orden(t) === 'ABCDEFGH' && orden(corregida(t)) === 'HGFEDCBA', orden(corregida(t)))
comprobar('H02', 'cuartos 0-0: conservan pase los mejor sembrados', antes === 'ABCD' && ganadores(corregida(t), 'cuartos') === antes, ganadores(corregida(t), 'cuartos'))
comprobar('H02', 'semifinales con la siembra oficial tras la corrección', cruces(paso(corregida(t))) === 'AD BC', cruces(paso(corregida(t))))
const viejo = (x) => ({ ...x, partidos: x.partidos.map(({ lugarLocal, lugarVisitante, ...p }) => p) })
const h = viejo(corregida(t)), foto = JSON.stringify(h)
comprobar('H02', 'cuadro histórico sin siembra: mismo ganador y misma ronda siguiente', ganadores(h, 'cuartos') === antes && cruces(paso(h)) === 'AD BC', cruces(paso(h)))
comprobar('H02', 'el histórico no se reescribe', JSON.stringify(h) === foto)
const suelta = { ...h, partidos: h.partidos.filter((p) => p.fase === 'regular' || p.llave === 1) }
const ll = L.armarLlaves(suelta)[0]
comprobar('H02', 'histórico incompleto con global 0-0: sin ganador, sin desempate y pase pendiente', !!ll.global && !ll.ganador && !ll.desempate && L.paseSinConfirmar(ll) && paso(suelta).tipo === 'imposible', paso(suelta).motivo)
comprobar('H02', 'histórico incompleto: ningún lugar inventado', !/Infinity|null/.test(JSON.stringify([ll.alto.lugar ?? '-', ll.bajo.lugar ?? '-', L.textoLugar(ll.alto)])) && L.textoLugar(ll.alto) === 'lugar sin confirmar', L.textoLugar(ll.alto))
const porGoles = { ...suelta, partidos: suelta.partidos.map((p) => p.vuelta === 'ida' ? { ...p, eventos: [{ tipo: 'gol', equipoId: p.localId }] } : p) }
comprobar('H02', 'histórico incompleto ganado por goles: sí hay ganador, pero no genera la siguiente ronda', ganadores(porGoles, 'cuartos') === 'H' && !L.armarLlaves(porGoles)[0].desempate && paso(porGoles).tipo === 'imposible')
const conLugar = (f) => ({ ...suelta, partidos: suelta.partidos.map((p) => p.fase === 'liguilla' ? { ...p, ...f(p) } : p) })
const oficial = (p) => p.localId === 'A' ? { lugarLocal: 1, lugarVisitante: 8 } : { lugarLocal: 8, lugarVisitante: 1 }
comprobar('H02', 'una sola llave con posiciones oficiales guardadas: avanza A por posición', ganadores(conLugar(oficial), 'cuartos') === 'A' && L.armarLlaves(conLugar(oficial))[0].desempate === 'posicion')
for (const [que, f] of [
  ['solo la posición de un equipo', (p) => p.localId === 'A' ? { lugarLocal: 1 } : { lugarVisitante: 1 }],
  ['posiciones que se contradicen entre ida y vuelta', () => ({ lugarLocal: 1, lugarVisitante: 8 })],
  ['los dos con el mismo lugar', () => ({ lugarLocal: 3, lugarVisitante: 3 })],
  ['un lugar imposible', (p) => p.localId === 'A' ? { lugarLocal: 0, lugarVisitante: 8 } : { lugarLocal: 8, lugarVisitante: 0 }],
]) comprobar('H02', `${que}: pase pendiente`, ganadores(conLugar(f), 'cuartos') === '?' && paso(conLugar(f)).tipo === 'imposible')
const choca = { ...t, partidos: t.partidos.map((p) => p.llave === 1 && p.vuelta === 'vuelta' ? { ...p, lugarLocal: 8, lugarVisitante: 1 } : p) }
comprobar('H02', 'cuadro completo con una llave contradictoria: solo esa queda pendiente', ganadores(choca, 'cuartos') === '?BCD' && paso(choca).tipo === 'imposible', ganadores(choca, 'cuartos'))
t = jugar(generar(t), 'semifinal', () => 0)
const semis = ganadores(t, 'semifinal')
t = generar(t)
comprobar('H02', 'final con la siembra original', semis === 'AB' && ganadores(corregida(viejo(t)), 'semifinal') === semis, semis)
const final0 = jugar(t, 'final', () => 0)
comprobar('H02', 'final empatada: no se resuelve por posición', L.armarLlaves(final0).find((l) => l.ronda === 'final').ganador === undefined && paso(final0).tipo === 'esperar')
const pen = { ...final0, partidos: final0.partidos.map((p) => p.ronda === 'final' && p.vuelta === 'vuelta' ? { ...p, penales: { local: 2, visitante: 4 } } : p) }
comprobar('H02', 'final por penales', paso(pen).tipo === 'campeon' && paso(pen).campeon.equipo.id === 'B')

const semiSuelta = { ...viejo(t), partidos: viejo(t).partidos.filter((p) => p.fase === 'regular' || (p.ronda === 'semifinal' && p.llave === 1)) }
comprobar('H02', 'semifinal suelta 0-0 sin posiciones: pase pendiente', ganadores(semiSuelta, 'semifinal') === '?')
const soloFinal = { ...viejo(pen), partidos: viejo(pen).partidos.filter((p) => p.fase === 'regular' || p.ronda === 'final') }
comprobar('H02', 'final sin posiciones decidida por penales: hay campeón', paso(soloFinal).tipo === 'campeon' && paso(soloFinal).campeon.equipo.id === 'B')

// ---------- H02 (registros contradictorios ya guardados)
const base = viejo(jugar(generar(definido(8)), 'cuartos', () => 0)), de = (x, r, n, v) => x.partidos.find((p) => p.ronda === r && p.llave === n && p.vuelta === v)
const mas = (x, ...p) => ({ ...x, partidos: [...x.partidos, ...p] })
const golDe = (e) => [{ tipo: 'gol', equipoId: e }]
/** Mismo resultado sin importar el orden de los registros. */
const siempre = (x, prueba) => [x.partidos, [...x.partidos].reverse(), [...x.partidos].sort((a, b) => (a.id < b.id ? 1 : -1)), [...x.partidos].sort((a, b) => a.eventos.length - b.eventos.length)].every((partidos) => prueba({ ...x, partidos }))
const ida1 = de(base, 'cuartos', 1, 'ida'), vta1 = de(base, 'cuartos', 1, 'vuelta')
const AMBIGUAS = [
  ['ida duplicada con el mismo resultado', mas(base, { ...ida1, id: 'z' }), /más de una ida/],
  ['ida duplicada contradictoria', mas(base, { ...ida1, id: 'a0', eventos: golDe(ida1.localId) }), /más de una ida/],
  ['vuelta duplicada con el mismo resultado', mas(base, { ...vta1, id: 'z' }), /más de una vuelta/],
  ['vuelta duplicada contradictoria', mas(base, { ...vta1, id: 'a0', eventos: golDe(vta1.localId) }), /más de una vuelta/],
  ['ida duplicada con un rival de otra llave', mas(base, { ...ida1, id: 'z', localId: 'G', eventos: golDe('G') }), /más de una ida/],
  ['ida y vuelta de rivales distintos', { ...base, partidos: base.partidos.map((p) => p === ida1 ? { ...p, localId: 'G' } : p) }, /mismos equipos/],
]
for (const [que, x, motivo] of AMBIGUAS) {
  const foto = JSON.stringify(x)
  comprobar('H02', `${que}: pendiente en cualquier orden, sin ganador ni siguiente ronda; las otras tres conservan el suyo`, siempre(x, (y) => {
    const [l] = L.armarLlaves(y)
    return ganadores(y, 'cuartos') === '?BCD' && motivo.test(l.revision) && !l.global && !l.desempate && !l.ida && l.registros.partidos.length === x.partidos.filter((p) => p.ronda === 'cuartos' && p.llave === 1).length && paso(y).tipo === 'imposible' && motivo.test(paso(y).motivo) && L.generarRonda(y, paso(base), id) === null
  }) && JSON.stringify(x) === foto, ganadores(x, 'cuartos'))
}
comprobar('H02', 'el mismo cuadro sin el registro repetido sigue generando la semifinal', cruces(paso(base)) === 'AD BC')
const completo = { ...pen, estado: 'terminado' }, cta = de(completo, 'cuartos', 1, 'ida')
const heredada = mas(completo, { ...cta, id: 'z', eventos: golDe('H') })
comprobar('H02', 'cuartos ambiguos con el torneo ya jugado: ni finalista ni campeón derivado; la otra semifinal conserva el suyo', siempre(heredada, (y) => ganadores(y, 'semifinal') === '?B' && ganadores(y, 'final') === '?' && paso(y).tipo === 'imposible'), ganadores(heredada, 'semifinal') + ganadores(heredada, 'final'))
for (const v of ['ida', 'vuelta']) {
  const f = mas(completo, { ...de(completo, 'final', 1, v), id: 'z', penales: undefined, eventos: golDe('A') })
  comprobar('H02', `final con la ${v} duplicada: sin campeón y sin pedir penales con datos dudosos`, siempre(f, (y) => ganadores(y, 'final') === '?' && paso(y).tipo === 'imposible' && L.globalFinal(y, de(y, 'final', 1, 'vuelta'), { local: 0, visitante: 0 }) === null) && ganadores(f, 'semifinal') === 'AB')
}
const otraFinal = mas(completo, ...completo.partidos.filter((p) => p.ronda === 'final').map((p) => ({ ...p, id: p.id + 'x', llave: 2, localId: p.localId === 'A' ? 'C' : 'D', visitanteId: p.visitanteId === 'A' ? 'C' : 'D' })))
comprobar('H02', 'dos finales: no se elige campeón', paso(otraFinal).tipo === 'imposible')
const enDos = { ...base, partidos: base.partidos.map((p) => p.ronda === 'cuartos' && p.llave === 2 ? { ...p, localId: p.localId === 'G' ? 'H' : p.localId, visitanteId: p.visitanteId === 'G' ? 'H' : p.visitanteId } : p) }
comprobar('H02', 'un equipo en dos llaves de la misma ronda: ambas pendientes', ganadores(enDos, 'cuartos').startsWith('??') && paso(enDos).tipo === 'imposible', ganadores(enDos, 'cuartos'))
comprobar('H02', 'el mismo cruce en rondas diferentes no es un duplicado', L.llavesContradictorias(completo.partidos).size === 0 && paso(completo).tipo === 'campeon')
const curso = generar(definido(8)), media = { ...curso, partidos: curso.partidos.map((p) => p.vuelta === 'ida' ? { ...p, estado: 'finalizado' } : p) }
comprobar('H02', 'cuadro en curso con vueltas pendientes: se espera, no se marca para revisión', paso(curso).faltan === 4 && paso(media).faltan === 4 && !L.armarLlaves(media).some((l) => l.revision))

// ---------- H05 (lectura de datos dañados)
const roto = (sorteo) => ({ ...nueve, equipos: nueve.equipos.map((e) => ({ ...e, sorteo })) })
for (const [que, x] of [['sin participantes', { lugar: 1 }], ['sin lugar', { entre: [...'ABCDEFGHI'] }], ['nulo', null]])
  comprobar('H05', `un sorteo ${que} ya guardado no tumba la tabla: se pide el sorteo`, paso(roto(x)).tipo === 'sortear')

// ---------- H09 (reparto)
const P = await s.usar('lib/privados.ts'), R = await s.usar('lib/repositorio.ts')
const an = (id, estado) => ({ id, estado, jornada: 1, tipo: 'regular', negocio: id, inicio: '2026-11-01', fin: '2026-11-02', orden: 1 })
const lleno = { ...definido(3), plazoCapturaHoras: 24, jugadores: [['v', true], ['f', false], ['x']].map(([id, menor]) => ({ id, equipoId: 'A', nombre: id, numero: 1, posicion: 'medio', ...(menor !== undefined && { menor }), interno: 'no publicar' })), anuncios: [an('p', 'publicado'), an('b', 'borrador'), an('r', 'retirado')] }
const { publico, privado } = P.separar(lleno)
comprobar('H09', 'separar: el público no lleva marcas, borradores, retirados ni campos internos', !/menor|interno|borrador|retirado/.test(JSON.stringify(publico)) && publico.anuncios.length === 1)
const vuelto = R.aTorneo('T', { ...publico, creadoEn: undefined }, privado)
comprobar('H09', 'unir: vuelven verdadero, falso y sin dato', JSON.stringify(vuelto.jugadores.map((j) => j.menor ?? 'sin dato')) === '[true,false,"sin dato"]' && vuelto.anuncios.length === 3)

// ---------- H11 (cálculo)
const o = definido(8), orden1 = paso(o), uno = { ...o, ...L.generarRonda(o, orden1, id) }
comprobar('H11', 'repetir la misma orden de cuartos se rechaza', uno.partidos.filter((p) => p.ronda === 'cuartos').length === 8 && L.generarRonda(uno, orden1, id) === null)
comprobar('H11', 'orden con cruces obsoletos se rechaza', L.generarRonda(corregida(o), orden1, id) === null)

// ---------- H03
const sus = (x = {}) => ({ ...definido(3), jugadores: [{ id: 'x', equipoId: 'A', nombre: 'X' }], suspensiones: [{ jugadorId: 'x', partidoId: 'o', partidos: 1, motivo: '' }],
  partidos: [['ant', 'B', '2026-09-01T10:00', 'finalizado'], ['o', 'C', '', 'finalizado'], ['prog', 'B', '2026-11-01T10:00', 'programado'], ['post', 'C', '2026-10-20T10:00', 'programado']]
    .map(([id, r, fecha, estado]) => ({ id, fase: 'regular', jornada: 1, localId: 'A', visitanteId: r, fecha, estado, eventos: [], cancha: '', ...x[id] })) })
const ver = (y, id = 'prog') => { const p = y.partidos.find((q) => q.id === id); return [E.suspendidos(y).length, E.faltanDe(y, y.suspensiones[0]), E.suspendidosEn(y, p).has('x')].join() }
comprobar('H03', 'origen sin fecha: lista, disciplina y aviso pendientes', ver(sus()) === '1,1,true', ver(sus()))
comprobar('H03', 'el partido de origen no se avisa a sí mismo', !E.suspendidosEn(sus(), sus().partidos[1]).has('x'))
const conFecha = { o: { fecha: '2026-10-10T10:00' } }
comprobar('H03', 'al poner fecha, el partido anterior no descuenta', ver(sus(conFecha)) === '1,1,true', ver(sus(conFecha)))
const cumplida = sus({ ...conFecha, post: { estado: 'finalizado' } })
comprobar('H03', 'publicar el posterior la cumple en los tres lugares', ver(cumplida) === '0,0,false', ver(cumplida))
comprobar('H03', 'al editar ese posterior sí se avisa: ahí la cumplía', E.suspendidosEn(cumplida, cumplida.partidos[3]).has('x'))
const sinFecha = sus({ ...conFecha, post: { estado: 'finalizado', fecha: '' } })
comprobar('H03', 'un posterior publicado sin fecha no descuenta', ver(sinFecha) === '1,1,true', ver(sinFecha))

// ---------- Regresión con los datos de ejemplo del proyecto
const { torneosDeEjemplo } = await s.usar('data/ejemplo.ts')
const copa = torneosDeEjemplo.find((x) => x.estado === 'terminado'), llaves = L.armarLlaves(copa)
comprobar('REG', 'la copa de ejemplo (sin siembra guardada) conserva 7 llaves, ganadores y campeón', llaves.length === 7 && llaves.every((l) => l.ganador && Number.isFinite(l.alto.lugar)) && paso(copa).tipo === 'campeon')
await fin()
