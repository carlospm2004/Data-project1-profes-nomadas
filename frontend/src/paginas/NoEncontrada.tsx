import { Link } from 'react-router'

function NoEncontrada() {
  return (
    <>
      <h1>Esta página no existe</h1>
      <p>
        <Link to="/">Volver al inicio</Link>
      </p>
    </>
  )
}

export default NoEncontrada
