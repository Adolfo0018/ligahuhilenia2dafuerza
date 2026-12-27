import { useEffect, useState } from 'react'
import { AnunciosRegulares, LogoAnuncio, PatrocinadorOficial } from '../components/Publicidad'
import { useTorneo } from '../lib/contexto'
import { fechaSinHora, huella } from '../lib/formato'
import { RONDAS } from '../lib/liguilla'
import { jornadaActual } from '../lib/partidos'
import {
  anunciosDe,
  borrarAnuncio,
  cambiarEstadoAnuncio,
  cambiarPago,
  ConflictoAnuncio,
  editarAnuncio,
  enlaceSeguro,
  espacioDe,
  espacioJornada,
  esLiguilla,
  guardarAnuncio,
  hoyLocal,
  LOGOS,
  moverAnuncio,
  nombreEspacio,
  partidosDeEspacio,
  publicidadDe,
  ubicacion,
  useCobros,
  vigencia,
  type CampoAnuncio,
  type CargaCobros,
  type Espacio,
  type VersionAnuncio,
} from '../lib/publicidad'
import type { Anuncio, Cobro, TipoAnuncio, Torneo } from '../types'
import { useAdmin } from './contexto'
import { Hoja } from './delegado/Hoja'
import { BotonMas, Confirmar, Etiqueta, HojaForm, HojaMenu, LineaTorneo, useAccion, type TonoEtiqueta } from './piezas'
import { ErrorValidacion } from './useGuardado'
import { nuevoId } from './utilidades'

const ESTADOS: Record<Anuncio['estado'], { texto: string; tono?: TonoEtiqueta }> = {
  borrador: { texto: 'Borrador', tono: 'ambar' },
  publicado: { texto: 'Publicado', tono: 'publicado' },
  retirado: { texto: 'Retirado' },
}
const pesos = (n: number) => n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 2 })
const SIN_COBROS = 'No se pudieron leer los cobros. Para no perder importes, espera a que carguen o recarga la página.'

/** Días con partido de la jornada o ronda (en liguilla, ida y vuelta), para proponer la vigencia. */
function vigenciaSugerida(t: Torneo, espacio: Espacio) {
  const hoy = hoyLocal()
  const dias = partidosDeEspacio(t, espacio).filter((p) => p.fecha).map((p) => p.fecha.slice(0, 10)).sort()
  const ultimo = dias.at(-1)
  if (ultimo && ultimo >= hoy) return { inicio: hoy, fin: ultimo }
  const margen = esLiguilla(espacio) ? 14 : 7
  return { inicio: hoy, fin: new Date(Date.now() + margen * 86400000).toLocaleDateString('sv-SE') }
}

/** Al abrir: la ronda de liguilla más avanzada que ya tenga partidos, o la jornada actual. */
function espacioInicial(t: Torneo): Espacio {
  const ronda = [...RONDAS].reverse().find((r) => t.partidos.some((p) => p.ronda === r.id))
  return t.estado !== 'regular' && ronda ? ronda.id : espacioJornada(jornadaActual(t))
}

function jornadasDe(t: Torneo): Espacio[] {
  const total = Math.max(1, ...t.partidos.filter((p) => p.fase === 'regular').map((p) => p.jornada ?? 1))
  return Array.from({ length: total }, (_, i) => espacioJornada(i + 1))
}

/** Espacio que sigue: la siguiente jornada, la siguiente ronda, o el mismo si ya es el último. */
function siguienteEspacio(t: Torneo, actual: Espacio): Espacio {
  const todos = [...jornadasDe(t), ...RONDAS.map((r) => r.id)]
  return todos[Math.min(todos.length - 1, todos.indexOf(actual) + 1)] ?? actual
}

/** Jornadas del torneo y rondas de liguilla. Las rondas se pueden vender aunque la liguilla aún no se genere. */
function OpcionesEspacio() {
  const { torneo } = useTorneo()
  return (
    <>
      <optgroup label="Fase regular">
        {jornadasDe(torneo).map((e) => (
          <option key={e} value={e}>
            {nombreEspacio(e)}
          </option>
        ))}
      </optgroup>
      <optgroup label="Liguilla">
        {RONDAS.map((r) => (
          <option key={r.id} value={r.id}>
            {r.nombre}
          </option>
        ))}
      </optgroup>
    </>
  )
}

