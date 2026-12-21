import { useEffect, useState } from 'react'
import {
  contarClientas,
  type EstadoClienta,
  NOMBRE_ESTADO,
  type PerfilDelPais,
  type ResumenPais,
  resumenPaises,
  totalClientas,
} from '../api/paises.ts'
import './Paises.css'

const ESTADOS: EstadoClienta[] = ['activa', 'pausada', 'colocada', 'baja']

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
  const soloOrigen = paises?.filter((p) => !destinos.includes(p)) ?? []
  const activas = destinos.reduce((total, p) => total + p.clientas_destino.activa, 0)
  const recorridos = destinos.reduce((total, p) => total + p.perfiles.length, 0)

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div>
          <h1>Países</h1>
          <p>A dónde van las clientas, cuántas hay en cada destino y qué recorrido siguen.</p>
        </div>
      </header>

      {error && (
        <div className="tarjeta estado error" role="alert">
          No se han podido cargar los países. Comprueba que el backend y la base de datos están
          encendidos.
        </div>
      )}
      {!error && !paises && <div className="tarjeta estado">Cargando países…</div>}

      {paises && (
        <>
          <section className="resumen" aria-label="Resumen">
            <div className="dato">
              <span>Destinos</span>
              <strong>{destinos.length}</strong>
            </div>
            <div className="dato destacado">
              <span>Clientas activas</span>
              <strong>{activas}</strong>
            </div>
            <div className="dato">
              <span>Recorridos</span>
              <strong>{recorridos}</strong>
              <small>uno por programa y destino</small>
            </div>
          </section>

          {destinos.length === 0 ? (
            <div className="tarjeta estado">Todavía no hay ningún país de destino.</div>
          ) : (
            <section className="rejilla" aria-label="Países de destino">
              {destinos.map((pais) => (
                <TarjetaPais key={pais.id} pais={pais} />
              ))}
            </section>
          )}

          {soloOrigen.length > 0 && (
            <section className="tarjeta">
              <h2>Países de origen</h2>
              <p className="subtitulo-tarjeta">
                De aquí vienen clientas, pero todavía no es un destino.
              </p>
              <div className="filtros">
                {soloOrigen.map((pais) => (
                  <span key={pais.id} className="etiqueta">
                    {pais.nombre} · {contarClientas(pais.clientas_origen)}
                  </span>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}

function TarjetaPais({ pais }: { pais: ResumenPais }) {
  const total = totalClientas(pais)

  return (
    <article className="tarjeta pais">
      <div className="pais-cabecera">
        <span className="codigo-pais" aria-hidden="true">
          {pais.codigo_iso}
        </span>
        <div>
          <h2>{pais.nombre}</h2>
          <p>
            {contarClientas(total)} ·{' '}
            {pais.perfiles.length === 1 ? '1 recorrido' : `${pais.perfiles.length} recorridos`}
          </p>
        </div>
      </div>

      <div>
        <dl className="estados">
          {ESTADOS.map((estado) => (
            <div key={estado} className={estado}>
              <dt>{NOMBRE_ESTADO[estado]}</dt>
              <dd>{pais.clientas_destino[estado]}</dd>
            </div>
          ))}
        </dl>
        {total > 0 && (
          <div className="reparto" aria-hidden="true">
            {ESTADOS.map((estado) => (
              <span
                key={estado}
                className={estado}
                style={{ width: `${(pais.clientas_destino[estado] / total) * 100}%` }}
              />
            ))}
          </div>
        )}
      </div>

      <div>
        <h3>Recorridos</h3>
        {pais.perfiles.length === 0 ? (
          <p className="sin-recorridos">
            Todavía no hay ningún recorrido para este país.
          </p>
        ) : (
          <ul className="recorridos">
            {pais.perfiles.map((perfil) => (
              <Recorrido key={perfil.id} perfil={perfil} />
            ))}
          </ul>
        )}
      </div>
    </article>
  )
}

function Recorrido({ perfil }: { perfil: PerfilDelPais }) {
  const pasos = perfil.fases.reduce((total, fase) => total + fase.pasos, 0)

  return (
    <li>
      <details className="recorrido">
        <summary>
          <span className="etiqueta lila">{perfil.programa}</span>
          <span className="recorrido-nombre">Desde {perfil.origen}</span>
          <span className="nota">
            {perfil.fases.length} fases · {pasos} pasos
          </span>
          {!perfil.activo && <span className="etiqueta gris">Inactivo</span>}
        </summary>
        {perfil.fases.length === 0 ? (
          <p className="nota sin-fases">
            Este recorrido todavía no tiene fases.
          </p>
        ) : (
          <ol className="fases">
            {perfil.fases.map((fase) => (
              <li key={fase.id} data-orden={fase.orden}>
                <span>{fase.nombre}</span>
                <span className="pasos">{fase.pasos === 1 ? '1 paso' : `${fase.pasos} pasos`}</span>
              </li>
            ))}
          </ol>
        )}
      </details>
    </li>
  )
}

export default Paises
