import { useState } from 'react'
import { Escudo } from '../components/Escudo'
import { useTorneo } from '../lib/contexto'
import { LUGARES_CUERPO_TECNICO, POSICIONES, porNumero, ROLES_CUERPO_TECNICO, textoEdad } from '../lib/formato'
import { juegaEn } from '../lib/partidos'
import { modificarTorneo } from '../lib/repositorio'
import type { DatosJugador, Equipo, Jugador, Posicion, Torneo } from '../types'
import { useAdmin } from './contexto'
import { inscritoEnOtro, leerLista } from './listin'
import { BotonMas, Confirmar, cuantos, FilaEquipo, HojaForm, HojaMenu, LineaTorneo } from './piezas'
import { ErrorValidacion } from './useGuardado'
import { abreviar, COLORES_EQUIPO, normalizar, nuevoId } from './utilidades'

const plantelDe = (t: Torneo, equipoId: string) => t.jugadores.filter((j) => j.equipoId === equipoId)
const jugadores = (n: number) => cuantos(n, 'jugador', 'jugadores')

/** Por qué no se puede borrar el equipo, o undefined. */
function impideBorrarEquipo(t: Torneo, equipoId: string) {
  if (t.partidos.some((p) => juegaEn(p, equipoId))) return 'Este equipo ya tiene partidos. Primero bórralos en “Partidos”.'
  // El sitio muestra cada sanción con su equipo.
  if (t.sanciones.some((s) => s.equipoId === equipoId)) return 'Este equipo tiene sanciones registradas. Primero quítalas en “Disciplina”.'
}

const tieneRegistros = (t: Torneo, jugadorId: string) =>
  t.partidos.some((p) => p.eventos.some((e) => ('jugadorId' in e && e.jugadorId === jugadorId) || (e.tipo === 'gol' && e.asistenciaId === jugadorId)))

export function SeccionEquipos() {
  const { torneo } = useTorneo()
  const [abierto, setAbierto] = useState<{ id: string; pestana: Pestana } | null>(null)
  const [agregando, setAgregando] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const equipo = abierto && torneo.equipos.find((e) => e.id === abierto.id)
  const buscado = normalizar(busqueda)
  const filas = [...torneo.equipos]
    .sort((a, b) => a.nombre.localeCompare(b.nombre))
    .map((e) => ({
      e,
      porNombre: normalizar(e.nombre).includes(buscado) || normalizar(e.corto).includes(buscado),
      hallados: buscado ? plantelDe(torneo, e.id).filter((j) => normalizar(j.nombre).includes(buscado)) : [],
    }))
    .filter((f) => f.porNombre || f.hallados.length)

  const abrir = (id: string, pestana: Pestana = 'jugadores') => {
    setAbierto({ id, pestana })
    window.scrollTo(0, 0)
  }

  if (equipo) return <Plantel key={equipo.id} equipo={equipo} inicial={abierto.pestana} onVolver={() => setAbierto(null)} />

  return (
    <>
      <LineaTorneo />
      <div className="adm-fila">
        <h2 className="adm-titulo">Equipos y jugadores</h2>
        <button type="button" className="adm-suave" onClick={() => setAgregando(true)}>
          + Equipo
        </button>
      </div>
      <input className="adm-buscar" type="search" aria-label="Buscar equipo o jugador" placeholder="Buscar equipo o jugador" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
      <div className="adm-lista">
        <p className="adm-nota" role="status">
          {buscado ? cuantos(filas.length, 'equipo encontrado', 'equipos encontrados') : `${cuantos(torneo.equipos.length, 'equipo')} · ${jugadores(torneo.jugadores.length)}`}
        </p>
        {filas.map(({ e, hallados }) => (
          <TarjetaEquipo key={e.id} equipo={e} hallados={hallados} onAbrir={(p) => abrir(e.id, p)} />
        ))}
        {!filas.length && <p className="adm-vacio">{torneo.equipos.length ? 'No hay equipos ni jugadores con ese nombre.' : 'Todavía no hay equipos inscritos en este torneo.'}</p>}
      </div>
      {agregando && <FormEquipo onCerrar={() => setAgregando(false)} />}
    </>
  )
}

