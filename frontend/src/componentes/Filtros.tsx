import { type ReactNode } from 'react'
import { type Opcion, type Valores } from '../filtros.ts'
import { conMayuscula } from '../formato.ts'
import Icono from './Icono.tsx'

type Props<F extends Valores> = {
  filtros: F
  cambiar: (campo: keyof F, valor: string) => void
  limpiar: () => void
  buscar: string // qué se busca: «Nombre de la fase»
  desplegables: { campo: keyof F & string; nombre: string; opciones: Opcion[] }[]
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
        {desplegables.map(({ campo, nombre, opciones }) => (
          <label key={campo} className="campo">
            {nombre}
            <select value={filtros[campo]} onChange={(e) => cambiar(campo, e.target.value)}>
              <option value="">Todos</option>
              {conLaElegida(opciones, filtros[campo]).map(([valor, texto]) => (
                <option key={valor} value={valor}>
                  {texto}
                </option>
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

/** Si lo elegido ya no está en los datos, sigue en la lista: si no, parecería «Todos». */
function conLaElegida(opciones: Opcion[], elegida: string): Opcion[] {
  if (!elegida || opciones.some(([valor]) => valor === elegida)) return opciones
  return [...opciones, [elegida, conMayuscula(elegida)]]
}

export default Filtros