/** Publicidad por jornada y por ronda de liguilla: un patrocinador oficial y los anuncios regulares que se quiera. */
export function SeccionPublicidad() {
  const { torneo } = useTorneo()
  const [espacio, setEspacio] = useState(() => espacioInicial(torneo))
  const [hoja, setHoja] = useState<TipoAnuncio | 'publica' | null>(null)
  /** Como estaba al abrirlo. Va aquí y no en su tarjeta: si otra sesión lo retira o lo borra, la tarjeta se va y se perdería lo escrito. */
  const [editando, setEditando] = useState<Anuncio | null>(null)
  const carga = useCobros(torneo.id)
  const { oficial, regulares, oficialesRetirados } = anunciosDe(torneo, espacio)
  const activos = regulares.filter((a) => a.estado !== 'retirado')
  const retirados = [...oficialesRetirados, ...regulares.filter((a) => a.estado === 'retirado')]
  const vacia = esLiguilla(espacio) && !partidosDeEspacio(torneo, espacio).length
  const sumar = (pagado: boolean) =>
    carga.estado === 'listo'
      ? pesos([oficial, ...activos].reduce((s, a) => s + (a && carga.cobros[a.id]?.pagado === pagado ? carga.cobros[a.id].importe : 0), 0))
      : '—'
  const cerrar = () => setHoja(null)
  const tarjeta = (a: Anuncio, i = 0, grupo: Anuncio[] = []) => (
    <TarjetaAnuncio key={a.id} anuncio={a} carga={carga} oficialOcupado={!!oficial && oficial.id !== a.id} vacia={vacia} onEditar={() => setEditando(a)} mover={{ arriba: i > 0, abajo: i < grupo.length - 1 }} />
  )

  return (
    <>
      <LineaTorneo />
      <div className="adm-fila">
        <h2 className="adm-titulo">Publicidad</h2>
        <button type="button" className="adm-suave" onClick={() => setHoja('regular')}>
          + Anuncio
        </button>
      </div>
      <div className="adm-espacio">
        <select aria-label="Jornada o ronda" value={espacio} onChange={(e) => setEspacio(e.target.value)}>
          <OpcionesEspacio />
        </select>
        <button type="button" className="adm-suave" onClick={() => setHoja('publica')}>
          Vista pública
        </button>
      </div>
      <div className="adm-lista">
        <div className="adm-totales" aria-label={`Cobros de ${nombreEspacio(espacio)}`}>
          <div>
            Pagado · MXN<strong>{sumar(true)}</strong>
          </div>
          <div>
            Pendiente · MXN<strong>{sumar(false)}</strong>
          </div>
        </div>
        {carga.estado === 'error' && (
          <p className="mensaje mensaje-error" role="alert">
            {SIN_COBROS}
          </p>
        )}
        {vacia && <p className="adm-alerta">Ronda sin partidos. Los anuncios publicados aparecerán al generar la ronda si están vigentes.</p>}

        <div className="adm-fila adm-bloque-fila">
          <h3 className="adm-subtitulo">Patrocinador oficial</h3>
          <Etiqueta tono={oficial ? 'revisar' : 'publicado'}>{oficial ? 'Ocupado' : 'Libre'}</Etiqueta>
        </div>
        {oficial ? (
          tarjeta(oficial)
        ) : (
          <button type="button" className="adm-dorado" onClick={() => setHoja('oficial')}>
            Agregar patrocinador
          </button>
        )}

        <h3 className="adm-subtitulo adm-bloque-fila">
          Anuncios regulares <span className="adm-cuantos">{activos.length}</span>
        </h3>
        {activos.map(tarjeta)}
        {!activos.length && <p className="adm-vacio">No hay anuncios regulares en {esLiguilla(espacio) ? 'esta ronda' : 'esta jornada'}.</p>}

        {retirados.length > 0 && (
          <details>
            <summary>Retirados ({retirados.length})</summary>
            <div className="adm-lista">{retirados.map((a) => tarjeta(a))}</div>
          </details>
        )}
        <p className="adm-nota">Los totales incluyen borradores y excluyen retirados. Solo el administrador ve los cobros.</p>
      </div>
      {(hoja === 'oficial' || hoja === 'regular') && <FormAnuncio espacio={espacio} tipoInicial={hoja} carga={carga} onCerrar={cerrar} />}
      {editando && <FormAnuncio espacio={espacioDe(editando)} anuncio={editando} tipoInicial={editando.tipo} carga={carga} onCerrar={() => setEditando(null)} />}
      {hoja === 'publica' && <VistaPublica espacio={espacio} vacia={vacia} onCerrar={cerrar} />}
    </>
  )
}

