import { contarDias } from '../formato.ts'
import './Franja.css'

type Props = {
  dias: number
  normal: { dias_p25: number; dias_p75: number; dias_p90: number }
  conDias?: boolean // los días encima de la marca, si no se dicen al lado
}

/** La franja verde es lo habitual; la marca, los días que lleva. */
function Franja({ dias, normal, conDias = false }: Props) {
  const total = Math.max(dias, normal.dias_p90) * 1.15
  const parte = (n: number) => `${(n / total) * 100}%`
  return (
    <div className={conDias ? 'franja con-dias' : 'franja'}>
      <span
        className="franja-normal"
        style={{ left: parte(normal.dias_p25), width: parte(normal.dias_p75 - normal.dias_p25) }}
      />
      <span className="franja-marca" style={{ left: parte(dias) }}>
        {conDias && <strong>{contarDias(dias)}</strong>}
      </span>
    </div>
  )
}

export default Franja
