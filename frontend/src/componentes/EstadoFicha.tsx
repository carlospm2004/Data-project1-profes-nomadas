import { type ReactNode, useState } from 'react'
import { cambiarEstado, darDeBaja, deshacerEstado, type Ficha } from '../api/fichas.ts'
import { type EstadoClienta } from '../api/paises.ts'
import { mensajeError } from '../api/peticiones.ts'
import { fecha, hoy } from '../formato.ts'
import Confirmar from './Confirmar.tsx'
import { EtiquetaEstado } from './Etiqueta.tsx'
import Icono, { type NombreIcono } from './Icono.tsx'
import { Aviso } from './Mensajes.tsx'
import Ventana from './Ventana.tsx'

type Cambio = {
  accion: string
  icono: NombreIcono
  explicacion: string
  hecho: string // lo que se dice al terminar
}

const CAMBIOS: Record<Exclude<EstadoClienta, 'baja'>, Cambio> = {
  pausada: {
    accion: 'Poner en pausa',
    icono: 'pausa',
    explicacion: 'Los días que esté en pausa no cuentan como retraso.',
    hecho: 'Está en pausa.',
  },
  colocada: {
    accion: 'Marcar como colocada',
    icono: 'marcar',
    explicacion: 'Se cerrará su recorrido. Si vuelve a activa, seguirá donde lo dejó.',
    hecho: 'Está colocada.',
  },
  activa: {
    accion: 'Volver a activa',
    icono: 'volver',
    explicacion: 'Seguirá su recorrido donde lo dejó.',
    hecho: 'Vuelve a estar activa.',
  },
}

// Los que permite la API desde cada estado
const SIGUIENTES: Record<EstadoClienta, (keyof typeof CAMBIOS)[]> = {
  activa: ['pausada', 'colocada'],
  pausada: ['activa', 'colocada'],
  colocada: ['activa'],
  baja: [],
}

type Props = { ficha: Ficha; cambiada: (ficha: Ficha, mensaje: string) => void }

