import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { type Clienta, listarClientas, nombreCompleto, plazo } from '../api/clientas.ts'
import { type DocumentoPorRevisar, documentosPorRevisar } from '../api/documentos.ts'
import { clientasConRetraso, type Metricas, verMetricas } from '../api/metricas.ts'
import { aQuienAtender, type Motivo, pasoPrincipal } from '../atender.ts'
import AsignarPerfil from '../componentes/AsignarPerfil.tsx'
import BilleteClienta from '../componentes/BilleteClienta.tsx'
import ClientasPorFase from '../componentes/ClientasPorFase.tsx'
import Etiqueta from '../componentes/Etiqueta.tsx'
import Icono from '../componentes/Icono.tsx'
import { Aviso, Cargando, MensajeError, SinActualizar } from '../componentes/Mensajes.tsx'
import { conMayuscula, haceCuanto } from '../formato.ts'
import saludo from '../recursos/saludo.svg'
import { ADMIN } from '../zonas/usuarios.ts'
import './Inicio.css'

type Datos = { metricas: Metricas; clientas: Clienta[]; documentos: DocumentoPorRevisar[] }

async function pedirDatos(): Promise<Datos> {
  const [metricas, clientas, documentos] = await Promise.all([
    verMetricas(),
    listarClientas(),
    documentosPorRevisar(),
  ])
  return { metricas, clientas, documentos }
}

function Inicio() {
  const [datos, setDatos] = useState<Datos | null>(null)
  const [error, setError] = useState(false)
  const [sinPerfil, setSinPerfil] = useState<Clienta | null>(null) // a la que se le asigna uno
  const [aviso, setAviso] = useState('')
  const [desactualizado, setDesactualizado] = useState(false)

  useEffect(() => {
    let vigente = true
    pedirDatos()
      .then((nuevos) => vigente && setDatos(nuevos))
      .catch(() => vigente && setError(true))
    return () => {
      vigente = false
    }
  }, [])

  const actualizar = useCallback(async () => {
    try {
      setDatos(await pedirDatos())
      setDesactualizado(false)
    } catch {
      setDesactualizado(true)
    }
  }, [])

  function perfilAsignado(perfil: string) {
    setAviso(`${nombreCompleto(sinPerfil!)} ya tiene el perfil «${perfil}».`)
    setSinPerfil(null)
    actualizar()
  }

  return (
    <div className="pagina">
      <header className="cabecera-pagina">
        <h1 className="titulo-con-dibujo">
          <img src={saludo} alt="" /> Hola, {ADMIN.nombre}
        </h1>
        <Link className="boton-secundario" to="/clientas/nueva">
          <Icono nombre="mas" /> Nueva clienta
        </Link>
      </header>

      {error && (
        <MensajeError>
          No se ha podido cargar el resumen. Vuelve a intentarlo recargando la página.
        </MensajeError>
      )}
      {!error && !datos && <Cargando>Cargando el resumen…</Cargando>}
      {aviso && !desactualizado && (
        <div role="status">
          <Aviso>{aviso}</Aviso>
        </div>
      )}
      {desactualizado && (
        <SinActualizar actualizar={actualizar}>No se ha podido actualizar el resumen.</SinActualizar>
      )}
      {sinPerfil && (
        <AsignarPerfil
          clienta={sinPerfil}
          cerrar={() => setSinPerfil(null)}
          guardar={perfilAsignado}
        />
      )}

      {datos && (
        <>
          <Numeros metricas={datos.metricas} />
          <Atender clientas={datos.clientas} asignarPerfil={setSinPerfil} />
          <div className="rejilla">
            <Documentos documentos={datos.documentos} />
            <ClientasPorFase proceso={datos.metricas.proceso} />
          </div>
        </>
      )}
    </div>
  )
}

function Numeros({ metricas }: { metricas: Metricas }) {
  const { hoy, proceso } = metricas
  return (
    <section className="numeros" aria-label="Lo más importante">
      <Numero valor={proceso.por_estado.activa} a="/clientas?estado=activa">
        Clientas activas
      </Numero>
      <Numero valor={hoy.necesitan_empujon.length} a="/clientas?ritmo=empujon" alerta>
        Necesitan un empujón
      </Numero>
      <Numero valor={clientasConRetraso(metricas)} a="/clientas?retraso=si" alerta>
        Con un paso atrasado
      </Numero>
      {/* Llevará a la bandeja de documentos cuando exista (#44) */}
      <div>
        <strong>{hoy.documentos_por_revisar}</strong> Documentos por revisar
      </div>
    </section>
  )
}

type PropsNumero = { valor: number; a: string; alerta?: boolean; children: string }

