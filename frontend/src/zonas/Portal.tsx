import { useCallback, useEffect, useRef, useState } from 'react'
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

  const pedidas = useRef(0)
  const ultimaVista = useRef(0) // el número de la petición más reciente que ya ha respondido

  // Mientras llega, o si falla, se ve lo de antes. Lo que llega después de otra petición más
  // reciente no cuenta: taparía un cambio que ya se ve.
  const pedir = useCallback((alFallar: (numero: number) => void) => {
    const numero = ++pedidas.current
    return verRecorrido(PROFE_ID, 'profe').then(
      (datos) => {
        if (numero < ultimaVista.current) return
        ultimaVista.current = numero
        setRecorrido(datos)
        setError(false)
      },
      () => {
        if (numero > ultimaVista.current) alFallar(numero)
      },
    )
  }, [])

  // Las páginas la llaman después de cambiar algo.
  const recargar = useCallback(
    () =>
      pedir((numero) => {
        ultimaVista.current = numero
        setError(true)
      }),
    [pedir],
  )

  // Al cambiar de pantalla se vuelve a pedir, por si el equipo ha cambiado algo. Si falla y ya
  // se ve un recorrido, no se avisa: ella no ha cambiado nada.
  useEffect(() => {
    void pedir(() => {
      if (ultimaVista.current === 0) setError(true)
    })
  }, [pathname, pedir])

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
              <SinActualizar actualizar={recargar}>
                Pero no hemos podido actualizar tu recorrido, y lo que ves es lo de antes.
              </SinActualizar>
            )}
            <Outlet
              context={
                { recorrido, recargar, desactualizado: error } satisfies DatosPortal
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
