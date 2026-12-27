import { type Material } from '../../api/clientas.ts'
import { detalle, NOMBRE_TIPO, urlFichero } from '../../api/contenidos.ts'
import Icono from '../../componentes/Icono.tsx'
import IconoTipo from '../../componentes/IconoTipo.tsx'
import VerFichero from '../../componentes/VerFichero.tsx'
import './FilaMaterial.css'

/** Un vídeo, documento o enlace del recorrido. Toda la fila lo abre. */
function FilaMaterial({ material }: { material: Material }) {
  const datos = [NOMBRE_TIPO[material.tipo], detalle(material)].filter(Boolean).join(' · ')
  const fila = (
    <>
      <IconoTipo tipo={material.tipo} />
      <span className="lista-texto">
        <strong>{material.titulo}</strong>
        <span className="nota">{datos}</span>
      </span>
      <Icono nombre="siguiente" />
    </>
  )
  if (material.url_externa) {
    return (
      <a className="material" href={material.url_externa} target="_blank" rel="noreferrer">
        {fila}
      </a>
    )
  }
  return (
    <VerFichero
      className="material"
      url={urlFichero(material.id)}
      titulo={material.titulo}
      siFalta="Escríbenos y te lo hacemos llegar."
    >
      {fila}
    </VerFichero>
  )
}

export default FilaMaterial
