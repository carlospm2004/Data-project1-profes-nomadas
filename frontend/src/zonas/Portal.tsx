import { useCallback, useEffect, useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router'
import { type Recorrido, verRecorrido } from '../api/clientas.ts'
import Icono from '../componentes/Icono.tsx'
import { Aviso, Cargando, MensajeError } from '../componentes/Mensajes.tsx'
import CambiarVista from './CambiarVista.tsx'
import './Portal.css'
import TarjetaViaje from './TarjetaViaje.tsx'
import { type DatosPortal } from './usePortal.ts'
import { PROFE_ID } from './usuarios.ts'

/**
 * Zona de la profe, pensada para el móvil: barra de arriba, su viaje, la página abierta y
 * menú abajo. Las páginas reciben su recorrido con `usePortal()`.
 */
function Portal() {
  const [recorrido, setRecorrido] = useState<Recorrido | null>(null)
  const [error, setError] = useState(false)
  const [actualizando, setActualizando] = useState(false)

  // Las páginas la llaman después de cambiar algo. Mientras llega, o si falla, se ve lo de antes.
  const cargar = useCallback(
    () =>
      verRecorrido(PROFE_ID)
        .then((datos) => {
          setRecorrido(datos)
          setError(false)
        })
        .catch(() => setError(true)),
    [],
  )

  useEffect(() => {
    void cargar()
  }, [cargar])

  async function actualizar() {
    setActualizando(true)
    await cargar()
    setActualizando(false)
  }

  return (
    <div className="portal">
      <header className="portal-barra">
        <Link className="logo" to="/profe">
          Profes ★ Nómadas
        </Link>
        <CambiarVista a="admin" />
      </header>

      <main className="portal-contenido">
        {error && !recorrido && (
          <MensajeError>
            No hemos podido cargar tu recorrido. Vuelve a intentarlo recargando la página.
          </MensajeError>
        )}
        {!error && !recorrido && <Cargando>Cargando tu recorrido…</Cargando>}
        {recorrido && (
          <>
            <TarjetaViaje recorrido={recorrido} />
            {error && (
              <div role="alert">
                <Aviso>
                  <strong>Tu cambio está guardado</strong>
                  <p>Pero no hemos podido actualizar tu recorrido, y lo que ves es lo de antes.</p>
                  <button
                    type="button"
                    className="boton-secundario boton-pequeno portal-actualizar"
                    disabled={actualizando}
                    onClick={actualizar}
                  >
                    {actualizando ? 'Actualizando…' : 'Actualizar'}
                  </button>
                </Aviso>
              </div>
            )}
            <Outlet
              context={
                { recorrido, recargar: cargar, desactualizado: error } satisfies DatosPortal
              }
            />
          </>
        )}
      </main>

      <nav className="portal-menu" aria-label="Menú principal">
        <NavLink to="/profe" end>
          <Icono nombre="inicio" /> Inicio
        </NavLink>
        <NavLink to="/profe/proceso">
          <Icono nombre="proceso" /> Proceso
        </NavLink>
        <NavLink to="/profe/aula">
          <Icono nombre="aula" /> Aula
        </NavLink>
        <NavLink to="/profe/papeles">
          <Icono nombre="papeles" /> Papeles
        </NavLink>
        <NavLink to="/profe/dudas">
          <Icono nombre="dudas" /> Dudas
        </NavLink>
      </nav>
    </div>
  )
}

export default Portal
