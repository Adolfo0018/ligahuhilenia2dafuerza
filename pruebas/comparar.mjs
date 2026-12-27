// Delegado y sitio público, antes y después (ADM-47), y el estado inicial de Pendientes (ADM-09).
// Uso: node comparar.mjs <liga-local> <carpeta>. Ejecutar con la base y con la entrega el mismo día y comparar las carpetas.
import { writeFileSync } from 'node:fs'
import { anotar, cuentas, emu, fin } from './arnes.mjs'
import { abrir, captura, dia, FOTOS, foto, gol, hay, hoja, LARGOS, medir, min, nav, par, terminar, tocar, torneo, URL_APP, vivo } from './navegador.mjs'
const a = (d, h) => min(d * dia).slice(0, 11) + h
await emu.limpiar(); await cuentas()
await torneo([par('p1', 1, a(-9, '10:00'), { estado: 'finalizado', eventos: [gol('a1'), { tipo: 'roja', equipoId: 'B', jugadorId: 'b1' }] }), par('p2', 2, a(-3, '10:00')), par('p3', 3, a(-2, '10:00')), par('p4', 4, a(5, '10:00'), { localId: 'C', visitanteId: 'A' })], { sanciones: [{ equipoId: 'B', descripcion: 'Falta de acta', fecha: '2026-12-01' }], anuncios: [{ id: 'n1', jornada: 1, tipo: 'oficial', negocio: 'Comercio Ficticio', mensaje: 'Hola', enlace: 'https://example.com', inicio: '2026-01-01', fin: '2030-01-01', orden: 0, estado: 'publicado' }] })
await vivo('p2', 'medio', [{ jugadorId: 'a1', asistenciaId: 'a2' }], [{}]); await captura('p3', 'A', [gol('a1')])
const textos = {}
for (const tema of ['light', 'dark']) for (const w of [375, 1280]) {
  const x = { colorScheme: tema }, p = await abrir('', w, 812, x)
  for (const ver of ['partidos', 'clasificacion', 'estadisticas']) { await p.goto(`${URL_APP}/?torneo=T&ver=${ver}${ver === 'partidos' ? '&jornada=1' : ''}`); await p.getByText(/Bodka|Luis Can/).first().waitFor(); await foto(p, `publico-${ver}-${w}-${tema}`, { fullPage: true }); textos[`publico-${ver}-${w}`] = await p.locator('body').innerText() }
  await p.cerrar()
  const d = await abrir('dA', w, 812, x); await hay(d, 'En revisión'); await foto(d, `delegado-inicio-${w}-${tema}`, { fullPage: true }); textos[`delegado-inicio-${w}`] = await d.locator('body').innerText()
  await tocar(d, 'Abrir marcador en vivo'); await foto(d, `delegado-vivo-${w}-${tema}`, { fullPage: true }); await tocar(d, 'Editar gol 1'); await foto(d, `delegado-hoja-${w}-${tema}`); await d.keyboard.press('Escape'); await hoja(d).waitFor({ state: 'detached' })
  await tocar(d, 'Plantel', true); await foto(d, `delegado-plantel-${w}-${tema}`, { fullPage: true }); textos[`delegado-plantel-${w}`] = await d.locator('body').innerText(); await d.cerrar()
}
writeFileSync(`${FOTOS}/textos.json`, JSON.stringify(textos, null, 1))
if (process.argv[4] === 'inicial') {
  await emu.limpiar(); await cuentas(); await torneo([par('p1', 4, a(-3, '10:00'))], { equipo: LARGOS }); await captura('p1', 'A', [gol('a1'), gol('a2')])
  const p = await abrir('admin', 375); await tocar(p, /^Pendientes/); await hay(p, /plazo/i)
  anotar('ADM-09', 'base: medidas de Pendientes a 375 px', await medir(p, 375)); await p.setViewportSize({ width: 375, height: 812 }); await foto(p, 'inicial-pendientes-375', { fullPage: true }); await p.cerrar()
}
await terminar(); await fin()
