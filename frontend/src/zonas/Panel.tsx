import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import Icono from '../componentes/Icono.tsx'
import CambiarVista from './CambiarVista.tsx'
import './Panel.css'
import { ADMIN } from './usuarios.ts'

/** Zona del admin: barra de arriba, menú lateral y la página abierta. */
function Panel() {
  // En el móvil el menú se abre con un botón y se cierra al cambiar de página.
  const { pathname } = useLocation()
  const [menu, setMenu] = useState({ abierto: false, en: pathname })
  const menuAbierto = menu.abierto && menu.en === pathname

  return (
    <div className="app">
      <header className="barra">
        <Link className="logo" to="/">
          Profes ★ Nómadas
        </Link>
        <span className="barra-zona">Panel del equipo</span>
        <CambiarVista a="profe" />
        <span className="barra-usuario">
          <span className="inicial" aria-hidden="true">
            {ADMIN.nombre[0]}
          </span>
          {ADMIN.nombre}
        </span>
        <button
          type="button"
          className="menu-abrir"
          aria-label={menuAbierto ? 'Cerrar el menú' : 'Abrir el menú'}
          aria-expanded={menuAbierto}
          aria-controls="menu-principal"
          onClick={() => setMenu({ abierto: !menuAbierto, en: pathname })}
        >
          <Icono nombre={menuAbierto ? 'cerrar' : 'menu'} />
        </button>
      </header>

      <nav
        id="menu-principal"
        className={menuAbierto ? 'menu abierto' : 'menu'}
        aria-label="Menú principal"
      >
        <NavLink to="/" end>
          <Icono nombre="resumen" /> Resumen
        </NavLink>
        <NavLink to="/clientas">
          <Icono nombre="clientas" /> Clientas
        </NavLink>
        <NavLink to="/metricas">
          <Icono nombre="metricas" /> Métricas
        </NavLink>
        <hr />
        <NavLink to="/perfiles">
          <Icono nombre="perfiles" /> Perfiles
        </NavLink>
        <NavLink to="/fases">
          <Icono nombre="proceso" /> Fases
        </NavLink>
        <NavLink to="/contenidos">
          <Icono nombre="contenidos" /> Contenidos
        </NavLink>
        <NavLink to="/preguntas">
          <Icono nombre="dudas" /> Preguntas
        </NavLink>
        <NavLink to="/paises">
          <Icono nombre="paises" /> Países
        </NavLink>
      </nav>

      <main className="contenido">
        <Outlet />
      </main>
    </div>
  )
}

export default Panel
