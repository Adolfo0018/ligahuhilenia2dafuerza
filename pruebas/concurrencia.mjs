// OT-003-R01: R1 (deshacer un gol), R2 (publicidad y cobros) y R3 (Sitio) con los botones y formularios reales en varias sesiones.
// R02-01 a R02-03 (OT-003-R02) son los mismos botones con un ID de gol repetido.
// Cada caso comprueba el documento final del emulador y lo guarda en <capturas>/<caso>.json.
// Uso: node concurrencia.mjs <liga-local> [carpeta de capturas] [casos separados por coma]
import { writeFileSync } from 'node:fs'
import { anotar, comprobar, cuentas, emu, fin, RAIZ, reglas, sesion } from './arnes.mjs'
import { abrir, boton, cerrada, dia, errores, espera, externos, foto, FOTOS, hasta, hay, hoja, medir, min, nav, par, terminar, tocar, torneo, vivo } from './navegador.mjs'

const SOLO = process.argv[4]?.split(',')
const main = (p) => p.locator('main').innerText()
const principal = (p) => hoja(p).locator('.hoja-principal').filter({ visible: true })
/** Después de un error, la app ignora 0.7 s de toques repetidos. */
const pulsar = async (p) => { if (await hoja(p).locator('.mensaje-error').filter({ visible: true }).count()) await espera(720); await principal(p).click() }
const enviar = async (p) => { await pulsar(p); await cerrada(p) }
const opcion = (p, n, exact = true) => hoja(p).getByRole('button', { name: n, exact }).click()
const sec = async (p, n) => { await tocar(p, 'Secciones'); await opcion(p, n, false); await cerrada(p) }
const menu = async (p, de, op) => { await tocar(p, 'Más opciones de ' + de); await opcion(p, op) }
const campo = (p, n) => hoja(p).getByLabel(n)
const dice = (p, t, ms = 4000) => hoja(p).getByText(t).filter({ visible: true }).first().waitFor({ timeout: ms }).then(() => true, () => false)
/** Deja a la vista el final del formulario, donde salen los avisos. */
const abajo = async (p) => { if (await hoja(p).count()) await principal(p).scrollIntoViewIfNeeded().catch(() => {}) }

let evidencia
const guardar = (cuando, dato) => { evidencia[cuando] = dato; return dato }

/** Detiene la escritura final de una sesión hasta `soltar()`: la otra confirma en medio, siempre en el mismo orden. */
async function retener(p) {
  let soltar, avisar, n = 0
  const libre = new Promise((r) => { soltar = r }), llego = new Promise((r) => { avisar = r })
  await p.route(/documents:commit/, async (r) => { if (r.request().method() === 'POST' && n++ === 0) { avisar(); await libre } await r.continue().catch(() => {}) })
  return { llego: Promise.race([llego, espera(6000).then(() => { throw Error('No llegó la escritura retenida') })]), soltar, envios: () => n }
}
/** La escritura llega al servidor, pero la respuesta se pierde. */
async function perder(p, veces = 1) {
  let n = 0
  const alto = async (r) => { if (r.request().method() !== 'POST' || n >= veces) return r.continue(); n++; await r.fetch(); return r.abort() }
  await p.route(/documents:commit/, alto)
  return { veces: () => n, quitar: () => p.unroute(/documents:commit/, alto) }
}

// ---------- R1
const V = () => emu.ver('envivo/T_p1')
const goles = async () => { const v = await V(); return v && { local: v.golesLocal, visitante: v.golesVisitante } }
const autores = async (lado = 'local') => (await goles())[lado].map((g) => g.jugadorId ?? '-').join()
const SIN_CAMBIO = /no se quitó ninguno/i
async function enVivo(locales = [], visitantes = [], x) {
  await torneo([par('p1', 1, min(-5))]); await vivo('p1', 'primer', locales, visitantes)
  const p = await abrir('admin', 375, 812, x); await sec(p, /^Partidos/); await tocar(p, 'Ver en vivo'); await boton(p, '+ Gol de Bodka').waitFor(); return p
}
const sumar = async (p, equipo = 'Bodka', n = 1) => { await tocar(p, '+ Gol de ' + equipo); await boton(p, 'Deshacer').waitFor(); await hasta(async () => (await goles())[equipo === 'Bodka' ? 'local' : 'visitante'].length === n); await espera(720) }
const delegado = async () => { const d = await abrir('dA'); await tocar(d, 'Abrir marcador en vivo'); await d.locator('.dlg-anotadores').waitFor(); return d }
const quitarPropio = async (d, n) => { await tocar(d, new RegExp(`(Editar|Completar) gol ${n}$`)); await opcion(d, 'Quitar gol'); await opcion(d, 'Sí, quitar gol'); await cerrada(d) }
const marcador = (p, texto) => hasta(async () => (await main(p)).includes(texto))
const deshacer = async (p) => { await tocar(p, 'Deshacer'); return hay(p, /Gol deshecho|No se quitó ninguno|cambió en otro dispositivo/) }

/** Cambia los goles del local directo en el emulador. */
const repetir = async (golesLocal) => { const v = await V(); await emu.poner('envivo/T_p1', { ...v, inicioEn: new Date(v.inicioEn), actualizadoEn: new Date(), golesLocal }) }
/** Fuerza que esas pantallas generen siempre el mismo ID. */
const mismoId = (...ps) => Promise.all(ps.map((p) => p.evaluate(() => { crypto.randomUUID = () => '01234567-0000-4000-8000-000000000000' })))

