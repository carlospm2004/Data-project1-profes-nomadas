/** Hueco de una pantalla del portal que todavía no está hecha. Cada issue pone la suya. */
function EnPreparacion({ titulo }: { titulo: string }) {
  return (
    <div className="tarjeta estado">
      <h2>{titulo}</h2>
      <p className="nota">Estamos preparando esta pantalla.</p>
    </div>
  )
}

export default EnPreparacion
