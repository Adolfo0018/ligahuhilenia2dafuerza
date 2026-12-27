import { useEffect, useState } from 'react'
import { guardarConfigSitio, PARTES, seVe, useConfigSitio, type ConfigSitio, type IdParte } from '../lib/sitio'
import { useAdmin } from './contexto'
import { Hoja } from './delegado/Hoja'
import { Confirmar, cuantos } from './piezas'

type Parte = (typeof PARTES)[number]

const SECCIONES = PARTES.filter((p) => p.id !== 'acceso')
const TODAS = PARTES.flatMap((p): { id: IdParte; nombre: string }[] => ('hijos' in p ? [p, ...p.hijos] : [p]))
const nombreDe = (p: { id: IdParte; nombre: string }) => (p.id === 'acceso' ? 'Acceso para administradores' : p.nombre)

const ICONOS: Partial<Record<IdParte, string>> = {
  partidos: 'M4 4h16v16H4z M12 4v16 M4 9h3v6H4 M20 9h-3v6h3 M14.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  clasificacion: 'M3 5h18v14H3z M3 10h18M3 14.5h18M9 5v14',
  estadisticas: 'M5 19v-6m7 6V5m7 14V9',
  acceso: 'M14 4h6v16h-6 M3 12h12 M10 7l5 5-5 5',
}

/** Qué secciones se ven en el sitio público; aplica a todos los torneos. */
export function SeccionSitio() {
  const carga = useConfigSitio()
  if (carga.estado === 'cargando') return <p className="adm-vacio">Cargando…</p>
  return <FormSitio guardada={carga.config} error={!!carga.error} />
}

function FormSitio({ guardada, error }: { guardada: ConfigSitio; error: boolean }) {
  const { avisar, marcarBorrador } = useAdmin()
  // Solo lo que se tocó: lo que otra sesión guarde mientras tanto en otras partes se respeta.
  const [toques, setToques] = useState<Partial<Record<IdParte, boolean>>>({})
  const [abiertas, setAbiertas] = useState<IdParte[]>([])
  const [hoja, setHoja] = useState<'guardar' | 'previa' | null>(null)
  const encendida = (id: IdParte) => toques[id] ?? !guardada.ocultos.includes(id)
  const cambios = TODAS.filter((p) => encendida(p.id) === guardada.ocultos.includes(p.id))
  const config: ConfigSitio = { ocultos: TODAS.filter((p) => !encendida(p.id)).map((p) => p.id) }
  const visibles = SECCIONES.filter((p) => seVe(config, p.id))
  const hay = cambios.length > 0

  useEffect(() => {
    marcarBorrador(hay)
    return () => marcarBorrador(false)
  }, [hay, marcarBorrador])

  // Volver a dejarla como está guardada no es un cambio: si otra sesión la mueve después, vale lo de esa sesión.
  const alternar = (id: IdParte) => {
    const { [id]: _, ...otros } = toques
    const visible = !encendida(id)
    setToques(visible === guardada.ocultos.includes(id) ? { ...otros, [id]: visible } : otros)
  }

  const avisos = (
    <>
      {!visibles.length && <p className="adm-alerta">El público verá el aviso de que no hay información publicada.</p>}
      {!encendida('acceso') && (
        <p className="adm-alerta">
          Sin el enlace, tú y los delegados entran escribiendo la dirección <code>{window.location.origin}/admin</code>.
        </p>
      )}
    </>
  )

  function describir(p: Parte) {
    if (p.id === 'acceso') return { texto: encendida(p.id) ? 'Enlace visible al pie de página' : 'Enlace oculto' }
    if (!encendida(p.id)) return { texto: 'Sección oculta' }
    if (!('hijos' in p)) return { texto: 'Calendario y resultados' }
    const n = p.hijos.filter((h) => encendida(h.id)).length
    return n ? { texto: `${n} de ${p.hijos.length} apartados visibles` } : { texto: 'Oculta · Sin apartados visibles', ojo: true }
  }

  const unidad = (p: Parte) => {
    const hijos = 'hijos' in p ? p.hijos : null
    const abierta = abiertas.includes(p.id)
    const cambiada = cambios.some((c) => c.id === p.id || c.id.startsWith(`${p.id}.`))
    const { texto, ojo } = describir(p)
    const nombre = (
      <span>
        <strong>{nombreDe(p)}</strong>
        <small className={ojo ? 'adm-ojo' : undefined}>{texto}</small>
      </span>
    )
    return (
      <div key={p.id} className={cambiada ? 'adm-unidad adm-unidad-cambiada' : 'adm-unidad'}>
        <div className="adm-unidad-fila">
          <span className="adm-icono">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
              <path d={ICONOS[p.id]} />
            </svg>
          </span>
          {hijos ? (
            <button type="button" className="adm-parte" aria-expanded={abierta} onClick={() => setAbiertas(abierta ? abiertas.filter((a) => a !== p.id) : [...abiertas, p.id])}>
              {nombre}
              <span className="adm-flecha" aria-hidden="true">
                {abierta ? '−' : '+'}
              </span>
            </button>
          ) : (
            <div className="adm-parte">{nombre}</div>
          )}
          <Interruptor nombre={nombreDe(p)} encendido={encendida(p.id)} onCambiar={() => alternar(p.id)} />
        </div>
        {abierta &&
          hijos?.map((h) => (
            <div key={h.id} className="adm-apartado">
              <span>{h.nombre}</span>
              {/* Con la sección oculta el apartado no se ve, pero su preferencia se conserva para cuando vuelva. */}
              <Interruptor nombre={h.nombre} encendido={encendida(p.id) && encendida(h.id)} deshabilitado={!encendida(p.id)} onCambiar={() => alternar(h.id)} />
            </div>
          ))}
      </div>
    )
  }

  return (
    <>
      <div className="adm-fila">
        <h2 className="adm-titulo">Sitio público</h2>
        <button type="button" className="adm-suave" onClick={() => setHoja('previa')}>
          Vista previa
        </button>
      </div>
      <div className="adm-lista">
        <div>
          <Alcance />
        </div>
        <p className="adm-nota">Elige qué verá el público. Los datos se conservan aunque ocultes una sección.</p>
        {error && <p className="mensaje mensaje-error">No se pudo leer la configuración guardada. Revisa tu conexión y recarga la página; mientras tanto no se puede cambiar.</p>}
        <h3 className="adm-subtitulo">
          Secciones visibles · {visibles.length} de {SECCIONES.length}
        </h3>
        {SECCIONES.map(unidad)}
        <h3 className="adm-subtitulo">Pie de página</h3>
        {PARTES.filter((p) => p.id === 'acceso').map(unidad)}
        {avisos}
        <a className="adm-plano adm-enlace" href="/" target="_blank" rel="noreferrer">
          Ver sitio
        </a>
      </div>
      <div className="adm-muelle adm-muelle-blanco">
        <p role="status">{hay ? cuantos(cambios.length, 'cambio sin guardar', 'cambios sin guardar') : 'Sin cambios pendientes'}</p>
        <div className="adm-acciones">
          <button
            type="button"
            className="adm-suave"
            disabled={!hay}
            onClick={() => {
              setToques({})
              avisar('Se recuperó la última configuración guardada')
            }}
          >
            Deshacer
          </button>
          <button type="button" className="adm-dorado" disabled={!hay || error} onClick={() => setHoja('guardar')}>
            Guardar cambios
          </button>
        </div>
      </div>
      {hoja === 'guardar' && (
        <Confirmar
          titulo="Confirmar cambios"
          confirmar="Confirmar y guardar"
          cancelar="Volver a editar"
          bloqueo={error ? 'No se pudo leer la configuración guardada.' : !hay && 'Ya no hay cambios por guardar.'}
          onConfirmar={async () => {
            await guardarConfigSitio(Object.fromEntries(cambios.map((c) => [c.id, encendida(c.id)])), config)
            setToques({})
            avisar('Sitio actualizado')
          }}
          onCerrar={() => setHoja(null)}
        >
          <p>Esta configuración se aplica a todos los torneos.</p>
          <div>
            {cambios.map((c) => (
              <div key={c.id} className="adm-renglon">
                <span>{nombreDe(c)}</span>
                <strong>{encendida(c.id) ? 'Activar' : 'Ocultar'}</strong>
              </div>
            ))}
          </div>
          {SECCIONES.filter((p) => encendida(p.id) && !seVe(config, p.id)).map((p) => (
            <p key={p.id} className="adm-alerta">
              {p.nombre} seguirá oculta porque todos sus apartados están desactivados.
            </p>
          ))}
          {avisos}
        </Confirmar>
      )}
      {hoja === 'previa' && <VistaPrevia config={config} onCerrar={() => setHoja(null)} />}
    </>
  )
}

