import { NOMBRE_RITMO, type Ritmo } from '../api/clientas.ts'

/** Cómo va una clienta comparada con lo normal (DESIGN.md, sección 7). */
function Semaforo({ ritmo }: { ritmo: Ritmo['resultado'] }) {
  return <span className={`semaforo ${ritmo}`}>{NOMBRE_RITMO[ritmo]}</span>
}

export default Semaforo
