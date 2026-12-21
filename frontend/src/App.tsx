import { NavLink, Route, Routes } from 'react-router'
import './App.css'
import ContenidoFormulario from './paginas/ContenidoFormulario.tsx'
import Contenidos from './paginas/Contenidos.tsx'
import Inicio from './paginas/Inicio.tsx'
import NoEncontrada from './paginas/NoEncontrada.tsx'
import Paises from './paginas/Paises.tsx'

function App() {
  return (
    <>
      <header className="cabecera">
        <span className="marca">Profes Nómadas</span>
        <nav className="menu" aria-label="Menú principal">
          <NavLink to="/" end>
            Inicio
          </NavLink>
          <NavLink to="/contenidos">Contenidos</NavLink>
          <NavLink to="/paises">Países</NavLink>
        </nav>
      </header>

      <main className="contenido">
        <Routes>
          <Route path="/" element={<Inicio />} />
          <Route path="/contenidos" element={<Contenidos />} />
          <Route path="/contenidos/nuevo" element={<ContenidoFormulario />} />
          <Route path="/contenidos/:id" element={<ContenidoFormulario />} />
          <Route path="/paises" element={<Paises />} />
          <Route path="*" element={<NoEncontrada />} />
        </Routes>
      </main>
    </>
  )
}

export default App
