import { useEffect, useState } from 'react'
import { type FaseQueLoUsa, pasosQueLoUsan } from '../api/contenidos.ts'
import Etiqueta from './Etiqueta.tsx'

/**
 * Dónde se usa un contenido, agrupado por fase. Así se lee bien aunque esté
 * en muchos pasos: cada fase sale una vez, con sus perfiles y sus pasos en orden.
 */
function UsosContenido({ contenidoId }: { contenidoId: number }) {
  const [fases, setFases] = useState<FaseQueLoUsa[] | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    pasosQueLoUsan(contenidoId)
      .then(setFases)
      .catch(() => setError(true))
  }, [contenidoId])

  if (error)
    return (
      <p className="alerta" role="alert">
        No se ha podido cargar dónde se usa. Vuelve a intentarlo recargando la página.
      </p>
    )
  if (!fases) return <p className="nota">Cargando…</p>
  if (fases.length === 0) return <p className="nota">No se usa en ningún paso.</p>

  return (
    <ul className="usos">
      {fases.map((fase) => (
        <li key={fase.id}>
          <div className="usos-fase">
            <strong>{fase.nombre}</strong>
            <Etiqueta color={fase.pais ? 'azul' : 'crema'}>{fase.pais ?? 'Todos los países'}</Etiqueta>
          </div>
          <p className="nota">
            {fase.perfiles.length > 0
              ? `En ${fase.perfiles.length === 1 ? 'el perfil' : 'los perfiles'}: ${fase.perfiles.join(', ')}`
              : 'Esta fase todavía no está en ningún perfil'}
          </p>
          <ol>
            {fase.pasos.map((paso) => (
              <li key={paso.id} value={paso.orden}>
                {paso.nombre}
              </li>
            ))}
          </ol>
        </li>
      ))}
    </ul>
  )
}

export default UsosContenido
