import { signOut, type User } from 'firebase/auth'
import { useEffect, useRef, useState } from 'react'
import { liga } from '../data'
import { ProveedorTorneo } from '../lib/contexto'
import { ProveedorEnVivo } from '../lib/envivo'
import { iniciales, nombreLiga, nombreTorneo } from '../lib/formato'
import { auth } from '../lib/sesion'
import { useTorneos } from '../lib/torneos'
import type { Usuario } from '../types'
import './delegado/delegado.css'
import { HojaConfirmar } from './delegado/HojaConfirmar'
import { PartidosDelegado, type Borradores, type Vista } from './delegado/PartidosDelegado'
import { PlantelDelegado } from './delegado/PlantelDelegado'

type Seccion = 'partidos' | 'plantel'

/** Otra cuenta u otro equipo empieza de cero: nada de lo escrito pasa de uno a otro. */
export function PanelDelegado({ usuario, ficha }: { usuario: User; ficha: Usuario }) {
  return <Panel key={`${usuario.uid}_${ficha.equipoId}`} usuario={usuario} ficha={ficha} />
}

function Panel({ usuario, ficha }: { usuario: User; ficha: Usuario }) {
  const carga = useTorneos()
  const [seccion, setSeccion] = useState<Seccion>('partidos')
  /** El plantel se carga la primera vez que se abre y después se queda, para no volver a leerlo en cada cambio de pestaña. */
  const [plantelAbierto, setPlantelAbierto] = useState(false)
  const [vista, setVista] = useState<Vista | null>(null)
  /** Capturas sin enviar por torneo y partido. Solo en memoria. */
  const [borradores, setBorradores] = useState<Record<string, Borradores>>({})
  const enLinea = useEnLinea()
  // El delegado trabaja siempre en el torneo en curso.
  const torneo = carga.estado === 'listo' ? carga.torneos.find((t) => t.estado !== 'terminado') : undefined
  const equipo = torneo?.equipos.find((e) => e.id === ficha.equipoId)
  const hayBorrador = Object.values(borradores).some((b) => Object.values(b).some(Boolean))

  useEffect(() => {
    if (!hayBorrador) return
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', avisar)
    return () => window.removeEventListener('beforeunload', avisar)
  }, [hayBorrador])

  function ir(a: Seccion) {
    // Tocar "Partidos" estando ahí regresa a la lista; al volver del plantel se conserva el partido abierto.
    if (a === 'partidos' && seccion === 'partidos') setVista(null)
    if (a === 'plantel') setPlantelAbierto(true)
    setSeccion(a)
    window.scrollTo(0, 0)
  }

  return (
    <div className="delegado">
      <header className="encabezado">
        <div className="encabezado-interior dlg-encabezado">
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
              <h1 className="marca-torneo">Delegado · {equipo?.nombre ?? ficha.equipoNombre}</h1>
            </div>
          </div>
          <MenuCuenta correo={usuario.email ?? ''} hayBorrador={hayBorrador} />
        </div>
      </header>
      {torneo && equipo && (
        <nav className="dlg-nav" aria-label="Secciones">
          <div>
            <button type="button" aria-current={seccion === 'partidos' ? 'page' : undefined} onClick={() => ir('partidos')}>
              Partidos
            </button>
            <button type="button" aria-current={seccion === 'plantel' ? 'page' : undefined} onClick={() => ir('plantel')}>
              Plantel
            </button>
          </div>
        </nav>
      )}
      <main tabIndex={-1}>
        {!enLinea && (
          <p className="mensaje mensaje-error dlg-margen" role="status">
            Sin conexión. Lo que ves puede no estar al día y no se puede guardar.
          </p>
        )}
        {carga.estado === 'cargando' && <p className="vacio dlg-margen">Cargando…</p>}
        {carga.estado === 'error' && <p className="mensaje mensaje-error dlg-margen">No se pudo cargar el torneo. Revisa tu conexión.</p>}
        {carga.estado === 'listo' && !torneo && <p className="vacio dlg-margen">No hay un torneo en curso.</p>}
        {torneo && !equipo && (
          <p className="vacio dlg-margen">Tu equipo no está inscrito en {nombreTorneo(torneo)}. Avísale al administrador de la liga.</p>
        )}
        {torneo && equipo && (
          <ProveedorTorneo torneo={torneo}>
            <ProveedorEnVivo torneoId={torneo.id}>
              {seccion === 'partidos' && !vista && <p className="nota dlg-torneo">{nombreTorneo(torneo)}</p>}
              <div hidden={seccion !== 'partidos'}>
                <PartidosDelegado
                  key={torneo.id}
                  equipo={equipo}
                  uid={usuario.uid}
                  vista={vista}
                  onVista={setVista}
                  borradores={borradores[torneo.id] ?? {}}
                  onBorradores={(cambio) => setBorradores((antes) => ({ ...antes, [torneo.id]: cambio(antes[torneo.id] ?? {}) }))}
                />
              </div>
              {plantelAbierto && (
                <div hidden={seccion !== 'plantel'}>
                  <PlantelDelegado key={torneo.id} equipo={equipo} uid={usuario.uid} />
                </div>
              )}
            </ProveedorEnVivo>
          </ProveedorTorneo>
        )}
      </main>
    </div>
  )
}

function MenuCuenta({ correo, hayBorrador }: { correo: string; hayBorrador: boolean }) {
  const [abierto, setAbierto] = useState(false)
  const [saliendo, setSaliendo] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const boton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!abierto) return
    const alTocar = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setAbierto(false)
    }
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setAbierto(false)
      boton.current?.focus()
    }
    document.addEventListener('pointerdown', alTocar)
    document.addEventListener('keydown', alTeclear)
    return () => {
      document.removeEventListener('pointerdown', alTocar)
      document.removeEventListener('keydown', alTeclear)
    }
  }, [abierto])

  const salir = async () => {
    if (auth) await signOut(auth)
  }

  return (
    <div className="dlg-cuenta" ref={ref}>
      <button type="button" ref={boton} className="dlg-cuenta-boton" aria-expanded={abierto} aria-controls="menu-cuenta" onClick={() => setAbierto(!abierto)}>
        Cuenta
      </button>
      <div id="menu-cuenta" className="dlg-cuenta-menu" hidden={!abierto}>
        <p>{correo}</p>
        <a href="/">Ver sitio</a>
        <button
          type="button"
          onClick={() => {
            setAbierto(false)
            if (hayBorrador) setSaliendo(true)
            else salir()
          }}
        >
          Salir
        </button>
      </div>
      {saliendo && (
        <HojaConfirmar titulo="¿Salir sin enviar?" confirmar="Salir y perder los cambios" cancelar="Quedarme" destructiva onConfirmar={salir} onCerrar={() => setSaliendo(false)}>
          <p>Tienes una captura sin enviar. Si sales, se borra de este dispositivo.</p>
        </HojaConfirmar>
      )}
    </div>
  )
}

function useEnLinea(): boolean {
  const [enLinea, setEnLinea] = useState(() => navigator.onLine)
  useEffect(() => {
    const revisar = () => setEnLinea(navigator.onLine)
    window.addEventListener('online', revisar)
    window.addEventListener('offline', revisar)
    return () => {
      window.removeEventListener('online', revisar)
      window.removeEventListener('offline', revisar)
    }
  }, [])
  return enLinea
}