/** Lo mismo que ve el público en esa jornada o ronda: publicados y vigentes, sin importes. */
function VistaPublica({ espacio, vacia, onCerrar }: { espacio: Espacio; vacia: boolean; onCerrar: () => void }) {
  const { torneo } = useTorneo()
  const { oficial, regulares } = publicidadDe(torneo, espacio)
  return (
    <Hoja titulo={`Vista pública · ${nombreEspacio(espacio)}`} onCerrar={onCerrar}>
      {vacia && <p className="adm-alerta">Ronda sin partidos: nada de esto se ve todavía en el sitio. Aparecerá al generar la ronda.</p>}
      {oficial && <PatrocinadorOficial anuncio={oficial} />}
      <AnunciosRegulares anuncios={regulares} />
      {!oficial && !regulares.length && <p className="adm-vacio">El público no ve publicidad aquí hoy.</p>}
      <button type="button" className="hoja-secundario" onClick={onCerrar}>
        Cerrar
      </button>
    </Hoja>
  )
}

function visibilidad(a: Anuncio, vacia: boolean): { texto: string; tono?: TonoEtiqueta } {
  if (a.estado !== 'publicado') return { texto: 'Oculto' }
  const v = vigencia(a)
  if (v === 'programado') return { texto: 'Próximamente', tono: 'ambar' }
  if (v === 'vencido') return { texto: 'Vencido', tono: 'vencido' }
  return vacia ? { texto: 'Sin partidos', tono: 'ambar' } : { texto: 'Visible', tono: 'vivo' }
}

interface PropsTarjeta {
  anuncio: Anuncio
  carga: CargaCobros
  /** El espacio ya tiene otro patrocinador oficial. */
  oficialOcupado: boolean
  vacia: boolean
  onEditar: () => void
  mover: { arriba: boolean; abajo: boolean }
}

