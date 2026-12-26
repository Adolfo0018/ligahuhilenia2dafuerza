import { useState, type FormEvent } from 'react'
import { useTorneo } from '../../lib/contexto'
import { borrarSolicitudes, pedirAltas, pedirBaja, useSolicitudesDeEquipo } from '../../lib/delegados'
import { POSICIONES, porNumero } from '../../lib/formato'
import type { DatosJugador, Equipo, Jugador, Posicion, Solicitud } from '../../types'
import { ErrorValidacion } from '../useGuardado'
import { coincide, leerNumero, problemaDeAlta, revisarLista } from './altas'
import { Hoja } from './Hoja'
import { HojaConfirmar } from './HojaConfirmar'
import { useOperacion } from './useOperacion'

type Abierta = { que: 'alta' | 'lista' } | { que: 'ficha'; id: string } | { que: 'solicitud'; solicitud: Solicitud }

const cuantas = (n: number, una: string, varias: string) => `${n} ${n === 1 ? una : varias}`

export function PlantelDelegado({ equipo, uid }: { equipo: Equipo; uid: string }) {
  const { torneo } = useTorneo()
  const { datos, error } = useSolicitudesDeEquipo(torneo.id, equipo.id)
  const [pestana, setPestana] = useState<'jugadores' | 'solicitudes'>('jugadores')
  const [busqueda, setBusqueda] = useState('')
  const [abierta, setAbierta] = useState<Abierta | null>(null)
  const [hecho, setHecho] = useState('')

  const solicitudes = [...(datos ?? [])].sort((a, b) => Number(a.estado === 'rechazada') - Number(b.estado === 'rechazada') || (b.creadoEn ?? 0) - (a.creadoEn ?? 0))
  const pendientes = solicitudes.filter((s) => s.estado === 'pendiente').length
  const rechazadas = solicitudes.length - pendientes
  // Sin las solicitudes no se puede saber qué ya está pedido: no se piden altas ni bajas a ciegas.
  const sinLeer = !datos || error
  const jugadores = torneo.jugadores.filter((j) => j.equipoId === equipo.id).sort(porNumero)
  const visibles = jugadores.filter((j) => coincide(j, busqueda))
  const bajaDe = (id: string) => solicitudes.find((s) => s.tipo === 'baja' && s.jugadorId === id && s.estado === 'pendiente')
  const abrir = (a: Abierta) => {
    setHecho('')
    setAbierta(a)
  }
  const cerrar = () => setAbierta(null)
  const contadores = `${cuantas(pendientes, 'pendiente', 'pendientes')} · ${cuantas(rechazadas, 'rechazada', 'rechazadas')}`
  const enFicha = abierta?.que === 'ficha' ? jugadores.find((j) => j.id === abierta.id) : undefined

  return (
    <>
      <h2 className="dlg-banda">Plantel de {equipo.nombre}</h2>
      <div className="dlg-cuerpo">
        <div className="dlg-dos">
          <button type="button" className="dlg-dorado" disabled={sinLeer} onClick={() => abrir({ que: 'alta' })}>
            + Pedir alta
          </button>
          <button type="button" className="dlg-suave" disabled={sinLeer} onClick={() => abrir({ que: 'lista' })}>
            Pegar lista
          </button>
        </div>
        <div className="dlg-pestanas" role="group" aria-label="Plantel">
          <button type="button" aria-pressed={pestana === 'jugadores'} onClick={() => setPestana('jugadores')}>
            Jugadores · {jugadores.length}
          </button>
          <button type="button" aria-pressed={pestana === 'solicitudes'} onClick={() => setPestana('solicitudes')}>
            Solicitudes{datos && !error ? ` · ${solicitudes.length}` : ''}
          </button>
        </div>
        {hecho && (
          <p className="mensaje mensaje-ok" role="status">
            {hecho}
          </p>
        )}
        {error && <p className="mensaje mensaje-error">No se pudieron leer tus solicitudes. Recarga la página; si sigue igual, avisa al administrador.</p>}

        {pestana === 'jugadores' ? (
          <section className="dlg-bloque">
            {solicitudes.length > 0 && (
              <button type="button" className="dlg-contadores" onClick={() => setPestana('solicitudes')}>
                {contadores} <span aria-hidden="true">→</span>
              </button>
            )}
            <h3 className="dlg-titulo">Plantel aprobado · {jugadores.length}</h3>
            {jugadores.length > 0 && (
              <input
                type="search"
                className="dlg-buscar"
                aria-label="Buscar jugador por nombre o número"
                placeholder="Buscar por nombre o número"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
              />
            )}
            {busqueda.trim() && (
              <p className="nota" role="status">
                {visibles.length ? `${visibles.length} de ${jugadores.length} jugadores` : `Ningún jugador coincide con “${busqueda.trim()}”.`}
              </p>
            )}
            {!jugadores.length && <p className="vacio">Tu equipo todavía no tiene jugadores aprobados. Pide sus altas con los botones de arriba.</p>}
            <ul className="dlg-lista">
              {visibles.map((j) => (
                <li key={j.id} className="dlg-evento">
                  <span className="dlg-orden">
                    {j.numero ?? (
                      <>
                        <span aria-hidden="true">–</span>
                        <span className="sr-only">Sin número</span>
                      </>
                    )}
                  </span>
                  <div>
                    <strong>{j.nombre}</strong>
                    <span>{j.posicion ? POSICIONES[j.posicion] : 'Sin posición'}</span>
                  </div>
                  <button type="button" className={bajaDe(j.id) ? 'dlg-baja' : 'dlg-enlace'} aria-label={`${bajaDe(j.id) ? 'Baja pendiente' : 'Ver ficha'} de ${j.nombre}`} onClick={() => abrir({ que: 'ficha', id: j.id })}>
                    {bajaDe(j.id) ? 'Baja pendiente' : 'Ver ficha'}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <section className="dlg-bloque">
            <h3 className="dlg-titulo">Solicitudes</h3>
            {!datos && <p className="vacio">Cargando solicitudes…</p>}
            {datos && !error && <p className="nota">{solicitudes.length ? contadores : 'No tienes solicitudes. Las aprobadas pasan al plantel.'}</p>}
            <ul className="dlg-lista">
              {solicitudes.map((s) => (
                <li key={s.id} className="dlg-evento">
                  <span className={`dlg-orden ${s.estado === 'rechazada' ? 'dlg-orden-rechazada' : 'dlg-orden-pendiente'}`} aria-hidden="true">
                    {s.tipo === 'alta' ? '+' : '−'}
                  </span>
                  <div>
                    <strong>{nombreDe(s, torneo.jugadores)}</strong>
                    <span className={s.estado === 'rechazada' ? 'dlg-rechazada' : undefined}>
                      {[s.tipo === 'alta' ? 'Alta' : 'Baja', s.estado === 'rechazada' ? 'Rechazada' : 'Pendiente', s.datos?.numero !== undefined && `N.º ${s.datos.numero}`, s.datos?.posicion && POSICIONES[s.datos.posicion]]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="dlg-enlace"
                    aria-label={`${s.estado === 'rechazada' ? 'Descartar' : 'Cancelar'} ${s.tipo} de ${nombreDe(s, torneo.jugadores)}`}
                    onClick={() => abrir({ que: 'solicitud', solicitud: s })}
                  >
                    {s.estado === 'rechazada' ? 'Descartar' : 'Cancelar'}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="nota">El administrador revisa cada solicitud. Las bajas pendientes siguen en el plantel.</p>
      </div>

      {abierta?.que === 'alta' && <HojaAlta equipo={equipo} uid={uid} solicitudes={solicitudes} onHecho={setHecho} onCerrar={cerrar} />}
      {abierta?.que === 'lista' && <HojaLista equipo={equipo} uid={uid} solicitudes={solicitudes} onHecho={setHecho} onCerrar={cerrar} />}
      {abierta?.que === 'ficha' && (
        <HojaFicha
          jugador={enFicha}
          baja={bajaDe(abierta.id)}
          sinLeer={sinLeer}
          onPedir={async (j) => {
            if (bajaDe(j.id)) throw new ErrorValidacion('La baja de este jugador ya está pedida.')
            await pedirBaja(torneo.id, equipo.id, uid, j.id)
            setHecho(`Baja de ${j.nombre} pedida`)
          }}
          onCancelar={(s) => setAbierta({ que: 'solicitud', solicitud: s })}
          onCerrar={cerrar}
        />
      )}
      {abierta?.que === 'solicitud' && (
        <HojaSolicitud
          key={abierta.solicitud.id}
          vista={abierta.solicitud}
          actual={solicitudes.find((s) => s.id === abierta.solicitud.id)}
          nombre={nombreDe(abierta.solicitud, torneo.jugadores)}
          onHecho={setHecho}
          onCerrar={cerrar}
        />
      )}
    </>
  )
}

const nombreDe = (s: Solicitud, jugadores: Jugador[]) => (s.tipo === 'alta' ? s.datos?.nombre : jugadores.find((j) => j.id === s.jugadorId)?.nombre) ?? 'Jugador'

function HojaFicha({ jugador, baja, sinLeer, onPedir, onCancelar, onCerrar }: {
  jugador?: Jugador
  baja?: Solicitud
  sinLeer: boolean
  onPedir: (j: Jugador) => Promise<unknown>
  onCancelar: (s: Solicitud) => void
  onCerrar: () => void
}) {
  const { operar, guardando, aviso } = useOperacion()
  if (!jugador)
    return (
      <Hoja titulo="Jugador" onCerrar={onCerrar}>
        <p>Este jugador ya no está en el plantel.</p>
        <button type="button" className="hoja-secundario" onClick={onCerrar}>
          Cerrar
        </button>
      </Hoja>
    )
  return (
    <Hoja titulo={jugador.nombre} ocupada={guardando} onCerrar={onCerrar}>
      <p>{[jugador.numero === undefined ? 'Sin número' : `N.º ${jugador.numero}`, jugador.posicion ? POSICIONES[jugador.posicion] : 'Sin posición'].join(' · ')}</p>
      <p className="hoja-nota">
        {baja ? 'Baja pendiente. Sigue en el plantel hasta que el administrador la apruebe.' : 'Si pides su baja, seguirá en el plantel hasta que el administrador la apruebe.'}
      </p>
      {aviso}
      {baja ? (
        <button type="button" className="hoja-quitar" onClick={() => onCancelar(baja)}>
          Cancelar solicitud de baja
        </button>
      ) : (
        <button
          type="button"
          className="hoja-principal hoja-destructiva"
          disabled={guardando || sinLeer}
          onClick={async () => {
            if (await operar(() => onPedir(jugador))) onCerrar()
          }}
        >
          Confirmar solicitud de baja
        </button>
      )}
      <button type="button" className="hoja-secundario" onClick={onCerrar} disabled={guardando}>
        Volver
      </button>
    </Hoja>
  )
}

function HojaSolicitud({ vista, actual, nombre, onHecho, onCerrar }: { vista: Solicitud; actual?: Solicitud; nombre: string; onHecho: (texto: string) => void; onCerrar: () => void }) {
  const rechazada = (actual ?? vista).estado === 'rechazada'
  const tipo = vista.tipo === 'alta' ? 'Alta' : 'Baja'
  return (
    <HojaConfirmar
      titulo={rechazada ? '¿Descartar el rechazo?' : '¿Cancelar la solicitud?'}
      confirmar={rechazada ? 'Descartar' : 'Sí, cancelar solicitud'}
      cancelar="Volver"
      destructiva
      bloqueo={!actual && 'El administrador ya la resolvió.'}
      onConfirmar={async () => {
        await borrarSolicitudes([vista.id])
        onHecho(rechazada ? 'Rechazo descartado' : `${tipo} de ${nombre} cancelada`)
      }}
      onCerrar={onCerrar}
    >
      <p>
        {tipo} de <strong>{nombre}</strong>
      </p>
      {rechazada && <p>Solo quita el aviso. Después puedes volver a pedirla.</p>}
    </HojaConfirmar>
  )
}

interface PropsAlta {
  equipo: Equipo
  uid: string
  solicitudes: Solicitud[]
  onHecho: (texto: string) => void
  onCerrar: () => void
}

function HojaAlta({ equipo, uid, solicitudes, onHecho, onCerrar }: PropsAlta) {
  const { torneo } = useTorneo()
  const [nombre, setNombre] = useState('')
  const [numero, setNumero] = useState('')
  const [posicion, setPosicion] = useState<Posicion | ''>('')
  const [menor, setMenor] = useState(false)
  const { operar, fallar, guardando, aviso } = useOperacion()

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const limpio = nombre.replace(/\s+/g, ' ').trim()
    const n = leerNumero(numero)
    if (!limpio) return fallar('Escribe el nombre del jugador.')
    if (n === null) return fallar('El número debe ser un entero de 0 a 99.')
    const problema = problemaDeAlta(torneo, equipo, limpio, solicitudes)
    if (problema) return fallar(`${limpio}: ${problema[0].toLowerCase()}${problema.slice(1)}.`)
    const datos: DatosJugador = { nombre: limpio, numero: n, posicion: posicion || undefined, menor: menor || undefined }
    if (await operar(() => pedirAltas(torneo.id, equipo.id, uid, [datos]))) {
      onHecho(`Alta de ${limpio} pedida`)
      onCerrar()
    }
  }

  return (
    <Hoja titulo="Pedir alta" ocupada={guardando} onCerrar={onCerrar}>
      <form className="hoja-formulario" onSubmit={enviar} noValidate>
        <label className="hoja-campo">
          <span>Nombre y apellidos</span>
          <input data-foco value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={50} autoComplete="off" required />
        </label>
        <div className="hoja-fila">
          <label className="hoja-campo">
            <span>Número (opcional)</span>
            <input inputMode="numeric" value={numero} onChange={(e) => setNumero(e.target.value)} maxLength={4} placeholder="0 a 99" />
          </label>
          <label className="hoja-campo">
            <span>Posición</span>
            <select value={posicion} onChange={(e) => setPosicion(e.target.value as Posicion | '')}>
              <option value="">Sin posición</option>
              {Object.entries(POSICIONES).map(([id, texto]) => (
                <option key={id} value={id}>
                  {texto}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="hoja-casilla">
          <input type="checkbox" checked={menor} onChange={(e) => setMenor(e.target.checked)} />
          Es menor de edad
        </label>
        <p className="nota">Ese dato solo lo recibe el administrador; no se publica.</p>
        {aviso}
        <button type="submit" className="hoja-principal" disabled={guardando}>
          Pedir alta
        </button>
        <button type="button" className="hoja-secundario" onClick={onCerrar} disabled={guardando}>
          Cancelar
        </button>
      </form>
    </Hoja>
  )
}

function HojaLista({ equipo, uid, solicitudes, onHecho, onCerrar }: PropsAlta) {
  const { torneo } = useTorneo()
  const [texto, setTexto] = useState('')
  const [conNumero, setConNumero] = useState(false)
  const { operar, guardando, aviso } = useOperacion()
  const entradas = revisarLista(texto, conNumero, torneo, equipo, solicitudes)
  const altas = entradas.flatMap((e) => (e.datos && !e.problema ? [e.datos] : []))
  const omitidas = entradas.filter((e) => e.problema)
  const menores = altas.filter((d) => d.menor).length

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (await operar(() => pedirAltas(torneo.id, equipo.id, uid, altas))) {
      onHecho(cuantas(altas.length, 'alta pedida', 'altas pedidas'))
      onCerrar()
    }
  }

  return (
    <Hoja titulo="Pegar lista" ocupada={guardando} onCerrar={onCerrar}>
      <form className="hoja-formulario" onSubmit={enviar}>
        <label className="hoja-campo">
          <span>Un jugador por renglón</span>
          <textarea data-foco value={texto} onChange={(e) => setTexto(e.target.value)} rows={5} />
        </label>
        <p className="nota">“(M)” marca a un menor de edad; ese dato solo lo recibe el administrador.</p>
        <label className="hoja-casilla">
          <input type="checkbox" checked={conNumero} onChange={(e) => setConNumero(e.target.checked)} />
          La lista trae el número de camiseta
        </label>
        {entradas.length > 0 && (
          <div className="hoja-resumen" aria-live="polite">
            <h3>{altas.length ? `Se ${altas.length === 1 ? 'pide 1 alta' : `piden ${altas.length} altas`}` : 'No hay altas que pedir'}</h3>
            <ul>
              {altas.map((d, i) => (
                <li key={i}>
                  <strong>{d.numero === undefined ? d.nombre : `${d.numero} · ${d.nombre}`}</strong> <span>{d.posicion && POSICIONES[d.posicion]}</span>
                </li>
              ))}
            </ul>
            {menores > 0 && <p className="nota">{cuantas(menores, 'renglón trae', 'renglones traen')} la marca “(M)”.</p>}
            {omitidas.length > 0 && (
              <>
                <h3>{omitidas.length === 1 ? 'Se omite 1 renglón' : `Se omiten ${omitidas.length} renglones`}</h3>
                <ul className="hoja-omitidas">
                  {omitidas.map((e, i) => (
                    <li key={i}>
                      <strong>{e.texto}</strong> <span>{e.problema}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
        {aviso}
        <button type="submit" className="hoja-principal" disabled={guardando || !altas.length}>
          {altas.length === 1 ? 'Pedir 1 alta' : `Pedir ${altas.length} altas`}
        </button>
        <button type="button" className="hoja-secundario" onClick={onCerrar} disabled={guardando}>
          Cancelar
        </button>
      </form>
    </Hoja>
  )
}
