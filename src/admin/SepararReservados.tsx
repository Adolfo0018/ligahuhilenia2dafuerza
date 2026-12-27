import { separarPendientes } from '../lib/repositorio'
import { descargarRespaldo } from '../lib/respaldo'
import type { Torneo } from '../types'
import { useGuardado } from './useGuardado'

/**
 * Aviso de transición: torneos cuyos datos reservados siguen en el documento público. Cada torneo se separa en su propia
 * transacción; si algo se interrumpe, el aviso sigue mostrando los que faltan y se puede repetir.
 */
export function SepararReservados({ torneos }: { torneos: Torneo[] }) {
  const { guardar, guardando, aviso } = useGuardado()
  const faltan = torneos.filter((t) => t.porSeparar)
  if (!faltan.length) return aviso

  async function separar() {
    await descargarRespaldo()
    await separarPendientes()
  }

  return (
    <section className="adm-tarjeta adm-tablero">
      <h2 className="adm-subtitulo">Datos reservados por separar</h2>
      <p className="adm-nota">
        {faltan.length === 1 ? 'Un torneo todavía guarda' : `${faltan.length} torneos todavía guardan`} en su parte pública qué jugadores son
        menores de edad y los anuncios sin publicar. Al separarlos solo los verá el administrador; no cambia nada más. Antes se descarga un
        respaldo.
      </p>
      {aviso}
      <button type="button" className="adm-dorado" onClick={() => guardar(separar, 'Datos reservados separados')} disabled={guardando}>
        Separar ahora
      </button>
    </section>
  )
}
