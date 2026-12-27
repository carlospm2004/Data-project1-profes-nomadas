import { useCallback, useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useMatch, useNavigationType } from 'react-router'
import { type Recorrido, verRecorrido } from '../api/clientas.ts'
import Icono from '../componentes/Icono.tsx'
import { Cargando, MensajeError, SinActualizar } from '../componentes/Mensajes.tsx'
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
  const { pathname } = useLocation()
  const enInicio = useMatch('/profe') !== null
  const alVolver = useNavigationType() === 'POP' // con el botón de atrás del navegador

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

  // Cada pantalla se abre por arriba, aunque se llegue desde el final de otra. Al volver atrás,
  // el navegador recupera el sitio en el que estaba.
  useEffect(() => {
    if (!alVolver) document.documentElement.scrollTop = 0
  }, [pathname, alVolver])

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
            {/* Inicio pone la suya, con el próximo paso dentro */}
            {!enInicio && <TarjetaViaje recorrido={recorrido} />}
            {error && (
              <SinActualizar actualizar={cargar}>
                Pero no hemos podido actualizar tu recorrido, y lo que ves es lo de antes.
              </SinActualizar>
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
