// OT-004: jornada vigente, situación de cada partido, reloj en vivo, señal perdida, direcciones y registros incompletos.
// Funciones reales, sin base de datos ni navegador. Uso: SIN_EMULADOR=1 node situacion.mjs <liga-local>
import { comprobar, fin, sesion } from './arnes.mjs'
const s = await sesion('')
const S = await s.usar('lib/situacion.ts'), R = await s.usar('lib/ruta.tsx'), E = await s.usar('lib/estadisticas.ts')
const M = 60000, H = 60 * M
/** Una hora de Mérida (UTC-6, sin horario de verano). */
const el = (x) => Date.parse(x + ':00-06:00')
const ahora = el('2026-11-15T12:00')
const p = (id, jornada, fecha, x = {}) => ({ id, fase: 'regular', jornada, fecha, cancha: '', localId: 'A', visitanteId: 'B', estado: 'programado', eventos: [], ...x })
const r = (id, ronda, fecha, x = {}) => ({ ...p(id, undefined, fecha, x), fase: 'liguilla', ronda, vuelta: 'ida', llave: 1 })
const fin_ = { estado: 'finalizado' }
const t = (partidos, x = {}) => ({ id: 'T', nombre: 'Prueba', tipo: 'liga', estado: 'regular', equipos: ['A', 'B', 'C'].map((id) => ({ id, nombre: id, corto: id })), jugadores: [{ id: 'a1', equipoId: 'A', nombre: 'Uno' }], partidos, sanciones: [], ...x })
const v = (partidoId, estado, x = {}) => ({ id: 'T_' + partidoId, torneoId: 'T', partidoId, localId: 'A', visitanteId: 'B', estado, golesLocal: [], golesVisitante: [], ...x })
const toca = (partidos, vivos = [], x, cuando = ahora) => S.espacioVigente(t(partidos, x), vivos, cuando)
const igual = (caso, texto, a, b) => comprobar(caso, texto, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a))

// ---------- O-01, F-07: qué jornada se abre
igual('O-01', 'como en producción: cinco jornadas jugadas y la 5 sin resultado abre la 5, no la 6 sin fecha', toca([p('1', 4, '2026-11-01T10:00', fin_), p('2', 5, '2026-11-08T10:00'), p('3', 6, '')]), 'j5')
igual('O-01', 'el próximo partido por fecha manda sobre la jornada pasada incompleta', toca([p('1', 5, '2026-11-08T10:00'), p('2', 6, '2026-11-22T10:00')]), 'j6')
igual('O-01', 'el próximo es por fecha, no por número de jornada', toca([p('1', 7, '2026-11-21T10:00'), p('2', 6, '2026-11-28T10:00')]), 'j7')
igual('O-01', 'un partido en vivo de una jornada anterior va primero', toca([p('1', 3, '2026-11-15T10:00'), p('2', 6, '2026-11-15T14:00')], [v('1', 'primer', { inicioEn: ahora - 10 * M })]), 'j3')
igual('O-01', 'un marcador abandonado no cuenta como en vivo', toca([p('1', 3, '2026-11-01T10:00'), p('2', 6, '2026-11-22T10:00')], [v('1', 'primer', { inicioEn: ahora - 26 * H })]), 'j6')
igual('O-01', 'un aplazado no retiene la jornada', toca([p('1', 2, '2026-11-20T10:00', { estado: 'aplazado' }), p('2', 6, '2026-11-22T10:00')]), 'j6')
igual('O-01', 'el día del partido sigue siendo su jornada aunque ya pasó la hora', toca([p('1', 5, '2026-11-15T10:00'), p('2', 6, '2026-11-22T10:00')]), 'j5')
igual('O-01', 'sin fechas ni resultados abre la primera', toca([p('1', 1, ''), p('2', 2, '')]), 'j1')
igual('O-01', 'sin partidos no hay jornada', toca([]), undefined)
igual('O-01', 'torneo terminado: lo último disputado', toca([p('1', 9, '2026-10-01T10:00', fin_), r('2', 'final', '2026-11-01T10:00', fin_)], [], { estado: 'terminado' }), 'final')
igual('O-01', 'liguilla sin fechas: la ronda que falta', toca([p('1', 9, '2026-10-01T10:00', fin_), r('2', 'cuartos', '', fin_), r('3', 'semifinal', '')], [], { estado: 'liguilla' }), 'semifinal')
igual('F-07', 'el día cambia a medianoche de Mérida, no de UTC', [S.horaLiga(Date.parse('2026-11-16T05:59:00Z')), S.horaLiga(Date.parse('2026-11-16T06:00:00Z'))], ['2026-11-15T23:59', '2026-11-16T00:00'])

