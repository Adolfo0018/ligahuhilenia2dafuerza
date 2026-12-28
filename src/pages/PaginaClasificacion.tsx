import { useMemo } from 'react'
import { AnunciosVigentes } from '../components/AnunciosVigentes'
import { CuadroLiguilla, ProyeccionLiguilla } from '../components/CuadroLiguilla'
import { Pestanas } from '../components/Pestanas'
import { AvisoSorteo, TablaGeneral } from '../components/TablaGeneral'
import { Titulo } from '../components/Titulo'
import { useTorneo } from '../lib/contexto'
import { armarLlaves } from '../lib/liguilla'
import type { Ruta } from '../lib/ruta'
import { seVe, type ConfigSitio } from '../lib/sitio'
import { calcularTabla } from '../lib/tabla'
import type { Ronda } from '../types'

export const VISTAS_TABLA = [
  { id: 'tabla', nombre: 'Tabla general' },
  { id: 'liguilla', nombre: 'Liguilla' },
] as const

export function PaginaClasificacion({ config, ruta }: { config: ConfigSitio; ruta: Ruta }) {
  const { torneo } = useTorneo()
  const tabla = useMemo(() => calcularTabla(torneo), [torneo])
  const llaves = useMemo(() => armarLlaves(torneo), [torneo])
  const vistas = VISTAS_TABLA.filter((v) => seVe(config, `clasificacion.${v.id}`))
  const elegida = ruta.apartado ?? (llaves.length && torneo.estado !== 'regular' ? 'liguilla' : 'tabla')
  const vista = vistas.find((v) => v.id === elegida)?.id ?? vistas[0].id
  return (
    <div className="columna">
      <Titulo>{vista === 'tabla' ? 'Clasificación' : 'Liguilla'}</Titulo>
      {vistas.length > 1 && (
        <Pestanas etiqueta="Vista" opciones={vistas.map((v) => ({ ...v, a: { ver: 'clasificacion', apartado: v.id }, actual: v.id === vista }))} />
      )}
      {vista === 'tabla' ? (
        <>
          <AvisoSorteo tabla={tabla} />
          <TablaGeneral tabla={tabla} />
        </>
      ) : llaves.length ? (
        <CuadroLiguilla llaves={llaves} elegida={ruta.espacio as Ronda | undefined} conPartidos={seVe(config, 'partidos')} />
      ) : (
        <ProyeccionLiguilla tabla={tabla} />
      )}
      <AnunciosVigentes />
    </div>
  )
}
