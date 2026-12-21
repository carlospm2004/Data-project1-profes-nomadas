import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { type Contenido, listarContenidos } from '../api/contenidos.ts'
import { type ResumenPais, resumenPaises } from '../api/paises.ts'
import './Inicio.css'

function Inicio() {
  const [paises, setPaises] = useState<ResumenPais[] | null>(null)
  const [contenidos, setContenidos] = useState<Contenido[] | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    Promise.all([resumenPaises(), listarContenidos()])
      .then(([datosPaises, datosContenidos]) => {
        setPaises(datosPaises)
        setContenidos(datosContenidos)
      })
      .catch(() => setError(true))
  }, [])

  const suma = (estado: 'activa' | 'pausada' | 'colocada') =>
    paises?.reduce((total, p) => total + p.clientas_destino[estado], 0) ?? 0
  const destinos = paises?.filter((p) => p.perfiles.length > 0).length ?? 0
  const sinUsar = contenidos?.filter((c) => c.pasos === 0).length ?? 0

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <div>
          <h1>Hola 👋</h1>
          <p>Así va Profes Nómadas hoy.</p>
        </div>
      </header>

      {error && (
        <div className="tarjeta estado error" role="alert">
          No se han podido cargar los datos. Comprueba que el backend y la base de datos están
          encendidos.
        </div>
      )}
      {!error && (!paises || !contenidos) && <div className="tarjeta estado">Cargando…</div>}

      {paises && contenidos && (
        <section className="resumen" aria-label="Resumen">
          <Link className="dato destacado" to="/paises">
            <span>Clientas activas</span>
            <strong>{suma('activa')}</strong>
            <small>en {destinos === 1 ? '1 destino' : `${destinos} destinos`}</small>
          </Link>
          <Link className="dato" to="/paises">
            <span>En pausa</span>
            <strong>{suma('pausada')}</strong>
          </Link>
          <Link className="dato" to="/paises">
            <span>Colocadas</span>
            <strong>{suma('colocada')}</strong>
          </Link>
          <Link className="dato" to="/contenidos">
            <span>Contenidos</span>
            <strong>{contenidos.length}</strong>
            <small>{sinUsar > 0 ? `${sinUsar} sin usar en ningún paso` : 'todos en uso'}</small>
          </Link>
        </section>
      )}

      <section className="accesos" aria-label="Accesos">
        <Link className="tarjeta acceso" to="/contenidos">
          <h2>🎬 Contenidos</h2>
          <p>Sube vídeos y documentos, guarda enlaces y mira en qué pasos se usa cada uno.</p>
          <span className="flecha">Ir a contenidos →</span>
        </Link>
        <Link className="tarjeta acceso" to="/paises">
          <h2>🌍 Países</h2>
          <p>Cuántas clientas hay en cada destino y qué recorrido siguen, fase a fase.</p>
          <span className="flecha">Ir a países →</span>
        </Link>
      </section>
    </div>
  )
}

export default Inicio