function TarjetaAnuncio({ anuncio: a, carga, oficialOcupado, vacia, onEditar, mover }: PropsTarjeta) {
  const { torneo } = useTorneo()
  const { avisar } = useAdmin()
  const { operar, aviso, guardando } = useAccion()
  const [hoja, setHoja] = useState<'menu' | 'publicar' | 'retirar' | 'pago' | 'copiar' | 'borrar' | null>(null)
  /** Lo que se eligió en el menú: no cambia aunque otra sesión registre el pago con la hoja abierta. */
  const [pagar, setPagar] = useState(false)
  const cobro = carga.estado === 'listo' ? carga.cobros[a.id] : undefined
  const ve = visibilidad(a, vacia)
  const cerrar = () => setHoja(null)
  const ordenar = (paso: -1 | 1) => operar(() => moverAnuncio(torneo.id, a.id, paso), 'Orden actualizado')
  const guardarEstado = async (estado: Anuncio['estado'], texto: string) => {
    await cambiarEstadoAnuncio(torneo.id, a.id, estado)
    avisar(texto)
  }

  return (
    <article className={a.tipo === 'oficial' ? 'adm-tarjeta adm-oficial' : 'adm-tarjeta'}>
      <div className="adm-marca">
        <LogoAnuncio anuncio={a} />
        <div>
          <strong>{a.negocio}</strong>
          <small>
            {fechaSinHora(a.inicio)} – {fechaSinHora(a.fin)}
          </small>
        </div>
      </div>
      <div className="adm-etiquetas">
        <Etiqueta tono={ESTADOS[a.estado].tono}>{ESTADOS[a.estado].texto}</Etiqueta>
        <Etiqueta tono={ve.tono}>{ve.texto}</Etiqueta>
      </div>
      <p>
        {carga.estado === 'error' ? (
          'Importe no disponible'
        ) : carga.estado === 'cargando' ? (
          'Cargando importe…'
        ) : cobro ? (
          <>
            {pesos(cobro.importe)} · <strong className={cobro.pagado ? 'adm-bien' : 'adm-falta'}>{cobro.pagado ? 'Pagado' : 'Pendiente'}</strong>
          </>
        ) : (
          'Sin importe registrado'
        )}
      </p>
      {aviso}
      <div className="adm-acciones">
        {a.estado === 'publicado' ? (
          <button type="button" className="adm-suave" aria-label={`Editar ${a.negocio}`} onClick={onEditar}>
            Editar
          </button>
        ) : (
          <button type="button" className="adm-dorado" aria-label={`Publicar ${a.negocio}`} onClick={() => setHoja('publicar')}>
            Publicar
          </button>
        )}
        <BotonMas de={a.negocio} onClick={() => setHoja('menu')} />
      </div>

      {hoja === 'menu' && (
        <HojaMenu
          titulo={a.negocio}
          opciones={[
            { texto: 'Editar', alTocar: onEditar },
            cobro && {
              texto: cobro.pagado ? 'Marcar como pendiente' : 'Marcar como pagado',
              alTocar: () => {
                setPagar(!cobro.pagado)
                setHoja('pago')
              },
            },
            { texto: 'Copiar a otra jornada o ronda', alTocar: () => setHoja('copiar') },
            mover.arriba && !guardando && { texto: 'Subir', alTocar: () => ordenar(-1) },
            mover.abajo && !guardando && { texto: 'Bajar', alTocar: () => ordenar(1) },
            a.estado === 'publicado' ? { texto: 'Retirar', alTocar: () => setHoja('retirar') } : { texto: 'Publicar', alTocar: () => setHoja('publicar') },
            { texto: 'Borrar anuncio', peligro: true, alTocar: () => setHoja('borrar') },
          ]}
          onCerrar={cerrar}
        />
      )}
      {hoja === 'copiar' && <CopiarAnuncio anuncio={a} carga={carga} onCerrar={cerrar} />}
      {hoja === 'publicar' && (
        <Confirmar
          titulo="¿Publicar el anuncio?"
          confirmar="Publicar anuncio"
          bloqueo={a.tipo === 'oficial' && a.estado === 'retirado' && oficialOcupado && 'Este espacio ya tiene otro patrocinador oficial.'}
          onConfirmar={() => guardarEstado('publicado', ve.texto === 'Oculto' && vigencia(a) === 'vigente' && !vacia ? 'Publicado: ya se ve en el sitio' : 'Publicado; se verá cuando corresponda')}
          onCerrar={cerrar}
        >
          {a.tipo === 'oficial' ? <PatrocinadorOficial anuncio={a} /> : <AnunciosRegulares anuncios={[a]} />}
          <p>
            Del {fechaSinHora(a.inicio)} al {fechaSinHora(a.fin)} en {nombreEspacio(espacioDe(a))}. El estado de pago no cambia.
          </p>
          {vigencia(a) === 'vencido' && <p className="adm-alerta">Su vigencia ya terminó: no se verá hasta que cambies las fechas.</p>}
          {vigencia(a) === 'programado' && <p className="adm-alerta">Se verá a partir del {fechaSinHora(a.inicio)}.</p>}
          {vacia && <p className="adm-alerta">Ronda sin partidos: aparecerá al generar la ronda si está vigente.</p>}
        </Confirmar>
      )}
      {hoja === 'retirar' && (
        <Confirmar titulo="¿Retirar el anuncio?" confirmar="Retirar anuncio" destructiva onConfirmar={() => guardarEstado('retirado', 'Anuncio retirado')} onCerrar={cerrar}>
          <p>
            {a.negocio} deja de verse en el sitio{a.tipo === 'oficial' && ' y el espacio oficial queda libre'}. Puedes publicarlo otra vez desde “Retirados”.
          </p>
        </Confirmar>
      )}
      {hoja === 'pago' && cobro && (
        <Confirmar
          titulo={pagar ? '¿Marcar como pagado?' : '¿Marcar como pendiente?'}
          confirmar={pagar ? 'Marcar como pagado' : 'Marcar como pendiente'}
          bloqueo={cobro.pagado === pagar && `Ya está marcado como ${pagar ? 'pagado' : 'pendiente'}.`}
          onConfirmar={async () => {
            const { importe } = await cambiarPago(torneo.id, a.id, { pagado: pagar })
            avisar(`${pagar ? 'Pago registrado' : 'Pago pendiente'}${importe === cobro.importe ? '' : `. Otra sesión cambió el importe: ahora es ${pesos(importe)}`}`)
          }}
          onCerrar={cerrar}
        >
          <p>
            {a.negocio} · {pesos(cobro.importe)}. El pago no publica ni retira el anuncio.
          </p>
        </Confirmar>
      )}
      {hoja === 'borrar' && (
        <Confirmar
          titulo="¿Borrar el anuncio?"
          confirmar="Borrar anuncio"
          destructiva
          onConfirmar={async () => {
            await borrarAnuncio(torneo.id, a.id)
            avisar('Anuncio borrado')
          }}
          onCerrar={cerrar}
        >
          <p>Se borran {a.negocio} y su importe. No se puede deshacer; si solo quieres que no se vea, retíralo.</p>
        </Confirmar>
      )}
    </article>
  )
}

