import { type Clienta } from '../api/clientas.ts'
import { contarPasos } from '../api/contenidos.ts'
import { contarClientas } from '../api/paises.ts'
import { type ClientaDeUnaFase } from '../api/perfiles.ts'
import ElegirClientas from './ElegirClientas.tsx'

/** Una fase que se añade al perfil o se quita, con las clientas a las que puede afectar. */
export type CambioDeFase = {
  accion: 'anadir' | 'quitar'
  faseId: number
  nombre: string
  clientas: ClientaDeUnaFase[]
}

type Props = {
  cambio: CambioDeFase
  posicion: string // «1 de 2» si se pregunta por varias fases; vacío si es una
  ultima: boolean // al elegir se guarda; si no, se pasa a la siguiente
  listado: Clienta[]
  enviar: (ids: number[]) => Promise<void>
  cerrar: () => void
}

/** Pregunta quién recibe una fase nueva, o a quién se le quita. */
function CambiarFase({ cambio, posicion, ultima, listado, enviar, cerrar }: Props) {
  const { accion, nombre, clientas } = cambio
  const comun = { clientas, listado, enviar, cerrar, queFallo: 'No se ha podido guardar el perfil.' }
  const titulo = (texto: string) => (posicion ? `${texto} (${posicion})` : texto)
  const boton = (texto: string) => (ultima ? texto : `${texto} y seguir`)

  if (accion === 'quitar') {
    return (
      <ElegirClientas
        {...comun}
        titulo={titulo('¿A quién le quitamos la fase?')}
        accion={(n) =>
          boton(n === 0 ? 'Quitarla solo del perfil' : `Quitársela a ${contarClientas(n)}`)
        }
        siNinguna="Sin ninguna selección, solo dejará de estar en las nuevas asignaciones."
        detalle={(c) =>
          c.pasos_que_conserva > 0 &&
          `Se le quitan ${contarPasos(c.pasos_que_cambian)} y conserva ${c.pasos_que_conserva}`
        }
      >
        Vas a quitar «{nombre}» de este perfil. Elige a qué clientas se la quitas también. Lo que ya
        tengan hecho, en curso o con un documento entregado se conserva siempre. Las que no marques
        siguen con la fase completa.
      </ElegirClientas>
    )
  }

  return (
    <ElegirClientas
      {...comun}
      titulo={titulo('¿Quién recibe la fase?')}
      accion={(n) => boton(n === 0 ? 'Añadir sin dársela a ninguna' : `Dársela a ${contarClientas(n)}`)}
      siNinguna="Sin ninguna selección, la fase será solo para las nuevas asignaciones."
      detalle={(c) =>
        c.pasos_que_conserva > 0 &&
        `Ya tiene ${contarPasos(c.pasos_que_conserva)} de esta fase: recibe lo que le falta`
      }
    >
      Vas a añadir «{nombre}». Elige qué clientas la tendrán en su recorrido. Si va antes de lo que
      están haciendo, la empiezan hoy y su paso actual queda pendiente hasta que la terminen.
    </ElegirClientas>
  )
}

export default CambiarFase
