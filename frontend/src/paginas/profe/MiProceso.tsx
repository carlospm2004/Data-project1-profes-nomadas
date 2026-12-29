import { Link } from 'react-router'
import { contarHechas, type Tarea } from '../../api/clientas.ts'
import Etiqueta from '../../componentes/Etiqueta.tsx'
import FasesRecorrido from '../../componentes/FasesRecorrido.tsx'
import Icono from '../../componentes/Icono.tsx'
import { SinDatos } from '../../componentes/Mensajes.tsx'
import { usePortal } from '../../zonas/usePortal.ts'
import './MiProceso.css'
import { aQuienLeToca } from './quien.ts'
import { tiempoDelPaso } from './tiempos.ts'

/** Todo el recorrido de la profe, por fases, con los días de los pasos en los que los ve. */
function MiProceso() {
  const { fases, fecha_fin: cerrado } = usePortal().recorrido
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
        <FasesRecorrido fases={fases}>
          {(tarea) => <Paso tarea={tarea} cerrado={cerrado !== null} />}
        </FasesRecorrido>
      )}
    </>
  )
}

function Paso({ tarea, cerrado }: { tarea: Tarea; cerrado: boolean }) {
  if (tarea.estado === 'omitida') {
    return (
      <div>
        <s>{tarea.nombre}</s>
        <p className="nota">No tienes que hacerlo</p>
      </div>
    )
  }
  const hecha = tarea.estado === 'hecha'
  const tiempo = cerrado ? '' : tiempoDelPaso(tarea)
  return (
    <>
      <div>
        <Link className="abrir-paso" to={`/profe/proceso/${tarea.id}`}>
          {tarea.nombre}
        </Link>
        <p className="nota">
          {hecha ? 'Hecho' : aQuienLeToca(tarea)}
          {tiempo && ` · ${tiempo}`}
        </p>
        {tarea.bloqueada_por && (
          <p className="nota">Antes hay que completar «{tarea.bloqueada_por.nombre}»</p>
        )}
        {tarea.bloqueante && !hecha && <Etiqueta color="azul">Imprescindible</Etiqueta>}
      </div>
      <Icono nombre="siguiente" />
    </>
  )
}

export default MiProceso