const FECHAS_AL_REVES = 'La fecha de fin no puede ser antes del inicio.'
const SIN_FECHAS = 'Captura la fecha de inicio y la de fin.'

/** Reutiliza el anuncio en otra jornada o ronda como borrador, con su propia vigencia y su propio cobro (pendiente). */
function CopiarAnuncio({ anuncio, carga, onCerrar }: { anuncio: Anuncio; carga: CargaCobros; onCerrar: () => void }) {
  const { torneo } = useTorneo()
  const { avisar } = useAdmin()
  const [id] = useState(() => nuevoId('an'))
  const [destino, setDestino] = useState(() => siguienteEspacio(torneo, espacioDe(anuncio)))
  const [fechas, setFechas] = useState(() => vigenciaSugerida(torneo, destino))
  const ocupado = anuncio.tipo === 'oficial' && anunciosDe(torneo, destino).oficial
  return (
    <HojaForm
      titulo="Copiar a otra jornada o ronda"
      guardar="Crear copia"
      bloqueo={
        carga.estado !== 'listo' ? SIN_COBROS : ocupado && ocupado.id !== id && `${nombreEspacio(destino)} ya tiene patrocinador oficial: ${ocupado.negocio}.`
      }
      onEnviar={async () => {
        if (!fechas.inicio || !fechas.fin) throw new ErrorValidacion(SIN_FECHAS)
        if (fechas.fin < fechas.inicio) throw new ErrorValidacion(FECHAS_AL_REVES)
        if (carga.estado !== 'listo') throw new ErrorValidacion(SIN_COBROS)
        const importe = carga.cobros[anuncio.id]?.importe ?? 0
        await guardarAnuncio(torneo.id, { ...anuncio, id, jornada: undefined, ronda: undefined, ...ubicacion(destino), ...fechas, estado: 'borrador' }, { importe, pagado: false })
        avisar(`Copiado a ${nombreEspacio(destino)} como borrador. Publícalo desde ahí.`)
      }}
      onCerrar={onCerrar}
    >
      <p>
        <strong>{anuncio.negocio}</strong>
      </p>
      <label className="hoja-campo">
        <span>Copiar a</span>
        <select
          value={destino}
          onChange={(e) => {
            setDestino(e.target.value)
            setFechas(vigenciaSugerida(torneo, e.target.value))
          }}
        >
          <OpcionesEspacio />
        </select>
      </label>
      <Fechas valor={fechas} onCambiar={setFechas} />
      <p className="adm-nota">Se crea como borrador con pago pendiente; publícalo cuando quieras.</p>
    </HojaForm>
  )
}

interface RangoFechas {
  inicio: string
  fin: string
}

