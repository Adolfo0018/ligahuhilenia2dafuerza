import { useState } from 'react'
import { Hoja } from '../admin/delegado/Hoja'
import { notaDe } from '../components/CuadroLiguilla'
import { AnunciosRegulares, PatrocinadorOficial } from '../components/Publicidad'
import { Enfrentamiento, lugarYFecha, notasDe, usePartido } from '../components/TarjetaPartido'
import { Titulo } from '../components/Titulo'
import { useTorneo } from '../lib/contexto'
import { eventosEnVivo } from '../lib/envivo'
import { armarLlaves } from '../lib/liguilla'
import { nombreEspacio, publicidadDe } from '../lib/publicidad'
import { direccion, useIr } from '../lib/ruta'
import { espacioDePartido, horaLiga } from '../lib/situacion'
import type { Evento, Partido } from '../types'

/** `conLlave`: el global y quién avanza son parte del cuadro; no se muestran si el administrador ocultó Liguilla. */
export function PaginaPartido({ partido, conLlave }: { partido: Partido; conLlave: boolean }) {
  const { torneo, equipo } = useTorneo()
  const { torneo: torneoId, ir } = useIr()
  const { vivo, goles, hora, situacion, ahora } = usePartido(partido)
  const [compartir, setCompartir] = useState(false)
  const espacio = espacioDePartido(partido)
  const { oficial, regulares } = publicidadDe(torneo, espacio, horaLiga(ahora).slice(0, 10))
  const eventos = vivo ? eventosEnVivo(vivo) : partido.eventos
  const llave = conLlave && partido.fase === 'liguilla' ? armarLlaves(torneo).find((l) => l.ida?.id === partido.id || l.vuelta?.id === partido.id) : undefined
  const notas = notasDe(partido, equipo)
  const [local, visitante] = [equipo(partido.localId).nombre, equipo(partido.visitanteId).nombre]

  return (
    <div className="columna">
      <div className="titulo">
        <button
          type="button"
          className="boton-suave"
          onClick={() => (window.history.state?.interna ? window.history.back() : ir({ torneo: torneoId, ver: 'partidos', espacio }))}
        >
          <span aria-hidden="true">‹</span> Volver
        </button>
        <button type="button" className="boton-suave" aria-haspopup="dialog" onClick={() => setCompartir(true)}>
          Compartir <span aria-hidden="true">↗</span>
        </button>
      </div>
      <h2 className="sr-only">
        {local} contra {visitante}
      </h2>
      <div className="tarjeta partido partido-grande">
        <Enfrentamiento partido={partido} completo />
        <span className="partido-lugar">
          {nombreEspacio(espacio)}
          {partido.vuelta && ` · ${partido.vuelta === 'ida' ? 'Ida' : 'Vuelta'}`}
        </span>
        <span className="partido-lugar">{lugarYFecha(partido, ahora, { hora: hora && situacion !== 'proximo' ? `${hora} h` : '' })}</span>
        {notas.length > 0 && <span className="partido-lugar">{notas.join(' · ')}</span>}
      </div>
      {llave && (
        <p className="leyenda">
          {llave.global && `Global: ${llave.alto.equipo.nombre} ${llave.global.alto} – ${llave.global.bajo} ${llave.bajo.equipo.nombre}. `}
          {notaDe(llave)}
        </p>
      )}
      {goles ? (
        <>
          <Titulo>Resumen del partido</Titulo>
          {partido.estado === 'administrativo' ? (
            <p className="vacio">Resultado administrativo: gana 2-0 el rival del equipo responsable. Estos goles no se le cuentan a ningún jugador.</p>
          ) : (
            <Resumen partido={partido} eventos={eventos} enVivo={!!vivo} />
          )}
        </>
      ) : (
        <>
          <Titulo>Sede del encuentro</Titulo>
          <p className="vacio">
            {partido.cancha || 'Cancha por definir'}
            {partido.fecha && ` · ${hora ? `${hora} h` : 'Hora por definir'}`}
          </p>
        </>
      )}
      {oficial && <PatrocinadorOficial anuncio={oficial} />}
      <AnunciosRegulares anuncios={regulares} />
      {compartir && <Compartir titulo={`${local} contra ${visitante}`} ruta={direccion({ torneo: torneo.id, ver: 'partidos', partido: partido.id })} onCerrar={() => setCompartir(false)} />}
    </div>
  )
}

