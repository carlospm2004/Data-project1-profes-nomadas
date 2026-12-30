import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import {
  avance,
  type Clienta,
  conRetraso,
  nombreCompleto,
  type PasoEnCurso,
  type Recorrido,
  verRecorrido,
} from '../api/clientas.ts'
import { type DependeDe } from '../api/fases.ts'
import { pasoPrincipal } from '../atender.ts'
import { contarDias } from '../formato.ts'
import BarraProgreso from './BarraProgreso.tsx'
import CabeceraViaje from './CabeceraViaje.tsx'
import Etiqueta from './Etiqueta.tsx'
import Icono from './Icono.tsx'

const DEPENDE: Record<DependeDe, string> = {
  profe: 'Depende de la profe',
  equipo: 'Depende del equipo',
  externo: 'Depende de un tercero',
}

type Props = {
  clienta: Clienta
  asignarPerfil: () => void
}

/** Por dónde va la clienta elegida en el resumen, con su paso y sus plazos. */
function BilleteClienta({ clienta, asignarPerfil }: Props) {
  const [recorrido, setRecorrido] = useState<Recorrido | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let vigente = true
    verRecorrido(clienta.id)
      .then((datos) => vigente && setRecorrido(datos))
      .catch(() => vigente && setError(true))
    return () => {
      vigente = false
    }
  }, [clienta.id])

  const paso = pasoPrincipal(clienta)
  return (
    <section className="tarjeta tarjeta-viaje billete" aria-label={nombreCompleto(clienta)}>
      <CabeceraViaje origen={recorrido?.origen} destino={clienta.destino} programa={clienta.programa}>
        <h2>{nombreCompleto(clienta)}</h2>
      </CabeceraViaje>
      <div className="billete-cuerpo">
        {clienta.perfil ? (
          <>
            {error && (
              <p className="alerta" role="alert">
                No se ha podido cargar su recorrido. Vuelve a intentarlo recargando la página.
              </p>
            )}
            {!error && !recorrido && <p role="status">Cargando su recorrido…</p>}
            {recorrido && <FaseActual recorrido={recorrido} />}
            {paso && <Paso paso={paso} />}
          </>
        ) : (
          <>
            <h3>Todavía no tiene perfil</h3>
            <p>Asígnale uno para que empiece su recorrido.</p>
          </>
        )}
      </div>
      <div className="corte" />
      <div className="billete-pie">
        <p>
          <Icono nombre="clientas" /> Responsable: <strong>{clienta.responsable ?? 'Sin asignar'}</strong>
        </p>
        <div className="acciones">
          <Link className="enlace" to={`/clientas/${clienta.id}`}>
            Ver ficha
          </Link>
          {clienta.perfil ? (
            <Link className="boton" to={`/clientas/${clienta.id}/recorrido`}>
              Ver recorrido <Icono nombre="ir" />
            </Link>
          ) : (
            <button type="button" className="boton" onClick={asignarPerfil}>
              Asignar perfil
            </button>
          )}
        </div>
      </div>
    </section>
  )
}

function FaseActual({ recorrido }: { recorrido: Recorrido }) {
  const { faseActual, partes, hechas, total } = avance(recorrido)
  return (
    <div>
      <div className="billete-fase">
        <strong>
          {faseActual
            ? `Fase ${faseActual.posicion} de ${recorrido.fases.length} · ${faseActual.fase.nombre}`
            : 'Recorrido terminado'}
        </strong>
        <span className="nota">
          {hechas} de {total} pasos hechos
        </span>
      </div>
      <BarraProgreso partes={partes} />
    </div>
  )
}

function Paso({ paso }: { paso: PasoEnCurso }) {
  const { nombre, depende_de, dias, dias_esperados, dias_retraso, por_revisar } = paso
  const retraso = conRetraso(paso)
  const mayor = Math.max(dias ?? 0, dias_esperados ?? 0, 1)
  return (
    <div>
      <div className="billete-paso">
        <div>
          <h3>{nombre}</h3>
          <p className="nota">
            {por_revisar ? 'Ya ha entregado el documento: falta revisarlo' : DEPENDE[depende_de]}
          </p>
        </div>
        {retraso && (
          <Etiqueta color="amarilla">
            <Icono nombre="reloj" /> {contarDias(dias_retraso!)} de retraso
          </Etiqueta>
        )}
      </div>
      <dl className="billete-plazos">
        {dias_esperados !== null && (
          <Plazo nombre="Tiempo previsto" dias={dias_esperados} parte={dias_esperados / mayor} />
        )}
        {dias !== null && (
          <Plazo
            nombre="Tiempo en el paso"
            dias={dias}
            parte={dias / mayor}
            color={retraso ? 'rojo' : 'verde'}
          />
        )}
      </dl>
    </div>
  )
}

type PropsPlazo = { nombre: string; dias: number; parte: number; color?: 'rojo' | 'verde' }

function Plazo({ nombre, dias, parte, color }: PropsPlazo) {
  return (
    <div>
      <dt>{nombre}</dt>
      <dd>
        <i className={color} style={{ width: `${parte * 100}%` }} />
        <strong>{contarDias(dias)}</strong>
      </dd>
    </div>
  )
}

export default BilleteClienta
