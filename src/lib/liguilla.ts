import type { Equipo, Partido, Ronda, Torneo } from '../types'
import { estaPublicado, golesDe } from './partidos'
import { calcularTabla, type FilaTabla } from './tabla'

export const RONDAS: { id: Ronda; nombre: string }[] = [
  { id: 'cuartos', nombre: 'Cuartos de final' },
  { id: 'semifinal', nombre: 'Semifinales' },
  { id: 'final', nombre: 'Final' },
]

export interface Sembrado {
  equipo: Equipo
  /** Lugar oficial en la tabla de la fase regular; no está si el cuadro no permite comprobarlo. */
  lugar?: number
}

export const textoLugar = (s: Sembrado) => (s.lugar ? `${s.lugar}.º` : 'lugar sin confirmar')

export function sembrar(tabla: FilaTabla[], cuantos: number): Sembrado[] {
  return tabla.slice(0, cuantos).map((f, i) => ({ equipo: f.equipo, lugar: i + 1 }))
}

/** El mejor sembrado contra el peor: 1-8, 2-7, 3-6 y 4-5 en cuartos, y reacomodo en semifinales (RN-005). */
export function cruzar(sembrados: Sembrado[]): [Sembrado, Sembrado][] {
  const orden = [...sembrados].sort((a, b) => (a.lugar ?? 0) - (b.lugar ?? 0))
  const cruces: [Sembrado, Sembrado][] = []
  for (let i = 0; i < orden.length / 2; i++) cruces.push([orden[i], orden[orden.length - 1 - i]])
  return cruces
}

export interface Llave {
  ronda: Ronda
  numero: number
  /** El mejor colocado en la fase regular; cierra la vuelta en casa. Sin lugares comprobables, solo es quien cierra en casa. */
  alto: Sembrado
  bajo: Sembrado
  ida?: Partido
  vuelta?: Partido
  /** Solo cuando la ida y la vuelta ya están publicadas. */
  global?: { alto: number; bajo: number }
  penales?: { alto: number; bajo: number }
  ganador?: Sembrado
  /** Cómo se decidió un empate en el global. */
  desempate?: 'posicion' | 'penales'
  /** Por qué la app no puede decidir esta llave: sus registros se contradicen o viene de otra que está así. */
  revision?: string
  /** Si los registros se contradicen, todos los partidos y equipos de la llave; no se elige ninguno. */
  registros?: { partidos: Partido[]; equipos: Sembrado[] }
}

const LLAVES_POR_RONDA: Record<Ronda, number> = { cuartos: 4, semifinal: 2, final: 1 }

const claveLlave = (p: Partido) => `${p.ronda}-${p.llave}`

/** Partidos de cada llave, sin importar su id ni su orden. */
function porLlave(partidos: Partido[]): Map<string, Partido[]> {
  const grupos = new Map<string, Partido[]>()
  for (const p of partidos) {
    if (p.fase === 'liguilla' && p.ronda && p.llave) grupos.set(claveLlave(p), [...(grupos.get(claveLlave(p)) ?? []), p])
  }
  return grupos
}

/**
 * Llaves cuyos registros se contradicen, con el motivo. Cada llave tiene a lo más una ida y una vuelta entre los mismos dos
 * equipos, y un equipo juega una sola llave por ronda. Una llave sin la ida o sin la vuelta no es un error: puede estar en curso.
 */
export function llavesContradictorias(partidos: Partido[]): Map<string, string> {
  const grupos = porLlave(partidos)
  const equiposDe = (lista: Partido[]) => new Set(lista.flatMap((p) => [p.localId, p.visitanteId]))
  const motivos = new Map<string, string>()
  for (const [clave, lista] of grupos) {
    const { ronda, llave } = lista[0]
    const cuantos = (v: Partido['vuelta']) => lista.filter((p) => p.vuelta === v).length
    if (!Number.isInteger(llave) || llave! < 1 || !(llave! <= LLAVES_POR_RONDA[ronda!])) motivos.set(clave, 'esa llave no existe en la ronda')
    else if (cuantos('ida') > 1) motivos.set(clave, 'hay más de una ida')
    else if (cuantos('vuelta') > 1) motivos.set(clave, 'hay más de una vuelta')
    else if (cuantos('ida') + cuantos('vuelta') < lista.length) motivos.set(clave, 'hay un partido que no es ida ni vuelta')
    else if (equiposDe(lista).size !== 2) motivos.set(clave, 'la ida y la vuelta no son entre los mismos equipos')
  }
  // Se comparan solo las que por sí mismas están bien: un registro equivocado no arrastra a la llave correcta.
  const sanas = [...grupos].filter(([clave]) => !motivos.has(clave))
  for (const [clave, lista] of sanas) {
    if (sanas.some(([otra, l]) => otra !== clave && l[0].ronda === lista[0].ronda && [...equiposDe(l)].some((e) => equiposDe(lista).has(e))))
      motivos.set(clave, 'uno de sus equipos está en otra llave de la misma ronda')
  }
  return motivos
}