function Fechas({ valor, onCambiar }: { valor: RangoFechas; onCambiar: (v: RangoFechas) => void }) {
  return (
    <div className="adm-par adm-par-fecha">
      <label className="hoja-campo">
        <span>Inicio</span>
        <input type="date" value={valor.inicio} onChange={(e) => onCambiar({ ...valor, inicio: e.target.value })} />
      </label>
      <label className="hoja-campo">
        <span>Fin</span>
        <input type="date" value={valor.fin} onChange={(e) => onCambiar({ ...valor, fin: e.target.value })} />
      </label>
    </div>
  )
}

interface PropsForm {
  espacio: Espacio
  anuncio?: Anuncio
  tipoInicial: TipoAnuncio
  carga: CargaCobros
  onCerrar: () => void
}

/** Hasta que los importes carguen no se puede capturar. Ya abierto, se queda con los que tenía: si dejan de leerse no se pierde lo escrito. */
function FormAnuncio(props: PropsForm) {
  const { carga } = props
  const [cobros, setCobros] = useState(carga.estado === 'listo' ? carga.cobros : null)
  if (!cobros && carga.estado === 'listo') setCobros(carga.cobros)
  if (cobros) return <CamposAnuncio {...props} cobro={props.anuncio && cobros[props.anuncio.id]} />
  return (
    <Hoja titulo={props.anuncio ? 'Editar anuncio' : 'Nuevo anuncio'} onCerrar={props.onCerrar}>
      <p className="adm-alerta">{props.carga.estado === 'cargando' ? 'Cargando los cobros…' : SIN_COBROS}</p>
      <button type="button" className="hoja-secundario" onClick={props.onCerrar}>
        Cerrar
      </button>
    </Hoja>
  )
}

const textoCobro = (c?: Cobro) => (c ? `${pesos(c.importe)} · ${c.pagado ? 'Pagado' : 'Pendiente'}` : 'Sin importe registrado')

const NOMBRES_CAMPOS: Partial<Record<CampoAnuncio, string>> = {
  tipo: 'Tipo de espacio',
  negocio: 'Negocio',
  logo: 'Logo',
  mensaje: 'Mensaje',
  enlace: 'Enlace',
  textoBoton: 'Texto del botón',
  inicio: 'Inicio',
  fin: 'Fin',
  cobro: 'Cobro',
}

function textoCampo({ anuncio, cobro }: VersionAnuncio, campo: CampoAnuncio): string {
  if (campo === 'cobro') return textoCobro(cobro)
  if (campo === 'tipo') return anuncio.tipo === 'oficial' ? 'Patrocinador oficial' : 'Anuncio regular'
  if (campo === 'inicio' || campo === 'fin') return fechaSinHora(anuncio[campo])
  return String(anuncio[campo] ?? 'Vacío')
}

