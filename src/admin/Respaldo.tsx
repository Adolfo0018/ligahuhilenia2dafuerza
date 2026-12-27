import { useRef, useState, type ChangeEvent } from 'react'
import { nombreTorneo } from '../lib/formato'
import { estaPublicado } from '../lib/partidos'
import { descargarRespaldo, leerRespaldo, prepararRestauracion, restaurarTorneo, type PlanRestauracion, type Respaldo as Archivo } from '../lib/respaldo'
import type { Torneo } from '../types'
import { HojaConfirmar } from './delegado/HojaConfirmar'
import { cuantos } from './piezas'
import { useGuardado } from './useGuardado'

/** El torneo que se va a restaurar, con lo que se revisó. `reservados` = ya aceptó lo general y falta la segunda confirmación. */
interface Paso {
  id: string
  nombre: string
  plan: PlanRestauracion
  reservados: boolean
}

/** Descarga de todos los datos de la liga y restauración de un torneo desde ese archivo. */
export function Respaldo() {
  const [archivo, setArchivo] = useState<Archivo | null>(null)
  const [paso, setPaso] = useState<Paso | null>(null)
  /** La hoja se cierra porque avanzó, no porque se canceló. */
  const avance = useRef(false)
  const { guardar, fallar, guardando, aviso } = useGuardado()

  async function elegir(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = '' // Permite volver a elegir el mismo archivo.
    setArchivo(null)
    if (f) await guardar(async () => setArchivo(leerRespaldo(await f.text())), 'Archivo leído')
  }

  const revisar = (id: string, nombre: string) =>
    guardar(async () => setPaso({ id, nombre, plan: await prepararRestauracion(archivo!, id), reservados: false }), 'Archivo revisado')

  async function restaurar({ id, plan, reservados }: Paso) {
    await descargarRespaldo()
    await restaurarTorneo(archivo!, id, plan, reservados)
    avance.current = true
    setArchivo(null)
    setPaso(null)
    guardar(async () => {}, 'Torneo restaurado')
  }

  function cerrar() {
    if (avance.current) return void (avance.current = false)
    setPaso(null)
    fallar('Restauración cancelada; no se cambió nada.')
  }

  return (
    <section className="adm-tarjeta">
      <h2 className="adm-subtitulo">Respaldo y restauración</h2>
      <p className="adm-nota">
        Descarga un archivo con todos los torneos, capturas, solicitudes, cobros y delegados. Hazlo después de publicar cada jornada y
        guárdalo en un lugar privado: incluye los correos de los delegados.
      </p>
      <button type="button" className="adm-suave" onClick={() => guardar(descargarRespaldo, 'Respaldo descargado')} disabled={guardando}>
        Descargar respaldo
      </button>
      <label className="adm-suave adm-archivo" aria-disabled={guardando}>
        Restaurar desde un archivo
        <input className="sr-only" type="file" accept=".json,application/json" onChange={elegir} disabled={guardando} />
      </label>
      {archivo && (
        <div className="adm-separados">
          <p className="adm-nota">Respaldo del {new Date(archivo.fecha).toLocaleString('es-MX', { dateStyle: 'long', timeStyle: 'short' })}</p>
          {Object.entries(archivo.datos.torneos).map(([id, datos]) => {
            const t = datos as Torneo
            return (
              <div key={id} className="adm-fila">
                <div>
                  <strong>{nombreTorneo(t)}</strong>
                  <p className="adm-nota">
                    {cuantos(t.equipos.length, 'equipo')} · {cuantos(t.jugadores.length, 'jugador', 'jugadores')} · {cuantos(t.partidos.filter(estaPublicado).length, 'resultado')}
                  </p>
                </div>
                <button type="button" className="adm-dorado" aria-label={`Restaurar ${nombreTorneo(t)}`} onClick={() => revisar(id, nombreTorneo(t))} disabled={guardando}>
                  Restaurar
                </button>
              </div>
            )
          })}
          <button type="button" className="adm-plano" onClick={() => setArchivo(null)} disabled={guardando}>
            Cancelar
          </button>
        </div>
      )}
      {aviso}
      {paso && !paso.reservados && (
        <HojaConfirmar
          key="general"
          titulo={`¿Restaurar ${paso.nombre}?`}
          confirmar={paso.plan.reservados.length ? 'Continuar' : 'Restaurar torneo'}
          destructiva
          onConfirmar={() => {
            if (!paso.plan.reservados.length) return restaurar(paso)
            avance.current = true
            setPaso({ ...paso, reservados: true })
          }}
          onCerrar={cerrar}
        >
          <p>Quedará como estaba en el respaldo y se perderá lo capturado después. Antes se descarga un respaldo de lo que hay ahora.</p>
          {paso.plan.avisos.map((a) => (
            <p key={a} className="adm-alerta">
              {a}
            </p>
          ))}
        </HojaConfirmar>
      )}
      {paso?.reservados && (
        <HojaConfirmar key="reservados" titulo="Datos reservados" confirmar="Sí, restaurar" destructiva onConfirmar={() => restaurar(paso)} onCerrar={cerrar}>
          <p>Esta restauración afecta lo que solo ve el administrador:</p>
          {paso.plan.reservados.map((r) => (
            <p key={r} className="adm-alerta">
              {r}
            </p>
          ))}
          <p>¿Confirmas que quieres continuar?</p>
        </HojaConfirmar>
      )}
    </section>
  )
}
