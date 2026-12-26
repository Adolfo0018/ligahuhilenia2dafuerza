import { useState, type ChangeEvent } from 'react'
import { nombreTorneo } from '../lib/formato'
import { descargarRespaldo, leerRespaldo, prepararRestauracion, restaurarTorneo, type Respaldo as Archivo } from '../lib/respaldo'
import type { Torneo } from '../types'
import { ErrorValidacion, useGuardado } from './useGuardado'

/** Descarga de todos los datos de la liga y restauración de un torneo desde ese archivo. */
export function Respaldo() {
  const [archivo, setArchivo] = useState<Archivo | null>(null)
  const { guardar, guardando, aviso } = useGuardado()

  async function elegir(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = '' // Permite volver a elegir el mismo archivo.
    setArchivo(null)
    if (f) await guardar(async () => setArchivo(leerRespaldo(await f.text())), 'Archivo leído')
  }

  async function restaurar(id: string, nombre: string) {
    await guardar(async () => {
      const plan = await prepararRestauracion(archivo!, id)
      const confirmado = window.confirm(
        [
          `¿Restaurar ${nombre}? Quedará como estaba en el respaldo y se perderá lo capturado después. Antes se descarga un respaldo de lo que hay ahora.`,
          ...plan.avisos,
        ].join('\n\n'),
      )
      const aceptaReservados =
        confirmado &&
        plan.reservados.length > 0 &&
        window.confirm(
          ['DATOS RESERVADOS. Esta restauración afecta lo que solo ve el administrador:', ...plan.reservados, '¿Confirmas que quieres continuar?'].join('\n\n'),
        )
      if (!confirmado || (plan.reservados.length > 0 && !aceptaReservados)) throw new ErrorValidacion('Restauración cancelada; no se cambió nada.')
      await descargarRespaldo()
      await restaurarTorneo(archivo!, id, plan, aceptaReservados)
      setArchivo(null)
    }, 'Torneo restaurado')
  }

  return (
    <div className="tarjeta formulario">
      <h2 className="titulo-seccion">Respaldo</h2>
      <p className="nota">
        Descarga un archivo con todos los torneos, capturas, solicitudes, cobros y delegados. Hazlo después de publicar cada jornada y
        guárdalo en un lugar privado: incluye los correos de los delegados.
      </p>
      <div className="acciones">
        <button type="button" className="boton" onClick={() => guardar(descargarRespaldo, 'Respaldo descargado')} disabled={guardando}>
          Descargar respaldo
        </button>
        <label className="boton boton-secundario boton-archivo" aria-disabled={guardando}>
          Restaurar desde un archivo
          <input className="sr-only" type="file" accept=".json,application/json" onChange={elegir} disabled={guardando} />
        </label>
      </div>
      {archivo && (
        <div className="respaldo-archivo">
          <p className="nota">Respaldo del {new Date(archivo.fecha).toLocaleString('es-MX', { dateStyle: 'long', timeStyle: 'short' })}</p>
          <ul>
            {Object.entries(archivo.datos.torneos).map(([id, datos]) => {
              const t = datos as Torneo
              const publicados = t.partidos.filter((p) => p.estado === 'finalizado' || p.estado === 'administrativo').length
              return (
                <li key={id}>
                  <div>
                    <strong>{nombreTorneo(t)}</strong>
                    <span className="nota">
                      {t.equipos.length} equipos · {t.jugadores.length} jugadores · {publicados} resultados
                    </span>
                  </div>
                  <button type="button" className="boton boton-chico" onClick={() => restaurar(id, nombreTorneo(t))} disabled={guardando}>
                    Restaurar
                  </button>
                </li>
              )
            })}
          </ul>
          <button type="button" className="boton-enlace" onClick={() => setArchivo(null)} disabled={guardando}>
            Cancelar
          </button>
        </div>
      )}
      {aviso}
    </div>
  )
}
