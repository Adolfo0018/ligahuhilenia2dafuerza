import { useState } from 'react'
import { nombreTorneo } from '../lib/formato'
import { crearTorneo } from '../lib/repositorio'
import type { TipoCompetencia, Torneo } from '../types'
import { HojaForm } from './piezas'
import { ErrorValidacion } from './useGuardado'

export function NuevoTorneo({ torneos, onCreado, onCerrar }: { torneos: Torneo[]; onCreado: (id: string) => void; onCerrar: () => void }) {
  // Liga y Copa se alternan: se propone la competencia contraria a la más reciente.
  const [tipo, setTipo] = useState<TipoCompetencia>(torneos[0]?.tipo === 'liga' ? 'copa' : 'liga')
  const [nombre, setNombre] = useState('')
  const [copiarDe, setCopiarDe] = useState('')
  const enCurso = torneos.filter((t) => t.estado !== 'terminado')

  async function crear() {
    if (!nombre.trim()) throw new ErrorValidacion('Escribe el nombre del torneo.')
    onCreado(await crearTorneo({ tipo, nombre: nombre.trim(), copiarDe: torneos.find((t) => t.id === copiarDe), terminar: enCurso }))
  }

  return (
    <HojaForm titulo="Nuevo torneo" guardar="Crear torneo" onEnviar={crear} onCerrar={onCerrar}>
      <label className="hoja-campo">
        <span>Competencia</span>
        <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoCompetencia)}>
          <option value="liga">Liga</option>
          <option value="copa">Copa</option>
        </select>
      </label>
      <label className="hoja-campo">
        <span>Nombre</span>
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej. Clausura 2027" maxLength={40} />
      </label>
      {torneos.length > 0 && (
        <label className="hoja-campo">
          <span>Equipos y jugadores</span>
          <select value={copiarDe} onChange={(e) => setCopiarDe(e.target.value)}>
            <option value="">Empezar sin equipos</option>
            {torneos.map((t) => (
              <option key={t.id} value={t.id}>
                Copiar de {nombreTorneo(t)}
              </option>
            ))}
          </select>
        </label>
      )}
      {enCurso.length > 0 && (
        <p className="adm-alerta">Al crearlo, {enCurso.map(nombreTorneo).join(' y ')} pasará a terminado: solo hay un torneo en curso a la vez.</p>
      )}
    </HojaForm>
  )
}