// ---------- R2
const anuncio = (x = {}) => ({ id: 'r1', jornada: 1, tipo: 'regular', negocio: 'Tacos El Güero', mensaje: 'Abierto diario', inicio: '2026-01-01', fin: '2027-12-31', orden: 1, estado: 'publicado', ...x })
const leerAnuncio = async () => { const t = await emu.ver('torneos/T'), r = await emu.ver('privados/T'); return { publico: t.anuncios?.find((a) => a.id === 'r1') ?? null, reservado: r.anuncios?.find((a) => a.id === 'r1') ?? null, cobro: (await emu.ver('cobros/T'))?.porAnuncio?.r1 ?? null, torneoSinImporte: !JSON.stringify(t).includes('importe') } }
async function publicidad(cuantas = 2, x = {}, tema) {
  await torneo([par('p1', 1, min(dia))], { anuncios: [anuncio(x)] }); await emu.poner('cobros/T', { porAnuncio: { r1: { importe: 400, pagado: false } } })
  const ps = await Promise.all(['admin', 'admin2'].slice(0, cuantas).map((u) => abrir(u, 375, 812, tema))); for (const p of ps) { await sec(p, /^Publicidad/); await hay(p, 'Tacos El Güero') } return ps
}
const editar = async (p) => { await tocar(p, 'Editar Tacos El Güero'); await campo(p, 'Mensaje breve').waitFor() }
const totales = async (p) => (await p.locator('.adm-totales').innerText()).replace(/\s+/g, ' ')
const pagar = async (q) => { await menu(q, 'Tacos El Güero', 'Marcar como pagado'); await enviar(q) }
const ponerImporte = async (q, n) => { await editar(q); await campo(q, 'Importe').fill(n); await enviar(q) }

// ---------- R3
const sw = (p, n) => p.getByRole('switch', { name: n, exact: true })
const apagada = async (p, n) => await sw(p, n).getAttribute('aria-checked') === 'false'
const ocultos = async () => (await emu.ver('configuracion/sitio'))?.ocultos ?? null
const orden = (l) => l && [...l].sort().join()
async function sitio(...inicial) {
  await torneo([par('p1', 1, min(dia))]); await torneo([], { nombre: 'Copa Verano', tipo: 'copa', estado: 'terminado' }, 'U'); if (inicial.length) await emu.poner('configuracion/sitio', { ocultos: inicial, actualizadoEn: new Date() })
  const ps = await Promise.all([abrir('admin'), abrir('admin2')]); for (const p of ps) await sec(p, /^Sitio/); return ps
}
const alSitio = async (p, id) => { await p.reload(); await hay(p, /Pendientes/); if (id) { await tocar(p, 'Cuenta'); await campo(p, 'Torneo').selectOption(id); await cerrada(p) } await sec(p, /^Sitio/) }
const desplegar = (p, n) => p.locator('.adm-parte', { hasText: n }).click()
/** `p` queda a medio guardar mientras `q` guarda completo, y luego termina. */
async function intercalar(p, q) {
  const r = await retener(p); await tocar(p, 'Guardar cambios'); await pulsar(p); await r.llego
  await tocar(q, 'Guardar cambios'); const b = enviar(q).then(() => true, () => false)
  await Promise.race([b, espera(1500)]); r.soltar(); return { q: await b, p: await cerrada(p).then(() => true, () => false) }
}

