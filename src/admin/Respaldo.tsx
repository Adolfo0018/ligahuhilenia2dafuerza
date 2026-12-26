import { useState, type ChangeEvent } from 'react'
import { nombreTorneo } from '../lib/formato'
import { descargarRespaldo, leerRespaldo, restaurarTorneo, type Respaldo as Archivo } from '../lib/respaldo'
import type { Torneo } from '../types'
import { useGuardado } from './useGuardado'

/** Descarga de todos los datos de la liga y restauración de un torneo desde ese archivo. */
export function Respaldo() {
  const [archivo, setArchivo] = useState<Archivo | null>(null)
  const { guardar, guardando, aviso } = useGuardado()

  async function elegir(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    setArchivo(null)
    if (f) await guardar(async () => setArchivo(leerRespaldo(await f.text())), 'Archivo leído')
  }

  function restaurar(id: string, nombre: string) {
    const confirmado = window.confirm(
      `¿Restaurar ${nombre}? Quedará como estaba en el respaldo y se perderá lo capturado después. Antes se descarga un respaldo de lo que hay ahora.`,
    )
    if (!confirmado) return
    guardar(async () => {
      await descargarRespaldo()
      await restaurarTorneo(archivo!, id)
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
      </div>
      <label className="campo">
        <span>Restaurar un torneo desde un respaldo</span>
        <input type="file" accept=".json,application/json" onChange={elegir} disabled={guardando} />
      </label>
      {archivo && (
        <>
          <p className="nota">Respaldo del {new Date(archivo.fecha).toLocaleString('es-MX', { dateStyle: 'long', timeStyle: 'short' })}</p>
          {Object.entries(archivo.datos.torneos).map(([id, datos]) => {
            const t = datos as Torneo
            const publicados = t.partidos.filter((p) => p.estado === 'finalizado' || p.estado === 'administrativo').length
            return (
              <div className="acciones" key={id}>
                <span>
                  <strong>{nombreTorneo(t)}</strong>: {t.equipos.length} equipos, {t.jugadores.length} jugadores, {publicados} resultados
                </span>
                <button type="button" className="boton boton-chico boton-secundario" onClick={() => restaurar(id, nombreTorneo(t))} disabled={guardando}>
                  Restaurar
                </button>
              </div>
            )
          })}
        </>
      )}
      {aviso}
    </div>
  )
}
