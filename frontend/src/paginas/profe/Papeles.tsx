import { SinDatos } from '../../componentes/Mensajes.tsx'
import { usePortal } from '../../zonas/usePortal.ts'
import Entregas from './Entregas.tsx'

/** Los documentos que tiene que entregar la profe y cómo va cada uno. */
function Papeles() {
  const { recorrido } = usePortal()
  const papeles = recorrido.fases.flatMap(({ nombre, tareas }) =>
    tareas
      .filter(({ tipo, estado }) => tipo === 'subir' && estado !== 'omitida')
      .map((tarea) => ({ tarea, fase: nombre })),
  )

  return (
    <>
      <div className="titulo-portal">
        <h2>Mis papeles</h2>
      </div>
      {papeles.length === 0 ? (
        <SinDatos>Cuando tengas que entregar algún documento, lo verás aquí.</SinDatos>
      ) : (
        <Entregas papeles={papeles} cerrado={recorrido.fecha_fin !== null} />
      )}
    </>
  )
}

export default Papeles
