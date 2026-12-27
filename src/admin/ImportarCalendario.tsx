import { useMemo, useState } from 'react'
import { useTorneo } from '../lib/contexto'
import { useEnVivoTorneo } from '../lib/envivo'
import { fechaCorta } from '../lib/formato'
import { importarCalendario, seVanAPublicar } from '../lib/repositorio'
import { COLUMNAS, exportarCalendario, leerCalendario, planear, type TipoCambio } from './calendario'
import { useAdmin } from './contexto'
import { cuantos, Etiqueta, HojaForm, type TonoEtiqueta } from './piezas'

const ETIQUETAS: Record<TipoCambio, string> = {
  nuevo: 'Nuevo',
  actualiza: 'Cambia',
  igual: 'Sin cambios',
  error: 'Error',
}

const TONOS: Record<TipoCambio, TonoEtiqueta | undefined> = { nuevo: 'publicado', actualiza: 'revisar', igual: undefined, error: 'roja' }

const EJEMPLO = `Jornada\tLocal\tVisitante\tFecha\tHora\tCancha\tGoles local\tGoles visitante
5\tDEPORTIVO HOMUN\tAJAX CUZAMA\t15/11/2026\t12:00\tHomun\t\t
4\tZORROS HUHI\tBODKA JR HUHI\t08/11/2026\t13:00\tHuhi\t4\t2`

/** Descarga el calendario actual como CSV para editarlo en Excel o Google Sheets. */
export function descargarCalendario(nombreTorneo: string, contenido: string) {
  const url = URL.createObjectURL(new Blob([contenido], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `calendario-${nombreTorneo.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export function ImportarCalendario({ onCerrar }: { onCerrar: () => void }) {
  const { torneo, equipo } = useTorneo()
  const { capturas: consulta, avisar } = useAdmin()
  const vivos = useEnVivoTorneo()
  const [texto, setTexto] = useState('')
  const capturas = consulta.datos ?? []
  const plan = useMemo(() => (texto.trim() ? planear(torneo, leerCalendario(texto, torneo)) : null), [texto, torneo])
  const cuenta = (tipo: TipoCambio) => plan?.cambios.filter((c) => c.tipo === tipo).length ?? 0
  const porGuardar = cuenta('nuevo') + cuenta('actualiza')
  const publica = new Set(plan ? seVanAPublicar(torneo, plan).map((p) => p.id) : [])

  /** Lo que se cierra al publicar un resultado que ya tenía envíos de los delegados. */
  function cierra(partidoId?: string) {
    if (!partidoId || !publica.has(partidoId)) return ''
    const n = capturas.filter((c) => c.partidoId === partidoId).length
    const partes = [
      n && `cierra ${n === 1 ? '1 captura' : `${n} capturas`} de los delegados`,
      vivos.some((v) => v.partidoId === partidoId) && 'quita el marcador en vivo',
    ].filter(Boolean)
    return partes.length ? `; ${partes.join(' y ')}` : ''
  }

  async function aplicar() {
    if (!plan) return
    await importarCalendario(torneo.id, { torneo, plan, capturas, vivos }, (t) => planear(t, leerCalendario(texto, t)))
    avisar(cuantos(porGuardar, 'partido guardado', 'partidos guardados'))
  }

  return (
    <HojaForm
      titulo="Pegar calendario"
      guardar={porGuardar ? `Guardar ${cuantos(porGuardar, 'partido')}` : 'Guardar'}
      bloqueo={
        // Sin las capturas no se sabe qué envíos se cerrarían al publicar.
        !consulta.datos ? 'Espera a que carguen las capturas de los delegados.' : plan && !porGuardar ? 'No hay partidos nuevos ni con cambios para guardar.' : !plan && 'Pega las filas para revisarlas antes de guardar.'
      }
      sucio={!!texto}
      onEnviar={aplicar}
      onCerrar={onCerrar}
    >
      <p>
        Copia las filas desde Excel o Google Sheets y pégalas aquí. Columnas, en este orden: <strong>{COLUMNAS.join(' · ')}</strong>.
      </p>
      <p className="adm-nota">
        Solo jornada, local y visitante son obligatorias; la primera fila puede traer los títulos. Los partidos que ya existen se actualizan
        (fecha, hora, cancha o resultado) y los que no, se crean. Los resultados se cargan sin goleadores.
      </p>
      <div className="adm-acciones">
        <button type="button" className="adm-suave" onClick={() => descargarCalendario(torneo.nombre, exportarCalendario(torneo))}>
          Descargar calendario (Excel)
        </button>
        {!texto && (
          <button type="button" className="adm-suave" onClick={() => setTexto(EJEMPLO)}>
            Ver un ejemplo
          </button>
        )}
      </div>
      <label className="hoja-campo">
        <span>Filas del calendario</span>
        <textarea rows={6} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={COLUMNAS.join('\t')} spellCheck={false} />
      </label>
      {plan && (
        <>
          <p>
            <strong>
              {cuantos(cuenta('nuevo'), 'nuevo')} · {cuenta('actualiza')} con cambios · {cuenta('igual')} sin cambios · {cuenta('error')} con error
            </strong>
            {cuenta('error') > 0 && ' (no se guardan)'}
          </p>
          <div>
            {plan.cambios.map((c) => {
              const p = c.partidoId ? plan.partidos.find((x) => x.id === c.partidoId) : undefined
              return (
                <div key={c.fila.linea} className="adm-previa-fila">
                  <div className="adm-meta">
                    <span>
                      Fila {c.fila.linea}
                      {c.fila.jornada ? ` · J${c.fila.jornada}` : ''}
                    </span>
                    <Etiqueta tono={TONOS[c.tipo]}>{ETIQUETAS[c.tipo]}</Etiqueta>
                  </div>
                  <strong>
                    {c.fila.localId ? equipo(c.fila.localId).nombre : c.fila.textoLocal || '¿?'} vs {c.fila.visitanteId ? equipo(c.fila.visitanteId).nombre : c.fila.textoVisitante || '¿?'}
                  </strong>
                  {p && (
                    <span className="adm-nota">
                      {fechaCorta(p.fecha)}
                      {p.cancha && ` · ${p.cancha}`}
                    </span>
                  )}
                  {(c.detalle || cierra(c.partidoId)) && (
                    <span className={c.tipo === 'error' ? 'adm-problema' : cierra(c.partidoId) ? 'adm-alerta' : 'adm-nota'}>
                      {c.detalle}
                      {cierra(c.partidoId)}
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}
    </HojaForm>
  )
}
