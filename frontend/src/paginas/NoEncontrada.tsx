import { Link } from 'react-router'

function NoEncontrada() {
  return (
    <div className="pagina">
      <div className="tarjeta estado">
        <h1>Esta página no existe</h1>
        <p className="nota">Puede que el enlace esté mal o que la página se haya movido.</p>
        <p>
          <Link className="boton" to="/">
            Volver al inicio
          </Link>
        </p>
      </div>
    </div>
  )
}

export default NoEncontrada
