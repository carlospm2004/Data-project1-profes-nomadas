/**
 * Barra de progreso con un tramo por cada parte, de 0 a 1: uno por fase, o uno solo.
 * Es decorativa: el avance se escribe siempre al lado.
 */
function BarraProgreso({ partes }: { partes: number[] }) {
  return (
    <div className="progreso" aria-hidden="true">
      {partes.map((parte, posicion) => (
        <span key={posicion}>
          <i style={{ width: `${parte * 100}%` }} />
        </span>
      ))}
    </div>
  )
}

export default BarraProgreso
