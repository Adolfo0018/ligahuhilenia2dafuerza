import { useState } from 'react'
import { useTorneo } from '../lib/contexto'
import { yaSeJugo } from '../lib/delegados'
import { marcadorEnVivo, textoEnVivo, useEnVivoTorneo, type EnVivo } from '../lib/envivo'
import { fechaCorta } from '../lib/formato'
import { estaPublicado, jornadaActual, juegaEn, marcador, porFecha } from '../lib/partidos'
import { modificarTorneo } from '../lib/repositorio'
import type { Captura, EstadoPartido, Partido, Torneo } from '../types'
import { useAdmin } from './contexto'
import { ConfirmarQuitarVivo } from './ControlEnVivo'
import { ImportarCalendario } from './ImportarCalendario'
import { BotonMas, Confirmar, cuantos, Etiqueta, FilaEquipo, Filtros, HojaForm, HojaMenu, LineaTorneo, OpcionesEquipo, type TonoEtiqueta } from './piezas'
import { Liguilla } from './SeccionLiguilla'
import { ErrorValidacion } from './useGuardado'
import { nuevoId } from './utilidades'

type Filtro = 'todos' | 'revisar' | 'vivo' | 'aplazado'

const FILTROS: { id: Filtro; nombre: string }[] = [
  { id: 'todos', nombre: 'Todos' },
  { id: 'revisar', nombre: 'Revisar' },
  { id: 'vivo', nombre: 'En vivo' },
  { id: 'aplazado', nombre: 'Aplazado' },
]

const ESTADOS: Record<EstadoPartido, { texto: string; tono?: TonoEtiqueta }> = {
  programado: { texto: 'Programado' },
  aplazado: { texto: 'Aplazado', tono: 'aplazado' },
  revision: { texto: 'En revisión', tono: 'revisar' },
  finalizado: { texto: 'Publicado', tono: 'publicado' },
  administrativo: { texto: 'Por default', tono: 'publicado' },
}

/** El estado que se muestra: el marcador en vivo y las capturas pesan más que "programado". */
function estadoVisible(partido: Partido, capturas: Captura[], vivo?: EnVivo): { texto: string; tono?: TonoEtiqueta; filtro?: Filtro } {
  if (estaPublicado(partido)) return ESTADOS[partido.estado]
  if (vivo) return { texto: textoEnVivo(vivo), tono: vivo.estado === 'final' ? 'revisar' : 'vivo', filtro: vivo.estado === 'final' ? 'revisar' : 'vivo' }
  if (capturas.length && yaSeJugo(partido)) return { texto: 'Por revisar', tono: 'revisar', filtro: 'revisar' }
  return { ...ESTADOS[partido.estado], filtro: partido.estado === 'aplazado' ? 'aplazado' : partido.estado === 'revision' ? 'revisar' : undefined }
}

const tienePublico = (p: Partido) => estaPublicado(p) || p.eventos.length > 0

/** A una vuelta: cada pareja se enfrenta una sola vez y cada equipo juega una vez por jornada. */
function validarCruce(t: Torneo, d: { id: string; jornada: number; localId: string; visitanteId: string }) {
  const otros = t.partidos.filter((p) => p.fase === 'regular' && p.id !== d.id)
  const repetido = otros.find((p) => juegaEn(p, d.localId) && juegaEn(p, d.visitanteId))
  if (repetido) throw new ErrorValidacion(`Ese partido ya existe en la jornada ${repetido.jornada}.`)
  const ocupado = [d.localId, d.visitanteId].find((id) => otros.some((p) => p.jornada === d.jornada && juegaEn(p, id)))
  if (ocupado) throw new ErrorValidacion(`${t.equipos.find((e) => e.id === ocupado)?.nombre ?? 'Ese equipo'} ya tiene partido en la jornada ${d.jornada}.`)
}

/** El partido como está ahora en el servidor. */
function vigente(t: Torneo, id: string): Partido {
  const p = t.partidos.find((x) => x.id === id)
  if (!p) throw new ErrorValidacion('Este partido ya no existe: se borró en otra sesión.')
  return p
}

