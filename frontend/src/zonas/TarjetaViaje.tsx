import { type ReactNode } from 'react'
import { avance, type Recorrido } from '../api/clientas.ts'
import BarraProgreso from '../componentes/BarraProgreso.tsx'
import CabeceraViaje from '../componentes/CabeceraViaje.tsx'

type Props = {
  recorrido: Recorrido
  children?: ReactNode // lo que va debajo del corte del billete
}

/** Primera tarjeta de todas las pantallas del portal: a dónde va la profe y en qué fase está. */
function TarjetaViaje({ recorrido, children }: Props) {
  const { fases, nombre, origen, destino, programa } = recorrido
  const { faseActual, actuales, partes } = avance(recorrido)
  const nombres =
    actuales.length > 1 ? actuales.map((f) => `«${f.nombre}»`).join(' y ') : actuales[0]?.nombre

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
                  · {nombres}
                </>
              ) : (
                <strong>Has terminado tu recorrido</strong>
              )}
            </p>
            <BarraProgreso partes={partes} />
          </>
        )}
      </div>
      {children && (
        <>
          <div className="corte" />
          <div className="bajo-corte">{children}</div>
        </>
      )}
    </section>
  )
}

export default TarjetaViaje