const ORDEN: Record<Evento['tipo'], number> = { gol: 0, amarilla: 1, roja: 2 }

function Resumen({ partido, eventos, enVivo }: { partido: Partido; eventos: Evento[]; enVivo: boolean }) {
  const { equipo } = useTorneo()
  const hayAsistencias = eventos.some((e) => e.tipo === 'gol' && e.asistenciaId)
  const hayTarjetas = eventos.some((e) => e.tipo !== 'gol')
  const faltan = [!hayAsistencias && 'asistencias', !hayTarjetas && 'tarjetas'].filter(Boolean).join(' ni ')
  return (
    <>
      <div className="resumen">
        {[partido.localId, partido.visitanteId].map((id) => {
          const suyos = eventos.filter((e) => e.equipoId === id).sort((a, b) => ORDEN[a.tipo] - ORDEN[b.tipo])
          return (
            <section key={id} className="tarjeta">
              <h3>{equipo(id).nombre}</h3>
              {suyos.length ? (
                <ul className="eventos">
                  {suyos.map((e, i) => (
                    <Suceso key={i} evento={e} />
                  ))}
                </ul>
              ) : (
                <p>Sin goles</p>
              )}
            </section>
          )
        })}
      </div>
      {enVivo ? (
        <p className="leyenda">Marcador en vivo: no es oficial hasta que la liga publica el resultado.</p>
      ) : (
        faltan && <p className="leyenda">Sin {faltan} registradas.</p>
      )}
    </>
  )
}

function Suceso({ evento: e }: { evento: Evento }) {
  const { jugador } = useTorneo()
  const nombre = (id?: string) => (id && jugador(id)?.nombre) || 'Jugador sin identificar'
  if (e.tipo === 'gol') {
    return (
      <li>
        <span aria-hidden="true">⚽</span>
        <span>
          {e.autogol ? 'Autogol a favor' : e.jugadorId ? nombre(e.jugadorId) : 'Gol sin autor registrado'}
          {e.tiempoExtra && ' (tiempo extra)'}
          {e.asistenciaId && <small>Asistencia: {nombre(e.asistenciaId)}</small>}
        </span>
      </li>
    )
  }
  return (
    <li>
      <span className={`icono-tarjeta icono-${e.tipo}`} role="img" aria-label={e.tipo === 'amarilla' ? 'Tarjeta amarilla' : 'Tarjeta roja'} />
      <span>
        {nombre(e.jugadorId)}
        {e.tipo === 'roja' && e.dobleAmarilla && <small>Por doble amarilla</small>}
      </span>
    </li>
  )
}

function Compartir({ titulo, ruta, onCerrar }: { titulo: string; ruta: string; onCerrar: () => void }) {
  const url = window.location.origin + ruta
  const [aviso, setAviso] = useState('')
  return (
    <Hoja titulo="Compartir partido" onCerrar={onCerrar}>
      <p>{titulo}</p>
      <input className="enlace-copiar" readOnly value={url} aria-label="Enlace del partido" onFocus={(e) => e.target.select()} />
      <button
        type="button"
        className="boton-fuerte"
        onClick={() =>
          navigator.clipboard
            ? navigator.clipboard.writeText(url).then(
                () => setAviso('Enlace copiado.'),
                () => setAviso('No se pudo copiar. Mantén presionado el enlace para copiarlo.'),
              )
            : setAviso('No se pudo copiar. Mantén presionado el enlace para copiarlo.')
        }
      >
        Copiar enlace
      </button>
      {'share' in navigator && (
        // Cancelar el menú del teléfono no es un error.
        <button type="button" className="boton-suave" onClick={() => void navigator.share({ title: titulo, url }).catch(() => {})}>
          Compartir con otra app
        </button>
      )}
      <p role="status">{aviso}</p>
    </Hoja>
  )
}
