import { type Tarea } from '../../api/clientas.ts'
import Icono from '../../componentes/Icono.tsx'
import { tiempoDelPaso } from './tiempos.ts'
import './TiempoPaso.css'

/** Los días de un paso, con su reloj, debajo de su título. */
function TiempoPaso({ tarea }: { tarea: Tarea }) {
  const tiempo = tiempoDelPaso(tarea)
  if (!tiempo) return null
  return (
    <p className="nota tiempo-paso">
      <Icono nombre="reloj" />
      {tarea.estado === 'en_curso' && tarea.dias_en_curso ? `Llevas ${tiempo}` : tiempo}
    </p>
  )
}

export default TiempoPaso