/** En qué estado está una clienta y cómo cambiarlo, deshacer el último cambio o darla de baja. */
function EstadoFicha({ ficha, cambiada }: Props) {
  const [ventana, setVentana] = useState<keyof typeof CAMBIOS | 'baja' | 'deshacer' | null>(null)
  const [error, setError] = useState('')
  const deBaja = ficha.estado === 'baja'
  // Recién dada de alta no hay nada que deshacer
  const conCambios =
    !deBaja && (ficha.estado !== 'activa' || ficha.estado_desde !== ficha.fecha_alta)

  function abrir(cual: typeof ventana) {
    setError('')
    setVentana(cual)
  }
  const cerrar = () => setVentana(null)

  function terminar(nueva: Ficha, mensaje: string) {
    cerrar()
    cambiada(nueva, mensaje)
  }

  async function deshacer() {
    try {
      cambiada(await deshacerEstado(ficha.id, ficha.estado), 'Cambio de estado deshecho.')
    } catch (e) {
      setError(mensajeError(e, 'No se ha podido deshacer.'))
    }
  }

  return (
    <>
      <section className="tarjeta ficha-estado">
        <div className="titulo-tarjeta">
          <div>
            <h2>Estado</h2>
            <p className="nota">Desde el {fecha(ficha.estado_desde)}</p>
          </div>
          <EtiquetaEstado estado={ficha.estado} />
        </div>
        {!deBaja && (
          <div className="acciones a-la-izquierda">
            {SIGUIENTES[ficha.estado].map((estado) => (
              <button
                key={estado}
                type="button"
                className="boton-secundario boton-pequeno"
                onClick={() => abrir(estado)}
              >
                <Icono nombre={CAMBIOS[estado].icono} /> {CAMBIOS[estado].accion}
              </button>
            ))}
          </div>
        )}
        {conCambios && (
          <button type="button" className="enlace" onClick={() => abrir('deshacer')}>
            Deshacer el último cambio
          </button>
        )}
        {error && (
          <p className="alerta" role="alert">
            {error}
          </p>
        )}
      </section>

      {!deBaja && (
        <section className="tarjeta ficha-baja">
          <div className="titulo-tarjeta">
            <h2>Dar de baja</h2>
          </div>
          <Aviso>
            Se borrarán sus datos personales y sus documentos. <strong>No se puede deshacer.</strong>
          </Aviso>
          <button
            type="button"
            className="boton-secundario peligro"
            onClick={() => abrir('baja')}
          >
            Dar de baja
          </button>
        </section>
      )}

      {ventana === 'deshacer' && (
        <Confirmar
          titulo="¿Deshacer el último cambio?"
          accion="Deshacer"
          confirmar={deshacer}
          cerrar={cerrar}
        >
          Se quitará su último cambio de estado, del {fecha(ficha.estado_desde)}, como si no se
          hubiera apuntado. Úsalo solo si fue un error.
        </Confirmar>
      )}
      {ventana === 'baja' && (
        <PedirFecha
          titulo={`¿Dar de baja a ${ficha.nombre ?? 'esta clienta'}?`}
          accion="Dar de baja"
          queFallo="No se ha podido dar de baja."
          desde={ficha.estado_desde}
          enviar={async (dia) => terminar(await darDeBaja(ficha.id, dia), 'Está de baja.')}
          cerrar={cerrar}
        >
          <p>
            Se borrarán su nombre, su correo, su teléfono, su titulación, lo que busca, su acceso a
            la webapp y todos sus documentos. Su recorrido se conserva sin nombre, para las
            métricas.
          </p>
          <p>
            <strong>No se puede deshacer.</strong>
          </p>
        </PedirFecha>
      )}
      {ventana !== null && ventana !== 'deshacer' && ventana !== 'baja' && (
        <PedirFecha
          titulo={CAMBIOS[ventana].accion}
          accion={CAMBIOS[ventana].accion}
          queFallo="No se ha podido cambiar el estado."
          desde={ficha.estado_desde}
          enviar={async (dia) =>
            terminar(await cambiarEstado(ficha.id, ventana, dia), CAMBIOS[ventana].hecho)
          }
          cerrar={cerrar}
        >
          <p>{CAMBIOS[ventana].explicacion}</p>
        </PedirFecha>
      )}
    </>
  )
}

type PropsPedirFecha = {
  titulo: string
  accion: string
  queFallo: string
  desde: string // el cambio anterior: el nuevo no puede ser de antes
  enviar: (dia?: string) => Promise<void> // sin día, es hoy
  cerrar: () => void
  children: ReactNode // qué va a pasar
}

/** Confirma un cambio y pregunta qué día fue de verdad, que puede no ser hoy. */
function PedirFecha({ titulo, accion, queFallo, desde, enviar, cerrar, children }: PropsPedirFecha) {
  const [dia, setDia] = useState(hoy)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')

  async function confirmar() {
    setEnviando(true)
    setError('')
    try {
      await enviar(dia === hoy() ? undefined : dia)
    } catch (e) {
      setError(mensajeError(e, queFallo))
      setEnviando(false)
    }
  }

  return (
    <Ventana titulo={titulo} cerrar={cerrar} bloqueada={enviando}>
      {children}
      <form
        className="formulario"
        onSubmit={(e) => {
          e.preventDefault()
          if (!enviando) void confirmar()
        }}
      >
        <label>
          ¿Qué día fue?
          <input
            type="date"
            required
            min={desde}
            max={hoy()}
            value={dia}
            onChange={(e) => setDia(e.target.value)}
          />
        </label>
        {error && (
          <p className="alerta" role="alert">
            {error}
          </p>
        )}
        <div className="botones">
          <button type="button" className="boton-secundario" disabled={enviando} onClick={cerrar}>
            Cancelar
          </button>
          <button type="submit" className="boton" disabled={enviando}>
            {enviando ? 'Guardando…' : accion}
          </button>
        </div>
      </form>
    </Ventana>
  )
}

export default EstadoFicha