/**
 * Lugar de cada equipo al formarse el cuadro, tomado solo de los partidos de liguilla: si la tabla se corrige después,
 * no cambia. Los cuadros anteriores a este dato se leen de su propia estructura en cuartos, que siempre se generó igual:
 * la llave n es n contra 9-n y el mejor colocado cierra en casa. Si eso no se puede comprobar, o hay datos que se
 * contradicen, el lugar queda sin definir. Las llaves contradictorias no aportan ningún lugar ni se lo quitan a las demás.
 */
function lugaresDelCuadro(t: Torneo, contradictorias: Map<string, string>): Map<string, number> {
  const dichos = new Map<string, Set<number>>()
  const anotar = (id: string, lugar?: number) => {
    if (lugar !== undefined) dichos.set(id, (dichos.get(id) ?? new Set()).add(lugar))
  }
  const validos = t.partidos.filter((p) => p.fase === 'liguilla' && !contradictorias.has(claveLlave(p)))
  const cuartos = validos.filter((p) => p.ronda === 'cuartos')
  const porRevisar = [1, 2, 3, 4].filter((n) => contradictorias.has(`cuartos-${n}`)).length
  const vueltas = new Map(cuartos.filter((p) => p.vuelta === 'vuelta').map((p) => [p.llave!, p]))
  const participantes = new Set([...vueltas.values()].flatMap((p) => [p.localId, p.visitanteId]))
  const comprobable =
    vueltas.size + porRevisar === CLASIFICADOS / 2 &&
    participantes.size === vueltas.size * 2 &&
    [...vueltas.keys()].every((n) => n >= 1 && n <= CLASIFICADOS / 2) &&
    cuartos.every((p) => {
      const v = vueltas.get(p.llave!)
      return !!v && (p.vuelta === 'vuelta' ? p.localId === v.localId && p.visitanteId === v.visitanteId : p.localId === v.visitanteId && p.visitanteId === v.localId)
    })
  if (comprobable) {
    for (const [n, p] of vueltas) {
      anotar(p.localId, n)
      anotar(p.visitanteId, CLASIFICADOS + 1 - n)
    }
  }
  for (const p of validos) {
    anotar(p.localId, p.lugarLocal)
    anotar(p.visitanteId, p.lugarVisitante)
  }
  // Solo vale un lugar posible, dicho siempre igual y que nadie más tenga.
  const todos = [...dichos.values()].flatMap((s) => [...s])
  return new Map(
    [...dichos].flatMap(([id, [lugar, otro]]) =>
      otro === undefined && Number.isInteger(lugar) && lugar >= 1 && lugar <= CLASIFICADOS && todos.filter((l) => l === lugar).length === 1
        ? [[id, lugar] as const]
        : [],
    ),
  )
}

