import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { type Contenido, listarContenidos } from '../api/contenidos.ts'
import { type ResumenPais, resumenPaises } from '../api/paises.ts'
import Icono, { type NombreIcono } from '../componentes/Icono.tsx'
import { Cargando, MensajeError } from '../componentes/Mensajes.tsx'
import saludo from '../recursos/saludo.svg'
import { ADMIN } from '../zonas/usuarios.ts'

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
  const sinUsar = contenidos?.filter((c) => c.pasos === 0).length ?? 0

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <h1 className="titulo-con-dibujo">
          <img src={saludo} alt="" /> Hola, {ADMIN.nombre}
        </h1>
      </header>

      {error && (
        <MensajeError>
          No se han podido cargar los datos. Comprueba que el backend y la base de datos están
          encendidos.
        </MensajeError>
      )}
      {!error && (!paises || !contenidos) && <Cargando />}

      {paises && contenidos && (
        <section className="numeros" aria-label="Resumen">
          <Numero valor={suma('activa')} texto="Clientas activas" a="/clientas" />
          <Numero valor={suma('pausada')} texto="En pausa" a="/clientas" />
          <Numero valor={suma('colocada')} texto="Colocadas" a="/clientas" />
          <Numero valor={sinUsar} texto="Contenidos sin usar" a="/contenidos" />
        </section>
      )}

      <section className="rejilla" aria-label="Accesos">
        <Acceso icono="contenidos" titulo="Contenidos" a="/contenidos" accion="Ir a contenidos">
          Sube vídeos y documentos, guarda enlaces y mira en qué pasos se usa cada uno.
        </Acceso>
        <Acceso icono="paises" titulo="Países" a="/paises" accion="Ir a países">
          Cuántas clientas hay en cada destino y qué recorridos llevan a él.
        </Acceso>
      </section>
    </div>
  )
}

function Numero({ valor, texto, a }: { valor: number; texto: string; a: string }) {
  return (
    <Link to={a}>
      <strong>{valor}</strong> {texto}
    </Link>
  )
}

type PropsAcceso = { icono: NombreIcono; titulo: string; a: string; accion: string; children: string }

function Acceso({ icono, titulo, a, accion, children }: PropsAcceso) {
  return (
    <div className="tarjeta con-icono">
      <span className="disco lila">
        <Icono nombre={icono} />
      </span>
      <div className="lista-texto">
        <h2>{titulo}</h2>
        <p className="nota">{children}</p>
        <Link className="enlace" to={a}>
          {accion} <Icono nombre="ir" />
        </Link>
      </div>
    </div>
  )
}

export default Inicio
