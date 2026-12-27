import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import {
  type EstadoClienta,
  NOMBRE_ESTADO,
  type ResumenPais,
  resumenPaises,
  totalClientas,
} from '../api/paises.ts'
import { contarFases } from '../api/perfiles.ts'
import CabeceraViaje from '../componentes/CabeceraViaje.tsx'
import Etiqueta from '../componentes/Etiqueta.tsx'
import Icono from '../componentes/Icono.tsx'
import { Cargando, MensajeError, SinDatos } from '../componentes/Mensajes.tsx'
import './Paises.css'

// Las bajas no se cuentan: no van a ir.
const ESTADOS: EstadoClienta[] = ['activa', 'pausada', 'colocada']

function Paises() {
  const [paises, setPaises] = useState<ResumenPais[] | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    resumenPaises()
      .then(setPaises)
      .catch(() => setError(true))
  }, [])

  // Destinos: países con algún recorrido o alguna clienta que quiere ir.
  const destinos = paises?.filter((p) => p.perfiles.length > 0 || totalClientas(p) > 0) ?? []

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div>
          <h1>Países</h1>
          <p>
            Consulta las clientas y los recorridos de cada destino. Las bajas quedan fuera del
            recuento.
          </p>
        </div>
      </header>

      {error && (
        <MensajeError>
          No se han podido cargar los países. Comprueba que el backend y la base de datos están
          encendidos.
        </MensajeError>
      )}
      {!error && !paises && <Cargando>Cargando países…</Cargando>}
      {paises && destinos.length === 0 && (
        <SinDatos>Todavía no hay ningún país de destino.</SinDatos>
      )}
      {destinos.length > 0 && (
        <section className="rejilla" aria-label="Países de destino">
          {destinos.map((pais) => (
            <TarjetaPais key={pais.id} pais={pais} />
          ))}
        </section>
      )}
    </div>
  )
}

function TarjetaPais({ pais }: { pais: ResumenPais }) {
  const total = totalClientas(pais) - pais.clientas_destino.baja

  return (
    <article className="tarjeta tarjeta-viaje">
      <CabeceraViaje destino={pais.nombre}>
        <h2>{pais.nombre}</h2>
        <p className="total-pais">
          <strong>{total}</strong> {total === 1 ? 'clienta' : 'clientas'}
        </p>
      </CabeceraViaje>

      <div className="seccion-pais">
        <h2>Estado de las clientas</h2>
        <dl className="reparto">
          {ESTADOS.map((estado) => (
            <div key={estado}>
              <dt>{NOMBRE_ESTADO[estado]}</dt>
              <dd>
                <span className="reparto-barra" aria-hidden="true">
                  <i
                    className={estado}
                    style={{ width: `${total && (pais.clientas_destino[estado] / total) * 100}%` }}
                  />
                </span>
                <strong>{pais.clientas_destino[estado]}</strong>
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="corte" />

      <div className="seccion-pais">
        <div className="titulo-tarjeta">
          <h2>Recorridos</h2>
          <Etiqueta>{pais.perfiles.length}</Etiqueta>
        </div>
        {pais.perfiles.length === 0 ? (
          <p className="nota">Todavía no hay ningún recorrido para este país.</p>
        ) : (
          <ul className="lista">
            {pais.perfiles.map((perfil) => (
              <li key={perfil.id}>
                <span className="disco lila">
                  <Icono nombre="perfiles" />
                </span>
                <div className="lista-texto">
                  <h3>{perfil.nombre}</h3>
                  <p className="nota">
                    {contarFases(perfil.fases.length)}
                    {!perfil.activo && ' · Desactivado'}
                  </p>
                </div>
                <Link className="enlace" to={`/perfiles/${perfil.id}`}>
                  Ver perfil <Icono nombre="ir" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </article>
  )
}

export default Paises