function TarjetaEquipo({ equipo, hallados, onAbrir }: { equipo: Equipo; hallados: Jugador[]; onAbrir: (p?: Pestana) => void }) {
  const { torneo } = useTorneo()
  const { avisar } = useAdmin()
  const [hoja, setHoja] = useState<'menu' | 'editar' | 'borrar' | null>(null)
  const plantel = plantelDe(torneo, equipo.id)
  const cerrar = () => setHoja(null)
  return (
    <article className="adm-tarjeta">
      <FilaEquipo
        id={equipo.id}
        grande
        detalle={`${jugadores(plantel.length)}${equipo.cuerpoTecnico?.length ? ` · ${equipo.cuerpoTecnico.length} en el cuerpo técnico` : ''}`}
      />
      {hallados.length > 0 && (
        <p className="adm-hallado">
          {hallados
            .slice(0, 5)
            .map((j) => j.nombre)
            .join(', ')}
          {hallados.length > 5 && ` y ${hallados.length - 5} más`}
        </p>
      )}
      <div className="adm-acciones">
        <button type="button" className="adm-dorado" aria-label={`Ver plantel de ${equipo.nombre}`} onClick={() => onAbrir()}>
          Ver plantel
        </button>
        <BotonMas de={equipo.nombre} onClick={() => setHoja('menu')} />
      </div>
      {hoja === 'menu' && (
        <HojaMenu
          titulo={equipo.nombre}
          opciones={[
            { texto: 'Editar equipo', alTocar: () => setHoja('editar') },
            { texto: 'Cuerpo técnico', alTocar: () => onAbrir('cuerpo') },
            { texto: 'Borrar equipo', peligro: true, alTocar: () => setHoja('borrar') },
          ]}
          onCerrar={cerrar}
        />
      )}
      {hoja === 'editar' && <FormEquipo equipo={equipo} onCerrar={cerrar} />}
      {hoja === 'borrar' && (
        <Confirmar
          titulo={`¿Borrar ${equipo.nombre}?`}
          confirmar="Borrar equipo"
          destructiva
          bloqueo={impideBorrarEquipo(torneo, equipo.id)}
          onConfirmar={async () => {
            await modificarTorneo(torneo.id, (t) => {
              const motivo = impideBorrarEquipo(t, equipo.id)
              if (motivo) throw new ErrorValidacion(motivo)
              return { equipos: t.equipos.filter((e) => e.id !== equipo.id), jugadores: t.jugadores.filter((j) => j.equipoId !== equipo.id) }
            })
            avisar('Equipo borrado')
          }}
          onCerrar={cerrar}
        >
          <p>Se borran también sus {jugadores(plantel.length)} de este torneo. No se puede deshacer.</p>
        </Confirmar>
      )}
    </article>
  )
}

