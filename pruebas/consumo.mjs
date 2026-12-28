// OT-004: lecturas de Firestore del sitio público en el mismo recorrido. Sirve igual con la base y con la entrega.
// Uso: SIN_ESTRICTO=1 node consumo.mjs <liga-local> <carpeta>   (sin StrictMode, que en desarrollo abre cada escucha dos veces)
import { writeFileSync } from 'node:fs'
import { emu, fin } from './arnes.mjs'
import { abrir, dia, espera, FOTOS, gol, min, par, terminar, torneo, vivo } from './navegador.mjs'
const a = (d) => min(d * dia).slice(0, 11) + '10:00', hecho = { estado: 'finalizado', eventos: [gol('a1')] }, filas = []
await emu.limpiar(); await emu.poner('configuracion/sitio', { ocultos: [] })
await torneo([par('p1', 1, a(-7), hecho), par('p2', 2, min(-30)), par('p3', 2, min(-20), { localId: 'C', visitanteId: 'D' }), par('p4', 3, a(7))])
for (const id of ['V1', 'V2']) await torneo([par(id, 1, a(-300), hecho)], { nombre: 'Anterior ' + id, estado: 'terminado' }, id)
await vivo('p2', 'primer', [{}]); await vivo('p3', 'primer', [], [], { localId: 'C', visitanteId: 'D' })
const ver = (p) => p.evaluate(() => ({ escuchas: __consumo.escuchas, abiertas: __consumo.abiertas, documentos: __consumo.documentos, conteos: __consumo.conteos }))
const anota = async (p, paso, antes) => { await espera(700); const x = await ver(p); filas.push({ paso, ...Object.fromEntries(Object.keys(x).map((k) => [k, k === 'abiertas' ? x[k] : x[k] - (antes?.[k] ?? 0)])) }); return x }
const tocar = (p, n) => p.getByRole('button', { name: n }).or(p.getByRole('link', { name: n })).filter({ visible: true }).first().click()
let p = await abrir('', 375); await p.getByText('Bodka').first().waitFor(); let x = await anota(p, 'Abrir el sitio')
await tocar(p, /^(Tabla|Clasificación)$/); await tocar(p, 'Estadísticas'); await tocar(p, 'Partidos'); await p.locator('.partido').first().click(); await p.locator('.partido').first().click().catch(() => {}); x = await anota(p, 'Recorrer secciones y abrir un partido', x)
await vivo('p2', 'primer', [{}, {}]); x = await anota(p, 'Cae un gol', x)
await p.ctx.setOffline(true); await espera(1500); await p.ctx.setOffline(false); await espera(3000); x = await anota(p, 'Corte de red de 1.5 s y recuperación, sin cambios', x)
await p.goto(p.url().split('?')[0]); await p.getByText('Bodka').first().waitFor(); x = await anota(p, 'Recargar'); if (!(await p.getByRole('button', { name: 'Torneos anteriores' }).count())) await tocar(p, 'Torneos'); await tocar(p, /orneos anteriores/); await anota(p, 'Pedir torneos anteriores (2 guardados)', x); await p.cerrar()
p = await abrir('', 375, 812, {}, '/?torneo=no-existe'); await espera(1200); await anota(p, 'Enlace a un torneo que no existe'); await p.cerrar()
writeFileSync(`${FOTOS}/consumo.json`, JSON.stringify(filas, null, 1)); console.table(filas); await terminar(); await fin()
