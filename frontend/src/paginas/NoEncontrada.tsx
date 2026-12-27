import { Link } from 'react-router'

/** `inicio` es la portada de la zona en la que está la persona. */
function NoEncontrada({ inicio = '/' }: { inicio?: string }) {
  return (
    <div className="pagina">
      <div className="tarjeta estado">
        <h1>Esta página no existe</h1>
        <p className="nota">Puede que el enlace esté mal o que la página se haya movido.</p>
        <p>
          <Link className="boton" to={inicio}>
            Volver al inicio
          </Link>
        </p>
      </div>
    </div>
  )
}

export default NoEncontrada