const CASOS = {
  async 'R1-01'() {
    const p = await enVivo(), d = await delegado(); await sumar(p); guardar('trasSumarAdmin', await goles()); await quitarPropio(d, 1); await tocar(d, '7 · Luis Can'); await hasta(async () => await autores() === 'a1'); await marcador(p, 'Luis Can'); guardar('antesDeDeshacer', await goles()); await espera(300); await foto(p, 'R1-01-antes-de-deshacer')
    const r = await deshacer(p); guardar('final', await goles()); comprobar('R1-01', 'Deshacer conserva el gol nuevo del delegado', await autores() === 'a1', await goles()); comprobar('R1-01', 'y avisa sin decir que se deshizo', r && SIN_CAMBIO.test(await main(p)) && !/Gol deshecho/.test(await main(p))); comprobar('R1-01', 'después ya no ofrece deshacer', await boton(p, 'Deshacer').count() === 0); await foto(p, 'R1-01-despues'); await p.reload(); await hay(p, /Pendientes/); comprobar('R1-01', 'al recargar el marcador sigue 1–0', (await goles()).local.length === 1 && await hay(d, 'Luis Can')); await p.cerrar(); await d.cerrar()
  },
  async 'R1-02'() {
    const p = await enVivo(), d = await delegado(); await sumar(p); await quitarPropio(d, 1); await tocar(d, /sin identificar/i); await hasta(async () => (await goles()).local.length === 1); await marcador(p, '1 – 0'); await espera(300); guardar('antesDeDeshacer', await goles())
    await deshacer(p); guardar('final', await goles()); comprobar('R1-02', 'se conserva el gol sin autor que lo reemplazó, aunque la lista se vea igual', (await goles()).local.length === 1, await goles()); comprobar('R1-02', 'avisa sin éxito falso', SIN_CAMBIO.test(await main(p)) && !/Gol deshecho/.test(await main(p))); await foto(p, 'R1-02-despues'); await p.cerrar(); await d.cerrar()
  },
  async 'R1-03'() {
    const p = await enVivo([{ jugadorId: 'a3' }]), d = await delegado(); await sumar(p, 'Bodka', 2); await tocar(d, '7 · Luis Can'); await marcador(p, '3 – 0'); guardar('antesDeDeshacer', await goles()); await espera(300); await deshacer(p); guardar('final', await goles()); comprobar('R1-03', 'Deshacer quita solo el propio: siguen el anterior y el posterior', await autores() === 'a3,a1', await goles()); comprobar('R1-03', 'y lo confirma', await hay(p, 'Gol deshecho'))
    // El otro delegado quita uno anterior: el propio cambia de lugar y aun así se reconoce.
    await espera(720); await sumar(p, 'Bodka', 3); await quitarPropio(d, 1); await marcador(p, '2 – 0'); await espera(300); await deshacer(p); guardar('finalTrasCorrerse', await goles()); comprobar('R1-03', 'si cambió de lugar, quita el propio y no el vecino', await autores() === 'a1', await goles()); await p.cerrar(); await d.cerrar()
  },
  async 'R1-04a'() {
    const p = await enVivo(), d = await delegado(); await sumar(p); await tocar(d, 'Completar gol 1'); await hoja(d).getByLabel('Anotador').selectOption('a2'); await enviar(d); await marcador(p, 'Joel Pech'); await espera(300); await deshacer(p); guardar('final', await goles()); comprobar('R1-04', 'gol propio completado por el delegado: no lo borra', await autores() === 'a2', await goles()); comprobar('R1-04', 'y avisa', SIN_CAMBIO.test(await main(p))); await foto(p, 'R1-04-editado'); await p.cerrar(); await d.cerrar()
  },
  async 'R1-04b'() {
    const p = await enVivo([{}]), d = await delegado(); await sumar(p, 'Bodka', 2); await quitarPropio(d, 2); await marcador(p, '1 – 0'); await espera(300); if (await boton(p, 'Deshacer').count()) await deshacer(p); guardar('final', await goles()); comprobar('R1-04', 'gol propio ya eliminado: el otro gol sin autor se conserva', (await goles()).local.length === 1, await goles()); await p.cerrar(); await d.cerrar()
  },
  async 'R1-04c'() {
    const p = await enVivo(), q = await abrir('admin2'); await sumar(p); await sec(q, /^Partidos/); await tocar(q, 'Ver en vivo'); await tocar(q, 'Quitar en vivo'); await enviar(q); await hasta(async () => await V() === null); await tocar(q, 'Iniciar partido'); await enviar(q); await boton(q, '+ Gol de Bodka').waitFor(); await espera(300); await tocar(q, '+ Gol de Bodka'); await hasta(async () => (await goles())?.local.length === 1); await marcador(p, '1 – 0'); await espera(400); guardar('antesDeDeshacer', await goles())
    if (await boton(p, 'Deshacer').count()) await deshacer(p); guardar('final', await goles()); comprobar('R1-04', 'marcador reiniciado: el gol del marcador nuevo se conserva', (await goles()).local.length === 1, await goles()); comprobar('R1-04', 'y avisa sin éxito falso', SIN_CAMBIO.test(await main(p)) && !/Gol deshecho/.test(await main(p))); await foto(p, 'R1-04-reiniciado'); await p.cerrar(); await q.cerrar()
  },
  async 'R1-04d'() {
    // La sustitución ocurre entre el toque y la confirmación: la pantalla todavía muestra el gol original.
    const p = await enVivo(); await sumar(p); const r = await retener(p); await tocar(p, 'Deshacer'); await r.llego
    const v = await V(), x = { ...v, inicioEn: new Date(), actualizadoEn: new Date(), golesLocal: [{ jugadorId: 'a1' }] }; const otra = emu.poner('envivo/T_p1', x).then(() => true, () => false); await Promise.race([otra, espera(1500)]); r.soltar(); await otra; await hay(p, /Gol deshecho|No se quitó ninguno|cambió en otro dispositivo/, 9000); guardar('final', await goles()); comprobar('R1-04', 'sustituido mientras se confirmaba: se valida otra vez y se conserva', await autores() === 'a1', { goles: await goles(), envios: r.envios() }); await p.cerrar()
  },
  async 'R1-05'() {
    const p = await enVivo([{ jugadorId: 'a1' }, {}], [{ jugadorId: 'b1' }]); await sumar(p, 'Bodka', 3); const n = p.escrituras.length; await boton(p, 'Deshacer').dblclick().catch(() => {}); await hay(p, 'Gol deshecho'); await espera(900); comprobar('R1-05', 'doble toque: descuenta uno', await autores() === 'a1,-' && p.escrituras.length - n === 1, { goles: await goles(), envios: p.escrituras.length - n })
    await sumar(p, 'Bodka', 3); const i = await perder(p); await tocar(p, 'Deshacer'); comprobar('R1-05', 'respuesta incierta: lo dice y no da por hecho', await hay(p, /no sabemos si se guardó/)); await foto(p, 'R1-05-incierta'); await hasta(async () => (await goles()).local.length === 2); await marcador(p, '2 – 1'); await espera(720); if (await boton(p, 'Deshacer').count()) await deshacer(p); guardar('final', await goles()); comprobar('R1-05', 'reintentar no descuenta otra vez ni toca al rival', await autores() === 'a1,-' && await autores('visitante') === 'b1' && i.veces() === 1, await goles()); await i.quitar()
    await espera(720); await sumar(p, 'Sirenas', 2); const j = await perder(p); await tocar(p, '+ Gol de Bodka'); await hay(p, /no sabemos si se guardó/); comprobar('R1-05', 'tras sumar sin respuesta no ofrece deshacer un gol anterior', await boton(p, 'Deshacer').count() === 0, await goles()); await j.quitar(); await p.cerrar()
  },
  async 'R2-01'() {
    const [p, q] = await publicidad(); await editar(p); await campo(p, 'Mensaje breve').fill('Horario actualizado'); await pagar(q); guardar('trasElPagoDeB', await leerAnuncio()); comprobar('R2-01', 'B confirma el pago', (await leerAnuncio()).cobro.pagado === true); await espera(400); await abajo(p); await foto(p, 'R2-01-formulario'); await enviar(p); const x = guardar('final', await leerAnuncio())
    comprobar('R2-01', 'mensaje actualizado y pago de 400 conservado', x.publico?.mensaje === 'Horario actualizado' && x.cobro.importe === 400 && x.cobro.pagado === true, x.cobro); comprobar('R2-01', 'el importe no queda en el documento público', x.torneoSinImporte); for (const s of [p, q]) { await s.reload(); await hay(s, /Pendientes/); await sec(s, /^Publicidad/); await hay(s, /\$400\.00 ·/); comprobar('R2-01', 'totales correctos al recargar', /Pagado · MXN \$400\.00 Pendiente · MXN \$0\.00/.test(await totales(s)), await totales(s)) } await foto(p, 'R2-01-despues'); await p.cerrar(); await q.cerrar()
  },
  async 'R2-02'() {
    const [p, q] = await publicidad(); await editar(p); await campo(p, 'Mensaje breve').fill('Solo texto'); await ponerImporte(q, '650.50'); await enviar(p); let x = guardar('textoContraImporte', await leerAnuncio()); comprobar('R2-02', 'A edita texto y B importe: queda el último importe confirmado', x.publico.mensaje === 'Solo texto' && x.cobro.importe === 650.5 && x.cobro.pagado === false, x)
    // Al revés: B cambia el pago mientras A cambia el importe por otro lado y el texto del anuncio cambia.
    await menu(q, 'Tacos El Güero', 'Marcar como pagado'); await dice(q, /\$650\.50/); const r = await retener(q); await pulsar(q); await r.llego; const otra = ponerImporte(p, '700').then(() => true, () => false); await Promise.race([otra, espera(2500)]); r.soltar(); await cerrada(q); await otra; x = guardar('pagoContraImporte', await leerAnuncio()); comprobar('R2-02', 'cambiar el pago conserva el importe y el contenido vigentes', x.cobro.importe === 700 && x.cobro.pagado === true && x.publico.mensaje === 'Solo texto', { ...x, envios: r.envios() }); await p.cerrar(); await q.cerrar()
  },
  async 'R2-03'() {
    const [p, q] = await publicidad(); await editar(p); await campo(p, 'Mensaje breve').fill('Mensaje de A'); await campo(p, 'Importe').fill('500'); await pagar(q); await pulsar(p); const choque = await dice(p, 'Otra sesión cambió lo mismo', 3000), x = guardar('trasElConflicto', await leerAnuncio()); comprobar('R2-03', 'importe de A contra pago de B: conflicto y no se escribe nada', choque && x.cobro.importe === 400 && x.cobro.pagado === true && x.publico.mensaje === 'Abierto diario', x)
    comprobar('R2-03', 'conserva lo escrito y muestra las dos versiones', choque && await campo(p, 'Importe').inputValue() === '500' && await campo(p, 'Mensaje breve').inputValue() === 'Mensaje de A' && await dice(p, '$400.00 · Pagado') && await dice(p, '$500.00 · Pendiente')); await hoja(p).locator('.adm-choque').scrollIntoViewIfNeeded(); await foto(p, 'R2-03-conflicto'); await opcion(p, 'Usar lo guardado'); comprobar('R2-03', 'usar lo guardado: trae 400 pagado y deja el texto', await campo(p, 'Importe').inputValue() === '400' && await campo(p, 'Estado de pago').inputValue() === 'pagado' && await campo(p, 'Mensaje breve').inputValue() === 'Mensaje de A'); await enviar(p); let y = guardar('usarLoGuardado', await leerAnuncio()); comprobar('R2-03', 'y guarda solo el texto', y.cobro.importe === 400 && y.cobro.pagado === true && y.publico.mensaje === 'Mensaje de A', y)
    await editar(p); await campo(p, 'Importe').fill('500'); await ponerImporte(q, '450'); await pulsar(p); comprobar('R2-03', 'dos importes distintos: conflicto', await dice(p, '$450.00 · Pagado') && (await leerAnuncio()).cobro.importe === 450); await opcion(p, 'Conservar lo mío'); await enviar(p); y = guardar('conservarLoMio', await leerAnuncio()); comprobar('R2-03', 'conservar lo mío: guarda lo revisado', y.cobro.importe === 500 && y.cobro.pagado === true, y.cobro)
    await editar(p); await campo(p, 'Mensaje breve').fill('Texto A'); await editar(q); await campo(q, 'Mensaje breve').fill('Texto B'); await campo(q, 'Negocio').fill('Tacos El Güero II'); await enviar(q); await pulsar(p); comprobar('R2-03', 'el mismo texto en dos sesiones también avisa', await dice(p, 'Texto B') && (await leerAnuncio()).publico.mensaje === 'Texto B'); await opcion(p, 'Conservar lo mío'); await enviar(p); y = guardar('texto', await leerAnuncio()); comprobar('R2-03', 'y lo que B cambió en otro campo se conserva', y.publico.mensaje === 'Texto A' && y.publico.negocio === 'Tacos El Güero II', y.publico); await p.cerrar(); await q.cerrar()
  },
  async 'R2-04a'() {
    const [p, q] = await publicidad(); await editar(p); await campo(p, 'Mensaje breve').fill('No debe publicarse'); await menu(q, 'Tacos El Güero', 'Retirar'); await enviar(q); await espera(500); comprobar('R2-04', 'retirado en otra sesión: lo escrito sigue en pantalla', await campo(p, 'Mensaje breve').inputValue({ timeout: 1500 }).catch(() => 'se cerró') === 'No debe publicarse'); await abajo(p); await foto(p, 'R2-04-retirado'); if (await hoja(p).count()) await enviar(p).catch(() => {}); const x = guardar('retirado', await leerAnuncio()); comprobar('R2-04', 'guardar no lo republica', !x.publico && x.reservado?.estado === 'retirado' && x.reservado.mensaje === 'No debe publicarse', x); await p.cerrar(); await q.cerrar()
  },
  async 'R2-04b'() {
    const [p, q] = await publicidad(); await editar(p); await campo(p, 'Mensaje breve').fill('No debe volver'); await menu(q, 'Tacos El Güero', 'Borrar anuncio'); await enviar(q); await espera(500); comprobar('R2-04', 'borrado en otra sesión: lo dice, conserva lo escrito y no deja guardar', await dice(p, /se borró en otra sesión/, 1500) && await principal(p).isDisabled() && await campo(p, 'Mensaje breve').inputValue() === 'No debe volver'); await abajo(p); await foto(p, 'R2-04-borrado'); const x = guardar('borrado', await leerAnuncio()); comprobar('R2-04', 'no se recrea ni el anuncio ni el cobro', !x.publico && !x.reservado && !x.cobro, x); await p.cerrar(); await q.cerrar()
  },
  async 'R2-04c'() {
    // Se borra o se retira entre el toque y la confirmación.
    for (const [que, op] of [['borrado', 'Borrar anuncio'], ['retirado', 'Retirar']]) {
      const [p, q] = await publicidad(); await editar(p); await campo(p, 'Mensaje breve').fill('Tarde'); const r = await retener(p); await pulsar(p); await r.llego; await menu(q, 'Tacos El Güero', op); const otra = enviar(q).then(() => true, () => false); await Promise.race([otra, espera(2500)]); r.soltar(); await otra; await espera(1500); const x = guardar(que + 'AlConfirmar', await leerAnuncio()); comprobar('R2-04', `${que} mientras A confirmaba: no se ${que === 'borrado' ? 'recrea' : 'republica'}`, !x.publico && (que === 'borrado' ? !x.reservado && !x.cobro : x.reservado.estado === 'retirado' && x.cobro.importe === 400), { ...x, envios: r.envios() }); await p.cerrar(); await q.cerrar()
    }
  },
  async 'R2-05'() {
    const cerrar = () => reglas(RAIZ + '/firestore.rules', (x) => x.replace(/match \/cobros\/\{[^}]+\} \{/, (m) => m + '\n      allow read: if false; }\n    match /cobrosCerrados/{x} {')); const [p] = await publicidad(1); await editar(p); await campo(p, 'Mensaje breve').fill('Sin leer el cobro'); await cerrar(); await pulsar(p); const aviso = await dice(p, /no aceptó el cambio|No se pudieron leer los cobros/); let x = guardar('sinLectura', await leerAnuncio()); comprobar('R2-05', 'si el cobro no se puede leer al guardar: avisa y no lo pone en cero', aviso && x.cobro.importe === 400 && x.publico.mensaje === 'Abierto diario', x); comprobar('R2-05', 'y conserva lo escrito', await campo(p, 'Mensaje breve').inputValue({ timeout: 1500 }).catch(() => '') === 'Sin leer el cobro'); await foto(p, 'R2-05-sin-lectura')
    const q = await abrir('admin2'); await sec(q, /^Publicidad/); comprobar('R2-05', 'al abrir sin lectura: guion en los totales y sin formulario', await hay(q, /No se pudieron leer los cobros/) && /Pagado · MXN —/.test(await totales(q)) && !/\$0/.test(await main(q))); await tocar(q, 'Editar Tacos El Güero'); comprobar('R2-05', 'editar explica por qué no se puede', await dice(q, /Para no perder importes/) && !await campo(q, 'Negocio').count()); await q.cerrar(); await reglas(RAIZ + '/firestore.rules'); await enviar(p).catch(() => {}); x = guardar('final', await leerAnuncio()); comprobar('R2-05', 'al recuperar la lectura, reintentar guarda y conserva el importe', x.publico.mensaje === 'Sin leer el cobro' && x.cobro.importe === 400, x)
    for (const u of ['', 'dA']) { const s = await sesion(u || undefined); for (const ruta of ['cobros', 'privados']) { const r = await s.fs.getDocFromServer(s.fs.doc(s.db, ruta, 'T')).then(() => 'leído', (e) => e.code); comprobar('R2-05', `${u || 'visitante'} no puede leer ${ruta}`, r === 'permission-denied', r) } } const s = await abrir('', 375, 812, {}, '/?ver=partidos'); await hay(s, 'Tacos El Güero'); comprobar('R2-05', 'el sitio público no muestra importes ni pagos', !/400|Pagado|Pendiente de pago/.test(await s.locator('body').innerText())); await s.cerrar(); await p.cerrar()
  },
  async 'R3-01'() {
    for (const [n, primero] of [['acceso-confirma-al-final', 0], ['estadisticas-confirma-al-final', 1]]) {
      const ps = await sitio(); await emu.borrar('configuracion/sitio'); await sw(ps[0], 'Acceso para administradores').click(); await sw(ps[1], 'Estadísticas').click(); const r = await intercalar(ps[primero], ps[1 - primero]); const x = guardar(n, await ocultos()); comprobar('R3-01', `${n}: ambas quedan guardadas`, orden(x) === 'acceso,estadisticas', { ocultos: x, ...r })
      for (const [i, id] of ['T', 'U'].entries()) { await alSitio(ps[i], id); comprobar('R3-01', `${n}: tras recargar, ambas siguen ocultas en el torneo ${i + 1}`, await apagada(ps[i], 'Acceso para administradores') && await apagada(ps[i], 'Estadísticas')) } await foto(ps[1], 'R3-01-' + n, { fullPage: true }); const s = await abrir('', 375, 812, {}, '/'); await hay(s, /Bodka/); await espera(300); const t = await s.locator('body').innerText(); comprobar('R3-01', `${n}: el sitio público oculta las dos y conserva lo demás`, !/estadísticas|acceso para administradores/i.test(t) && /\bTabla\b/.test(t) && /\bPartidos\b/.test(t), t.slice(0, 200).replace(/\s+/g, ' ')); await s.cerrar(); await ps[0].cerrar(); await ps[1].cerrar(); await emu.limpiar(); await cuentas()
    }
  },
  async 'R3-01b'() {
    const ps = await sitio(); await sw(ps[0], 'Acceso para administradores').click(); await sw(ps[1], 'Estadísticas').click(); for (const p of ps) await tocar(p, 'Guardar cambios'); const r = await Promise.all(ps.map((p) => enviar(p).then(() => true, () => false))); const x = guardar('final', await ocultos()); comprobar('R3-01', 'a la vez, sin retener a ninguna: ambas sobreviven', orden(x) === 'acceso,estadisticas', { ocultos: x, r }); await ps[0].cerrar(); await ps[1].cerrar()
  },
  async 'R3-02'() {
    const [p, q] = await sitio('desconocida.futura'); await sw(p, 'Clasificación').click(); await sw(q, 'Clasificación').click(); const r = await intercalar(p, q); let x = guardar('final', await ocultos()); comprobar('R3-02', 'dos sesiones ocultan lo mismo: oculta una sola vez', x.filter((y) => y === 'clasificacion').length === 1, { ocultos: x, ...r }); comprobar('R3-02', 'y no borra una opción que esta versión no conoce', x.includes('desconocida.futura'), x); await alSitio(p); comprobar('R3-02', 'no se invierte al recargar', await apagada(p, 'Clasificación'))
    // Un toque de ida y vuelta no es un cambio: lo que otra sesión guarde después no se revierte.
    await alSitio(q); await sw(p, 'Partidos').click(); await sw(p, 'Partidos').click(); await sw(q, 'Partidos').click(); await tocar(q, 'Guardar cambios'); await enviar(q); await hasta(async () => apagada(p, 'Partidos'), 2500); comprobar('R3-02', 'tocar dos veces una opción no revierte la de otra sesión', await apagada(p, 'Partidos') && /Sin cambios pendientes/.test(await main(p))); await p.cerrar(); await q.cerrar()
  },
  async 'R3-03'() {
    const [p, q] = await sitio(); await sw(p, 'Estadísticas').click(); await desplegar(q, 'Estadísticas'); await sw(q, 'Goleadores').click(); const r = await intercalar(p, q); let x = guardar('padreEHijo', await ocultos()); comprobar('R3-03', 'padre en una sesión e hijo en otra: se guardan los dos', orden(x) === 'estadisticas,estadisticas.goleadores', { ocultos: x, ...r }); await alSitio(p); await sw(p, 'Estadísticas').click(); await tocar(p, 'Guardar cambios'); await enviar(p); x = guardar('padreReactivado', await ocultos()); comprobar('R3-03', 'al reactivar el padre se conserva la preferencia del hijo', orden(x) === 'estadisticas.goleadores', x)
    await p.reload(); await hay(p, /Pendientes/); await sec(p, /^Sitio/); await desplegar(p, 'Estadísticas'); comprobar('R3-03', 'y así se ve al recargar', !await apagada(p, 'Estadísticas') && await apagada(p, 'Goleadores') && !await apagada(p, 'Asistencias')); await foto(p, 'R3-03-despues', { fullPage: true }); await p.cerrar(); await q.cerrar()
  },
  async 'R3-04'() {
    const [p, q] = await sitio(); await q.cerrar(); const n = p.escrituras.length; await sw(p, 'Estadísticas').click(); await tocar(p, 'Vista previa'); await hoja(p).waitFor(); await p.keyboard.press('Escape'); await cerrada(p); await tocar(p, 'Deshacer'); await espera(300); comprobar('R3-04', 'vista previa y Deshacer no escriben', p.escrituras.length === n && await ocultos() === null && !await apagada(p, 'Estadísticas')); await sw(p, 'Estadísticas').click(); await tocar(p, 'Guardar cambios'); await p.ctx.setOffline(true); await pulsar(p); comprobar('R3-04', 'sin conexión: lo dice, no guarda y conserva el borrador', await dice(p, /Sin conexión: no se guardó nada/) && await ocultos() === null && !/Sitio actualizado/.test(await p.locator('body').innerText())); await foto(p, 'R3-04-sin-conexion'); await p.ctx.setOffline(false); await enviar(p); comprobar('R3-04', 'reintentar guarda', orden(guardar('trasReintentar', await ocultos())) === 'estadisticas', await ocultos())
    await sw(p, 'Acceso para administradores').click(); await tocar(p, 'Guardar cambios'); const i = await perder(p); await pulsar(p); comprobar('R3-04', 'respuesta incierta: no anuncia éxito', await dice(p, /no sabemos si se guardó/)); await espera(800); if (await principal(p).isEnabled()) await enviar(p); else await p.keyboard.press('Escape'); comprobar('R3-04', 'y repetir no duplica ni invierte', orden(guardar('final', await ocultos())) === 'acceso,estadisticas' && i.veces() === 1, await ocultos()); await p.cerrar()
  },
  async 'R3-05'() {
    // Cada sesión deja algo a la vista, pero juntas vacían el sitio: nadie confirmó eso.
    const [p, q] = await sitio('partidos'); await sw(p, 'Clasificación').click(); await sw(q, 'Estadísticas').click(); const r = await retener(p); await tocar(p, 'Guardar cambios'); await pulsar(p); await r.llego; await tocar(q, 'Guardar cambios'); const b = enviar(q).then(() => true, () => false); await Promise.race([b, espera(1500)]); r.soltar(); await b; await espera(1200); const vacio = [p, q].find((s) => s === p) && (await hoja(p).count() ? p : await hoja(q).count() ? q : null); const x = guardar('trasElConflicto', await ocultos()); comprobar('R3-04', 'si juntas vacían el sitio: no se guarda la segunda y se pide revisar', !!vacio && x.length === 2 && await dice(vacio, /el sitio quedaría vacío/), x); if (vacio) { await foto(vacio, 'R3-05-sitio-vacio'); comprobar('R3-04', 'el borrador sigue y ahora muestra el aviso de sitio vacío', await dice(vacio, /no hay información publicada/)); await enviar(vacio); comprobar('R3-04', 'confirmar otra vez sí guarda', orden(guardar('final', await ocultos())) === 'clasificacion,estadisticas,partidos', await ocultos()) } await p.cerrar(); await q.cerrar()
  },
  async 'R02-01'() {
    // El ID ya repetido llega de fuera: la pantalla suma un gol normal y luego aparece otro con la misma referencia.
    const p = await enVivo(); await sumar(p); const [g] = (await goles()).local; await repetir([g, g]); await marcador(p, '2 – 0'); await espera(300); await foto(p, 'R02-01-antes-de-deshacer'); const antes = guardar('antesDeDeshacer', await emu.crudo('envivo/T_p1')), n = p.escrituras.length
    const r = await deshacer(p); await espera(900); const x = guardar('final', await emu.crudo('envivo/T_p1')), v = await goles(); comprobar('R02-01', 'ID ambiguo: siguen los dos goles', v.local.length === 2 && v.local.every((y) => y.id === g.id), v); comprobar('R02-01', 'misma updateTime antes y después, sin envíos', antes.updateTime === x.updateTime && p.escrituras.length === n, { antes: antes.updateTime, despues: x.updateTime, envios: p.escrituras.length - n })
    comprobar('R02-01', 'avisa sin éxito falso', r && SIN_CAMBIO.test(await main(p)) && !/Gol deshecho/.test(await main(p))); comprobar('R02-01', 'y ya no ofrece deshacer', await boton(p, 'Deshacer').count() === 0); await foto(p, 'R02-01-despues'); await p.reload(); await hay(p, /Pendientes/); await sec(p, /^Partidos/); await tocar(p, 'Ver en vivo'); comprobar('R02-01', 'al recargar el marcador sigue 2–0', await marcador(p, '2 – 0')); await foto(p, 'R02-01-recargado'); await p.cerrar()
  },
  async 'R02-02'() {
    const p = await enVivo(), q = await abrir('admin2'); await sec(q, /^Partidos/); await tocar(q, 'Ver en vivo'); await mismoId(p, q); await sumar(p); await marcador(q, '1 – 0'); await espera(300); const antes = guardar('trasElPrimero', await emu.crudo('envivo/T_p1')), n = q.escrituras.length
    await tocar(q, '+ Gol de Bodka'); const r = await hay(q, /ya estaba en el marcador/); await espera(900); const x = guardar('trasElRepetido', await emu.crudo('envivo/T_p1')); comprobar('R02-02', 'alta con el ID repetido: un solo gol y ninguna escritura', (await goles()).local.length === 1 && antes.updateTime === x.updateTime && q.escrituras.length === n, { goles: await goles(), antes: antes.updateTime, despues: x.updateTime })
    comprobar('R02-02', 'la segunda sesión lo dice y no ofrece deshacer el gol ajeno', r && !/Gol sumado/.test(await main(q)) && await boton(q, 'Deshacer').count() === 0); await foto(q, 'R02-02-repetido'); await deshacer(p); guardar('final', await emu.crudo('envivo/T_p1')); comprobar('R02-02', 'quien lo sumó sí puede deshacerlo', (await goles()).local.length === 0 && await hay(p, 'Gol deshecho')); await p.cerrar(); await q.cerrar()
  },
  async 'R02-03'() {
    const p = await enVivo(), q = await abrir('admin2'); await sec(q, /^Partidos/); await tocar(q, 'Ver en vivo'); await mismoId(p, q); const r = await retener(p); await tocar(p, '+ Gol de Bodka'); await r.llego; await tocar(q, '+ Gol de Bodka'); await hasta(async () => (await goles()).local.length === 1, 1500); r.soltar(); await Promise.all([p, q].map((s) => hay(s, /Gol sumado|ya estaba en el marcador/))); await espera(900); const v = guardar('final', await emu.crudo('envivo/T_p1')); comprobar('R02-03', 'dos sesiones a la vez con el mismo ID: queda un gol', (await goles()).local.length === 1, { goles: await goles(), updateTime: v.updateTime })
    const ofrece = await Promise.all([p, q].map((s) => boton(s, 'Deshacer').count())), aviso = await Promise.all([p, q].map(async (s) => /ya estaba en el marcador/.test(await main(s)))); comprobar('R02-03', 'solo quien lo sumó puede deshacerlo; la otra recibe el aviso', ofrece[0] + ofrece[1] === 1 && aviso.filter(Boolean).length === 1 && !ofrece[aviso.indexOf(true)], { ofrece, aviso }); await foto(aviso[0] ? p : q, 'R02-03-aviso'); await p.cerrar(); await q.cerrar()
  },
  async 'R02-UI'() {
    for (const ancho of [320, 375, 1280]) for (const colorScheme of ['light', 'dark']) {
      const n = `${ancho}-${colorScheme === 'dark' ? 'oscuro' : 'claro'}`, p = await enVivo([], [], { colorScheme }), ver = async (que) => { const m = await medir(p, ancho); comprobar('R02-UI', `${que}-${n}: sin desborde, textos cortados ni botones chicos`, m.documento <= ancho && m.maximo <= ancho + 1 && !m.fuera.length && !m.chicos.length && !m.cortados.length, m); await foto(p, `UI-${que}-${n}`) }
      await p.setViewportSize({ width: ancho, height: 812 }); await mismoId(p); await sumar(p); const [g] = (await goles()).local; await tocar(p, '+ Gol de Bodka'); await hay(p, /ya estaba en el marcador/); await ver('repetido'); await repetir([]); await marcador(p, '0 – 0'); await espera(720); await sumar(p); await repetir([g, g]); await marcador(p, '2 – 0'); await deshacer(p); await ver('ambiguo'); await p.cerrar(); await emu.limpiar(); await cuentas()
    }
  },
  async 'UI'() {
    const revisar = async (p, n, ancho) => { const m = await medir(p, ancho); comprobar('UI', `${n}: sin desborde, textos cortados ni botones chicos`, m.documento <= ancho && m.maximo <= ancho + 1 && !m.fuera.length && !m.chicos.length && !m.cortados.length, m); await foto(p, 'UI-' + n) }
    for (const ancho of [320, 375, 1280]) for (const colorScheme of ['light', 'dark']) {
      const n = `${ancho}-${colorScheme === 'dark' ? 'oscuro' : 'claro'}`; const p = await enVivo([], [], { colorScheme }); await p.setViewportSize({ width: ancho, height: 812 }); await sumar(p); await revisar(p, 'deshacer-' + n, ancho); await emu.poner('envivo/T_p1', { ...(await V()), inicioEn: new Date(), actualizadoEn: new Date(), golesLocal: [{ jugadorId: 'a1' }] }); await marcador(p, 'Luis Can'); await deshacer(p); await revisar(p, 'aviso-deshacer-' + n, ancho); await p.cerrar(); await emu.limpiar(); await cuentas()
      const [q] = await publicidad(1, { tipo: 'oficial', textoBoton: 'Pide aquí', negocio: 'Tacos El Güero' }, { colorScheme }); await q.setViewportSize({ width: ancho, height: 812 }); await editar(q); await campo(q, 'Mensaje breve').fill('Un mensaje bastante largo para ver cómo se acomoda en pantalla'); await campo(q, 'Importe').fill('12500.50'); await emu.poner('cobros/T', { porAnuncio: { r1: { importe: 400, pagado: true } } }); await dice(q, /Otra sesión cambió el cobro/); await emu.poner('torneos/T', await (async () => { const t = await emu.ver('torneos/T'); t.anuncios[0].mensaje = 'Otro mensaje guardado desde la segunda sesión'; return { ...t, creadoEn: new Date(), actualizadoEn: new Date(), guardadoEn: new Date() } })()); await pulsar(q); await dice(q, 'Otra sesión cambió lo mismo'); await hoja(q).locator('.adm-choque').scrollIntoViewIfNeeded(); await revisar(q, 'conflicto-' + n, ancho); await q.cerrar(); await emu.limpiar(); await cuentas()
    }
  },
}
for (const [id, caso] of Object.entries(CASOS)) {
  if (SOLO && !SOLO.includes(id)) continue
  evidencia = {}; await emu.limpiar(); await cuentas(); const inicio = Date.now()
  await caso().catch(async (e) => { comprobar(id.slice(0, id.startsWith('R02') ? 6 : 5), 'el caso terminó', false, e.message.split('\n').slice(0, 4).join(' | ') + ' @' + (e.stack.match(/concurrencia\.mjs:\d+:\d+/)?.[0] ?? '')); let n = 0; for (const c of nav.contexts()) { for (const p of c.pages()) await p.screenshot({ path: `${FOTOS}/FALLA-${id}-${n++}.png` }).catch(() => {}); await c.close() } await reglas(RAIZ + '/firestore.rules') })
  if (Object.keys(evidencia).length) writeFileSync(`${FOTOS}/${id}.json`, JSON.stringify(evidencia, null, 2) + '\n')
  anotar(id, 'segundos', String(Math.round((Date.now() - inicio) / 100) / 10))
}
comprobar('GENERAL', 'sin errores de JavaScript en ninguna sesión', !errores.length, errores)
comprobar('GENERAL', 'ninguna petición a un servidor externo salvo tipografías', !externos.size, [...externos])
await terminar(); await fin()
