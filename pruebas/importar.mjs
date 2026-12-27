// H04: importación del calendario con la función real del panel, reglas reales y dos sesiones. Uso: node importar.mjs <liga-local>
import { comprobar, cuentas, definido, emu, fin, intento, sesion } from './arnes.mjs'
const [a, b, dA, dB] = await Promise.all(['admin', 'admin2', 'dA', 'dB'].map((u) => sesion(u)))
const [ra, rb] = await Promise.all([a, b].map((s) => s.usar('lib/repositorio.ts')))
const C = await a.usar('admin/calendario.ts'), { aCaptura } = await a.usar('lib/delegados.ts'), { aEnVivo } = await a.usar('lib/envivo.ts'), vivoA = await dA.usar('lib/envivo.ts')
const corte = (op) => { globalThis.fallo = op ? { [a.n]: (x) => { if (x === op) throw Error('interrupción simulada') } } : {} }
const leer = (s, r) => s.fs.getDocFromServer(s.fs.doc(s.db, r))
const captura = (s, e, p = 'p1') => s.usar('lib/delegados.ts').then((m) => m.guardarCaptura({ torneoId: 'T', partidoId: p, equipoId: e, eventos: [{ tipo: 'gol', equipoId: e }], enviadoPor: s.uid }))
// p1 A-B y p2 A-C sin publicar; p3 B-C publicado 1-0, como partido de control.
const base = () => { const t = definido(3); t.partidos.forEach((p, i) => { p.jornada = i + 1; if (i < 2) Object.assign(p, { estado: 'programado', eventos: [] }) }); return t }
const preparar = async ({ capturas = ['A', 'B'], vivo = true } = {}) => {
  corte(); await emu.limpiar(); await cuentas(); await emu.poner('torneos/T', base())
  if (vivo) await vivoA.iniciarPartido('T', base().partidos[0])
  if (capturas.includes('A')) await captura(dA, 'A'); if (capturas.includes('B')) await captura(dB, 'B')
}
/** Lo que la pantalla tiene a la vista: torneo, capturas y vivos vigentes, y el plan calculado con ellos. */
const ver = async (s, r, texto) => {
  const torneo = r.aTorneo('T', (await leer(s, 'torneos/T')).data())
  const [caps, vivos] = await Promise.all(['capturas', 'envivo'].map((c) => s.fs.getDocsFromServer(s.fs.query(s.fs.collection(s.db, c), s.fs.where('torneoId', '==', 'T')))))
  return { torneo, plan: C.planear(torneo, C.leerCalendario(texto, torneo)), capturas: caps.docs.map((d) => aCaptura(d.id, d.data())), vivos: vivos.docs.map((d) => aEnVivo(d.id, d.data())) }
}
const importar = (r, visto, texto) => intento(() => r.importarCalendario('T', visto, (t) => C.planear(t, C.leerCalendario(texto, t))))
const cuenta = (v, tipo) => v.plan.cambios.filter((c) => c.tipo === tipo).length
const marcador = (p) => p.estado === 'programado' ? '-' : ['localId', 'visitanteId'].map((l) => p.eventos.filter((e) => e.tipo === 'gol' && e.equipoId === p[l]).length).join('')
// Siempre se relee desde la otra sesión: marcador de los tres partidos, capturas de p1 (cerradas o no) y si hay vivo.
const estado = async () => {
  const caps = (await Promise.all(['A', 'B'].map((e) => leer(b, `capturas/T_p1_${e}`)))).filter((d) => d.exists()).map((d) => (d.data().cerrada ? 'cerrada' : 'abierta'))
  return [(await leer(b, 'torneos/T')).data().partidos.map(marcador).join(' '), caps.join('+') || 'sin capturas', (await leer(b, 'envivo/T_p1')).exists() ? 'vivo' : 'sin vivo'].join(' | ')
}
const fila = '1\tEquipo A\tEquipo B\t\t\t\t2\t1'

for (const [que, op, antes, despues] of [
  ['dos capturas y vivo', {}, '- - 10 | abierta+abierta | vivo', '21 - 10 | cerrada+cerrada | sin vivo'],
  ['dos capturas sin vivo', { vivo: false }, '- - 10 | abierta+abierta | sin vivo', '21 - 10 | cerrada+cerrada | sin vivo'],
  ['una captura y vivo', { capturas: ['A'] }, '- - 10 | abierta | vivo', '21 - 10 | cerrada | sin vivo'],
  ['sin capturas, con vivo', { capturas: [] }, '- - 10 | sin capturas | vivo', '21 - 10 | sin capturas | sin vivo'],
  ['sin capturas ni vivo', { capturas: [], vivo: false }, '- - 10 | sin capturas | sin vivo', '21 - 10 | sin capturas | sin vivo'],
]) {
  await preparar(op); const e0 = await estado(), v = await ver(a, ra, fila), r = await importar(ra, v, fila)
  comprobar('H04', `importar 2-1 con ${que}`, e0 === antes && r === 'ok' && (await estado()) === despues && cuenta(v, 'actualiza') === 1, await estado())
}
await preparar(); const inicial = await estado()
let v = await ver(a, ra, fila)
for (const op of ['tx.set', 'tx.update', 'tx.delete', 'confirmar']) { corte(op); const r = await importar(ra, v, fila); corte(); comprobar('H04', `importación cortada en ${op}: todo intacto`, r !== 'ok' && (await estado()) === inicial) }
comprobar('H04', 'reintento tras el corte: publica completo', (await importar(ra, v, fila)) === 'ok' && (await estado()) === '21 - 10 | cerrada+cerrada | sin vivo')
v = await ver(a, ra, fila); comprobar('H04', 'pegar otra vez lo mismo: 0 por guardar', cuenta(v, 'igual') === 1 && cuenta(v, 'actualiza') === 0)
comprobar('H04', 'captura tardía tras importar: rechazada con motivo', /ya se publicó/.test(await intento(() => captura(dA, 'A'))))
const pub = (await leer(a, 'torneos/T')).data().partidos[0]
const visto = { partido: pub, capturas: (await ver(a, ra, fila)).capturas }
comprobar('H04', 'retirar el resultado importado: programado y capturas reabiertas', (await intento(() => ra.quitarResultado('T', visto))) === 'ok' && (await estado()) === '- - 10 | abierta+abierta | sin vivo', await estado())
comprobar('H04', 'el delegado vuelve a poder capturar', (await intento(() => captura(dA, 'A'))) === 'ok')

