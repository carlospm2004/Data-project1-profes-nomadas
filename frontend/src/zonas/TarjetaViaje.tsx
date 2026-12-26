import { avance, type Recorrido } from '../api/clientas.ts'
import BarraProgreso from '../componentes/BarraProgreso.tsx'
import CabeceraViaje from '../componentes/CabeceraViaje.tsx'

/** Primera tarjeta de todas las pantallas del portal: a dónde va la profe y en qué fase está. */
function TarjetaViaje({ recorrido }: { recorrido: Recorrido }) {
  const { fases, nombre, origen, destino, programa } = recorrido
  const { faseActual, partes } = avance(recorrido)

  return (
    <section className="tarjeta tarjeta-viaje">
      <CabeceraViaje origen={origen} destino={destino} programa={programa}>
        <h1>{nombre ? `Hola, ${nombre}` : 'Hola'}</h1>
      </CabeceraViaje>
      <div className="fase-actual">
        {fases.length === 0 ? (
          <p>Estamos preparando tu recorrido.</p>
        ) : (
          <>
            <p>
              {faseActual ? (
                <>
                  <strong>
                    Fase {faseActual.posicion} de {fases.length}
                  </strong>{' '}
                  · {faseActual.fase.nombre}
                </>
              ) : (
                <strong>Has terminado tu recorrido</strong>
              )}
            </p>
            <BarraProgreso partes={partes} />
          </>
        )}
      </div>
    </section>
  )
}

export default TarjetaViaje
