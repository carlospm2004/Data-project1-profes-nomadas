import { type Clienta } from '../api/clientas.ts'
import {
  type ClientaAfectada,
  crearPaso,
  type DatosPaso,
  editarPaso,
  type Paso,
  quitarPaso,
} from '../api/fases.ts'
import { contarClientas } from '../api/paises.ts'
import ElegirClientas from './ElegirClientas.tsx'

/** Un cambio en los pasos que todavía no se ha guardado. */
export type Cambio =
  | { accion: 'anadir'; faseId: number; datos: DatosPaso }
  | { accion: 'editar'; paso: Paso; datos: Partial<DatosPaso> }
  | { accion: 'quitar'; paso: Paso }

export type Pregunta = { cambio: Cambio; clientas: ClientaAfectada[]; listado: Clienta[] }

type Props = Pregunta & {
  guardado: (loConservan: string[]) => Promise<void> // las marcadas que siguen con un paso quitado
  cerrar: () => void
}

/** La API da los nombres de todas las que lo conservan. Dos clientas pueden llamarse igual. */
function marcadasQueLoConservan(clientas: ClientaAfectada[], ids: number[], conservan: string[]) {
  const quedan = [...conservan]
  for (const { id, nombre } of clientas) {
    if (!ids.includes(id) && quedan.includes(nombre)) quedan.splice(quedan.indexOf(nombre), 1)
  }
  const marcadas = clientas.filter((c) => ids.includes(c.id)).map((c) => c.nombre)
  return quedan.filter((nombre) => marcadas.includes(nombre))
}

/** Pregunta quién recibe el cambio de un paso y lo guarda. */
function CambiarPaso({ cambio, clientas, listado, guardado, cerrar }: Props) {
  const comun = {
    clientas,
    listado,
    cerrar,
    detalle: (c: ClientaAfectada) => c.version_anterior && 'Sigue con una versión anterior del paso',
  }

  if (cambio.accion === 'quitar') {
    const { paso } = cambio
    return (
      <ElegirClientas
        {...comun}
        titulo="¿A quién se lo quitamos?"
        accion={(n) => (n === 0 ? 'Quitarlo solo de la fase' : `Quitárselo a ${contarClientas(n)}`)}
        siNinguna="Sin ninguna selección, solo dejará de estar en las nuevas asignaciones."
        porQueNo={(c) => c.estado_tarea === 'en_curso' && 'Ya lo tiene en curso, así que lo conserva'}
        queFallo="No se ha podido quitar el paso."
        enviar={async (ids) => {
          const { conservan } = await quitarPaso(paso.id, ids)
          await guardado(marcadasQueLoConservan(clientas, ids, conservan))
        }}
      >
        Vas a quitar «{paso.nombre}» de esta fase. Elige a qué clientas se lo quitas también. Las
        demás lo conservarán.
      </ElegirClientas>
    )
  }

  if (cambio.accion === 'anadir') {
    const { faseId, datos } = cambio
    return (
      <ElegirClientas
        {...comun}
        titulo="¿Quién recibe el paso?"
        accion={(n) => (n === 0 ? 'Añadir sin dárselo a ninguna' : `Dárselo a ${contarClientas(n)}`)}
        siNinguna="Sin ninguna selección, el paso será solo para las nuevas asignaciones."
        queFallo="No se ha podido añadir el paso."
        enviar={async (ids) => {
          await crearPaso(faseId, datos, ids)
          await guardado([])
        }}
      >
        Vas a añadir «{datos.nombre}». Elige qué clientas lo tendrán en su recorrido. Las demás
        seguirán como hasta ahora.
      </ElegirClientas>
    )
  }

  const { paso, datos } = cambio
  return (
    <ElegirClientas
      {...comun}
      titulo="¿Quién recibe el cambio?"
      accion={(n) => (n === 0 ? 'Guardar sin aplicarlo a ninguna' : `Aplicar a ${contarClientas(n)}`)}
      siNinguna="Sin ninguna selección, el cambio se guardará solo para las nuevas asignaciones."
      queFallo="No se ha podido guardar el paso."
      enviar={async (ids) => {
        await editarPaso(paso.id, datos, ids)
        await guardado([])
      }}
    >
      Has cambiado «{paso.nombre}». Elige a qué clientas quieres aplicar el cambio. Las demás
      seguirán como hasta ahora.
    </ElegirClientas>
  )
}

export default CambiarPaso
