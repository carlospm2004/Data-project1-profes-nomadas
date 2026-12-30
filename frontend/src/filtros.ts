// Filtros de una tabla: lo elegido, y cómo se compara con los datos (componentes/Filtros.tsx).

import { useState } from 'react'

/** Lo elegido en cada filtro. Vacío es «Todos». Todas las tablas tienen buscador. */
export type Valores = { buscar: string } & Record<string, string>

/** [valor, lo que se lee] */
export type Opcion = [string, string]

// Se recuerdan mientras no se recargue la página, para que sigan al volver de una ficha.
// No van en la dirección: el nombre de una clienta acabaría en el historial y en los registros.
const recordados = new Map<string, Valores>()

/** Al crear algo, para que se vea al volver a su tabla. */
export const olvidarFiltros = (tabla: string) => recordados.delete(tabla)

export const olvidarTodosLosFiltros = () => recordados.clear()

/**
 * `pedidos` son los que trae la dirección («/clientas?ritmo=empujon»): mandan sobre los
 * recordados. Sirven para enlazar una lista ya filtrada.
 */
export function useFiltros<F extends Valores>(tabla: string, vacios: F, pedidos?: URLSearchParams) {
  const [filtros, setFiltros] = useState(() => {
    const campos = Object.keys(vacios).filter((campo) => campo !== 'buscar' && pedidos?.has(campo))
    if (campos.length > 0) {
      const deLaDireccion = Object.fromEntries(campos.map((campo) => [campo, pedidos!.get(campo)!]))
      recordados.set(tabla, { ...vacios, ...deLaDireccion })
    }
    return (recordados.get(tabla) as F | undefined) ?? vacios
  })

  function guardar(nuevos: F) {
    recordados.set(tabla, nuevos)
    setFiltros(nuevos)
  }

  return {
    filtros,
    cambiar: (campo: keyof F, valor: string) => guardar({ ...filtros, [campo]: valor }),
    limpiar: () => guardar(vacios),
  }
}

/** Sin tildes ni mayúsculas: "Lucía" → "lucia". */
const simplificar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/** Si el texto tiene todas las palabras buscadas, en cualquier orden. */
export function contiene(texto: string, buscado: string): boolean {
  const donde = simplificar(texto)
  return simplificar(buscado)
    .split(/\s+/)
    .every((palabra) => donde.includes(palabra))
}

/** Si pasa un desplegable: vacío los deja pasar a todos. */
export const coincide = (valor: string | undefined, elegido: string) =>
  elegido === '' || valor === elegido

/** Las opciones que hay en los datos, sin repetir y por orden alfabético. */
export function opcionesDe(valores: string[], escribir = (valor: string) => valor): Opcion[] {
  return [...new Set(valores)]
    .map((valor): Opcion => [valor, escribir(valor)])
    .sort((a, b) => a[1].localeCompare(b[1], 'es'))
}

/** "12 clientas", o "3 de 12 clientas" si hay filtros. */
export function contarFiltradas(vistas: number, total: number, uno: string, varios: string) {
  const nombre = total === 1 ? uno : varios
  return vistas === total ? `${total} ${nombre}` : `${vistas} de ${total} ${nombre}`
}
