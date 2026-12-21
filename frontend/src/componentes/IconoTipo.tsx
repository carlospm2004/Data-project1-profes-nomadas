import { type TipoContenido } from '../api/contenidos.ts'

const ICONO: Record<TipoContenido, string> = {
  video: '🎬',
  documento: '📄',
  enlace: '🔗',
}

/** Icono de color según el tipo de contenido. Es decorativo: el tipo se escribe al lado. */
function IconoTipo({ tipo }: { tipo: TipoContenido }) {
  return (
    <span className={`icono ${tipo}`} aria-hidden="true">
      {ICONO[tipo]}
    </span>
  )
}

export default IconoTipo
