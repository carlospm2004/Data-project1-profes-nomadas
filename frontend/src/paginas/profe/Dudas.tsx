import { useEffect, useState } from 'react'
import { type Contacto, urlWhatsapp, verContacto } from '../../api/contacto.ts'
import {
  buscarPreguntas,
  listarPreguntasDeClienta,
  type PreguntaDeClienta,
} from '../../api/preguntas.ts'
import Icono from '../../componentes/Icono.tsx'
import { Cargando, MensajeError, SinDatos } from '../../componentes/Mensajes.tsx'
import { PROFE_ID } from '../../zonas/usuarios.ts'
import './Dudas.css'
import ListaPreguntas from './ListaPreguntas.tsx'

/** Las preguntas frecuentes de la profe, con buscador, y WhatsApp para lo que no esté. */
function Dudas() {
  const [preguntas, setPreguntas] = useState<PreguntaDeClienta[] | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    listarPreguntasDeClienta(PROFE_ID)
      .then(setPreguntas)
      .catch(() => setError(true))
  }, [])

  return (
    <>
      <header className="cabecera-dudas">
        <h2>Dudas</h2>
        <p>Busca aquí la respuesta a las preguntas más habituales.</p>
      </header>
      {error && (
        <MensajeError>
          No hemos podido cargar las preguntas. Vuelve a intentarlo recargando la página.
        </MensajeError>
      )}
      {!error && !preguntas && <Cargando>Cargando preguntas…</Cargando>}
      {preguntas?.length === 0 && <SinDatos>Todavía no hay preguntas frecuentes.</SinDatos>}
      {preguntas && preguntas.length > 0 && <Buscador preguntas={preguntas} />}
      <EscribirAlEquipo />
    </>
  )
}

function Buscador({ preguntas }: { preguntas: PreguntaDeClienta[] }) {
  const [texto, setTexto] = useState('')
  const encontradas = buscarPreguntas(preguntas, texto)

  return (
    <>
      <label className="campo buscar-dudas">
        Buscar
        <span className="con-lupa">
          <Icono nombre="buscar" />
          <input
            type="search"
            autoComplete="off"
            placeholder="Por ejemplo, CV"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
        </span>
      </label>
      {/* Para que un lector de pantalla diga cuántas quedan al buscar */}
      <p className="visualmente-oculto" role="status">
        {encontradas.length === 1 ? '1 pregunta' : `${encontradas.length} preguntas`}
      </p>
      {encontradas.length === 0 ? (
        <SinDatos>No hay ninguna pregunta con esas palabras. Prueba con otras.</SinDatos>
      ) : (
        <section className="tarjeta" aria-label="Preguntas frecuentes">
          <ListaPreguntas preguntas={encontradas} />
        </section>
      )}
    </>
  )
}

/** Sin número configurado, el botón sale desactivado y se explica por qué. */
function EscribirAlEquipo() {
  const [contacto, setContacto] = useState<Contacto | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    verContacto()
      .then(setContacto)
      .catch(() => setError(true))
  }, [])

  if (error) {
    return (
      <MensajeError>
        No hemos podido cargar el contacto. Vuelve a intentarlo recargando la página.
      </MensajeError>
    )
  }
  if (!contacto) return <Cargando>Cargando el contacto…</Cargando>
  const texto = (
    <>
      <Icono nombre="salir" /> Escribir por WhatsApp
    </>
  )
  return (
    <section className="tarjeta escribir-equipo">
      <h2>¿No está lo que buscas?</h2>
      {contacto.whatsapp ? (
        <>
          <p>Escríbenos y te respondemos.</p>
          <a
            className="boton"
            href={urlWhatsapp(contacto.whatsapp)}
            target="_blank"
            rel="noreferrer"
          >
            {texto}
          </a>
        </>
      ) : (
        <>
          <p id="sin-whatsapp">
            Pronto podrás escribirnos desde aquí. Mientras tanto, escríbenos por donde hablamos
            siempre.
          </p>
          <button type="button" className="boton" disabled aria-describedby="sin-whatsapp">
            {texto}
          </button>
        </>
      )}
    </section>
  )
}

export default Dudas
