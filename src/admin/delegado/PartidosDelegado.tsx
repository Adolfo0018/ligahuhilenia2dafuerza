import { useState, type ReactNode } from 'react'
import { useTorneo } from '../../lib/contexto'
import { useCapturasDeEquipo, venceCaptura } from '../../lib/delegados'
import { iniciarComoDelegado, marcadorEnVivo, textoEnVivo, useAhora, useEnVivoTorneo } from '../../lib/envivo'
import { etiquetaPartido, fechaCorta, fechaSinHora } from '../../lib/formato'
import { juegaEn, marcador } from '../../lib/partidos'
import type { Equipo } from '../../types'
import { sinEnviar, type Borrador } from './borrador'
import { CapturaDelegado } from './CapturaDelegado'
import { HojaConfirmar } from './HojaConfirmar'
import { Marcador } from './Marcador'
import { MarcadorDelegado } from './MarcadorDelegado'
import { diaLocal, repartir, tituloPartido, type PartidoDelegado } from './partidos'

export interface Vista {
  partidoId: string
  modo: 'marcador' | 'captura'
}

export type Borradores = Record<string, Borrador | undefined>

interface Props {
  equipo: Equipo
  uid: string
  vista: Vista | null
  onVista: (v: Vista | null) => void
  borradores: Borradores
  onBorradores: (cambio: (b: Borradores) => Borradores) => void
}

/** Cuántos partidos se ven de entrada en las secciones largas. */
const A_LA_VISTA = 4

