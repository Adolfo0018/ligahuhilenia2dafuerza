import { collection, doc, getDocFromServer, getDocsFromServer, runTransaction, serverTimestamp, type DocumentData } from 'firebase/firestore'
import { ErrorValidacion } from '../admin/useGuardado'
import type { Anuncio, Cobro, Torneo } from '../types'
import { db } from './firebase'
import { huella } from './formato'
import { llavesContradictorias, RONDAS } from './liguilla'
import { esFormatoAnterior, reservadosAfectados } from './privados'
import { aTorneo, exigirUnicoEnCurso, guardarTorneo, leerTorneo } from './repositorio'

/** Todo lo que guarda la liga. Las cuentas y contraseñas de Authentication no están aquí: no se pueden leer desde la app. */
const COLECCIONES = ['torneos', 'privados', 'usuarios', 'capturas', 'solicitudes', 'envivo', 'cobros', 'configuracion'] as const

const FORMATO = 'respaldo-liga-2'
/** Los de antes de separar los datos reservados: vienen dentro de cada torneo. */
const FORMATO_ANTERIOR = 'respaldo-liga-1'

export interface Respaldo {
  formato: typeof FORMATO | typeof FORMATO_ANTERIOR
  fecha: string
  datos: Record<string, Record<string, DocumentData>>
}

function base() {
  if (!db) throw new Error('Firebase no está configurado (src/lib/firebase.ts)')
  return db
}

/** Lee todo del servidor (no de la caché) y descarga un archivo JSON. Si una colección falla, no descarga nada. */
export async function descargarRespaldo(): Promise<void> {
  const leer = async (nombre: string) => {
    const snap = await getDocsFromServer(collection(base(), nombre))
    return [nombre, Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]))] as const
  }
  // Primero los torneos: si otro administrador los está separando, lo reservado aparece en una parte o en la otra, nunca en ninguna.
  const [primera, ...resto] = COLECCIONES
  const colecciones = [await leer(primera), ...(await Promise.all(resto.map(leer)))]
  const respaldo: Respaldo = { formato: FORMATO, fecha: new Date().toISOString(), datos: Object.fromEntries(colecciones) }
  const url = URL.createObjectURL(new Blob([JSON.stringify(respaldo)], { type: 'application/json' }))
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = `respaldo-liga-${new Date().toLocaleString('sv-SE').replace(' ', '-').replaceAll(':', '')}.json`
  enlace.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

const esMapa = (v: unknown): v is Record<string, DocumentData> => !!v && typeof v === 'object' && !Array.isArray(v)

export function leerRespaldo(texto: string): Respaldo {
  let r: Partial<Respaldo> | null = null
  try {
    r = JSON.parse(texto)
  } catch {
    // Se informa abajo, igual que cualquier otro archivo que no sea un respaldo.
  }
  const torneos = r?.datos?.torneos
  const completo =
    (r?.formato === FORMATO || r?.formato === FORMATO_ANTERIOR) &&
    esMapa(torneos) &&
    Object.values(torneos).every((t) => [t?.equipos, t?.jugadores, t?.partidos, t?.suspensiones, t?.sanciones].every((l) => Array.isArray(l) && l.every(esMapa)))
  if (!completo) throw new ErrorValidacion('Ese archivo no es un respaldo de la liga.')
  if (r!.formato === FORMATO ? !esMapa(r!.datos!.privados) : r!.datos!.privados !== undefined && !esMapa(r!.datos!.privados))
    throw new ErrorValidacion('Ese respaldo está incompleto: le falta la colección de datos reservados.')
  return r as Respaldo
}

type Cobros = Record<string, Cobro>

/**
 * Cobros del torneo en el archivo. `null` = el archivo no trae la colección, así que no se sabe si los había;
 * `{}` = la trae y el torneo no tenía ninguno.
 */
function cobrosDelArchivo(respaldo: Respaldo, id: string): Cobros | null {
  const coleccion = respaldo.datos.cobros
  if (!coleccion) return null
  return coleccion[id] ? coleccion[id].porAnuncio : {}
}