await preparar({ capturas: [], vivo: false }); await importar(ra, await ver(a, ra, fila), fila)
comprobar('H04', 'primera captura después de importar: rechazada', /ya se publicó/.test(await intento(() => captura(dA, 'A'))) && (await estado()) === '21 - 10 | sin capturas | sin vivo')
comprobar('H04', 'captura de otro partido sin publicar: aceptada', (await intento(() => captura(dA, 'A', 'p2'))) === 'ok')

await preparar({ capturas: ['A'] }); v = await ver(a, ra, fila); await captura(dB, 'B'); let r = await importar(ra, v, fila)
comprobar('H04', 'llega una captura mientras se revisa: se rechaza con motivo y sin cambios', /enviaron algo nuevo/.test(r) && (await estado()) === '- - 10 | abierta+abierta | vivo', r)
await preparar(); v = await ver(a, ra, fila); await vivoA.cambiarGoles(v.vivos[0], 'A', { tipo: 'sumar', gol: {} }); r = await importar(ra, v, fila)
comprobar('H04', 'cae un gol en vivo mientras se revisa: se rechaza sin cambios', /enviaron algo nuevo/.test(r) && (await estado()) === inicial, r)
await preparar(); v = await ver(a, ra, fila); await rb.modificarTorneo('T', (t) => ({ partidos: t.partidos.map((p) => p.id === 'p1' ? { ...p, fecha: '2026-10-09T10:00' } : p) })); r = await importar(ra, v, fila)
comprobar('H04', 'otra sesión cambia el partido: se rechaza sin pisarlo', /otra sesión/.test(r) && (await estado()) === inicial && (await leer(b, 'torneos/T')).data().partidos[0].fecha === '2026-10-09T10:00', r)
await preparar(); const [va, vb] = [await ver(a, ra, fila), await ver(b, rb, fila.replace('2\t1', '0\t3'))]
const dos = await Promise.all([importar(ra, va, fila), importar(rb, vb, fila.replace('2\t1', '0\t3'))])
comprobar('H04', 'dos sesiones importan distinto a la vez: gana una y la otra recibe aviso', dos.filter((x) => x === 'ok').length === 1 && dos.some((x) => /otra sesión/.test(x)) && /^(21|03) - 10 \| cerrada\+cerrada \| sin vivo$/.test(await estado()), await estado())

// Lote mixto: publica p1, pone fecha a p2, rechaza un marcador distinto del ya publicado y un equipo inexistente.
const lote = [fila, '2\tEquipo A\tEquipo C\t15/11/2026\t12:00\tCampo\t\t', '3\tEquipo B\tEquipo C\t\t\t\t5\t5', '3\tEquipo Z\tEquipo C\t\t\t\t\t'].join('\n')
await preparar(); v = await ver(a, ra, lote); r = await importar(ra, v, lote)
const t2 = (await leer(b, 'torneos/T')).data().partidos[1]
comprobar('H04', 'lote mixto: 2 se guardan, 2 se rechazan con motivo y el de control sigue 1-0', r === 'ok' && cuenta(v, 'actualiza') === 2 && cuenta(v, 'error') === 2 && v.plan.cambios.filter((c) => c.tipo === 'error').every((c) => c.detalle) && t2.fecha === '2026-11-15T12:00' && (await estado()) === '21 - 10 | cerrada+cerrada | sin vivo', v.plan.cambios.map((c) => `${c.tipo}: ${c.detalle}`))
await preparar(); const soloFecha = '1\tEquipo A\tEquipo B\t15/11/2026\t12:00\t\t\t'; r = await importar(ra, await ver(a, ra, soloFecha), soloFecha)
comprobar('H04', 'importar solo la fecha no toca capturas ni vivo', r === 'ok' && (await estado()) === inicial)
await emu.limpiar(); await cuentas(); await emu.poner('torneos/T', { ...definido(3), partidos: [] }); v = await ver(a, ra, fila); r = await importar(ra, v, fila)
comprobar('H04', 'importar un partido nuevo con resultado', r === 'ok' && cuenta(v, 'nuevo') === 1 && marcador((await leer(b, 'torneos/T')).data().partidos[0]) === '21')
await preparar(); const rd = await dA.usar('lib/repositorio.ts'); v = await ver(a, ra, fila)
comprobar('H04', 'un delegado no puede importar', (await importar(rd, v, fila)) !== 'ok' && (await estado()) === inicial)
await fin()
