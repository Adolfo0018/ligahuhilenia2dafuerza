import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { AvisoConexion, NarradorEnVivo } from './components/Avisos'
import { CambiarTorneo, Encabezado } from './components/Encabezado'
import { NavSecciones } from './components/NavSecciones'
import { PiePagina } from './components/PiePagina'
import { liga } from './data'
import { ProveedorTorneo } from './lib/contexto'
import { nombreLiga } from './lib/formato'
import { esLiguilla, nombreEspacio } from './lib/publicidad'
import { Enlace, ProveedorRuta, useRuta, VISTAS, type Ruta, type Vista } from './lib/ruta'
import { espaciosDe } from './lib/situacion'
import { seVe, useConfigPublica, type ConfigSitio } from './lib/sitio'
import { useHayTerminados, useTorneos } from './lib/torneos'
import { ProveedorVivos, useVivos } from './lib/vivos'
import { PaginaClasificacion, VISTAS_TABLA } from './pages/PaginaClasificacion'
import { APARTADOS, PaginaEstadisticas } from './pages/PaginaEstadisticas'
import { PaginaInicio } from './pages/PaginaInicio'
import { PaginaPartido } from './pages/PaginaPartido'
import { PaginaPartidos } from './pages/PaginaPartidos'
import './publico.css'
import type { Torneo } from './types'

// El panel (con Authentication) se descarga solo al abrir /admin.
const PaginaAdmin = lazy(() => import('./admin/PaginaAdmin').then((m) => ({ default: m.PaginaAdmin })))

const NOMBRES: Record<Vista, string> = { inicio: 'Inicio', partidos: 'Partidos', clasificacion: 'Tabla', estadisticas: 'Estadísticas' }

/** Inicio resume otras secciones: se ve si el administrador dejó visible al menos una de las que resume. */
const visible = (config: ConfigSitio, vista: Vista) =>
  vista === 'inicio' ? seVe(config, 'partidos') || seVe(config, 'clasificacion.tabla') || seVe(config, 'estadisticas.goleadores') : seVe(config, vista)

/** Por qué no se puede abrir lo que pide la dirección, o null si se puede. */
function problemaDe(ruta: Ruta, torneo: Torneo, config: ConfigSitio): string | null {
  if (ruta.desconocida) return 'Esta dirección no corresponde a ninguna página del sitio.'
  if (ruta.torneo && ruta.torneo !== torneo.id) return 'Ese torneo no está disponible.'
  if (!visible(config, ruta.ver)) return 'Esta sección no está disponible por ahora.'
  const existe = !ruta.espacio || espaciosDe(torneo).includes(ruta.espacio)
  if (ruta.ver === 'partidos') {
    if (ruta.partido && !torneo.partidos.some((p) => p.id === ruta.partido)) return 'Ese partido no está en este torneo.'
    if (!existe) return 'Esa jornada o ronda no está en este torneo.'
  }
  if (ruta.ver === 'clasificacion' && ruta.espacio && !(existe && esLiguilla(ruta.espacio) && ruta.apartado === 'liguilla')) return 'Esa ronda no está en este torneo.'
  if (ruta.apartado && (ruta.ver === 'clasificacion' || ruta.ver === 'estadisticas')) {
    const apartado = (ruta.ver === 'clasificacion' ? VISTAS_TABLA : APARTADOS).find((a) => a.id === ruta.apartado)
    if (!apartado || !seVe(config, `${ruta.ver}.${apartado.id}` as Parameters<typeof seVe>[1])) return 'Este apartado no está disponible por ahora.'
  }
  return null
}

export default function App() {
  const ruta = window.location.pathname.replace(/\/+$/, '')
  if (ruta === '/admin') {
    return (
      <Suspense fallback={null}>
        <PaginaAdmin />
      </Suspense>
    )
  }
  return <SitioPublico />
}

/** Sin conexión, Firestore reintenta sin avisar; después de unos segundos se le explica al visitante. */
function useTardando(cargando: boolean): boolean {
  const [tardando, setTardando] = useState(false)
  useEffect(() => {
    if (!cargando) return setTardando(false)
    const temporizador = setTimeout(() => setTardando(true), 8000)
    return () => clearTimeout(temporizador)
  }, [cargando])
  return tardando
}

