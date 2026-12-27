import { useState } from 'react'
import { useTorneo } from '../lib/contexto'
import { PLAZO_CAPTURA_HORAS } from '../lib/delegados'
import { nombreTorneo } from '../lib/formato'
import { armarLlaves, CLASIFICADOS, RONDAS, siguientePaso } from '../lib/liguilla'
import { estaPublicado } from '../lib/partidos'
import { borrarTorneo, modificarTorneo } from '../lib/repositorio'
import { calcularTabla } from '../lib/tabla'
import type { EstadoTorneo, TipoCompetencia } from '../types'
import { useAdmin } from './contexto'
import { Confirmar, cuantos, Etiqueta, FASES, HojaForm } from './piezas'
import { Respaldo } from './Respaldo'
import { Liguilla } from './SeccionLiguilla'
import { ErrorValidacion } from './useGuardado'

/** Firestore no acepta documentos de más de 1 MB; un torneo normal ocupa mucho menos. */
const LIMITE_DOCUMENTO = 1024 * 1024

export function SeccionTorneo() {
  const { torneo } = useTorneo()
  const [pestana, setPestana] = useState<'torneo' | 'liguilla'>('torneo')
  return (
    <>
      <div className="adm-fila">
        <h2 className="adm-titulo">{nombreTorneo(torneo)}</h2>
        <Etiqueta tono={torneo.estado === 'terminado' ? undefined : 'publicado'}>{FASES[torneo.estado]}</Etiqueta>
      </div>
      <div className="adm-pestanas" role="group" aria-label="Vista">
        <button type="button" aria-pressed={pestana === 'torneo'} onClick={() => setPestana('torneo')}>
          Torneo
        </button>
        <button type="button" aria-pressed={pestana === 'liguilla'} onClick={() => setPestana('liguilla')}>
          Liguilla
        </button>
      </div>
      {pestana === 'liguilla' ? <Liguilla /> : <Resumen onLiguilla={() => setPestana('liguilla')} />}
    </>
  )
}

function Resumen({ onLiguilla }: { onLiguilla: () => void }) {
  const { torneo } = useTorneo()
  const { avisar } = useAdmin()
  const [hoja, setHoja] = useState<'editar' | 'borrar' | null>(null)
  const tamano = new Blob([JSON.stringify(torneo)]).size
  const publicados = torneo.partidos.filter(estaPublicado).length
  const llaves = armarLlaves(torneo)
  const paso = siguientePaso(torneo, calcularTabla(torneo), llaves)
  const ronda = [...RONDAS].reverse().find((r) => llaves.some((l) => l.ronda === r.id))
  return (
    <div className="adm-lista">
      <section className="adm-tarjeta">
        <div className="adm-fila">
          <h3 className="adm-subtitulo">Resumen del torneo</h3>
          <button type="button" className="adm-suave" onClick={() => setHoja('editar')}>
            Editar
          </button>
        </div>
        <div className="adm-cifras">
          <div>
            <strong>{torneo.equipos.length}</strong>Equipos
          </div>
          <div>
            <strong>{torneo.jugadores.length}</strong>Jugadores
          </div>
          <div>
            <strong>{torneo.partidos.length}</strong>Partidos
          </div>
        </div>
        <div>
          <p>
            Resultados publicados{' '}
            <strong>
              {publicados} de {torneo.partidos.length}
            </strong>
          </p>
          <progress aria-label="Resultados publicados" value={publicados} max={torneo.partidos.length || 1} />
        </div>
        <div className="adm-dato">
          <span>Plazo de captura</span>
          <strong>{cuantos(torneo.plazoCapturaHoras ?? PLAZO_CAPTURA_HORAS, 'hora')}</strong>
        </div>
        <div className="adm-dato">
          <span>Espacio del torneo</span>
          <strong>{Math.round((tamano / LIMITE_DOCUMENTO) * 100)} % usado</strong>
        </div>
      </section>

      <section className="adm-tarjeta">
        <div className="adm-fila">
          <h3 className="adm-subtitulo">Liguilla</h3>
          <Etiqueta tono={paso.tipo === 'campeon' ? 'publicado' : undefined}>{paso.tipo === 'campeon' ? 'Campeón' : (ronda?.nombre ?? 'Sin generar')}</Etiqueta>
        </div>
        <p className="adm-nota">
          {paso.tipo === 'campeon'
            ? paso.campeon.equipo.nombre
            : ronda
              ? 'Consulta las llaves y captura los partidos de ida y vuelta.'
              : `Clasifican los primeros ${CLASIFICADOS} equipos. Revisa los cruces antes de generar los partidos.`}
        </p>
        <button type="button" className="adm-dorado" onClick={onLiguilla}>
          {ronda ? 'Ver liguilla' : 'Revisar cruces'}
        </button>
      </section>

      <Respaldo />

      <section className="adm-bloque adm-final">
        <h3 className="adm-subtitulo">Borrar torneo</h3>
        <p className="adm-nota">Se borra todo lo del torneo: equipos, jugadores, partidos y resultados. No se puede deshacer.</p>
        <button type="button" className="adm-peligro" onClick={() => setHoja('borrar')}>
          Borrar torneo
        </button>
      </section>

      {hoja === 'editar' && <FormTorneo onCerrar={() => setHoja(null)} />}
      {hoja === 'borrar' && (
        <Confirmar
          titulo={`¿Borrar ${nombreTorneo(torneo)}?`}
          confirmar="Borrar torneo"
          destructiva
          onConfirmar={async () => {
            await borrarTorneo(torneo.id)
            avisar('Torneo borrado')
          }}
          onCerrar={() => setHoja(null)}
        >
          <p>
            Se perderán {cuantos(torneo.equipos.length, 'equipo')}, {cuantos(torneo.jugadores.length, 'jugador', 'jugadores')} y {cuantos(torneo.partidos.length, 'partido')} con sus resultados.
          </p>
          <p className="adm-alerta">No se puede deshacer. Si podrías necesitarlo, cancela y descarga antes un respaldo.</p>
        </Confirmar>
      )}
    </div>
  )
}

