// OT-004: los hallazgos de gravedad alta y los de confianza en vivo, con los mismos datos en la base y en la entrega.
// Uso: node prioritarios.mjs <liga-local> <carpeta>. Correrla con las dos copias y comparar las carpetas.
import { writeFileSync } from 'node:fs'
import { emu, fin, RAIZ, reglas } from './arnes.mjs'
import { abrir, dia, espera, foto, FOTOS, gol, min, par, terminar, torneo, vivo } from './navegador.mjs'
const a = (d) => min(d * dia).slice(0, 11) + '10:00', hecho = { estado: 'finalizado' }, visto = {}
const HOMUN = { A: { nombre: 'FORMATIVO POTROS HOMUN', corto: 'FPH' }, B: { nombre: 'Deportivo Independiente San Miguel Norte', corto: 'DIN' } }
const texto = (p) => p.locator('main').innerText().then((t) => t.replace(/\s+/g, ' ').slice(0, 220))
const mira = async (p, n) => { await espera(700); visto[n] = await texto(p); await foto(p, n) }
await emu.limpiar()
// F-01 y F-05: marcador con nombres largos y periodos que nadie cerró.
await torneo([par('p1', 5, min(-30)), par('p2', 5, min(-60), { localId: 'C', visitanteId: 'D' })], { equipo: HOMUN }); await vivo('p1', 'primer', Array.from({ length: 12 }, () => ({})), Array.from({ length: 10 }, () => ({})), { inicioEn: new Date(Date.now() - 23 * 6e4) }); await vivo('p2', 'segundo', [{}], [], { localId: 'C', visitanteId: 'D', inicioEn: new Date(Date.now() - 27 * 36e5), reanudadoEn: new Date(Date.now() - 26 * 36e5) })
for (const w of [320, 375]) { const p = await abrir('', w, 812, {}, '/?ver=partidos'); await p.locator('.partido').first().waitFor(); await mira(p, `F-01-F-05-vivo-${w}`); if (w === 375) { await p.ctx.setOffline(true); await espera(1500); await mira(p, 'F-06-sin-conexion-375') } await p.cerrar() }
// O-01, F-07 y F-02: cinco jornadas, la última sin resultado, y goles sin autor.
await emu.limpiar(); await torneo([...[1, 2, 3, 4].map((j) => par('p' + j, j, a(j * 7 - 36), { ...hecho, eventos: [gol(), gol()] })), par('p5', 5, a(-1)), par('p6', 6, '')])
let p = await abrir('', 375, 812, {}, '/?ver=partidos'); await p.locator('.partido').first().waitFor(); await mira(p, 'O-01-F-07-jornada-375'); await p.cerrar()
p = await abrir('', 375, 812, {}, '/?torneo=T&ver=estadisticas'); await mira(p, 'F-02-goleadores-375'); await p.cerrar()
// F-03: la configuración oculta secciones, pero no se puede leer.
await emu.poner('configuracion/sitio', { ocultos: ['clasificacion', 'acceso'] }); await reglas(RAIZ + '/firestore.rules', (x) => x.replace(/(match \/configuracion\/\{id\} \{\s*allow read: if )true/, '$1false')); p = await abrir('', 375); await mira(p, 'F-03-configuracion-375'); visto['F-03-menu'] = (await p.locator('.nav a, .nav button').allInnerTexts()).join(', ') || 'sin menú'; await p.cerrar(); await reglas(RAIZ + '/firestore.rules')
writeFileSync(`${FOTOS}/textos.json`, JSON.stringify(visto, null, 1)); console.log(visto); await terminar(); await fin()
