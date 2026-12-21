import { useEffect, useState } from 'react'
import { type FaseQueLoUsa, pasosQueLoUsan } from '../api/contenidos.ts'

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

  if (error) return <p role="alert">No se ha podido cargar dónde se usa.</p>
  if (!fases) return <p>Cargando…</p>
  if (fases.length === 0) return <p>No se usa en ningún paso.</p>

  return (
    <ul className="usos">
      {fases.map((fase) => (
        <li key={fase.id}>
          <strong>{fase.nombre}</strong>
          {fase.pais && <span className="etiqueta">{fase.pais}</span>}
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