// ---------- F-07: cómo se presenta cada partido
const sit = (x, vivo, cuando = ahora) => S.situacionDe(x, vivo, cuando)
igual('F-07', 'hora vencida sin resultado ni vivo', sit(p('1', 5, '2026-11-15T10:00')), 'pendiente')
igual('F-07', 'más tarde hoy', sit(p('1', 5, '2026-11-15T16:00')), 'proximo')
igual('F-07', 'sin hora: hoy todavía no está vencido, mañana sí', [sit(p('1', 5, '2026-11-15T00:00')), sit(p('1', 5, '2026-11-14T00:00'))], ['proximo', 'pendiente'])
igual('F-07', 'aplazado, en revisión y sin fecha conservan su estado aunque la hora haya pasado', [sit(p('1', 5, '2026-11-01T10:00', { estado: 'aplazado' })), sit(p('1', 5, '2026-11-01T10:00', { estado: 'revision' })), sit(p('1', 5, ''))], ['aplazado', 'revision', 'sinfecha'])
igual('F-07', 'publicado gana a un marcador que quedó abierto', sit(p('1', 5, '2026-11-15T10:00', fin_), v('1', 'primer', { inicioEn: ahora })), 'publicado')
igual('F-07', 'el final del delegado queda por confirmar', sit(p('1', 5, '2026-11-15T10:00'), v('1', 'final')), 'porconfirmar')
const original = p('1', 5, '2026-11-15T10:00'), copia = JSON.stringify(original); sit(original); igual('F-07', 'no cambia el partido', JSON.stringify(original), copia)

// ---------- F-05: reloj
const min1 = (m) => S.minutoDe(v('1', 'primer', { inicioEn: ahora - m * M }), ahora), min2 = (m) => S.minutoDe(v('1', 'segundo', { inicioEn: ahora - 200 * M, reanudadoEn: ahora - m * M }), ahora)
igual('F-05', 'primer tiempo', [0, 22, 44, 45, 54, 55, 90].map(min1), ['1′', '23′', '45′', '45+1′', '45+10′', '45+′', '45+′'])
igual('F-05', 'segundo tiempo desde la reanudación', [0, 22, 44, 47, 70].map(min2), ['46′', '68′', '90′', '90+3′', '90+′'])
igual('F-05', 'medio tiempo, sin hora de inicio y reloj del teléfono atrasado', [S.minutoDe(v('1', 'medio'), ahora), S.minutoDe(v('1', 'primer'), ahora), min1(-3)], ['Medio tiempo', '1.er tiempo', '1′'])

// ---------- F-06: señal perdida
const perdida = (estado, m, x) => S.sinSenal(v('1', estado, estado === 'segundo' ? { inicioEn: 0, reanudadoEn: ahora - m * M, ...x } : { inicioEn: ahora - m * M, ...x }), ahora)
igual('F-05', 'un 0-0 largo no se marca: 0, 60 y 119 minutos', [0, 60, 119].map((m) => perdida('primer', m)), [false, false, false])
igual('F-05', 'segundo tiempo con tiempo extra y penales (hasta 2 h) sigue en vivo', perdida('segundo', 119), false)
igual('F-05', 'pasado el límite se marca, sin decir que terminó', [perdida('primer', 121), perdida('segundo', 121), perdida('medio', 136), sit(original, v('1', 'primer', { inicioEn: ahora - 5 * H }))], [true, true, true, 'sinsenal'])
igual('F-05', 'sin hora de inicio o ya terminado no se marca', [S.sinSenal(v('1', 'primer'), ahora), perdida('final', 999)], [false, false])

