import { type ReactNode } from 'react'

type Props = {
  nombre: string // qué lista la tabla; lo leen los lectores de pantalla
  columnas: string[] // si acaba en una vacía, es la de los botones
  children: ReactNode // las filas (<tr>)
}

/** Tabla dentro de su tarjeta. Si no cabe, se desplaza ella y no la página. */
function Tabla({ nombre, columnas, children }: Props) {
  return (
    <div className="tarjeta tabla-envoltorio">
      <table className="tabla" aria-label={nombre}>
        <thead>
          <tr>
            {columnas.map((columna) => (
              <th key={columna} scope="col">
                {columna || <span className="visualmente-oculto">Acciones</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

export default Tabla
