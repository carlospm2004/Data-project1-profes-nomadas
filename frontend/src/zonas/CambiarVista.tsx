import { Link } from 'react-router'
import Icono from '../componentes/Icono.tsx'
import './CambiarVista.css'

/** Enlace a la otra zona. Se quita cuando haya login. */
function CambiarVista({ a }: { a: 'admin' | 'profe' }) {
  return (
    <Link className="cambiar-vista" to={a === 'profe' ? '/profe' : '/'}>
      <Icono nombre="ojo" /> Ver como {a}
    </Link>
  )
}

export default CambiarVista