export function PartidosDelegado({ equipo, uid, vista, onVista, borradores, onBorradores }: Props) {
  const { torneo, equipo: buscarEquipo } = useTorneo()
  const { datos: capturas, error } = useCapturasDeEquipo(torneo.id, equipo.id)
  const vivos = useEnVivoTorneo()
  // Sin consultar nada: solo vuelve a dibujar cuando pasa la hora de un partido o cambia el día.
  const hoy = diaLocal(useAhora(true))
  /** Partidos en los que ya confirmó que terminaron. Es solo de esta sesión y no cambia el marcador en vivo. */
  const [confirmados, setConfirmados] = useState<string[]>([])
  const [hoja, setHoja] = useState<{ que: 'iniciar' | 'termino'; id: string } | null>(null)
  const [enviada, setEnviada] = useState('')

  if (!capturas) return <p className="vacio dlg-margen">Cargando partidos…</p>
  if (error) return <p className="mensaje mensaje-error dlg-margen">No se pudieron leer tus capturas. Recarga la página; si sigue igual, avisa al administrador.</p>

  const secciones = repartir(torneo.partidos.filter((p) => juegaEn(p, equipo.id)), capturas, vivos, hoy)
  const todos = Object.values(secciones).flat()
  const buscar = (id?: string) => todos.find((p) => p.partido.id === id)
  const borrador = (id: string) => borradores[id]

  function abrir(modo: Vista['modo'], id: string) {
    setEnviada('')
    onVista({ partidoId: id, modo })
    window.scrollTo(0, 0)
  }
  function capturar(p: PartidoDelegado) {
    const id = p.partido.id
    // El final ya está confirmado si se marcó en vivo, si ya había enviado su captura o si lo dijo en esta sesión.
    if (p.captura || p.vivo?.estado === 'final' || confirmados.includes(id)) abrir('captura', id)
    else setHoja({ que: 'termino', id })
  }

  const actual = buscar(vista?.partidoId)
  if (vista && actual) {
    const volver = (
      <button type="button" className="dlg-volver" onClick={() => onVista(null)}>
        <span aria-hidden="true">←</span> Todos los partidos
      </button>
    )
    if (vista.modo === 'marcador')
      return (
        <>
          {volver}
          {actual.vivo && actual.situacion !== 'publicado' ? (
            <MarcadorDelegado key={actual.partido.id} dato={actual} vivo={actual.vivo} equipo={equipo} onCapturar={() => abrir('captura', actual.partido.id)} />
          ) : (
            <p className="vacio dlg-margen">
              {actual.situacion === 'publicado' ? 'El administrador ya publicó el resultado de este partido.' : 'El marcador en vivo de este partido no está abierto.'}
            </p>
          )}
        </>
      )
    return (
      <>
        {volver}
        <CapturaDelegado
          key={actual.partido.id}
          dato={actual}
          equipo={equipo}
          uid={uid}
          borrador={borrador(actual.partido.id)}
          onBorrador={(b) => onBorradores((antes) => ({ ...antes, [actual.partido.id]: b }))}
          onEnviada={() => {
            onBorradores((antes) => ({ ...antes, [actual.partido.id]: undefined }))
            setEnviada(`Captura enviada: ${etiquetaPartido(actual.partido)}. El administrador la revisa y publica el resultado.`)
            onVista(null)
            window.scrollTo(0, 0)
          }}
        />
      </>
    )
  }

  const tarjeta = (p: PartidoDelegado) => (
    <Tarjeta
      key={p.partido.id}
      dato={p}
      equipo={equipo}
      corrigiendo={sinEnviar(borrador(p.partido.id), p.captura)}
      onCapturar={() => capturar(p)}
      onMarcador={() => abrir('marcador', p.partido.id)}
    />
  )
  const destacado = (p: PartidoDelegado) =>
    p.situacion === 'enviada' ? (
      tarjeta(p)
    ) : (
      <Destacado
        key={p.partido.id}
        dato={p}
        corrigiendo={sinEnviar(borrador(p.partido.id), p.captura)}
        onIniciar={() => setHoja({ que: 'iniciar', id: p.partido.id })}
        onCapturar={() => capturar(p)}
        onMarcador={() => abrir('marcador', p.partido.id)}
      />
    )
  const enHoja = buscar(hoja?.id)

  return (
    <div className="dlg-cuerpo">
      {enviada && (
        <p className="mensaje mensaje-ok" role="status">
          {enviada}
        </p>
      )}
      {secciones.abiertos.length > 0 && (
        <section className="dlg-bloque">
          <h2 className="dlg-titulo">Marcador abierto</h2>
          {secciones.abiertos.map(destacado)}
        </section>
      )}
      <section className="dlg-bloque">
        <h2 className="dlg-titulo">Hoy · {fechaSinHora(hoy)}</h2>
        {secciones.hoy.length ? (
          <>
            {secciones.hoy.map(destacado)}
            <p className="nota">Cada delegado registra los goles de su equipo.</p>
          </>
        ) : (
          <p className="vacio">Hoy no tienes partido.</p>
        )}
      </section>
      {secciones.anteriores.length > 0 && (
        <section className="dlg-bloque">
          <h2 className="dlg-titulo">Jornadas anteriores</h2>
          {secciones.anteriores.map(tarjeta)}
        </section>
      )}
      <SeccionLarga titulo="Próximos partidos" partidos={secciones.proximos} dibujar={tarjeta} />
      <SeccionLarga titulo="Resultados publicados" partidos={secciones.publicados} dibujar={tarjeta} />

      {hoja && enHoja && (
        <HojaConfirmar
          titulo={hoja.que === 'iniciar' ? '¿Iniciar el partido?' : '¿Ya terminó el partido?'}
          confirmar={hoja.que === 'iniciar' ? 'Iniciar marcador en vivo' : 'Sí, ya terminó'}
          cancelar={hoja.que === 'iniciar' ? 'Todavía no' : 'No, volver'}
          bloqueo={
            (hoja.que === 'iniciar' ? enHoja.situacion !== 'hoy' : !enHoja.puedeCapturar) && 'Este partido ya cambió: el marcador está abierto o el resultado ya se publicó.'
          }
          onConfirmar={async () => {
            if (hoja.que === 'iniciar') await iniciarComoDelegado(torneo.id, enHoja.partido)
            else setConfirmados((c) => [...c, hoja.id])
            abrir(hoja.que === 'iniciar' ? 'marcador' : 'captura', hoja.id)
          }}
          onCerrar={() => setHoja(null)}
        >
          <p>
            <strong>
              {buscarEquipo(enHoja.partido.localId).nombre} vs. {buscarEquipo(enHoja.partido.visitanteId).nombre}
            </strong>
            <br />
            {etiquetaPartido(enHoja.partido)} · {fechaCorta(enHoja.partido.fecha)}
          </p>
          {hoja.que === 'iniciar' ? (
            <p>Empieza el primer tiempo y el marcador se ve en el sitio público. Cada delegado suma los goles de su equipo.</p>
          ) : (
            <p>
              Vas a capturar los goles y las tarjetas de {equipo.nombre} sin usar el marcador en vivo.
              {enHoja.vivo && ' El marcador que está abierto no se cierra.'}
            </p>
          )}
        </HojaConfirmar>
      )}
    </div>
  )
}

