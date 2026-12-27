import { signOut, type User } from 'firebase/auth'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { liga } from '../data'
import { ProveedorTorneo } from '../lib/contexto'
import { useCapturas, useSolicitudes, useUsuarios, type Consulta } from '../lib/delegados'
import { ProveedorEnVivo, useEnVivoTorneo } from '../lib/envivo'
import { rojasSinSuspension } from '../lib/estadisticas'
import { iniciales, nombreLiga, nombreTorneo } from '../lib/formato'
import { auth } from '../lib/sesion'
import { useTorneos } from '../lib/torneos'
import type { Torneo, Usuario } from '../types'
import './administrador.css'
import { CapturaResultado } from './CapturaResultado'
import { ProveedorAdmin, useAvisoAlCerrar, type Abierto, type Seccion } from './contexto'
import { ControlEnVivo } from './ControlEnVivo'
import './delegado/delegado.css'
import { Hoja } from './delegado/Hoja'
import { HojaConfirmar } from './delegado/HojaConfirmar'
import { NuevoTorneo } from './NuevoTorneo'
import { HojaMenu } from './piezas'
import { Respaldo } from './Respaldo'
import { SeccionDisciplina } from './SeccionDisciplina'
import { SeccionEquipos } from './SeccionEquipos'
import { SeccionPartidos } from './SeccionPartidos'
import { pendientesDe, SeccionPendientes } from './SeccionPendientes'
import { SeccionPublicidad } from './SeccionPublicidad'
import { SeccionSitio } from './SeccionSitio'
import { SeccionTorneo } from './SeccionTorneo'
import { SepararReservados } from './SepararReservados'

const SECCIONES: { id: Seccion; nombre: string }[] = [
  { id: 'pendientes', nombre: 'Pendientes' },
  { id: 'partidos', nombre: 'Partidos' },
  { id: 'disciplina', nombre: 'Disciplina' },
  { id: 'equipos', nombre: 'Equipos y jugadores' },
  { id: 'publicidad', nombre: 'Publicidad' },
  { id: 'torneo', nombre: 'Torneo y liguilla' },
  { id: 'sitio', nombre: 'Sitio' },
]