function SitioPublico() {
  const { ruta, ir } = useRuta()
  const [inicial] = useState(ruta)
  const [verTodos, setVerTodos] = useState(false)
  const [intento, setIntento] = useState({ torneos: 0, config: 0 })
  const carga = useTorneos({ todos: verTodos, id: inicial.torneo, publico: true, intento: intento.torneos })
  const { config, error: errorConfig } = useConfigPublica(intento.config)
  const hayTerminados = useHayTerminados()

  const torneos = carga.estado === 'listo' ? carga.torneos : []
  const torneo = torneos.find((t) => t.id === ruta.torneo) ?? torneos[0]
  const sinTorneos = carga.estado === 'error'
  const fallo = sinTorneos || errorConfig || (carga.estado === 'listo' && !!carga.error)
  const tardando = useTardando(carga.estado === 'cargando' || (!config && !errorConfig))
  // Solo se vuelve a escuchar lo que falló.
  const reintentar = () =>
    setIntento((n) => ({ torneos: n.torneos + Number(sinTorneos || (carga.estado === 'listo' && !!carga.error)), config: n.config + Number(errorConfig) }))

  // Mientras no se sepa qué ocultó el administrador no se muestra ninguna sección ni el enlace al panel.
  if (!config || !torneo) {
    const error = sinTorneos || (!config && errorConfig)
    const mensaje = error
      ? 'No se pudo cargar la información de la liga. Revisa tu conexión e intenta de nuevo.'
      : carga.estado === 'cargando' || !config
        ? tardando
          ? 'Está tardando más de lo normal. Revisa tu conexión; la información aparecerá en cuanto se conecte.'
          : 'Cargando la información de la liga…'
        : 'La liga todavía no publica ningún torneo.'
    return (
      <Marco encabezado={<Encabezado />} acceso={!!config && seVe(config, 'acceso')}>
        <div className="vacio" role="status">
          <p>{mensaje}</p>
          {error && (
            <button type="button" className="boton-fuerte" onClick={reintentar}>
              Reintentar
            </button>
          )}
        </div>
      </Marco>
    )
  }

  // Los terminados se descargan solo si alguien los pide.
  const onAnteriores = hayTerminados && !verTodos && torneos.every((t) => t.estado !== 'terminado') ? () => setVerTodos(true) : undefined
  return (
    <ProveedorRuta torneo={torneo.id} ir={ir}>
      <ProveedorTorneo torneo={torneo}>
        {/* La clave reinicia los marcadores y los filtros al cambiar de torneo. */}
        <ProveedorVivos key={torneo.id} torneo={torneo}>
          <Contenido ruta={ruta} torneo={torneo} config={config} fallo={fallo} onReintentar={reintentar}>
            <CambiarTorneo torneos={torneos} actual={torneo} onAnteriores={onAnteriores} />
          </Contenido>
        </ProveedorVivos>
      </ProveedorTorneo>
    </ProveedorRuta>
  )
}

function Marco({ encabezado, acceso, children }: { encabezado: ReactNode; acceso: boolean; children: ReactNode }) {
  return (
    <div className="publico">
      {encabezado}
      <main tabIndex={-1}>{children}</main>
      <PiePagina acceso={acceso} />
    </div>
  )
}

interface Props {
  ruta: Ruta
  torneo: Torneo
  config: ConfigSitio
  fallo: boolean
  onReintentar: () => void
  /** El cambio de torneo. */
  children: ReactNode
}

function Contenido({ ruta, torneo, config, fallo, onReintentar, children }: Props) {
  const { vigente } = useVivos()
  const secciones = VISTAS.filter((v) => visible(config, v)).map((id) => ({ id, nombre: NOMBRES[id] }))
  // Entrar sin elegir nada nunca es un error: si Inicio está oculto se abre la primera sección visible.
  const ver = ruta.ver === 'inicio' && !ruta.desconocida ? secciones[0]?.id : ruta.ver
  const actual = { ...ruta, ver: ver ?? ruta.ver }
  const problema = ver ? problemaDe(actual, torneo, config) : null
  const partido = actual.ver === 'partidos' && ruta.partido ? torneo.partidos.find((p) => p.id === ruta.partido) : undefined
  const seccion = problema ? undefined : ver

  useEffect(() => {
    const equipo = (id: string) => torneo.equipos.find((e) => e.id === id)?.nombre
    const vista = partido ? `${equipo(partido.localId)} vs ${equipo(partido.visitanteId)}` : seccion && seccion !== 'inicio' ? NOMBRES[seccion] : ''
    document.title = [vista, nombreLiga(liga)].filter(Boolean).join(' · ')
  }, [seccion, partido, torneo])

  const detalle = [
    torneo.tipo === 'copa' ? `Copa ${torneo.nombre}` : torneo.nombre,
    torneo.estado === 'terminado' ? 'Terminado' : vigente && seVe(config, 'partidos') ? nombreEspacio(vigente) : '',
  ]
  return (
    <Marco
      encabezado={
        <Encabezado detalle={detalle.filter(Boolean).join(' · ')} accion={children}>
          {secciones.length > 1 && <NavSecciones secciones={secciones} actual={seccion} />}
        </Encabezado>
      }
      acceso={seVe(config, 'acceso')}
    >
      <AvisoConexion fallo={fallo} onReintentar={onReintentar} />
      {seVe(config, 'partidos') && <NarradorEnVivo />}
      {!ver ? (
        <p className="vacio" role="status">
          Por ahora la liga no tiene información publicada en el sitio.
        </p>
      ) : problema ? (
        <div className="vacio" role="status">
          <p>{problema}</p>
          <Enlace className="boton-fuerte" a={{ ver: secciones[0].id }}>
            Ir a {secciones[0].nombre}
          </Enlace>
        </div>
      ) : partido ? (
        <PaginaPartido key={partido.id} partido={partido} conLlave={seVe(config, 'clasificacion.liguilla')} />
      ) : (
        <>
          {seccion === 'inicio' && <PaginaInicio config={config} />}
          {seccion === 'partidos' && <PaginaPartidos elegido={ruta.espacio} />}
          {seccion === 'clasificacion' && <PaginaClasificacion config={config} ruta={ruta} />}
          {/* Cada apartado empieza con su lista recogida. */}
          {seccion === 'estadisticas' && <PaginaEstadisticas key={`${ruta.apartado}-${ruta.fase}`} config={config} ruta={ruta} />}
        </>
      )}
    </Marco>
  )
}