function SeccionLarga({ titulo, partidos, dibujar }: { titulo: string; partidos: PartidoDelegado[]; dibujar: (p: PartidoDelegado) => ReactNode }) {
  const [todos, setTodos] = useState(false)
  if (!partidos.length) return null
  return (
    <section className="dlg-bloque">
      <h2 className="dlg-titulo">{titulo}</h2>
      {(todos ? partidos : partidos.slice(0, A_LA_VISTA)).map(dibujar)}
      {partidos.length > A_LA_VISTA && (
        <button type="button" className="dlg-suave" aria-expanded={todos} onClick={() => setTodos(!todos)}>
          {todos ? 'Ver menos' : `Ver los ${partidos.length}`}
        </button>
      )}
    </section>
  )
}

/** Aviso del plazo (RN-017). Solo informa: no impide capturar. */
function PlazoVencido({ dato }: { dato: PartidoDelegado }) {
  const { torneo } = useTorneo()
  const vence = venceCaptura(dato.partido, torneo)
  if (dato.captura || !dato.puedeCapturar || vence === undefined || vence >= Date.now()) return null
  return <p className="dlg-plazo">Ya venció el plazo para capturar. Todavía puedes hacerlo; el administrador fue avisado.</p>
}

/** Partido de hoy o con el marcador abierto. */
function Destacado({ dato, corrigiendo, onIniciar, onCapturar, onMarcador }: {
  dato: PartidoDelegado
  corrigiendo: boolean
  onIniciar: () => void
  onCapturar: () => void
  onMarcador: () => void
}) {
  const { partido, situacion, vivo, puedeCapturar } = dato
  const ahora = useAhora(situacion === 'envivo')
  const m = vivo && marcadorEnVivo(vivo)
  const hora = partido.fecha.slice(11, 16)
  return (
    <article className="dlg-destacado">
      <div className="dlg-fila-titulo">
        <strong>{tituloPartido(partido)}</strong>
        <span className="dlg-chip">{vivo ? textoEnVivo(vivo, ahora) : 'Sin iniciar'}</span>
      </div>
      <Marcador partido={partido}>
        {m ? (
          <span className="dlg-goles">
            {m.local} – {m.visitante}
          </span>
        ) : (
          <span className="dlg-hora">{hora && hora !== '00:00' ? hora : 'Por definir'}</span>
        )}
        <span>{partido.cancha || 'Cancha por definir'}</span>
        {m && <span>Provisional</span>}
      </Marcador>
      {situacion === 'hoy' && (
        <button type="button" className="dlg-dorado dlg-principal" onClick={onIniciar}>
          Iniciar marcador en vivo
        </button>
      )}
      {situacion === 'envivo' && (
        <button type="button" className="dlg-dorado dlg-principal" onClick={onMarcador}>
          Abrir marcador en vivo
        </button>
      )}
      {situacion === 'final' ? (
        <>
          <button type="button" className="dlg-dorado dlg-principal" onClick={onCapturar}>
            {corrigiendo ? 'Continuar captura' : 'Completar captura'}
          </button>
          <button type="button" className="dlg-claro" onClick={onMarcador}>
            Ver marcador final
          </button>
        </>
      ) : (
        puedeCapturar && (
          <button type="button" className="dlg-claro" onClick={onCapturar}>
            {corrigiendo ? 'Continuar captura sin enviar' : `¿Ya terminó? Capturar sin ${vivo ? 'cerrar el marcador' : 'marcador en vivo'}`}
          </button>
        )
      )}
      <PlazoVencido dato={dato} />
    </article>
  )
}

