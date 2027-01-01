import { useEffect, useState } from 'react'
import { listarEquipo, type PersonaEquipo } from '../api/fichas.ts'
import { type Metricas, verMetricas } from '../api/metricas.ts'
import { resumenPaises, totalClientas } from '../api/paises.ts'
import { listarProgramas } from '../api/perfiles.ts'
import { type Opcion, useFiltros } from '../filtros.ts'
import { conMayuscula } from '../formato.ts'

const SIN_FILTROS = { buscar: '', programa_id: '', pais_destino_id: '', responsable_id: '' }

type Catalogos = {
  programas: { id: number; nombre: string }[]
  destinos: { id: number; nombre: string }[]
  equipo: PersonaEquipo[]
}

type Respuesta = { consulta: number; datos: Metricas | null; error: boolean }

async function pedirCatalogos(): Promise<Catalogos> {
  const [programas, paises, equipo] = await Promise.all([
    listarProgramas(),
    resumenPaises(),
    listarEquipo(),
  ])
  return { programas, destinos: paises.filter((p) => totalClientas(p) > 0), equipo }
}

function opciones(lista: { id: number; nombre: string }[], elegida: string): Opcion[] {
  const disponibles: Opcion[] = lista.map(({ id, nombre }) => [String(id), conMayuscula(nombre)])
  if (elegida && !lista.some(({ id }) => String(id) === elegida)) {
    disponibles.push([elegida, 'Ya no disponible'])
  }
  return disponibles
}

/** Carga y selección de Métricas: solo publica respuestas de la consulta actual. */
export function useMetricas() {
  const seleccion = useFiltros('metricas', SIN_FILTROS)
  const { filtros } = seleccion
  const { programa_id, pais_destino_id, responsable_id } = filtros
  // También cambia al volver a los mismos filtros: la respuesta antigua no se reutiliza.
  const [consulta, setConsulta] = useState(0)
  const [respuesta, setRespuesta] = useState<Respuesta | null>(null)
  const [catalogos, setCatalogos] = useState<Catalogos | null>(null)
  const [errorCatalogos, setErrorCatalogos] = useState(false)
  const [intentoCatalogos, setIntentoCatalogos] = useState(0)

  useEffect(() => {
    let vigente = true
    pedirCatalogos()
      .then((nuevos) => vigente && setCatalogos(nuevos))
      .catch(() => vigente && setErrorCatalogos(true))
    return () => {
      vigente = false
    }
  }, [intentoCatalogos])

  useEffect(() => {
    let vigente = true
    verMetricas({ programa_id, pais_destino_id, responsable_id })
      .then((datos) => vigente && setRespuesta({ consulta, datos, error: false }))
      .catch(() => vigente && setRespuesta({ consulta, datos: null, error: true }))
    return () => {
      vigente = false
    }
  }, [programa_id, pais_destino_id, responsable_id, consulta])

  function cambiar(campo: keyof typeof filtros, valor: string) {
    if (filtros[campo] === valor) return
    seleccion.cambiar(campo, valor)
    setConsulta((anterior) => anterior + 1)
  }

  function limpiar() {
    seleccion.limpiar()
    setConsulta((anterior) => anterior + 1)
  }

  function reintentarCatalogos() {
    setErrorCatalogos(false)
    setIntentoCatalogos((anterior) => anterior + 1)
  }

  const nombre = (lista: { id: number; nombre: string }[] = [], id: string) =>
    lista.find((e) => String(e.id) === id)?.nombre ?? ''
  const nombres = {
    programa: nombre(catalogos?.programas, programa_id),
    destino: nombre(catalogos?.destinos, pais_destino_id),
    responsable: nombre(catalogos?.equipo, responsable_id),
  }
  const faltaSeleccion = !!catalogos && (
    (!!programa_id && !nombres.programa) ||
    (!!pais_destino_id && !nombres.destino) ||
    (!!responsable_id && !nombres.responsable)
  )
  const vigente = respuesta?.consulta === consulta
  // No se muestran cifras ni enlaces hasta disponer de todos los nombres seleccionados.
  const datos = catalogos && !faltaSeleccion && vigente ? respuesta.datos : null

  /** La lista de clientas recibe los nombres, mientras que la API de métricas usa ids. */
  function verClientas(filtro: Record<string, string>) {
    const todos = { ...nombres, ...filtro }
    return `/clientas?${new URLSearchParams(Object.entries(todos).filter(([, valor]) => valor))}`
  }

  return {
    filtros, cambiar, limpiar, datos, verClientas,
    catalogos, errorCatalogos, reintentarCatalogos, faltaSeleccion,
    error: vigente && respuesta.error,
    actualizando: consulta > 0,
    sinFiltros: !programa_id && !pais_destino_id && !responsable_id,
    desplegables: [
      {
        campo: 'programa_id' as const,
        nombre: 'Programa',
        opciones: opciones(catalogos?.programas ?? [], programa_id),
      },
      {
        campo: 'pais_destino_id' as const,
        nombre: 'Destino',
        opciones: opciones(catalogos?.destinos ?? [], pais_destino_id),
      },
      {
        campo: 'responsable_id' as const,
        nombre: 'Responsable',
        opciones: opciones(catalogos?.equipo ?? [], responsable_id),
      },
    ],
  }
}
