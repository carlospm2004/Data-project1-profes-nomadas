import { useState } from 'react'
import { Link, NavLink, Route, Routes, useLocation } from 'react-router'
import './estilos/componentes.css'
import './estilos/formularios.css'
import './estilos/recorridos.css'
import './App.css'
import Clientas from './paginas/Clientas.tsx'
import ContenidoFormulario from './paginas/ContenidoFormulario.tsx'
import Contenidos from './paginas/Contenidos.tsx'
import FaseFormulario from './paginas/FaseFormulario.tsx'
import Fases from './paginas/Fases.tsx'
import Inicio from './paginas/Inicio.tsx'
import NoEncontrada from './paginas/NoEncontrada.tsx'
import Paises from './paginas/Paises.tsx'
import PerfilFormulario from './paginas/PerfilFormulario.tsx'
import Perfiles from './paginas/Perfiles.tsx'

import RecorridoClienta from './paginas/RecorridoClienta.tsx'

function App() {
  // En el móvil el menú se abre con un botón y se cierra al cambiar de página.
  const { pathname } = useLocation()
  const [menu, setMenu] = useState({ abierto: false, en: pathname })
  const menuAbierto = menu.abierto && menu.en === pathname

  return (
    <div className="app">
      <aside className="lateral">
        <Link className="logo" to="/">
          Profes ★ Nómadas
          <small>Panel del equipo</small>
        </Link>
        <button
          type="button"
          className="boton-secundario boton-pequeno menu-abrir"
          aria-expanded={menuAbierto}
          aria-controls="menu-principal"
          onClick={() => setMenu({ abierto: !menuAbierto, en: pathname })}
        >
          {menuAbierto ? 'Cerrar' : 'Menú'}
        </button>
        <nav
          id="menu-principal"
          className={menuAbierto ? 'menu abierto' : 'menu'}
          aria-label="Menú principal"
        >
          <NavLink to="/" end>
            <span aria-hidden="true">🏠</span> Inicio
          </NavLink>
          <NavLink to="/clientas">
            <span aria-hidden="true">👥</span> Clientas
          </NavLink>
          <NavLink to="/contenidos">
            <span aria-hidden="true">🎬</span> Contenidos
          </NavLink>
          <NavLink to="/fases">
            <span aria-hidden="true">🧩</span> Fases
          </NavLink>
          <NavLink to="/perfiles">
            <span aria-hidden="true">🧭</span> Perfiles
          </NavLink>
          <NavLink to="/paises">
            <span aria-hidden="true">🌍</span> Países
          </NavLink>
        </nav>
      </aside>

      <main className="contenido">
        <Routes>
          <Route path="/" element={<Inicio />} />
          <Route path="/clientas/:id/recorrido" element={<RecorridoClienta />} />
          <Route path="/clientas" element={<Clientas />} />
          <Route path="/contenidos" element={<Contenidos />} />
          <Route path="/contenidos/nuevo" element={<ContenidoFormulario />} />
          <Route path="/contenidos/:id" element={<ContenidoFormulario />} />
          <Route path="/fases" element={<Fases />} />
          <Route path="/fases/nueva" element={<FaseFormulario />} />
          <Route path="/fases/:id" element={<FaseFormulario />} />
          <Route path="/perfiles" element={<Perfiles />} />
          <Route path="/perfiles/nuevo" element={<PerfilFormulario />} />
          <Route path="/perfiles/:id" element={<PerfilFormulario />} />
          <Route path="/paises" element={<Paises />} />
          <Route path="*" element={<NoEncontrada />} />
        </Routes>
      </main>
    </div>
  )
}

export default App