/**
 * El torneo del archivo con sus datos reservados. Vienen dentro del torneo si es anterior a la separación, o en su propio documento,
 * que puede estar vacío a propósito. Si el torneo ya estaba separado y ese documento no viene, el archivo no dice si los había:
 * `faltan` es true y se usan los que hay ahora.
 */
function torneoDelArchivo(respaldo: Respaldo, id: string, privadoActual?: DocumentData) {
  const { creadoEn: _creado, ...datos } = respaldo.datos.torneos[id]
  const faltan = !respaldo.datos.privados?.[id] && !esFormatoAnterior(datos)
  return { faltan, torneo: aTorneo(id, datos, faltan ? privadoActual : respaldo.datos.privados?.[id]) }
}

/** Rechaza un torneo con referencias rotas o cobros ilegibles: restaurarlo dejaría el sitio o las cuentas inservibles. */
function validarTorneo(respaldo: Respaldo, id: string) {
  const fallar = (que: string): never => {
    throw new ErrorValidacion(`El respaldo de este torneo está dañado: ${que}. No se cambió nada.`)
  }
  const privado = respaldo.datos.privados?.[id]
  const esLista = (v: unknown) => v === undefined || (Array.isArray(v) && v.every(esMapa))
  if (privado !== undefined && (!esMapa(privado) || !esMapa(privado.menores ?? {}) || !esLista(privado.anuncios))) fallar('los datos reservados no se pueden leer')
  if (privado !== undefined && (!esMapa(privado.menores) || !privado.anuncios)) fallar('sus datos reservados están incompletos')
  if (!esLista(respaldo.datos.torneos[id].anuncios)) fallar('los anuncios no se pueden leer')
  const t: Torneo = torneoDelArchivo(respaldo, id).torneo
  if (t.jugadores.some((j) => j.menor !== undefined && typeof j.menor !== 'boolean') || Object.values(privado?.menores ?? {}).some((m) => typeof m !== 'boolean'))
    fallar('la marca de menor de edad de un jugador no es válida')
  if ((t.anuncios ?? []).some((a: Anuncio) => !a.id || !['borrador', 'publicado', 'retirado'].includes(a.estado))) fallar('hay anuncios sin un estado válido')
  if ([t.equipos, t.jugadores, t.partidos].some((l: { id: string }[]) => l.some((x) => !x.id || typeof x.id !== 'string'))) fallar('hay registros sin identificador')
  const equipos = new Set(t.equipos.map((e) => e.id))
  const equipoDe = new Map(t.jugadores.map((j) => [j.id, j.equipoId]))
  const partidos = new Map(t.partidos.map((p) => [p.id, p]))
  if (equipos.size !== t.equipos.length || equipoDe.size !== t.jugadores.length || partidos.size !== t.partidos.length) fallar('hay registros repetidos')
  if (t.jugadores.some((j) => !equipos.has(j.equipoId))) fallar('hay jugadores de un equipo que no existe')
  if (t.sanciones.some((s) => !equipos.has(s.equipoId))) fallar('hay sanciones de un equipo que no existe')
  const sorteos = new Set<string>()
  for (const { id: propio, nombre, sorteo } of t.equipos) {
    if (!sorteo) continue
    const { lugar, entre } = sorteo
    const completo =
      Array.isArray(entre) && entre.length > 1 && new Set(entre).size === entre.length && Number.isInteger(lugar) && lugar >= 1 && lugar <= entre.length
    if (!completo) fallar(`el sorteo de ${nombre} está incompleto`)
    if (!entre.includes(propio) || entre.some((e) => !equipos.has(e))) fallar(`el sorteo de ${nombre} menciona equipos que no corresponden`)
    // Que el empate ya no exista hoy no lo invalida; dos equipos con el mismo lugar en el mismo sorteo, sí.
    const clave = [...entre].sort().join() + '#' + lugar
    if (sorteos.has(clave)) fallar('dos equipos tienen el mismo lugar en un sorteo')
    sorteos.add(clave)
  }
  for (const p of t.partidos) {
    const suyos = [p.localId, p.visitanteId]
    if (p.localId === p.visitanteId || !suyos.every((e) => equipos.has(e))) fallar('hay partidos con un equipo que no existe')
    if (p.administrativo && !suyos.includes(p.administrativo.responsableId)) fallar('hay un resultado administrativo de otro equipo')
    if (!Array.isArray(p.eventos) || !p.eventos.every(esMapa)) fallar('hay partidos sin su lista de goles y tarjetas')
    for (const e of p.eventos) {
      if (!['gol', 'amarilla', 'roja'].includes(e.tipo) || !suyos.includes(e.equipoId)) fallar('hay goles o tarjetas de un equipo que no jugó ese partido')
      const asistente = e.tipo === 'gol' ? e.asistenciaId : undefined
      if ([e.jugadorId, asistente].some((j) => j && !equipoDe.has(j))) fallar('hay goles o tarjetas de alguien que no existe')
      if (e.tipo !== 'gol' && !e.jugadorId) fallar('hay tarjetas sin jugador')
      // Un autogol suma al rival de quien lo metió; en lo demás, cada quien juega para su equipo.
      const delAutor = e.tipo === 'gol' && e.autogol ? suyos.find((x) => x !== e.equipoId) : e.equipoId
      if ((e.jugadorId && equipoDe.get(e.jugadorId) !== delAutor) || (asistente && equipoDe.get(asistente) !== e.equipoId))
        fallar('hay goles, asistencias o tarjetas de un jugador que no es de ese equipo')
    }
  }
  if (t.partidos.some((p) => p.fase === 'liguilla' && !(p.ronda && p.llave))) fallar('hay un partido de liguilla sin ronda o sin llave')
  for (const [clave, motivo] of llavesContradictorias(t.partidos)) {
    const [ronda, llave] = clave.split('-')
    fallar(`en ${RONDAS.find((r) => r.id === ronda)?.nombre ?? ronda}, llave ${llave}, ${motivo}`)
  }
  for (const s of t.suspensiones) {
    const equipo = equipoDe.get(s.jugadorId)
    const origen = partidos.get(s.partidoId)
    if (!equipo) fallar('hay una suspensión de un jugador que no existe')
    if (!origen) fallar('hay una suspensión cuyo partido de origen no existe')
    if (![origen!.localId, origen!.visitanteId].includes(equipo!)) fallar('hay una suspensión de un partido que no jugó el equipo del jugador')
    // 0 es una roja resuelta sin suspensión.
    if (!Number.isInteger(s.partidos) || s.partidos < 0) fallar('hay una suspensión sin número de partidos')
  }
  const cobros = cobrosDelArchivo(respaldo, id)
  const legibles =
    cobros === null ||
    (!Array.isArray(respaldo.datos.cobros) &&
      !!cobros &&
      typeof cobros === 'object' &&
      !Array.isArray(cobros) &&
      Object.values(cobros).every((c) => Number.isFinite(c?.importe) && c.importe >= 0 && typeof c.pagado === 'boolean'))
  if (!legibles) fallar('los cobros no se pueden leer')
}