export function SeccionPartidos() {
  const { torneo } = useTorneo()
  const [verLiguilla, setVerLiguilla] = useState(torneo.estado !== 'regular' && torneo.partidos.some((p) => p.fase === 'liguilla'))
  if (verLiguilla)
    return (
      <>
        <div className="adm-regreso">
          <button type="button" className="adm-plano adm-volver" onClick={() => setVerLiguilla(false)}>
            ‹ Fase regular
          </button>
        </div>
        <LineaTorneo />
        <h2 className="adm-titulo">Liguilla</h2>
        <Liguilla />
      </>
    )
  return <FaseRegular onLiguilla={() => setVerLiguilla(true)} />
}

function FaseRegular({ onLiguilla }: { onLiguilla: () => void }) {
  const { torneo } = useTorneo()
  const { capturas } = useAdmin()
  const vivos = useEnVivoTorneo()
  const regulares = torneo.partidos.filter((p) => p.fase === 'regular')
  const n = torneo.equipos.length
  // A una vuelta: con equipos impares descansa uno por jornada.
  const total = Math.max(1, n % 2 ? n : n - 1, ...regulares.map((p) => p.jornada ?? 1))
  const [jornada, setJornada] = useState(() => jornadaActual(torneo))
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [hoja, setHoja] = useState<'jornada' | 'programar' | 'agregar' | 'calendario' | null>(null)
  const cerrar = () => setHoja(null)

  const enlace = (
    <button type="button" className="adm-plano" onClick={onLiguilla}>
      Ver liguilla <span aria-hidden="true">›</span>
    </button>
  )

  if (n < 2)
    return (
      <>
        <LineaTorneo />
        <h2 className="adm-titulo">Partidos</h2>
        <p className="adm-vacio adm-bloque">Primero inscribe al menos dos equipos en “Equipos y jugadores”.</p>
      </>
    )

  const partidos = regulares.filter((p) => p.jornada === jornada).sort(porFecha)
  const juegan = new Set(partidos.flatMap((p) => [p.localId, p.visitanteId]))
  const sinPartido = torneo.equipos.filter((e) => !juegan.has(e.id))
  const visibles = partidos.filter(
    (p) =>
      filtro === 'todos' ||
      estadoVisible(
        p,
        (capturas.datos ?? []).filter((c) => c.partidoId === p.id),
        vivos.find((v) => v.partidoId === p.id),
      ).filtro === filtro,
  )

  return (
    <>
      <div className="adm-fila adm-encima">
        <LineaTorneo />
        {enlace}
      </div>
      <div className="adm-fila">
        <h2 className="adm-titulo">
          <button type="button" className="adm-selector" aria-haspopup="dialog" onClick={() => setHoja('jornada')}>
            Jornada {jornada} <span aria-hidden="true">▾</span>
          </button>
        </h2>
        <button type="button" className="adm-suave" onClick={() => setHoja('programar')}>
          + Programar
        </button>
      </div>
      <Filtros etiqueta="Estado de los partidos" opciones={FILTROS} valor={filtro} onCambiar={setFiltro} />
      <div className="adm-lista">
        {visibles.map((p) => (
          <TarjetaPartidoAdmin key={p.id} partido={p} />
        ))}
        {!visibles.length && (
          <div className="adm-vacio">
            <p>{partidos.length ? 'Sin partidos con este filtro.' : 'Sin partidos en esta jornada.'}</p>
            <button type="button" className="adm-suave" onClick={() => (partidos.length ? setFiltro('todos') : setHoja('agregar'))}>
              {partidos.length ? 'Ver todos' : 'Programar partido'}
            </button>
          </div>
        )}
        {partidos.length > 0 && sinPartido.length > 0 && <p className="adm-nota">Sin partido en esta jornada: {sinPartido.map((e) => e.nombre).join(', ')}.</p>}
      </div>

      {hoja === 'jornada' && (
        <HojaMenu
          titulo="Elegir jornada"
          opciones={Array.from({ length: total }, (_, i) => i + 1).map((j) => ({
            texto: `Jornada ${j} · ${cuantos(regulares.filter((p) => p.jornada === j).length, 'partido')}`,
            actual: j === jornada,
            alTocar: () => {
              setJornada(j)
              setFiltro('todos')
            },
          }))}
          onCerrar={cerrar}
        />
      )}
      {hoja === 'programar' && (
        <HojaMenu
          titulo="Programar"
          opciones={[
            { texto: 'Agregar partido', alTocar: () => setHoja('agregar') },
            { texto: 'Pegar calendario', alTocar: () => setHoja('calendario') },
          ]}
          onCerrar={cerrar}
        />
      )}
      {hoja === 'agregar' && <FormPartido jornadaInicial={jornada} onGuardado={setJornada} onCerrar={cerrar} />}
      {hoja === 'calendario' && <ImportarCalendario onCerrar={cerrar} />}
    </>
  )
}