// ---------- Inicio
const lista = [p('1', 4, '2026-11-01T10:00', fin_), p('2', 5, '2026-11-08T10:00', fin_), p('3', 5, '2026-11-08T12:00', fin_), p('4', 6, '2026-11-22T10:00'), p('5', 6, '2026-11-22T12:00'), p('6', 7, '2026-11-29T10:00')]
igual('INI', 'dos próximos por fecha y dos finales, el más reciente primero', [S.proximosPartidos(t(lista), [], ahora, 2).map((x) => x.id), S.ultimosResultados(t(lista), [], ahora, 2).map((x) => x.id)], [['4', '5'], ['3', '2']])
igual('INI', 'terminado: sin próximos', S.proximosPartidos(t(lista, { estado: 'terminado' }), [], ahora, 2), [])
igual('INI', 'próximos sin fecha: solo los de la siguiente jornada', S.proximosPartidos(t([p('1', 6, ''), p('2', 7, '')]), [], ahora, 2).map((x) => x.id), ['1'])

// ---------- Direcciones
const url = (q) => { const { desconocida, ...x } = JSON.parse(JSON.stringify(R.leerRuta(q))); return desconocida ? { ...x, desconocida } : x }
igual('RUTA', 'sin nada abre Inicio', url(''), { ver: 'inicio' })
igual('RUTA', 'los enlaces anteriores siguen valiendo', [url('?torneo=T&ver=partidos&jornada=5'), url('?torneo=T&jornada=5'), url('?torneo=T&ver=clasificacion')], [{ torneo: 'T', ver: 'partidos', espacio: 'j5' }, { torneo: 'T', ver: 'partidos', espacio: 'j5' }, { torneo: 'T', ver: 'clasificacion' }])
igual('RUTA', 'lo que no existe se avisa', ['?ver=otra', '?ver=partidos&jornada=x', '?ver=partidos&ronda=octavos', '?ver=estadisticas&fase=x'].map((q) => !!url(q).desconocida), [true, true, true, true])
globalThis.window = { location: { pathname: '/' } }
const rutas = [{ torneo: 'T', ver: 'partidos', partido: 'p 1&x' }, { torneo: 'T', ver: 'clasificacion', espacio: 'semifinal', apartado: 'liguilla' }, { torneo: 'T', ver: 'estadisticas', apartado: 'tarjetas', fase: 'todo', porEquipo: true }]
igual('RUTA', 'ida y vuelta', rutas.map((x) => url(R.direccion(x).slice(1))), rutas.map((x) => JSON.parse(JSON.stringify(x))))

// ---------- F-02, F-09, V-02: registros incompletos
const g = (x) => ({ tipo: 'gol', equipoId: 'A', ...x })
const conGoles = t([p('1', 1, '', { ...fin_, eventos: [g({ jugadorId: 'a1' }), g({}), g({ jugadorId: 'ya-no-esta' }), g({ autogol: true })] }), p('2', 1, '', { estado: 'administrativo', administrativo: { responsableId: 'B', motivo: '' } }), p('3', 1, '', { eventos: [g({})] })])
igual('F-02', 'cuenta aparte los goles sin autor; ni autogoles ni administrativos ni sin publicar', E.resumenRegistros(conGoles, 'regular'), { partidos: 2, goles: 4, sinAutor: 2, asistencias: 0, tarjetas: 0 })
igual('F-02', 'los goles sin autor no se le dan a nadie', E.goleadores(conGoles, 'regular').map((f) => [f.jugador.id, f.valor]), [['a1', 1]])
igual('F-09', 'fase inicial según el torneo', [E.faseInicial(t([])), E.faseInicial(t([r('1', 'cuartos', '')], { estado: 'liguilla' })), E.faseInicial(t([r('1', 'final', '', fin_)], { estado: 'terminado' })), E.faseInicial(t([], { estado: 'terminado' }))], ['regular', 'todo', 'todo', 'regular'])
await fin()
