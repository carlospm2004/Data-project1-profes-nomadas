import { type TipoContenido } from '../api/contenidos.ts'
import Icono from './Icono.tsx'
import { ICONO_TIPO } from './iconosTipo.ts'

const COLOR: Record<TipoContenido, string> = { video: 'azul', documento: 'lila', enlace: 'amarillo' }

/** Icono de color según el tipo de contenido. Es decorativo: el tipo se escribe al lado. */
function IconoTipo({ tipo }: { tipo: TipoContenido }) {
  return (
    <span className={`disco ${COLOR[tipo]}`}>
      <Icono nombre={ICONO_TIPO[tipo]} />
    </span>
  )
}

export default IconoTipo