export function TarjetaPartidoAdmin({ partido }: { partido: Partido }) {
  const { torneo, equipo } = useTorneo()
  const { abrir, avisar, capturas: consulta } = useAdmin()
  const enVivo = useEnVivoTorneo().find((v) => v.partidoId === partido.id)
  const [hoja, setHoja] = useState<'menu' | 'editar' | 'aplazar' | 'vivo' | 'borrar' | null>(null)
  const capturas = (consulta.datos ?? []).filter((c) => c.partidoId === partido.id)
  const publicado = estaPublicado(partido)
  const vivo = publicado ? undefined : enVivo
  const estado = estadoVisible(partido, capturas, vivo)
  const m = publicado ? marcador(partido) : vivo ? marcadorEnVivo(vivo) : null
  const nombre = `${equipo(partido.localId).nombre} vs. ${equipo(partido.visitanteId).nombre}`
  const enJuego = !!vivo && vivo.estado !== 'final'
  const porRevisar = capturas.length > 0 || !!vivo
  const cerrar = () => setHoja(null)
  const verResultado = () => abrir({ partidoId: partido.id, que: 'revision' })
  const verVivo = () => abrir({ partidoId: partido.id, que: 'vivo' })
  const textoResultado = publicado ? 'Editar resultado' : porRevisar ? 'Revisar y publicar' : 'Capturar resultado'
  const reprogramar = partido.estado === 'aplazado'

  const principal = enJuego
    ? { texto: 'Ver en vivo', alTocar: verVivo }
    : vivo
      ? { texto: 'Ver cierre', alTocar: verVivo }
      : reprogramar && !capturas.length
        ? { texto: 'Reprogramar', alTocar: () => setHoja('editar') }
        : { texto: textoResultado, alTocar: verResultado }

  return (
    <article className="adm-tarjeta">
      <div className="adm-meta">
        <span>
          {partido.fase === 'liguilla' && `${partido.vuelta === 'ida' ? 'Ida' : 'Vuelta'} · `}
          {fechaCorta(partido.fecha)} · {partido.cancha || 'Cancha por definir'}
        </span>
        <Etiqueta tono={estado.tono}>{estado.texto}</Etiqueta>
      </div>
      {[partido.localId, partido.visitanteId].map((id, i) => {
        const capturo = capturas.some((c) => c.equipoId === id)
        return (
          <FilaEquipo key={id} id={id}>
            {!publicado && capturas.length > 0 && <span className={capturo ? 'adm-bien' : 'adm-falta'}>{capturo ? 'Capturó' : 'Sin captura'}</span>}
            {m && <span className="adm-goles">{i ? m.visitante : m.local}</span>}
          </FilaEquipo>
        )
      })}
      <div className="adm-acciones">
        <button type="button" className={porRevisar || publicado ? 'adm-dorado' : 'adm-suave'} onClick={principal.alTocar}>
          {principal.texto}
        </button>
        <BotonMas de={nombre} onClick={() => setHoja('menu')} />
      </div>

      {hoja === 'menu' && (
        <HojaMenu
          titulo={nombre}
          opciones={[
            { texto: textoResultado, alTocar: verResultado },
            !publicado && { texto: vivo ? 'Ver en vivo' : 'En vivo', alTocar: verVivo },
            { texto: reprogramar ? 'Reprogramar' : 'Editar partido', alTocar: () => setHoja('editar') },
            partido.estado === 'programado' && { texto: 'Aplazar', alTocar: () => setHoja('aplazar') },
            enVivo && { texto: 'Quitar en vivo', peligro: true, alTocar: () => setHoja('vivo') },
            // En la liguilla se borra la ronda completa, no un partido suelto.
            partido.fase !== 'liguilla' && { texto: 'Borrar partido', peligro: true, alTocar: () => setHoja('borrar') },
          ]}
          onCerrar={cerrar}
        />
      )}
      {hoja === 'editar' && <FormPartido partido={partido} jornadaInicial={partido.jornada ?? 1} onCerrar={cerrar} />}
      {hoja === 'vivo' && enVivo && <ConfirmarQuitarVivo vivo={enVivo} onCerrar={cerrar} />}
      {hoja === 'aplazar' && (
        <Confirmar
          titulo="¿Aplazar el partido?"
          confirmar="Aplazar partido"
          onConfirmar={async () => {
            await modificarTorneo(torneo.id, (t) => {
              if (vigente(t, partido.id).estado !== 'programado') throw new ErrorValidacion('El partido cambió en otra sesión y ya no se puede aplazar. Cierra y revísalo.')
              return { partidos: t.partidos.map((p) => (p.id === partido.id ? { ...p, estado: 'aplazado', fecha: '' } : p)) }
            })
            avisar('Partido aplazado')
          }}
          onCerrar={cerrar}
        >
          <p>{partido.fase === 'liguilla' ? 'Conserva su llave' : `Se conserva la jornada ${partido.jornada}`} y queda con fecha por definir.</p>
        </Confirmar>
      )}
      {hoja === 'borrar' && (
        <Confirmar
          titulo={publicado ? '¿Borrar el partido y su resultado?' : '¿Borrar el partido?'}
          confirmar="Borrar partido"
          destructiva
          onConfirmar={async () => {
            await modificarTorneo(torneo.id, (t) => {
              const actual = t.partidos.find((p) => p.id === partido.id)
              if (actual && !publicado && estaPublicado(actual)) throw new ErrorValidacion('Otra sesión publicó el resultado de este partido. Cierra y revísalo antes de borrarlo.')
              return { partidos: t.partidos.filter((p) => p.id !== partido.id) }
            })
            avisar('Partido borrado')
          }}
          onCerrar={cerrar}
        >
          <p>{publicado ? 'Se quita de la tabla y de las estadísticas.' : 'Sale del calendario.'} No se puede deshacer.</p>
          {!publicado && capturas.length > 0 && <p className="adm-alerta">Los delegados ya enviaron {cuantos(capturas.length, 'captura')} de este partido; no se podrán publicar.</p>}
        </Confirmar>
      )}
    </article>
  )
}