function FormTorneo({ onCerrar }: { onCerrar: () => void }) {
  const { torneo } = useTorneo()
  const { avisar } = useAdmin()
  const [nombre, setNombre] = useState(torneo.nombre)
  const [tipo, setTipo] = useState<TipoCompetencia>(torneo.tipo)
  const [estado, setEstado] = useState<EstadoTorneo>(torneo.estado)
  const [plazo, setPlazo] = useState(String(torneo.plazoCapturaHoras ?? PLAZO_CAPTURA_HORAS))
  const cierra = estado === 'terminado' && torneo.estado !== 'terminado'

  async function guardar() {
    if (!nombre.trim()) throw new ErrorValidacion('Escribe el nombre del torneo.')
    const horas = Number(plazo)
    if (!Number.isInteger(horas) || horas < 1 || horas > 168) throw new ErrorValidacion('El plazo de captura debe ser de 1 a 168 horas.')
    await modificarTorneo(torneo.id, () => ({ nombre: nombre.trim(), tipo, estado, plazoCapturaHoras: horas }))
    avisar(cierra ? 'Torneo terminado' : 'Cambios guardados')
  }

  return (
    <HojaForm titulo="Editar torneo" guardar={cierra ? 'Guardar y terminar torneo' : 'Guardar cambios'} destructiva={cierra} onEnviar={guardar} onCerrar={onCerrar}>
      <label className="hoja-campo">
        <span>Competencia</span>
        <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoCompetencia)}>
          <option value="liga">Liga</option>
          <option value="copa">Copa</option>
        </select>
      </label>
      <label className="hoja-campo">
        <span>Nombre</span>
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={40} />
      </label>
      <label className="hoja-campo">
        <span>Estado</span>
        <select value={estado} onChange={(e) => setEstado(e.target.value as EstadoTorneo)}>
          <option value="regular">En curso: fase regular</option>
          <option value="liguilla">En curso: liguilla</option>
          <option value="terminado">Terminado</option>
        </select>
      </label>
      <label className="hoja-campo">
        <span>Plazo de captura de los delegados (horas, de 1 a 168)</span>
        <input type="number" inputMode="numeric" min={1} max={168} value={plazo} onChange={(e) => setPlazo(e.target.value)} />
      </label>
      <p className={cierra ? 'adm-alerta' : 'adm-nota'}>
        Al terminar el torneo, las suspensiones pendientes se eliminan{cierra && ' y queda como histórico'}. El sitio muestra primero el torneo en curso.
      </p>
    </HojaForm>
  )
}