function FormEquipo({ equipo, onCerrar }: { equipo?: Equipo; onCerrar: () => void }) {
  const { torneo } = useTorneo()
  const { avisar } = useAdmin()
  const [id] = useState(() => equipo?.id ?? nuevoId('eq'))
  const [nombre, setNombre] = useState(equipo?.nombre ?? '')
  const [corto, setCorto] = useState(equipo?.corto ?? '')
  const [cortoEditado, setCortoEditado] = useState(!!equipo)
  const [color, setColor] = useState(equipo?.color ?? COLORES_EQUIPO[torneo.equipos.length % COLORES_EQUIPO.length])
  const abreviatura = cortoEditado ? corto : abreviar(nombre)

  async function enviar() {
    const limpio = nombre.trim()
    if (!limpio) throw new ErrorValidacion('Escribe el nombre del equipo.')
    if (!abreviatura.trim()) throw new ErrorValidacion('Escribe la abreviatura del escudo.')
    const datos = { nombre: limpio, corto: abreviatura.trim().toUpperCase(), color }
    await modificarTorneo(torneo.id, (t) => {
      const repetido = t.equipos.find((o) => o.id !== id && normalizar(o.nombre) === normalizar(limpio))
      if (repetido) throw new ErrorValidacion(`Ya hay un equipo llamado ${repetido.nombre} en este torneo.`)
      const existe = t.equipos.some((o) => o.id === id)
      if (equipo && !existe) throw new ErrorValidacion('Este equipo ya no existe: se borró en otra sesión.')
      return { equipos: existe ? t.equipos.map((o) => (o.id === id ? { ...o, ...datos } : o)) : [...t.equipos, { id, ...datos }] }
    })
    avisar(equipo ? 'Equipo actualizado' : 'Equipo agregado')
  }

  return (
    <HojaForm titulo={equipo ? 'Editar equipo' : 'Agregar equipo'} guardar={equipo ? 'Guardar equipo' : 'Agregar equipo'} onEnviar={enviar} onCerrar={onCerrar}>
      <label className="hoja-campo">
        <span>Nombre</span>
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={40} />
      </label>
      <div className="adm-par">
        <label className="hoja-campo">
          <span>Abreviatura</span>
          <input
            value={abreviatura}
            onChange={(e) => {
              setCorto(e.target.value.toUpperCase())
              setCortoEditado(true)
            }}
            maxLength={3}
          />
        </label>
        <label className="hoja-campo">
          <span>Color</span>
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
        </label>
      </div>
      <div className="adm-equipo">
        <Escudo equipo={{ id, nombre: nombre || 'Equipo', corto: abreviatura || '?', color }} />
        <div>
          <strong>{nombre || 'Equipo'}</strong>
          <small>Así se verá el escudo</small>
        </div>
      </div>
    </HojaForm>
  )
}

type Pestana = 'jugadores' | 'cuerpo'