export function armarLlaves(t: Torneo): Llave[] {
  const contradictorias = llavesContradictorias(t.partidos)
  const lugares = lugaresDelCuadro(t, contradictorias)
  const equipos = new Map(t.equipos.map((e) => [e.id, e]))
  const sembrado = (id: string): Sembrado => ({ equipo: equipos.get(id)!, lugar: lugares.get(id) })

  const llaves: Llave[] = []
  for (const [clave, partidos] of porLlave(t.partidos)) {
    const motivo = contradictorias.get(clave)
    if (motivo) {
      // El orden solo sirve para mostrarla siempre igual: aquí nadie avanza.
      const suyos = [...new Set(partidos.flatMap((p) => [p.localId, p.visitanteId]))].sort().map(sembrado)
      const registros = { partidos: [...partidos].sort((x, y) => (x.id < y.id ? -1 : 1)), equipos: suyos }
      llaves.push({ ronda: partidos[0].ronda!, numero: partidos[0].llave!, alto: suyos[0], bajo: suyos.at(-1)!, revision: motivo, registros })
      continue
    }
    const [a, b] = [partidos[0].localId, partidos[0].visitanteId].map(sembrado)
    const ida = partidos.find((p) => p.vuelta === 'ida')
    const vuelta = partidos.find((p) => p.vuelta === 'vuelta')
    // Sin ambos lugares, el orden solo sirve para mostrar la llave: la localía no acredita quién quedó mejor.
    const comprobados = !!a.lugar && !!b.lugar
    const aEsAlto = comprobados ? a.lugar! < b.lugar! : vuelta?.localId === a.equipo.id
    const [alto, bajo] = aEsAlto ? [a, b] : [b, a]
    const llave: Llave = { ronda: partidos[0].ronda!, numero: partidos[0].llave!, alto, bajo, ida, vuelta }

    if (ida && vuelta && estaPublicado(ida) && estaPublicado(vuelta)) {
      const global = (id: string) => golesDe(ida, id).aFavor + golesDe(vuelta, id).aFavor
      llave.global = { alto: global(alto.equipo.id), bajo: global(bajo.equipo.id) }
      if (llave.global.alto !== llave.global.bajo) {
        llave.ganador = llave.global.alto > llave.global.bajo ? alto : bajo
      } else if (llave.ronda !== 'final') {
        // En cuartos y semifinales el empate lo gana el mejor colocado (RN-004); si no se sabe cuál es, el pase queda pendiente.
        if (comprobados) {
          llave.ganador = alto
          llave.desempate = 'posicion'
        }
      } else if (vuelta.penales) {
        // En la final, si sigue empatado tras el tiempo extra, se define en penales (RN-015).
        const { local, visitante } = vuelta.penales
        llave.penales = vuelta.localId === alto.equipo.id ? { alto: local, bajo: visitante } : { alto: visitante, bajo: local }
        llave.ganador = llave.penales.alto > llave.penales.bajo ? alto : bajo
        llave.desempate = 'penales'
      }
    }
    llaves.push(llave)
  }
  const orden = RONDAS.map((r) => r.id)
  llaves.sort((x, y) => orden.indexOf(x.ronda) - orden.indexOf(y.ronda) || x.numero - y.numero)

  // Lo que viene de una llave por revisar tampoco se decide. La final depende de todas las anteriores.
  const enDuda = new Map<string, Ronda>()
  for (const l of llaves) {
    const suyos = (l.registros?.equipos ?? [l.alto, l.bajo]).map((s) => s.equipo.id)
    if (!l.revision && [...enDuda].some(([e, ronda]) => ronda !== l.ronda && (l.ronda === 'final' || suyos.includes(e)))) {
      l.revision = 'viene de una llave que está por revisar'
      delete l.ganador
      delete l.desempate
    }
    if (l.revision) suyos.forEach((e) => enDuda.set(e, enDuda.get(e) ?? l.ronda))
  }
  return llaves
}

/** Global empatado en cuartos o semifinal sin saber quién quedó mejor en la tabla: la app no decide el pase. */
export const paseSinConfirmar = (l: Llave) => !l.revision && l.ronda !== 'final' && !!l.global && !l.ganador

/** Equipos que van a la liguilla (RF-020). */
export const CLASIFICADOS = 8

export type PasoLiguilla =
  /** Hay empates sin resolver que cambian quién pasa o contra quién juega: la liga debe registrar el sorteo. */
  | { tipo: 'sortear'; grupos: { desde: number; equipos: Equipo[] }[] }
  | { tipo: 'generar'; ronda: Ronda; cruces: [Sembrado, Sembrado][]; pendientes: number }
  | { tipo: 'esperar'; ronda: Ronda; faltan: number }
  | { tipo: 'campeon'; campeon: Sembrado }
  | { tipo: 'imposible'; motivo: string }

/**
 * Qué sigue en la liguilla: generar los cuartos con los 8 primeros, esperar a que se definan las llaves de una ronda,
 * generar la siguiente con los ganadores reacomodados (el mejor de la tabla contra el peor, RN-005) o anunciar al campeón.
 */