function Tarjeta({ dato, equipo, corrigiendo, onCapturar, onMarcador }: {
  dato: PartidoDelegado
  equipo: Equipo
  corrigiendo: boolean
  onCapturar: () => void
  onMarcador: () => void
}) {
  const { equipo: buscarEquipo } = useTorneo()
  const { partido, situacion, captura, vivo, puedeCapturar } = dato
  const m = marcador(partido)
  const [local, visitante] = [buscarEquipo(partido.localId).nombre, buscarEquipo(partido.visitanteId).nombre]
  const golesEnviados = captura?.eventos.filter((e) => e.tipo === 'gol').length ?? 0
  const [estado, clase] = {
    publicado: ['Publicado', 'dlg-chip-publicado'],
    enviada: ['En revisión', 'dlg-chip-revision'],
    final: ['Falta tu captura', 'dlg-chip-pendiente'],
    anterior: ['Falta tu captura', 'dlg-chip-pendiente'],
    proximo: [partido.estado === 'aplazado' ? 'Aplazado' : 'Programado', ''],
    // Se dibujan con <Destacado>.
    hoy: ['Sin iniciar', ''],
    envivo: ['En vivo', ''],
  }[situacion]
  return (
    <article className="dlg-tarjeta-partido">
      <div className="dlg-fila-titulo">
        <strong>{tituloPartido(partido)}</strong>
        <span className={`dlg-chip ${clase}`}>{estado}</span>
      </div>
      <h3>
        {local} {situacion === 'publicado' ? <span className="dlg-resultado">{`${m.local} – ${m.visitante}`}</span> : 'vs.'} {visitante}
      </h3>
      <p>
        {[fechaCorta(partido.fecha), partido.cancha, partido.localId === equipo.id ? 'Juegas de local' : 'Juegas de visitante'].filter(Boolean).join(' · ')}
      </p>
      {partido.administrativo && situacion === 'publicado' && <p>Resultado administrativo.</p>}
      {partido.penales && situacion === 'publicado' && (
        <p>
          Penales: {partido.penales.local} – {partido.penales.visitante}
        </p>
      )}
      {captura && situacion === 'enviada' && (
        <p>
          Enviaste {golesEnviados === 1 ? '1 gol' : `${golesEnviados} goles`} de tu equipo.
          {corrigiendo && <strong> Tienes una corrección sin enviar.</strong>}
        </p>
      )}
      {!captura && corrigiendo && situacion !== 'publicado' && (
        <p>
          <strong>Tienes una captura sin enviar.</strong>
        </p>
      )}
      <PlazoVencido dato={dato} />
      {puedeCapturar && (
        <button type="button" className="dlg-enlace" onClick={onCapturar}>
          {corrigiendo ? (captura ? 'Continuar corrección' : 'Continuar captura') : captura ? 'Corregir mi captura' : situacion === 'final' ? 'Completar captura' : 'Capturar resultado'}{' '}
          <span aria-hidden="true">→</span>
        </button>
      )}
      {vivo && situacion === 'enviada' && vivo.estado !== 'final' && (
        <button type="button" className="dlg-enlace" onClick={onMarcador}>
          Ver marcador en vivo <span aria-hidden="true">→</span>
        </button>
      )}
    </article>
  )
}