function CamposAnuncio({ espacio, anuncio, cobro, tipoInicial, carga, onCerrar }: PropsForm & { cobro?: Cobro }) {
  const { torneo } = useTorneo()
  const { avisar } = useAdmin()
  /** Lo guardado contra lo que se compara: como estaba al abrir, más lo que ya se revisó de otra sesión. */
  const [visto, setVisto] = useState<VersionAnuncio | undefined>(anuncio && { anuncio, cobro })
  const [conflicto, setConflicto] = useState<ConflictoAnuncio | null>(null)
  const [id] = useState(() => anuncio?.id ?? nuevoId('an'))
  const [tipo, setTipo] = useState(tipoInicial)
  const [negocio, setNegocio] = useState(anuncio?.negocio ?? '')
  const [logo, setLogo] = useState(anuncio?.logo ?? '')
  const [mensaje, setMensaje] = useState(anuncio?.mensaje ?? '')
  const [enlace, setEnlace] = useState(anuncio?.enlace ?? '')
  const [textoBoton, setTextoBoton] = useState(anuncio?.textoBoton ?? '')
  const [fechas, setFechas] = useState<RangoFechas>(() => (anuncio ? { inicio: anuncio.inicio, fin: anuncio.fin } : vigenciaSugerida(torneo, espacio)))
  const [importe, setImporte] = useState(cobro ? String(cobro.importe) : '')
  const [pagado, setPagado] = useState(cobro?.pagado ?? false)
  const otroOficial = anunciosDe(torneo, espacio).oficial
  const oficialOcupado = !!otroOficial && otroOficial.id !== id
  const guardado = torneo.anuncios?.find((a) => a.id === id)
  const [aparecio, setAparecio] = useState(!!anuncio)
  useEffect(() => {
    if (guardado) setAparecio(true)
  }, [guardado])
  const borrado = aparecio && !guardado

  const borrador: Anuncio = {
    id,
    ...ubicacion(espacio),
    tipo,
    negocio: negocio.trim() || 'Nombre del negocio',
    logo: logo || undefined,
    mensaje: mensaje.trim() || undefined,
    enlace: enlace.trim() || undefined,
    textoBoton: tipo === 'oficial' ? textoBoton.trim() || undefined : undefined,
    ...fechas,
    orden: anuncio?.orden ?? 0,
    estado: guardado?.estado ?? anuncio?.estado ?? 'borrador',
  }
  const monto = importe.trim() ? Number(importe.replace(',', '.')) : 0
  /** Sin tocar, el importe es exactamente el que se leyó; si no había y no se captura, sigue sin haber. */
  const miCobro: Cobro | undefined =
    visto && !visto.cobro && !importe.trim() && !pagado
      ? undefined
      : { importe: importe === String(visto?.cobro?.importe) ? visto!.cobro!.importe : Math.round(monto * 100) / 100, pagado }
  const mio: VersionAnuncio = { anuncio: borrador, cobro: miCobro }
  const cobroVigente = anuncio && guardado && carga.estado === 'listo' ? carga.cobros[id] : undefined
  const cobroMovido = !!cobroVigente && !conflicto && ![huella(visto?.cobro), huella(miCobro)].includes(huella(cobroVigente))

  /** Resuelve solo lo que chocó; lo demás se sigue comparando con lo que se abrió. */
  function resolver({ vigente, campos }: ConflictoAnuncio, usarGuardado: boolean) {
    const choco = Object.fromEntries(campos.filter((c) => c !== 'cobro').map((c) => [c, vigente.anuncio[c as keyof Anuncio]]))
    setVisto({ anuncio: { ...visto!.anuncio, ...choco }, cobro: campos.includes('cobro') ? vigente.cobro : visto!.cobro })
    setConflicto(null)
    if (!usarGuardado) return
    const a = { ...borrador, negocio, ...choco }
    setTipo(a.tipo)
    setNegocio(a.negocio)
    setLogo(a.logo ?? '')
    setMensaje(a.mensaje ?? '')
    setEnlace(a.enlace ?? '')
    if (campos.includes('textoBoton')) setTextoBoton(a.textoBoton ?? '')
    setFechas({ inicio: a.inicio, fin: a.fin })
    if (!campos.includes('cobro')) return
    setImporte(vigente.cobro ? String(vigente.cobro.importe) : '')
    setPagado(vigente.cobro?.pagado ?? false)
  }

  async function enviar() {
    if (!negocio.trim()) throw new ErrorValidacion('Escribe el nombre del negocio.')
    if (enlace.trim() && !enlaceSeguro(enlace)) throw new ErrorValidacion('El enlace debe ser una página (https://…), un teléfono de WhatsApp de 10 dígitos, tel: o mailto:.')
    if (!fechas.inicio || !fechas.fin) throw new ErrorValidacion(SIN_FECHAS)
    if (fechas.fin < fechas.inicio) throw new ErrorValidacion(FECHAS_AL_REVES)
    if (!Number.isFinite(monto) || monto < 0) throw new ErrorValidacion('El importe debe ser un número en pesos, sin signo.')
    if (!visto) {
      await guardarAnuncio(torneo.id, borrador, miCobro!)
      return avisar('Anuncio guardado como borrador')
    }
    await editarAnuncio(torneo.id, visto, borrador, miCobro).catch((e) => {
      if (e instanceof ConflictoAnuncio) setConflicto(e)
      throw e
    })
    avisar('Anuncio actualizado')
  }

  return (
    <HojaForm
      titulo={anuncio ? 'Editar anuncio' : `Nuevo anuncio · ${nombreEspacio(espacio)}`}
      guardar={anuncio ? 'Guardar cambios' : 'Guardar como borrador'}
      bloqueo={borrado && 'Este anuncio se borró en otra sesión.'}
      onEnviar={enviar}
      onCerrar={onCerrar}
    >
      <label className="hoja-campo">
        <span>Negocio</span>
        <input value={negocio} maxLength={60} onChange={(e) => setNegocio(e.target.value)} />
      </label>
      <label className="hoja-campo">
        <span>Tipo de espacio</span>
        <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoAnuncio)}>
          <option value="oficial" disabled={oficialOcupado}>
            Patrocinador oficial{oficialOcupado ? ' (ocupado)' : ''}
          </option>
          <option value="regular">Anuncio regular</option>
        </select>
      </label>
      <label className="hoja-campo">
        <span>Logo</span>
        <select value={logo} onChange={(e) => setLogo(e.target.value)}>
          <option value="">Sin logo (iniciales)</option>
          {[...LOGOS.keys()].map((nombre) => (
            <option key={nombre} value={nombre}>
              {nombre}
            </option>
          ))}
          {logo && !LOGOS.has(logo) && <option value={logo}>{logo} (no está en el catálogo)</option>}
        </select>
      </label>
      <label className="hoja-campo">
        <span>Mensaje breve (opcional)</span>
        <input value={mensaje} maxLength={120} placeholder="Ej. Tacos y tortas · abierto todos los días" onChange={(e) => setMensaje(e.target.value)} />
      </label>
      <label className="hoja-campo">
        <span>Enlace (opcional)</span>
        <input value={enlace} maxLength={300} placeholder="WhatsApp de 10 dígitos o https://…" onChange={(e) => setEnlace(e.target.value)} />
      </label>
      {tipo === 'oficial' && (
        <label className="hoja-campo">
          <span>Texto del botón</span>
          <input value={textoBoton} maxLength={20} placeholder="Contactar" onChange={(e) => setTextoBoton(e.target.value)} />
        </label>
      )}
      <Fechas valor={fechas} onCambiar={setFechas} />
      <h3>Cobro · solo lo ven los administradores</h3>
      <div className="adm-par">
        <label className="hoja-campo">
          <span>Importe (MXN)</span>
          <input inputMode="decimal" value={importe} placeholder="0" onChange={(e) => setImporte(e.target.value)} />
        </label>
        <label className="hoja-campo">
          <span>Estado de pago</span>
          <select value={pagado ? 'pagado' : 'pendiente'} onChange={(e) => setPagado(e.target.value === 'pagado')}>
            <option value="pendiente">Pendiente</option>
            <option value="pagado">Pagado</option>
          </select>
        </label>
      </div>
      <p className="adm-nota">Marcar “Pagado” no publica el anuncio: se publica aparte con “Publicar”.</p>
      <h3>Vista previa</h3>
      {tipo === 'oficial' ? <PatrocinadorOficial anuncio={borrador} /> : <AnunciosRegulares anuncios={[borrador]} />}
      {anuncio && guardado && guardado.estado !== anuncio.estado && (
        <p className="adm-alerta">Otra sesión lo dejó como “{ESTADOS[guardado.estado].texto}”. Guardar no cambia eso.</p>
      )}
      {cobroMovido && <p className="adm-alerta">Otra sesión cambió el cobro: {textoCobro(cobroVigente)}. Si no lo editas aquí, se conserva.</p>}
      {conflicto && (
        <section className="adm-alerta adm-choque" aria-label="Cambios de otra sesión">
          <strong>Otra sesión cambió lo mismo</strong>
          {conflicto.campos.map((c) => (
            <p key={c}>
              {NOMBRES_CAMPOS[c]}
              <br />
              Guardado: <b>{textoCampo(conflicto.vigente, c)}</b>
              <br />
              Tuyo: <b>{textoCampo(mio, c)}</b>
            </p>
          ))}
          <button type="button" className="adm-suave" onClick={() => resolver(conflicto, true)}>
            Usar lo guardado
          </button>
          <button type="button" className="adm-suave" onClick={() => resolver(conflicto, false)}>
            Conservar lo mío
          </button>
        </section>
      )}
    </HojaForm>
  )
}
