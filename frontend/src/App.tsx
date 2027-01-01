import { Route, Routes } from 'react-router'
import './estilos/componentes.css'
import './estilos/formularios.css'
import './estilos/recorridos.css'
import Clientas from './paginas/Clientas.tsx'
import ContenidoFormulario from './paginas/ContenidoFormulario.tsx'
import Contenidos from './paginas/Contenidos.tsx'
import Documentos from './paginas/Documentos.tsx'
import FaseFormulario from './paginas/FaseFormulario.tsx'
import FichaClienta from './paginas/FichaClienta.tsx'
import Fases from './paginas/Fases.tsx'
import Inicio from './paginas/Inicio.tsx'
import Metricas from './paginas/Metricas.tsx'
import NoEncontrada from './paginas/NoEncontrada.tsx'
import Paises from './paginas/Paises.tsx'
import PerfilFormulario from './paginas/PerfilFormulario.tsx'
import Perfiles from './paginas/Perfiles.tsx'
import PreguntaFormulario from './paginas/PreguntaFormulario.tsx'
import Preguntas from './paginas/Preguntas.tsx'
import RecorridoClienta from './paginas/RecorridoClienta.tsx'
import Aula from './paginas/profe/Aula.tsx'
import DetallePaso from './paginas/profe/DetallePaso.tsx'
import Dudas from './paginas/profe/Dudas.tsx'
import InicioProfe from './paginas/profe/Inicio.tsx'
import MiProceso from './paginas/profe/MiProceso.tsx'
import Papeles from './paginas/profe/Papeles.tsx'
import Panel from './zonas/Panel.tsx'
import Portal from './zonas/Portal.tsx'

function App() {
  return (
    <Routes>
      {/* Panel del admin */}
      <Route element={<Panel />}>
        <Route path="/" element={<Inicio />} />
        <Route path="/clientas/:id/recorrido" element={<RecorridoClienta />} />
        <Route path="/clientas/nueva" element={<FichaClienta />} />
        <Route path="/clientas/:id" element={<FichaClienta />} />
        <Route path="/clientas" element={<Clientas />} />
        <Route path="/metricas" element={<Metricas />} />
        <Route path="/documentos" element={<Documentos />} />
        <Route path="/contenidos" element={<Contenidos />} />
        <Route path="/contenidos/nuevo" element={<ContenidoFormulario />} />
        <Route path="/contenidos/:id" element={<ContenidoFormulario />} />
        <Route path="/fases" element={<Fases />} />
        <Route path="/fases/nueva" element={<FaseFormulario />} />
        <Route path="/fases/:id" element={<FaseFormulario />} />
        <Route path="/perfiles" element={<Perfiles />} />
        <Route path="/perfiles/nuevo" element={<PerfilFormulario />} />
        <Route path="/perfiles/:id" element={<PerfilFormulario />} />
        <Route path="/preguntas" element={<Preguntas />} />
        <Route path="/preguntas/nueva" element={<PreguntaFormulario />} />
        <Route path="/preguntas/:id" element={<PreguntaFormulario />} />
        <Route path="/paises" element={<Paises />} />
        <Route path="*" element={<NoEncontrada />} />
      </Route>

      {/* Portal de la profe */}
      <Route path="/profe" element={<Portal />}>
        <Route index element={<InicioProfe />} />
        <Route path="proceso" element={<MiProceso />} />
        <Route path="proceso/:id" element={<DetallePaso />} />
        <Route path="aula" element={<Aula />} />
        <Route path="papeles" element={<Papeles />} />
        <Route path="dudas" element={<Dudas />} />
        <Route path="*" element={<NoEncontrada inicio="/profe" />} />
      </Route>
    </Routes>
  )
}

export default App