const Alcance = () => <span className="adm-etiqueta adm-etiqueta-revisar">Todos los torneos</span>

function Interruptor({ nombre, encendido, deshabilitado, onCambiar }: { nombre: string; encendido: boolean; deshabilitado?: boolean; onCambiar: () => void }) {
  return <button type="button" role="switch" className="adm-interruptor" aria-label={nombre} aria-checked={encendido} disabled={deshabilitado} onClick={onCambiar} />
}

/** Qué quedaría a la vista con los cambios sin guardar. No escribe nada. */
function VistaPrevia({ config, onCerrar }: { config: ConfigSitio; onCerrar: () => void }) {
  const visibles = SECCIONES.filter((p) => seVe(config, p.id))
  const [id, setId] = useState<IdParte | undefined>(visibles[0]?.id)
  const actual = visibles.find((p) => p.id === id)
  return (
    <Hoja titulo="Vista previa" onCerrar={onCerrar}>
      <p>Así quedaría el sitio con los cambios que ves aquí. Todavía no se guarda nada.</p>
      <div className="adm-previa">
        <header>
          <small>Liga Huhileña</small>Sitio público
        </header>
        <div>
          {visibles.length > 0 && (
            <div className="adm-filtros" role="group" aria-label="Secciones del sitio">
              {visibles.map((p) => (
                <button key={p.id} type="button" aria-pressed={p.id === id} onClick={() => setId(p.id)}>
                  {p.nombre}
                </button>
              ))}
            </div>
          )}
          {!actual && <p>Todavía no hay información publicada.</p>}
          {actual && !('hijos' in actual) && <p>Calendario y resultados de cada jornada.</p>}
          {actual && 'hijos' in actual && (
            <ul>
              {actual.hijos.filter((h) => seVe(config, h.id)).map((h) => (
                <li key={h.id}>{h.nombre}</li>
              ))}
            </ul>
          )}
        </div>
        {seVe(config, 'acceso') && <footer>Acceso para administradores</footer>}
      </div>
    </Hoja>
  )
}