export function siguientePaso(t: Torneo, tabla: FilaTabla[], llaves: Llave[]): PasoLiguilla {
  const ultima = [...RONDAS].reverse().find((r) => llaves.some((l) => l.ronda === r.id))?.id
  if (!ultima && !llaves.length) {
    if (t.equipos.length < CLASIFICADOS) return { tipo: 'imposible', motivo: `Se necesitan al menos ${CLASIFICADOS} equipos.` }
    const grupos = tabla.flatMap((f, i) =>
      i < CLASIFICADOS && f.faltaSorteo && !tabla[i - 1]?.faltaSorteo?.includes(f.equipo.id)
        ? [{ desde: i + 1, equipos: tabla.slice(i, i + f.faltaSorteo.length).map((x) => x.equipo) }]
        : [],
    )
    if (grupos.length) return { tipo: 'sortear', grupos }
    const pendientes = t.partidos.filter((p) => p.fase === 'regular' && !estaPublicado(p)).length
    return { tipo: 'generar', ronda: 'cuartos', cruces: cruzar(sembrar(tabla, CLASIFICADOS)), pendientes }
  }
  const revisar = llaves.find((l) => l.revision)
  if (revisar) {
    const ronda = RONDAS.find((r) => r.id === revisar.ronda)?.nombre ?? 'Liguilla'
    return { tipo: 'imposible', motivo: `${ronda}, llave ${revisar.numero}: ${revisar.revision}. No se decide el pase ni se genera la siguiente ronda hasta que la liga lo revise.` }
  }
  const actuales = llaves.filter((l) => l.ronda === ultima)
  if (actuales.some(paseSinConfirmar)) {
    return { tipo: 'imposible', motivo: 'Hay un global empatado y este cuadro no permite comprobar el lugar de cada equipo en la tabla. El pase queda pendiente; la liga debe confirmarlo.' }
  }
  const faltan = actuales.filter((l) => !l.ganador).length
  if (faltan) return { tipo: 'esperar', ronda: ultima!, faltan }
  const ganadores = actuales.map((l) => l.ganador!)
  if (ultima === 'final') return { tipo: 'campeon', campeon: ganadores[0] }
  if (ganadores.some((g) => !g.lugar)) {
    return { tipo: 'imposible', motivo: 'Este cuadro no guarda el lugar de cada equipo en la tabla y no se puede comprobar; la liga debe definir los cruces de la siguiente ronda.' }
  }
  const siguiente: Ronda = ultima === 'cuartos' ? 'semifinal' : 'final'
  return { tipo: 'generar', ronda: siguiente, cruces: cruzar(ganadores), pendientes: 0 }
}

/** Ida en casa del peor colocado y vuelta en casa del mejor; la fecha y la cancha se ponen después. */
export function partidosDeRonda(ronda: Ronda, cruces: [Sembrado, Sembrado][], nuevoId: () => string): Partido[] {
  return cruces.flatMap(([alto, bajo], i) =>
    (['ida', 'vuelta'] as const).map(
      (vuelta): Partido => ({
        id: nuevoId(),
        fase: 'liguilla',
        ronda,
        llave: i + 1,
        vuelta,
        fecha: '',
        cancha: '',
        localId: vuelta === 'ida' ? bajo.equipo.id : alto.equipo.id,
        visitanteId: vuelta === 'ida' ? alto.equipo.id : bajo.equipo.id,
        lugarLocal: vuelta === 'ida' ? bajo.lugar : alto.lugar,
        lugarVisitante: vuelta === 'ida' ? alto.lugar : bajo.lugar,
        estado: 'programado',
        eventos: [],
      }),
    ),
  )
}

/**
 * Los partidos de la ronda, recalculados con el torneo vigente. Devuelve null si ya no toca generarla o si los cruces
 * ya no son los que vio el administrador (por ejemplo, porque otra sesión la generó o cambió un resultado).
 */
export function generarRonda(t: Torneo, visto: Extract<PasoLiguilla, { tipo: 'generar' }>, nuevoId: () => string): Pick<Torneo, 'partidos' | 'estado'> | null {
  const paso = siguientePaso(t, calcularTabla(t), armarLlaves(t))
  const clave = (cruces: [Sembrado, Sembrado][]) => cruces.flat().map((s) => `${s.lugar}:${s.equipo.id}`).join()
  if (paso.tipo !== 'generar' || paso.ronda !== visto.ronda || clave(paso.cruces) !== clave(visto.cruces)) return null
  return {
    partidos: [...t.partidos, ...partidosDeRonda(paso.ronda, paso.cruces, nuevoId)],
    estado: paso.ronda === 'cuartos' && t.estado === 'regular' ? 'liguilla' : t.estado,
  }
}

/** Registra el orden que salió en el sorteo de la liga. Devuelve null si esos equipos ya no son los que están empatados. */
export function registrarSorteo(t: Torneo, orden: string[]): Pick<Torneo, 'equipos'> | null {
  const entre = [...orden].sort()
  const vigente = calcularTabla(t).some((f) => f.faltaSorteo?.join() === entre.join())
  if (!vigente) return null
  return { equipos: t.equipos.map((e) => (orden.includes(e.id) ? { ...e, sorteo: { lugar: orden.indexOf(e.id) + 1, entre } } : e)) }
}

/** En la vuelta de la final: el global antes de los penales, contando la ida publicada y el marcador dado de la vuelta. */
export function globalFinal(t: Torneo, vuelta: Partido, golesVuelta: { local: number; visitante: number }) {
  if (llavesContradictorias(t.partidos).has(claveLlave(vuelta))) return null
  const ida = t.partidos.find((p) => p.fase === 'liguilla' && p.ronda === 'final' && p.vuelta === 'ida' && p.llave === vuelta.llave)
  if (!ida || !estaPublicado(ida)) return null
  return {
    local: golesDe(ida, vuelta.localId).aFavor + golesVuelta.local,
    visitante: golesDe(ida, vuelta.visitanteId).aFavor + golesVuelta.visitante,
  }
}