const contenido = (torneo?: DocumentData, cobros?: DocumentData, privado?: DocumentData) => huella([torneo ?? null, cobros ?? null, privado ?? null])

export interface PlanRestauracion {
  /** Lo que el administrador debe saber antes de confirmar. */
  avisos: string[]
  /** Datos reservados que se pierden, cambian o quedan a la vista: categoría y cantidad. Si hay alguno, se pide una confirmación aparte. */
  reservados: string[]
  /** Lo que hay ahora en el servidor; si cambia antes de escribir, la restauración se cancela. */
  actual: string
}

/** Revisa el archivo y lo compara con lo que hay ahora, sin escribir nada. */
export async function prepararRestauracion(respaldo: Respaldo, id: string): Promise<PlanRestauracion> {
  validarTorneo(respaldo, id)
  const [torneo, cobros, privado] = await Promise.all(['torneos', 'cobros', 'privados'].map((c) => getDocFromServer(doc(base(), c, id))))
  const ahora: Cobros = cobros.data()?.porAnuncio ?? {}
  const antes = cobrosDelArchivo(respaldo, id)
  const { faltan, torneo: datos } = torneoDelArchivo(respaldo, id, privado.data())
  const avisos: string[] = []
  const pesos = (lista: Cobro[]) => lista.reduce((s, c) => s + c.importe, 0).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })
  if (!antes) {
    avisos.push('El archivo no incluye información de cobros: los que hay ahora se conservan sin cambios.')
  } else {
    const perdidos = Object.keys(ahora).filter((a) => !antes[a])
    const cambiados = Object.keys(ahora).filter((a) => antes[a] && huella(antes[a]) !== huella(ahora[a]))
    if (perdidos.length) avisos.push(`COBROS QUE SE BORRAN: ${perdidos.length}, por ${pesos(perdidos.map((a) => ahora[a]))}. No están en el respaldo.`)
    if (cambiados.length) {
      avisos.push(
        `COBROS QUE CAMBIAN: ${cambiados.length}. Ahora suman ${pesos(cambiados.map((a) => ahora[a]))} y quedarán en ${pesos(cambiados.map((a) => antes[a]))}, con el estado de pago del respaldo.`,
      )
    }
  }
  const anuncios = new Set((datos.anuncios ?? []).map((a) => a.id))
  const sueltos = Object.keys(antes ?? ahora).filter((a) => !anuncios.has(a)).length
  if (sueltos) avisos.push(`Cobros que quedarán sin su anuncio: ${sueltos}. Se conservan, pero no se ven en Publicidad.`)
  if (faltan)
    avisos.push(
      `El archivo no incluye qué jugadores son menores de edad ni los anuncios sin publicar: ${privado.exists() ? 'se conservan los que hay ahora' : 'ahora tampoco hay, así que quedarán sin dato'}.`,
    )
  return { avisos, reservados: reservadosAfectados(torneo.data(), privado.data(), datos), actual: contenido(torneo.data(), cobros.data(), privado.data()) }
}