/** Plantel de un equipo a pantalla completa. */
function Plantel({ equipo, inicial, onVolver }: { equipo: Equipo; inicial: Pestana; onVolver: () => void }) {
  const { torneo } = useTorneo()
  const [pestana, setPestana] = useState(inicial)
  const [busqueda, setBusqueda] = useState('')
  const [hoja, setHoja] = useState<'equipo' | 'agregar' | 'listin' | 'cuerpo' | Jugador | null>(null)
  const plantel = plantelDe(torneo, equipo.id).sort(porNumero)
  const buscado = normalizar(busqueda)
  const visibles = plantel.filter((j) => normalizar(j.nombre).includes(buscado) || String(j.numero ?? '') === buscado)
  const cuerpo = equipo.cuerpoTecnico ?? []
  const cerrar = () => setHoja(null)
  return (
    <>
      <div className="adm-regreso">
        <button type="button" className="adm-plano adm-volver" onClick={onVolver}>
          ‹ Equipos
        </button>
        <button type="button" className="adm-suave" onClick={() => setHoja('equipo')}>
          Editar equipo
        </button>
      </div>
      <h2 className="sr-only">Plantel de {equipo.nombre}</h2>
      <FilaEquipo id={equipo.id} grande detalle={jugadores(plantel.length)} />
      <div className="adm-pestanas" role="group" aria-label="Plantel">
        <button type="button" aria-pressed={pestana === 'jugadores'} onClick={() => setPestana('jugadores')}>
          Jugadores
        </button>
        <button type="button" aria-pressed={pestana === 'cuerpo'} onClick={() => setPestana('cuerpo')}>
          Cuerpo técnico
        </button>
      </div>
      {pestana === 'jugadores' ? (
        <>
          <div className="adm-acciones">
            <button type="button" className="adm-dorado" onClick={() => setHoja('agregar')}>
              + Jugador
            </button>
            <button type="button" className="adm-suave" onClick={() => setHoja('listin')}>
              Pegar listín
            </button>
          </div>
          <input className="adm-buscar" type="search" aria-label="Buscar nombre o dorsal" placeholder="Buscar nombre o dorsal" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
          {visibles.length ? (
            <div className="adm-tarjeta adm-plantel">
              {visibles.map((j) => (
                <button key={j.id} type="button" className="adm-evento" aria-label={`Editar a ${j.nombre}`} onClick={() => setHoja(j)}>
                  <span className="adm-dorsal">{j.numero ?? '–'}</span>
                  <div>
                    <strong>{j.nombre}</strong>
                    <small>{detalleJugador(j) || 'Sin posición'}</small>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <p className="adm-vacio">{plantel.length ? 'Nadie en el plantel con ese nombre o dorsal.' : 'Sin jugadores todavía.'}</p>
          )}
        </>
      ) : (
        <div className="adm-lista">
          {cuerpo.length ? (
            <div className="adm-tarjeta adm-separados">
              {cuerpo.map((m, i) => (
                <div key={i}>
                  <p className="adm-nota">{ROLES_CUERPO_TECNICO[m.rol]}</p>
                  <strong>{m.nombre}</strong>
                </div>
              ))}
            </div>
          ) : (
            <p className="adm-vacio">Sin cuerpo técnico registrado.</p>
          )}
          <button type="button" className="adm-dorado" onClick={() => setHoja('cuerpo')}>
            {cuerpo.length ? 'Editar cuerpo técnico' : 'Agregar cuerpo técnico'}
          </button>
        </div>
      )}
      {hoja === 'equipo' && <FormEquipo equipo={equipo} onCerrar={cerrar} />}
      {hoja === 'agregar' && <AltaJugador equipo={equipo} onCerrar={cerrar} />}
      {hoja === 'listin' && <PegarLista equipo={equipo} onCerrar={cerrar} />}
      {hoja === 'cuerpo' && <FormCuerpoTecnico equipo={equipo} onCerrar={cerrar} />}
      {hoja && typeof hoja === 'object' && <FormJugador key={hoja.id} equipo={equipo} jugador={hoja} onCerrar={cerrar} />}
    </>
  )
}

const detalleJugador = (j: Pick<Jugador, 'posicion' | 'menor'>) => [j.posicion && POSICIONES[j.posicion], textoEdad(j.menor)].filter(Boolean).join(' · ')

/** Alta de un jugador; con "Agregar otro", al guardar queda listo para el siguiente. */
function AltaJugador({ equipo, onCerrar }: { equipo: Equipo; onCerrar: () => void }) {
  const [turno, setTurno] = useState(0)
  return <FormJugador key={turno} equipo={equipo} seguido={turno > 0} onOtro={() => setTurno(turno + 1)} onCerrar={onCerrar} />
}

interface PropsJugador {
  equipo: Equipo
  jugador?: Jugador
  seguido?: boolean
  onOtro?: () => void
  onCerrar: () => void
}

function FormJugador({ equipo, jugador, seguido = false, onOtro, onCerrar }: PropsJugador) {
  const { torneo } = useTorneo()
  const { avisar } = useAdmin()
  const [id] = useState(() => jugador?.id ?? nuevoId(equipo.id))
  const [nombre, setNombre] = useState(jugador?.nombre ?? '')
  const [numero, setNumero] = useState(jugador?.numero === undefined ? '' : String(jugador.numero))
  const [posicion, setPosicion] = useState<Posicion | ''>(jugador?.posicion ?? '')
  const edadInicial = jugador?.menor === undefined ? '' : jugador.menor ? 'menor' : 'mayor'
  const [edad, setEdad] = useState(edadInicial)
  const [otroMas, setOtroMas] = useState(seguido)
  const [borrando, setBorrando] = useState(false)

  async function enviar() {
    const limpio = nombre.trim()
    const n = numero.trim() === '' ? undefined : Number(numero)
    if (!limpio) throw new ErrorValidacion('Escribe el nombre del jugador.')
    if (n !== undefined && (!Number.isInteger(n) || n < 0 || n > 99)) throw new ErrorValidacion('El número debe ser de 0 a 99.')
    const datos = { nombre: limpio, numero: n, posicion: posicion || undefined }
    const menor = edad ? edad === 'menor' : undefined
    await modificarTorneo(torneo.id, (t) => {
      const delEquipo = plantelDe(t, equipo.id).filter((j) => j.id !== id)
      if (n !== undefined && delEquipo.some((j) => j.numero === n)) throw new ErrorValidacion(`El número ${n} ya lo usa otro jugador del equipo.`)
      if (delEquipo.some((j) => normalizar(j.nombre) === normalizar(limpio))) throw new ErrorValidacion(`${limpio} ya está en el plantel.`)
      const otro = inscritoEnOtro(t, equipo.id, limpio, id)
      if (otro) throw new ErrorValidacion(`${limpio} ya está inscrito en ${otro} en este torneo.`)
      const existe = t.jugadores.some((j) => j.id === id)
      if (jugador && !existe) throw new ErrorValidacion('Este jugador ya no está en el plantel: se borró en otra sesión.')
      if (!t.equipos.some((e) => e.id === equipo.id)) throw new ErrorValidacion('Este equipo ya no existe: se borró en otra sesión.')
      return {
        jugadores: existe
          ? // Se arma de nuevo para poder quitar el número o la posición (Firestore omite los campos vacíos).
            t.jugadores.map((j) => (j.id === id ? { id: j.id, equipoId: j.equipoId, ...datos, menor: jugador && edad === edadInicial ? j.menor : menor } : j))
          : [...t.jugadores, { id, equipoId: equipo.id, ...datos, menor }],
      }
    })
    avisar(jugador ? 'Jugador actualizado' : `${limpio} agregado`)
  }

  if (borrando && jugador)
    return (
      <Confirmar
        key="borrar"
        titulo={`¿Borrar a ${jugador.nombre}?`}
        confirmar="Borrar jugador"
        destructiva
        bloqueo={tieneRegistros(torneo, id) && 'Tiene goles, asistencias o tarjetas registrados; no se puede borrar.'}
        onConfirmar={async () => {
          await modificarTorneo(torneo.id, (t) => {
            if (tieneRegistros(t, id)) throw new ErrorValidacion('Tiene goles, asistencias o tarjetas registrados; no se puede borrar.')
            return { jugadores: t.jugadores.filter((j) => j.id !== id) }
          })
          avisar('Jugador borrado')
        }}
        onCerrar={onCerrar}
      >
        <p>Sale del plantel de {equipo.nombre}. No se puede deshacer.</p>
      </Confirmar>
    )

  return (
    <HojaForm
      key="editar"
      titulo={jugador ? 'Editar jugador' : 'Agregar jugador'}
      guardar={jugador ? 'Guardar jugador' : 'Agregar jugador'}
      onEnviar={enviar}
      onExito={otroMas ? onOtro : undefined}
      onCerrar={onCerrar}
      pie={
        jugador && (
          <button type="button" className="hoja-quitar" onClick={() => setBorrando(true)}>
            Borrar jugador
          </button>
        )
      }
    >
      <p className="adm-nota">{equipo.nombre}</p>
      <label className="hoja-campo">
        <span>Nombre</span>
        <input data-foco value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={50} placeholder="Nombre y apellidos" />
      </label>
      <div className="adm-par">
        <label className="hoja-campo">
          <span>Dorsal (opcional)</span>
          <input type="number" inputMode="numeric" min={0} max={99} value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="–" />
        </label>
        <label className="hoja-campo">
          <span>Posición</span>
          <select value={posicion} onChange={(e) => setPosicion(e.target.value as Posicion | '')}>
            <option value="">Sin posición</option>
            {Object.entries(POSICIONES).map(([p, texto]) => (
              <option key={p} value={p}>
                {texto}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="hoja-campo">
        <span>Edad (solo la ve el administrador)</span>
        <select value={edad} onChange={(e) => setEdad(e.target.value)}>
          <option value="">Sin dato</option>
          <option value="menor">Menor de edad</option>
          <option value="mayor">Mayor de edad</option>
        </select>
      </label>
      {onOtro && (
        <label className="hoja-casilla">
          <input type="checkbox" checked={otroMas} onChange={(e) => setOtroMas(e.target.checked)} />
          Agregar otro al terminar
        </label>
      )}
    </HojaForm>
  )
}

function FormCuerpoTecnico({ equipo, onCerrar }: { equipo: Equipo; onCerrar: () => void }) {
  const { torneo } = useTorneo()
  const { avisar } = useAdmin()
  // Un campo por cada lugar del listín; si hay más miembros registrados (por ejemplo, un tercer auxiliar), se agregan al final.
  const [lugares] = useState(() => {
    const restantes = [...(equipo.cuerpoTecnico ?? [])]
    const base = LUGARES_CUERPO_TECNICO.map((rol) => {
      const i = restantes.findIndex((m) => m.rol === rol)
      return { rol, nombre: i >= 0 ? restantes.splice(i, 1)[0].nombre : '' }
    })
    return [...base, ...restantes]
  })
  const [nombres, setNombres] = useState(lugares.map((l) => l.nombre))
  return (
    <HojaForm
      titulo="Cuerpo técnico"
      guardar="Guardar cuerpo técnico"
      onEnviar={async () => {
        const cuerpoTecnico = lugares.map((l, i) => ({ rol: l.rol, nombre: nombres[i].trim() })).filter((m) => m.nombre)
        await modificarTorneo(torneo.id, (t) => ({
          equipos: t.equipos.map((eq) => (eq.id === equipo.id ? { ...eq, cuerpoTecnico: cuerpoTecnico.length ? cuerpoTecnico : undefined } : eq)),
        }))
        avisar('Cuerpo técnico guardado')
      }}
      onCerrar={onCerrar}
    >
      <p className="adm-nota">{equipo.nombre} · Deja vacío el lugar que no tenga a nadie.</p>
      {lugares.map((l, i) => (
        <label key={i} className="hoja-campo">
          <span>{ROLES_CUERPO_TECNICO[l.rol]}</span>
          <input value={nombres[i]} onChange={(e) => setNombres(nombres.map((n, j) => (j === i ? e.target.value : n)))} maxLength={50} placeholder="Nombre y apellidos" />
        </label>
      ))}
    </HojaForm>
  )
}

/** Marca los renglones que no se pueden agregar: ya inscritos, repetidos en la lista o con un dorsal ocupado. */
function revisarLista(t: Torneo, equipoId: string, renglones: DatosJugador[]) {
  const nombres = new Set(plantelDe(t, equipoId).map((j) => normalizar(j.nombre)))
  const numeros = new Set(plantelDe(t, equipoId).map((j) => j.numero))
  const enLista = new Set<string>()
  return renglones.map((r) => {
    const nombre = normalizar(r.nombre)
    const otro = inscritoEnOtro(t, equipoId, r.nombre)
    const problema = nombres.has(nombre)
      ? 'Ya está en el plantel'
      : enLista.has(nombre)
        ? 'Repetido en la lista'
        : otro
          ? `Ya está en ${otro}`
          : r.numero !== undefined && numeros.has(r.numero)
            ? `El dorsal ${r.numero} ya está ocupado`
            : ''
    enLista.add(nombre)
    if (!problema && r.numero !== undefined) numeros.add(r.numero)
    return { ...r, problema }
  })
}

function PegarLista({ equipo, onCerrar }: { equipo: Equipo; onCerrar: () => void }) {
  const { torneo } = useTorneo()
  const { avisar } = useAdmin()
  const [texto, setTexto] = useState('')
  const [conNumero, setConNumero] = useState(false)
  const { jugadores: renglones, cuerpo } = leerLista(texto, conNumero)
  const revisados = revisarLista(torneo, equipo.id, renglones)
  const nuevos = revisados.filter((r) => !r.problema)
  const conflictos = revisados.length - nuevos.length

  async function agregar() {
    if (!nuevos.length && !cuerpo.length) throw new ErrorValidacion('No hay jugadores nuevos para agregar.')
    await modificarTorneo(torneo.id, (t) => {
      if (revisarLista(t, equipo.id, renglones).filter((r) => !r.problema).length !== nuevos.length)
        throw new ErrorValidacion('El plantel cambió en otra sesión. Revisa de nuevo la lista antes de guardar.')
      return {
        // Si la lista trae cuerpo técnico, reemplaza al registrado.
        ...(cuerpo.length && { equipos: t.equipos.map((eq) => (eq.id === equipo.id ? { ...eq, cuerpoTecnico: cuerpo } : eq)) }),
        jugadores: [
          ...t.jugadores,
          ...nuevos.map((r) => ({ id: nuevoId(equipo.id), equipoId: equipo.id, nombre: r.nombre, numero: r.numero, posicion: r.posicion, menor: r.menor })),
        ],
      }
    })
    avisar([nuevos.length && cuantos(nuevos.length, 'jugador agregado', 'jugadores agregados'), cuerpo.length && 'cuerpo técnico guardado'].filter(Boolean).join(' y '))
  }

  return (
    <HojaForm
      titulo="Pegar listín"
      guardar={
        [nuevos.length && `Agregar ${jugadores(nuevos.length)}`, cuerpo.length && (nuevos.length ? 'guardar cuerpo técnico' : 'Guardar cuerpo técnico')].filter(Boolean).join(' y ') ||
        'Agregar jugadores'
      }
      bloqueo={!texto.trim() ? 'Pega la lista para revisarla antes de guardar.' : !nuevos.length && !cuerpo.length && 'No hay jugadores nuevos para agregar.'}
      onEnviar={agregar}
      onCerrar={onCerrar}
    >
      <label className="hoja-campo">
        <span>Un jugador por renglón. Puedes copiar la tabla del listín tal cual; “(M)” marca a un menor de edad.</span>
        <textarea data-foco value={texto} onChange={(e) => setTexto(e.target.value)} rows={7} placeholder={'Carlos Daniel Dzul Dzul\tPortero\nDavid Isaia Flores Pool\tDefensa'} />
      </label>
      <label className="hoja-casilla">
        <input type="checkbox" checked={conNumero} onChange={(e) => setConNumero(e.target.checked)} />
        La lista trae el número de camiseta
      </label>
      {revisados.length > 0 && (
        <div>
          <p role="status">
            <strong>
              {cuantos(nuevos.length, 'aceptado')} · {cuantos(conflictos, 'conflicto')}
            </strong>
            {conflictos > 0 && ' (no se agregan)'}
          </p>
          {revisados.map((r, i) => (
            <div key={i} className="adm-previa-fila">
              <strong>{r.nombre}</strong>
              <span className={r.problema ? 'adm-problema' : 'adm-hallado'}>
                {r.problema || ['Listo para agregar', r.numero !== undefined && `#${r.numero}`, detalleJugador(r)].filter(Boolean).join(' · ')}
              </span>
            </div>
          ))}
        </div>
      )}
      {cuerpo.length > 0 && (
        <div>
          <p>
            <strong>Cuerpo técnico de la lista</strong>
          </p>
          {cuerpo.map((m, i) => (
            <p key={i} className="adm-nota">
              {ROLES_CUERPO_TECNICO[m.rol]}: {m.nombre}
            </p>
          ))}
          {!!equipo.cuerpoTecnico?.length && (
            <p className="adm-alerta">Se reemplazará el cuerpo técnico por esta lista. Hoy están: {equipo.cuerpoTecnico.map((m) => m.nombre).join(', ')}.</p>
          )}
        </div>
      )}
    </HojaForm>
  )
}