interface PropsFormPartido {
  partido?: Partido
  jornadaInicial: number
  onGuardado?: (jornada: number) => void
  onCerrar: () => void
}

function FormPartido({ partido, jornadaInicial, onGuardado, onCerrar }: PropsFormPartido) {
  const { torneo, equipo } = useTorneo()
  const { avisar } = useAdmin()
  // El mismo id en cada intento: si se perdió la respuesta, repetir no crea otro partido.
  const [id] = useState(() => partido?.id ?? nuevoId('pa'))
  const [jornada, setJornada] = useState(String(jornadaInicial))
  const [dia, setDia] = useState(partido?.fecha.slice(0, 10) ?? '')
  // Las 00:00 significan "hora por definir".
  const [hora, setHora] = useState(partido?.fecha.slice(11, 16).replace('00:00', '') ?? '')
  const [cancha, setCancha] = useState(partido?.cancha ?? '')
  const [localId, setLocalId] = useState(partido?.localId ?? '')
  const [visitanteId, setVisitanteId] = useState(partido?.visitanteId ?? '')
  const esLiguilla = partido?.fase === 'liguilla'
  // Con resultado ya capturado no se cambian los equipos: los goles y tarjetas son de esos jugadores. En la liguilla los define la llave.
  const equiposFijos = !!partido && (esLiguilla || tienePublico(partido))
  const aplazado = partido?.estado === 'aplazado'
  const canchas = [...new Set(torneo.partidos.map((p) => p.cancha).filter(Boolean))].sort()

  async function enviar() {
    if (hora && !dia) throw new ErrorValidacion('Elige la fecha o quita la hora.')
    const fecha = dia && `${dia}T${hora || '00:00'}`
    const lugar = { fecha, cancha: cancha.trim() }
    // Ponerle fecha a un partido aplazado lo reprograma.
    const conLugar = (p: Partido): Partido => ({ ...p, ...lugar, estado: p.estado === 'aplazado' && fecha ? 'programado' : p.estado })
    const j = Number(jornada)
    if (!esLiguilla) {
      if (!Number.isInteger(j) || j < 1 || j > 60) throw new ErrorValidacion('La jornada debe ser un número de 1 a 60.')
      if (!localId || !visitanteId) throw new ErrorValidacion('Elige a los dos equipos.')
      if (localId === visitanteId) throw new ErrorValidacion('Un equipo no puede jugar contra sí mismo.')
      validarCruce(torneo, { id, jornada: j, localId, visitanteId })
    }
    await modificarTorneo(torneo.id, (t) => {
      const actual = partido ? vigente(t, id) : t.partidos.find((p) => p.id === id)
      if (esLiguilla) return { partidos: t.partidos.map((p) => (p.id === id ? conLugar(p) : p)) }
      const datos = { jornada: j, localId, visitanteId }
      validarCruce(t, { id, ...datos })
      if (actual && tienePublico(actual) && (actual.localId !== localId || actual.visitanteId !== visitanteId))
        throw new ErrorValidacion('Este partido ya tiene resultado; no se pueden cambiar sus equipos.')
      return {
        partidos: actual
          ? t.partidos.map((p) => (p.id === id ? conLugar({ ...p, ...datos }) : p))
          : [...t.partidos, { id, fase: 'regular', estado: 'programado', eventos: [], ...datos, ...lugar }],
      }
    })
    avisar(partido ? (aplazado && fecha ? 'Partido reprogramado' : 'Partido actualizado') : 'Partido agregado')
    if (!esLiguilla) onGuardado?.(j)
  }

  return (
    <HojaForm
      titulo={partido ? (aplazado ? 'Reprogramar partido' : 'Editar partido') : 'Agregar partido'}
      guardar={partido ? 'Guardar cambios' : 'Agregar partido'}
      onEnviar={enviar}
      onCerrar={onCerrar}
    >
      {equiposFijos ? (
        <p>
          <strong>
            {equipo(localId).nombre} vs. {equipo(visitanteId).nombre}
          </strong>
          <br />
          {esLiguilla ? 'Los equipos los define la llave.' : 'Ya tiene resultado: los equipos no se pueden cambiar.'}
        </p>
      ) : (
        <>
          <label className="hoja-campo">
            <span>Local</span>
            <select value={localId} onChange={(e) => setLocalId(e.target.value)}>
              <option value="">Elige equipo</option>
              <OpcionesEquipo />
            </select>
          </label>
          <label className="hoja-campo">
            <span>Visitante</span>
            <select value={visitanteId} onChange={(e) => setVisitanteId(e.target.value)}>
              <option value="">Elige equipo</option>
              <OpcionesEquipo />
            </select>
          </label>
        </>
      )}
      {!esLiguilla && (
        <label className="hoja-campo">
          <span>Jornada</span>
          <input type="number" inputMode="numeric" min={1} max={60} value={jornada} onChange={(e) => setJornada(e.target.value)} />
        </label>
      )}
      <div className="adm-par adm-par-fecha">
        <label className="hoja-campo">
          <span>Fecha</span>
          <input type="date" value={dia} onChange={(e) => setDia(e.target.value)} />
        </label>
        <label className="hoja-campo">
          <span>Hora</span>
          <input type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
        </label>
      </div>
      <label className="hoja-campo">
        <span>Cancha</span>
        <input value={cancha} onChange={(e) => setCancha(e.target.value)} list="canchas" maxLength={40} placeholder="Ej. Cancha 1" />
        <datalist id="canchas">
          {canchas.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </label>
      {!dia ? (
        <p className="adm-nota">Sin fecha, el partido aparece como “Fecha por definir”.</p>
      ) : (
        !hora && <p className="adm-nota">Sin hora, aparece solo la fecha.</p>
      )}
    </HojaForm>
  )
}
