import { useOutletContext } from 'react-router'
import { contarHechas, type Recorrido, type Tarea } from '../../api/clientas.ts'
import { type DependeDe } from '../../api/fases.ts'
import Etiqueta from '../../componentes/Etiqueta.tsx'
import FasesRecorrido from '../../componentes/FasesRecorrido.tsx'
import { SinDatos } from '../../componentes/Mensajes.tsx'
import './MiProceso.css'

const QUIEN: Record<DependeDe, string> = {
  profe: 'Te toca a ti',
  equipo: 'Lo hacemos nosotras',
  externo: 'Depende de un tercero',
}

/**
 * Todo el recorrido de la profe, por fases. No enseña ningún tiempo: hasta la #66 no se puede
 * saber en qué pasos quiere el admin que los vea.
 */
function MiProceso() {
  const { fases } = useOutletContext<Recorrido>()
  const { hechas, total } = contarHechas(fases.flatMap((fase) => fase.tareas))

  return (
    <>
      <div className="titulo-portal">
        <h2>Mi proceso</h2>
        {fases.length > 0 && (
          <p className="nota">
            {hechas} de {total} pasos hechos
          </p>
        )}
      </div>
      {fases.length === 0 ? (
        <SinDatos>Cuando esté listo, aquí verás todos tus pasos.</SinDatos>
      ) : (
        <FasesRecorrido fases={fases}>{(tarea) => <Paso tarea={tarea} />}</FasesRecorrido>
      )}
    </>
  )
}

function Paso({ tarea }: { tarea: Tarea }) {
  if (tarea.estado === 'omitida') {
    return (
      <div>
        <s>{tarea.nombre}</s>
        <p className="nota">No tienes que hacerlo</p>
      </div>
    )
  }
  const hecha = tarea.estado === 'hecha'
  return (
    <div>
      <strong>{tarea.nombre}</strong>
      <p className="nota">{hecha ? 'Hecho' : QUIEN[tarea.depende_de]}</p>
      {tarea.bloqueada_por && (
        <p className="nota">Antes hay que completar «{tarea.bloqueada_por.nombre}»</p>
      )}
      {tarea.bloqueante && !hecha && <Etiqueta color="azul">Imprescindible</Etiqueta>}
    </div>
  )
}

export default MiProceso
