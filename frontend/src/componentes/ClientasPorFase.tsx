import { type Metricas } from '../api/metricas.ts'
import { contarClientas } from '../api/paises.ts'
import BarraFila from './BarraFila.tsx'

/** En qué fase está cada clienta con recorrido abierto. Sale en el resumen y en las métricas. */
function ClientasPorFase({ proceso: { por_fase, sin_perfil } }: Pick<Metricas, 'proceso'>) {
  const total = por_fase.reduce((suma, fase) => suma + fase.clientas, 0)
  const mayor = Math.max(...por_fase.map((fase) => fase.clientas))
  return (
    <section className="tarjeta">
      <div className="titulo-tarjeta">
        <h2>Clientas por fase</h2>
        <p className="nota">
          {contarClientas(total)} en marcha{sin_perfil > 0 && ` · ${sin_perfil} sin perfil`}
        </p>
      </div>
      {total === 0 ? (
        <p className="nota">Todavía no hay clientas con un recorrido en marcha.</p>
      ) : (
        <ul className="barras">
          {por_fase.map(({ fase_id, fase, clientas }) => (
            <BarraFila key={fase_id} nombre={fase} parte={clientas / mayor}>
              {clientas}
            </BarraFila>
          ))}
        </ul>
      )}
    </section>
  )
}

export default ClientasPorFase