export function Panel({ usuario }: { usuario: User }) {
  const carga = useTorneos({ todos: true, privados: true })
  const usuarios = useUsuarios()
  const [torneoId, setTorneoId] = useState('')
  const [seccion, setSeccion] = useState<Seccion>('pendientes')
  const [hoja, setHoja] = useState<'cuenta' | 'nuevo' | null>(null)
  const [borrador, marcarBorrador] = useState(false)
  /** Lo que se quería hacer cuando había un borrador sin guardar. */
  const [enEspera, setEnEspera] = useState<{ accion: () => void } | null>(null)
  const torneos = carga.estado === 'listo' ? carga.torneos : []
  const torneo = torneos.find((t) => t.id === torneoId) ?? torneos[0]
  useAvisoAlCerrar(borrador)

  const conGuardia = (accion: () => void) => (borrador ? setEnEspera({ accion }) : accion())
  const salir = () => conGuardia(() => auth && signOut(auth))

  return (
    <div className="administrador">
      <header className="encabezado">
        <div className="adm-encabezado">
          <div className="marca">
            {liga.logo ? (
              <img className="marca-logo marca-logo-imagen" src={liga.logo} alt={`Logo de ${liga.nombre}`} />
            ) : (
              <span className="marca-logo" aria-hidden="true">
                {iniciales(liga.nombre)}
              </span>
            )}
            <div className="marca-texto">
              <p className="marca-liga">{nombreLiga(liga)}</p>
              <h1 className="marca-torneo">Administración</h1>
            </div>
          </div>
          <button type="button" className="adm-cuenta" onClick={() => setHoja('cuenta')}>
            Cuenta
          </button>
        </div>
      </header>

      {carga.estado === 'listo' && torneo ? (
        <ProveedorTorneo torneo={torneo}>
          <ProveedorEnVivo key={torneo.id} torneoId={torneo.id}>
            <ContenidoTorneo
              torneo={torneo}
              usuarios={usuarios}
              seccion={seccion}
              onSeccion={(s) => conGuardia(() => setSeccion(s))}
              marcarBorrador={marcarBorrador}
              antes={<SepararReservados torneos={torneos} />}
            />
          </ProveedorEnVivo>
        </ProveedorTorneo>
      ) : (
        <main tabIndex={-1}>
          {carga.estado === 'cargando' && <p className="adm-vacio">Cargando torneos…</p>}
          {carga.estado === 'error' && (
            <p className="mensaje mensaje-error">No se pudieron cargar los torneos. Revisa tu conexión y las reglas de Firestore.</p>
          )}
          {carga.estado === 'listo' && (
            <div className="adm-lista">
              <div className="adm-vacio">
                <p>Todavía no hay torneos.</p>
                <button type="button" className="adm-dorado" onClick={() => setHoja('nuevo')}>
                  Crear el primer torneo
                </button>
              </div>
              <Respaldo />
            </div>
          )}
        </main>
      )}

      {hoja === 'cuenta' && (
        <Hoja titulo="Cuenta" onCerrar={() => setHoja(null)}>
          <p>{usuario.email}</p>
          {torneo && (
            <label className="hoja-campo">
              <span>Torneo</span>
              <select
                value={torneo.id}
                onChange={(e) => {
                  const id = e.target.value
                  setHoja(null)
                  conGuardia(() => {
                    setTorneoId(id)
                    window.scrollTo(0, 0)
                  })
                }}
              >
                {torneos.map((t) => (
                  <option key={t.id} value={t.id}>
                    {nombreTorneo(t)}
                    {t.estado === 'terminado' ? ' (terminado)' : ' (en curso)'}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="adm-menu">
            {carga.estado === 'listo' && (
              <button type="button" className="adm-suave" onClick={() => conGuardia(() => setHoja('nuevo'))}>
                + Nuevo torneo
              </button>
            )}
            <a className="adm-suave" href="/">
              Ver sitio
            </a>
            <button type="button" className="adm-plano" onClick={salir}>
              Salir
            </button>
          </div>
        </Hoja>
      )}
      {hoja === 'nuevo' && (
        <NuevoTorneo
          torneos={torneos}
          onCerrar={() => setHoja(null)}
          onCreado={(id) => {
            setTorneoId(id)
            setSeccion('equipos')
          }}
        />
      )}
      {enEspera && (
        <HojaConfirmar
          titulo="¿Salir sin guardar?"
          confirmar="Salir y perder los cambios"
          cancelar="Seguir editando"
          destructiva
          onConfirmar={() => {
            marcarBorrador(false)
            enEspera.accion()
          }}
          onCerrar={() => setEnEspera(null)}
        >
          <p>Hay cambios que todavía no guardas. Si sales, se pierden.</p>
        </HojaConfirmar>
      )}
    </div>
  )
}

interface PropsContenido {
  torneo: Torneo
  usuarios: Consulta<Usuario>
  seccion: Seccion
  onSeccion: (s: Seccion) => void
  marcarBorrador: (hay: boolean) => void
  /** Avisos que van antes de cualquier sección. */
  antes: ReactNode
}

/** Las secciones del torneo elegido. Capturas y solicitudes se escuchan aquí, una sola vez para todas. */
function ContenidoTorneo({ torneo, usuarios, seccion, onSeccion, marcarBorrador, antes }: PropsContenido) {
  const capturas = useCapturas(torneo.id)
  const solicitudes = useSolicitudes(torneo.id)
  const vivos = useEnVivoTorneo()
  const [menu, setMenu] = useState(false)
  const [mensaje, setMensaje] = useState<{ texto: string } | null>(null)
  const [abierto, setAbierto] = useState<Abierto | null>(null)
  const regreso = useRef<{ y: number; foco: Element | null } | null>(null)
  const main = useRef<HTMLElement>(null)
  const pendientes = pendientesDe(torneo, capturas.datos ?? [], solicitudes.datos ?? [], usuarios.datos ?? [], vivos)
  const cuenta: Partial<Record<Seccion, number>> = { pendientes: pendientes.total, disciplina: rojasSinSuspension(torneo).length }

  useEffect(() => {
    if (!mensaje) return
    const t = setTimeout(() => setMensaje(null), 7000)
    return () => clearTimeout(t)
  }, [mensaje])

  const abrir = useCallback((a: Abierto | null) => {
    if (a && !regreso.current) regreso.current = { y: window.scrollY, foco: document.activeElement }
    setAbierto(a)
  }, [])

  // Al abrir un partido se empieza arriba; al cerrarlo se regresa al mismo punto de la lista.
  useLayoutEffect(() => {
    if (abierto) {
      window.scrollTo(0, 0)
      main.current?.focus({ preventScroll: true })
    } else if (regreso.current) {
      const { y, foco } = regreso.current
      regreso.current = null
      window.scrollTo(0, y)
      ;(foco instanceof HTMLElement && foco.isConnected && foco !== document.body ? foco : main.current)?.focus({ preventScroll: true })
    }
  }, [abierto])

  const ir = (s: Seccion) => {
    setMensaje(null)
    onSeccion(s)
    window.scrollTo(0, 0)
  }
  const irActual = useRef(ir)
  irActual.current = ir

  const valor = useMemo(
    () => ({ usuarios, capturas, solicitudes, avisar: (texto: string) => setMensaje({ texto }), abrir, ir: (s: Seccion) => irActual.current(s), marcarBorrador }),
    [usuarios, capturas, solicitudes, abrir, marcarBorrador],
  )
  const partido = abierto && torneo.partidos.find((p) => p.id === abierto.partidoId)
  const actual = SECCIONES.find((s) => s.id === seccion)!

  return (
    <ProveedorAdmin value={valor}>
      {!abierto && (
        <nav className="adm-nav" aria-label="Secciones">
          <div>
            <button type="button" aria-current="page" onClick={() => window.scrollTo(0, 0)}>
              {actual.nombre}
            </button>
            <button type="button" aria-haspopup="dialog" onClick={() => setMenu(true)}>
              Secciones <span aria-hidden="true">☰</span>
            </button>
          </div>
        </nav>
      )}
      <main ref={main} tabIndex={-1}>
        {antes}
        {(capturas.error || solicitudes.error || usuarios.error) && (
          <p className="mensaje mensaje-error" role="alert">
            No se pudieron leer {[capturas.error && 'las capturas', solicitudes.error && 'las solicitudes', usuarios.error && 'las cuentas'].filter(Boolean).join(', ')}. Lo que
            ves puede estar incompleto; revisa tu conexión y recarga la página.
          </p>
        )}
        <div role="status">{mensaje && <p className="mensaje mensaje-ok adm-aviso">{mensaje.texto}</p>}</div>
        {abierto && !partido && (
          <div className="adm-vacio">
            <p>Este partido ya no existe.</p>
            <button type="button" className="adm-suave" onClick={() => abrir(null)}>
              Volver
            </button>
          </div>
        )}
        {partido && abierto.que === 'revision' && <CapturaResultado key={partido.id} partido={partido} volverA={actual.nombre} onCerrar={() => abrir(null)} />}
        {partido && abierto.que === 'vivo' && <ControlEnVivo key={partido.id} partido={partido} volverA={actual.nombre} onCerrar={() => abrir(null)} />}
        <div className="admin-seccion" hidden={!!abierto}>
          {seccion === 'pendientes' && <SeccionPendientes pendientes={pendientes} cargando={!capturas.datos || !solicitudes.datos || !usuarios.datos} />}
          {seccion === 'partidos' && <SeccionPartidos />}
          {seccion === 'disciplina' && <SeccionDisciplina />}
          {seccion === 'equipos' && <SeccionEquipos />}
          {seccion === 'publicidad' && <SeccionPublicidad />}
          {seccion === 'torneo' && <SeccionTorneo />}
          {seccion === 'sitio' && <SeccionSitio />}
        </div>
      </main>
      {menu && (
        <HojaMenu
          titulo="Secciones"
          opciones={SECCIONES.map((s) => ({ texto: cuenta[s.id] ? `${s.nombre} (${cuenta[s.id]})` : s.nombre, actual: s.id === seccion, alTocar: () => ir(s.id) }))}
          onCerrar={() => setMenu(false)}
        />
      )}
    </ProveedorAdmin>
  )
}
