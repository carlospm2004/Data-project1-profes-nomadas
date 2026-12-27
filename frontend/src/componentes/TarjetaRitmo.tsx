import { type Ritmo } from '../api/clientas.ts'
import { contarDias } from '../formato.ts'
import Semaforo from './Semaforo.tsx'

/** Los días que lleva desde el último hito, al lado de lo habitual en otras profes. */
function TarjetaRitmo({ ritmo: { resultado, tramo } }: { ritmo: Ritmo }) {
  const normal = tramo?.normal
  const [desde, hasta] = normal ? [Math.round(normal.dias_p25), Math.round(normal.dias_p75)] : []
  return (
    <section className="tarjeta ritmo">
      <div className="titulo-tarjeta">
        <h2>Ritmo general</h2>
        <Semaforo ritmo={resultado} />
      </div>
      {tramo && normal && <Franja dias={tramo.dias} normal={normal} />}
      <p className="nota">
        {!tramo && 'Se podrá comparar con otras profes cuando complete su primer hito.'}
        {tramo && !normal && (
          <>
            Lleva {contarDias(tramo.dias)} desde «{tramo.desde}». Todavía no hay datos suficientes de
            otras profes para comparar.
          </>
        )}
        {tramo && normal && (
          <>
            Lo habitual de «{tramo.desde}» a «{tramo.hasta}» es entre {desde} y {hasta} días.
          </>
        )}
      </p>
    </section>
  )
}

type PropsFranja = { dias: number; normal: { dias_p25: number; dias_p75: number; dias_p90: number } }

/** La franja verde es lo habitual; la marca, los días que lleva. */
function Franja({ dias, normal }: PropsFranja) {
  const total = Math.max(dias, normal.dias_p90) * 1.15
  const parte = (n: number) => `${(n / total) * 100}%`
  return (
    <div className="franja">
      <span
        className="franja-normal"
        style={{ left: parte(normal.dias_p25), width: parte(normal.dias_p75 - normal.dias_p25) }}
      />
      <span className="franja-marca" style={{ left: parte(dias) }}>
        <strong>{contarDias(dias)}</strong>
      </span>
    </div>
  )
}

export default TarjetaRitmo