function Numero({ valor, a, alerta, children }: PropsNumero) {
  return (
    <Link to={a} className={alerta && valor > 0 ? 'numero-alerta' : undefined}>
      <strong>{valor}</strong> {children}
      <Icono nombre="salir" />
    </Link>
  )
}

const AL_PRINCIPIO = 5

type PropsAtender = { clientas: Clienta[]; asignarPerfil: (clienta: Clienta) => void }

/** La lista de a quién atender y, al lado, por dónde va la elegida. */
function Atender({ clientas, asignarPerfil }: PropsAtender) {
  const [elegida, setElegida] = useState<number | null>(null)
  const [todas, setTodas] = useState(false)
  const billete = useRef<HTMLDivElement>(null)

  const casos = aQuienAtender(clientas)
  const abierto = casos.find(({ clienta }) => clienta.id === elegida) ?? casos[0]

  function elegir(id: number) {
    setElegida(id)
    // En el móvil el billete queda debajo de la lista
    billete.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }

  if (!abierto) {
    return (
      <section className="tarjeta">
        <h2>A quién atender hoy</h2>
        <p className="nota">Nadie necesita tu ayuda ahora mismo. ¡Todo va en plazo!</p>
      </section>
    )
  }
  return (
    <div className="atender">
      <section className="tarjeta cola">
        <h2 className="titulo-contado">
          A quién atender hoy <Etiqueta>{casos.length}</Etiqueta>
        </h2>
        <ul>
          {(todas ? casos : casos.slice(0, AL_PRINCIPIO)).map(({ clienta, motivo }) => (
            <li key={clienta.id}>
              <button
                type="button"
                className="caso"
                aria-pressed={clienta === abierto.clienta}
                onClick={() => elegir(clienta.id)}
              >
                <Caso clienta={clienta} motivo={motivo} />
                <Icono nombre="siguiente" />
              </button>
            </li>
          ))}
        </ul>
        {casos.length > AL_PRINCIPIO && (
          <button type="button" className="enlace" onClick={() => setTodas(!todas)}>
            {todas ? 'Ver menos' : `Ver las ${casos.length}`}
            <Icono nombre={todas ? 'arriba' : 'abajo'} />
          </button>
        )}
      </section>
      <div ref={billete} className="atender-elegida">
        <BilleteClienta
          key={`${abierto.clienta.id}-${abierto.clienta.perfil}`}
          clienta={abierto.clienta}
          asignarPerfil={() => asignarPerfil(abierto.clienta)}
        />
      </div>
    </div>
  )
}

const MOTIVOS: Record<Motivo, { texto: string; color: string }> = {
  empujon: { texto: 'Necesita un empujón', color: 'empujon' },
  retraso: { texto: 'Con retraso', color: 'lento' },
  'sin-perfil': { texto: 'Sin perfil', color: 'sin-datos' },
  lento: { texto: 'Va lento', color: 'lento' },
}

function Caso({ clienta, motivo }: { clienta: Clienta; motivo: Motivo }) {
  const paso = pasoPrincipal(clienta)
  const { texto, color } = MOTIVOS[motivo]
  return (
    <span className="caso-datos">
      <strong>{nombreCompleto(clienta)}</strong>
      <span className={`semaforo ${color}`}>{texto}</span>
      <span className="caso-paso">{paso?.nombre ?? 'Todavía no tiene un paso en curso'}</span>
      <span className="nota">
        {conMayuscula(clienta.programa)} · {clienta.destino}
      </span>
      {paso && <span className="nota">{plazo(paso)}</span>}
    </span>
  )
}

const DOCUMENTOS = 5

/** Solo los enseña: se revisan en su bandeja, que es la #44. */
function Documentos({ documentos }: { documentos: DocumentoPorRevisar[] }) {
  return (
    <section className="tarjeta">
      <h2 className="titulo-contado">
        Documentos por revisar{' '}
        {documentos.length > 0 && <Etiqueta color="amarilla">{documentos.length}</Etiqueta>}
      </h2>
      {documentos.length === 0 && <p className="nota">No hay ninguno pendiente. ¡Estáis al día!</p>}
      <ul className="lista">
        {documentos.slice(0, DOCUMENTOS).map((d) => (
          <li key={d.id}>
            <span className="disco">
              <Icono nombre="papeles" />
            </span>
            <div className="lista-texto">
              <h3>{d.tarea_nombre}</h3>
              <p className="nota">
                {nombreCompleto({ nombre: d.cliente_nombre, apellidos: d.cliente_apellidos })} ·{' '}
                {haceCuanto(d.subido_en)}
              </p>
            </div>
          </li>
        ))}
      </ul>
      {documentos.length > DOCUMENTOS && (
        <p className="nota">Son los {DOCUMENTOS} que más tiempo llevan esperando.</p>
      )}
    </section>
  )
}

export default Inicio
