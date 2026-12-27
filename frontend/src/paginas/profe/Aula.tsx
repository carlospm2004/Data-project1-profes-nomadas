import { avance, type FaseRecorrido, type Material } from '../../api/clientas.ts'
import Etiqueta from '../../componentes/Etiqueta.tsx'
import { SinDatos } from '../../componentes/Mensajes.tsx'
import { usePortal } from '../../zonas/usePortal.ts'
import './Aula.css'
import FilaMaterial from './FilaMaterial.tsx'

/** Los vídeos, documentos y enlaces del recorrido de la profe, por fases. */
function Aula() {
  const { recorrido } = usePortal()
  const { actuales } = avance(recorrido)
  const fases = recorrido.fases
    .map((fase) => ({ fase, materiales: materialesDe(fase) }))
    .filter(({ materiales }) => materiales.length > 0)

  return (
    <>
      <div className="titulo-portal">
        <h2>Aula</h2>
      </div>
      {fases.length === 0 && (
        <SinDatos>Cuando tu recorrido tenga vídeos, documentos o enlaces, los verás aquí.</SinDatos>
      )}
      {fases.map(({ fase, materiales }) => (
        <section key={fase.id} className="tarjeta fase-aula">
          <div className="titulo-tarjeta">
            <h3>{fase.nombre}</h3>
            {actuales.includes(fase) && <Etiqueta color="amarilla">Ahora</Etiqueta>}
          </div>
          <ul className="materiales">
            {materiales.map((material) => (
              <li key={material.id}>
                <FilaMaterial material={material} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  )
}

/** Los de una fase, en el orden de sus pasos y sin repetir. Los pasos omitidos no los necesita. */
function materialesDe(fase: FaseRecorrido): Material[] {
  const porId = new Map<number, Material>()
  for (const { estado, material } of fase.tareas) {
    if (material && estado !== 'omitida') porId.set(material.id, material)
  }
  return [...porId.values()]
}

export default Aula
