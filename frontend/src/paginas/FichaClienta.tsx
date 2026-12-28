import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { type Ficha, listarEquipo, verFicha } from '../api/fichas.ts'
import { listarPaises } from '../api/paises.ts'
import { listarProgramas } from '../api/perfiles.ts'
import { mensajeCarga } from '../api/peticiones.ts'
import AsignarPerfil from '../componentes/AsignarPerfil.tsx'
import CabeceraViaje from '../componentes/CabeceraViaje.tsx'
import EstadoFicha from '../componentes/EstadoFicha.tsx'
import FormularioFicha, { type Catalogos } from '../componentes/FormularioFicha.tsx'
import Icono from '../componentes/Icono.tsx'
import { Cargando, MensajeError } from '../componentes/Mensajes.tsx'
import QuitarPerfil from '../componentes/QuitarPerfil.tsx'
import { olvidarFiltros } from '../filtros.ts'
import { fecha } from '../formato.ts'
import './FichaClienta.css'

/** Alta (/clientas/nueva) y ficha (/clientas/:id) de una clienta. */
function FichaClienta() {
  const { id } = useParams()
  return <Contenido key={id} id={id === undefined ? null : Number(id)} />
}

function Contenido({ id }: { id: number | null }) {
  const navegar = useNavigate()
  const [ficha, setFicha] = useState<Ficha | null>(null)
  const [catalogos, setCatalogos] = useState<Catalogos | null>(null)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')

  useEffect(() => {
    let vigente = true
    Promise.all([
      listarProgramas(),
      listarPaises(),
      listarEquipo(),
      id === null ? null : verFicha(id),
    ])
      .then(([programas, paises, equipo, datos]) => {
        if (!vigente) return
        setCatalogos({ programas, paises, equipo })
        setFicha(datos)
      })
      .catch((e) => {
        if (!vigente) return
        setError(
          mensajeCarga(
            e,
            id === null ? 'No se ha podido cargar el formulario.' : 'No se ha podido cargar la ficha.',
          ),
        )
      })
    return () => {
      vigente = false
    }
  }, [id])

  function actualizar(nueva: Ficha, mensaje: string) {
    setFicha(nueva)
    setAviso(mensaje)
  }

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div>
          <Link className="enlace volver" to="/clientas">
            <Icono nombre="volver" /> Volver a clientas
          </Link>
          <h1>{id === null ? 'Nueva clienta' : titulo(ficha)}</h1>
          {ficha?.estado !== 'baja' && (
            <p>
              {id === null
                ? 'Rellena sus datos. Después podrás asignarle un perfil.'
                : 'Actualiza sus datos personales y los de su proceso.'}
            </p>
          )}
        </div>
      </header>

      {error && <MensajeError>{error}</MensajeError>}
      {!error && !catalogos && <Cargando />}
      {/* El cambio ya se ve junto a su botón: esto es para los lectores de pantalla */}
      {aviso && (
        <p className="visualmente-oculto" role="status">
          {aviso}
        </p>
      )}

      {catalogos && id === null && (
        <FormularioFicha
          catalogos={catalogos}
          guardada={(nueva) => {
            olvidarFiltros('clientas')
            navegar(`/clientas/${nueva.id}`, { replace: true })
          }}
        />
      )}
      {catalogos && ficha && (
        <div className="ficha">
          {ficha.estado === 'baja' ? (
            <section className="tarjeta">
              <h2>Sus datos personales se han borrado</h2>
              <p>
                Está de baja desde el {fecha(ficha.estado_desde)}. Solo se conserva su recorrido, sin
                nombre, para las métricas.
              </p>
            </section>
          ) : (
            <FormularioFicha
              ficha={ficha}
              catalogos={catalogos}
              guardada={setFicha}
            />
          )}
          <div className="ficha-lateral">
            <Viaje
              ficha={ficha}
              asignado={(perfil) => actualizar({ ...ficha, perfil }, 'Perfil asignado.')}
              quitado={(nueva) => actualizar(nueva, 'Perfil quitado.')}
            />
            <EstadoFicha ficha={ficha} cambiada={actualizar} />
          </div>
        </div>
      )}
    </div>
  )
}

function titulo(ficha: Ficha | null) {
  if (ficha?.estado === 'baja') return 'Clienta dada de baja'
  return ficha?.nombre ? `Ficha de ${ficha.nombre}` : 'Ficha'
}

type PropsViaje = {
  ficha: Ficha
  asignado: (perfil: string) => void
  quitado: (ficha: Ficha) => void
}

/** A dónde va, su perfil y el acceso a su recorrido. */
function Viaje({ ficha, asignado, quitado }: PropsViaje) {
  const [asignando, setAsignando] = useState(false)
  const [quitando, setQuitando] = useState(false)
  // Al colocarla o darla de baja se cierra su recorrido, y ya no tiene un perfil activo
  const enMarcha = ficha.estado === 'activa' || ficha.estado === 'pausada'
  const sinPerfil = enMarcha && ficha.perfil === null

  return (
    <section className="tarjeta tarjeta-viaje">
      <CabeceraViaje origen={ficha.origen} destino={ficha.destino} programa={ficha.programa}>
        <h2>{[ficha.nombre, ficha.apellidos].filter(Boolean).join(' ') || 'Sin nombre'}</h2>
      </CabeceraViaje>
      <div className="corte" />
      <div className="ficha-perfil">
        <div>
          <p className="nota">Perfil</p>
          <strong>{ficha.perfil ?? (enMarcha ? 'Sin perfil' : 'Recorrido cerrado')}</strong>
          {ficha.perfil !== null && (
            <button type="button" className="enlace" onClick={() => setQuitando(true)}>
              Quitar perfil
            </button>
          )}
        </div>
        {sinPerfil ? (
          <button
            type="button"
            className="boton-secundario boton-pequeno"
            onClick={() => setAsignando(true)}
          >
            Asignar perfil
          </button>
        ) : (
          <Link className="enlace" to={`/clientas/${ficha.id}/recorrido`}>
            Ver recorrido <Icono nombre="ir" />
          </Link>
        )}
      </div>
      {asignando && (
        <AsignarPerfil
          clienta={ficha}
          cerrar={() => setAsignando(false)}
          guardar={(perfil) => {
            setAsignando(false)
            asignado(perfil)
          }}
        />
      )}
      {quitando && (
        <QuitarPerfil
          clientaId={ficha.id}
          cerrar={() => setQuitando(false)}
          quitado={(nueva) => {
            setQuitando(false)
            quitado(nueva)
          }}
        />
      )}
    </section>
  )
}

export default FichaClienta
