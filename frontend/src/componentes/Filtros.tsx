import { type ReactNode } from 'react'
import { type Opcion, type Valores } from '../filtros.ts'
import { conMayuscula } from '../formato.ts'
import Icono from './Icono.tsx'

type Desplegable<F> = {
  campo: keyof F & string
  nombre: string
  opciones: Opcion[]
  grupos?: [string, Opcion[]][] // más opciones, debajo de su título: los pasos de cada fase
}

type Props<F extends Valores> = {
  filtros: F
  cambiar: (campo: keyof F, valor: string) => void
  limpiar: () => void
  buscar?: string // qué se busca: «Nombre de la fase». Sin él, no hay buscador
  desplegables: Desplegable<F>[]
  children: ReactNode // cuántos resultados hay
}

/** Caja de filtros encima de una tabla. Se usa con useFiltros. */
function Filtros<F extends Valores>({
  filtros,
  cambiar,
  limpiar,
  buscar,
  desplegables,
  children,
}: Props<F>) {
  return (
    <section className="tarjeta filtros" aria-label="Filtros">
      <div className="filtros-campos">
        {buscar && (
          <label className="campo buscador">
            Buscar
            <span className="con-lupa">
              <Icono nombre="buscar" />
              <input
                type="search"
                autoComplete="off"
                placeholder={buscar}
                value={filtros.buscar}
                onChange={(e) => cambiar('buscar', e.target.value)}
              />
            </span>
          </label>
        )}
        {desplegables.map(({ campo, nombre, opciones, grupos = [] }) => (
          <label key={campo} className="campo">
            {nombre}
            <select value={filtros[campo]} onChange={(e) => cambiar(campo, e.target.value)}>
              <option value="">Todos</option>
              {conLaElegida(opciones, grupos, filtros[campo]).map(pintarOpcion)}
              {grupos.map(([titulo, suyas]) => (
                <optgroup key={titulo} label={titulo}>
                  {suyas.map(pintarOpcion)}
                </optgroup>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className="filtros-pie">
        <p className="nota" aria-live="polite">
          {children}
        </p>
        <button type="button" className="enlace" onClick={limpiar}>
          <Icono nombre="limpiar" /> Limpiar filtros
        </button>
      </div>
    </section>
  )
}

const pintarOpcion = ([valor, texto]: Opcion) => (
  <option key={valor} value={valor}>
    {texto}
  </option>
)

/** Si lo elegido ya no está en los datos, sigue en la lista: si no, parecería «Todos». */
function conLaElegida(opciones: Opcion[], grupos: [string, Opcion[]][], elegida: string): Opcion[] {
  const todas = [...opciones, ...grupos.flatMap(([, suyas]) => suyas)]
  if (!elegida || todas.some(([valor]) => valor === elegida)) return opciones
  return [...opciones, [elegida, conMayuscula(elegida)]]
}

export default Filtros