/**
 * Deja el torneo y sus cobros como estaban en el respaldo; si el torneo se había borrado, lo crea con el mismo id.
 * Se guarda todo o nada, y solo si no cambió lo que se revisó en `prepararRestauracion`. Si afecta datos reservados, exige
 * `aceptaReservados`: la confirmación explícita del administrador.
 */
export async function restaurarTorneo(respaldo: Respaldo, id: string, plan: PlanRestauracion, aceptaReservados = false): Promise<void> {
  validarTorneo(respaldo, id)
  const cobros = cobrosDelArchivo(respaldo, id)
  await runTransaction(base(), async (tx) => {
    const refCobros = doc(base(), 'cobros', id)
    const [actual, cobrosActuales] = await Promise.all([leerTorneo(tx, id), tx.get(refCobros)])
    if (contenido(actual.publico, cobrosActuales.data(), actual.privado) !== plan.actual)
      throw new ErrorValidacion('El torneo o sus cobros cambiaron mientras lo revisabas. No se restauró nada; vuelve a intentarlo.')
    const { torneo } = torneoDelArchivo(respaldo, id, actual.privado)
    if (!aceptaReservados && reservadosAfectados(actual.publico, actual.privado, torneo).length)
      throw new ErrorValidacion('Esta restauración afecta datos reservados y falta confirmarlo. No se cambió nada.')
    if (torneo.estado !== 'terminado') await exigirUnicoEnCurso(tx, id)
    guardarTorneo(tx, id, actual, torneo)
    if (cobros && Object.keys(cobros).length) tx.set(refCobros, { porAnuncio: cobros, actualizadoEn: serverTimestamp() })
    else if (cobros && cobrosActuales.exists()) tx.delete(refCobros)
  })
}
