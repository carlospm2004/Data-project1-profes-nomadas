import { type Ritmo } from '../../api/clientas.ts'
import Franja from '../../componentes/Franja.tsx'
import Icono from '../../componentes/Icono.tsx'
import { contarDias } from '../../formato.ts'

const TITULO = {
  bien: 'Vas bien',
  lento: 'Vas más despacio',
  empujon: 'Te vendría bien un empujón',
}
const NOTA = {
  bien: '',
  lento: ' No pasa nada: cada recorrido lleva su tiempo.',
  empujon: ' Escríbenos y vemos juntas cómo seguir.',
}

/**
 * «¿Voy bien?»: los días que lleva desde su último hito, al lado de lo que tardaron otras
 * profes. Si no hay con qué comparar, no sale. La API no manda el ritmo si el admin no
 * quiere que vea los tiempos.
 */
function VoyBien({ ritmo }: { ritmo: Ritmo | null }) {
  const normal = ritmo?.tramo?.normal
  if (!ritmo?.tramo || !normal || ritmo.resultado === 'sin-datos') return null
  const { resultado, tramo } = ritmo
  return (
    <section className={`tarjeta voy-bien ${resultado}`} aria-label="¿Voy bien?">
      <div className="titulo-tarjeta">
        <h2>
          <Icono nombre={resultado === 'bien' ? 'marcar' : 'info'} /> {TITULO[resultado]}
        </h2>
        <strong>{tramo.dias === 0 ? 'Empiezas hoy' : `Llevas ${contarDias(tramo.dias)}`}</strong>
      </div>
      <Franja dias={tramo.dias} normal={normal} />
      <p>
        Lo habitual de «{tramo.desde}» a «{tramo.hasta}» es entre {Math.round(normal.dias_p25)} y{' '}
        {contarDias(Math.round(normal.dias_p75))}.{NOTA[resultado]}
      </p>
    </section>
  )
}

export default VoyBien
