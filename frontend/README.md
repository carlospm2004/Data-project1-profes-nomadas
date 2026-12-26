# Frontend

Webapp hecha con React, TypeScript y Vite. Pide los datos a la API del backend.

## Arrancar en local

Requisitos: Node.js 22 o superior y el backend encendido en el puerto 8000 (ver [`backend/README.md`](../backend/README.md)).

Desde la carpeta `frontend/`:

```powershell
npm install    # la primera vez y cada vez que cambie package.json
npm run dev
```

Se abre en http://localhost:5173. Los cambios en el código se ven al guardar, sin recargar.

En desarrollo, Vite envía al backend todo lo que empieza por `/api` (lo configura `vite.config.ts`). Con Docker lo hace nginx (`nginx.conf`).

## Estructura

```text
src/
├── main.tsx       Arranque: activa el router y pinta App
├── App.tsx        Menú lateral y lista de rutas (qué pantalla va con cada dirección)
├── App.css        Estilos de la estructura: menú lateral y páginas
├── index.css      Variables del diseño (colores, formas, fuentes) y estilos generales
├── estilos/       Estilos comunes: componentes.css (tarjetas, botones, tablas…), formularios.css y recorridos.css (fases, pasos y perfiles)
├── api/           Llamadas a la API, por tema (clientas.ts, contenidos.ts, fases.ts, perfiles.ts, paises.ts) y peticiones.ts, común a todas
├── componentes/   Piezas que usan varias pantallas (UsosContenido.tsx, IconoTipo.tsx, PasoFormulario.tsx)
└── paginas/       Una pantalla por archivo
    ├── Inicio.tsx                Resumen con los números principales (con Inicio.css)
    ├── RecorridoClienta.tsx      Avance por fase, estados y fechas de las tareas
    ├── Clientas.tsx              Listado y asignación de perfiles con AsignarPerfil.tsx
    ├── Contenidos.tsx            Listado de contenidos
    ├── ContenidoFormulario.tsx   Alta y edición de un contenido
    ├── Fases.tsx                 Listado de fases
    ├── FaseFormulario.tsx        Alta y edición de una fase con sus pasos
    ├── Perfiles.tsx              Listado de perfiles
    ├── PerfilFormulario.tsx      Alta y edición de un perfil con sus fases
    ├── Paises.tsx                Destinos, clientas y recorridos (con Paises.css)
    └── NoEncontrada.tsx
```

## Añadir una pantalla

1. Crea su archivo en `src/paginas/`, por ejemplo `Clientas.tsx`.
2. Añade su ruta en `App.tsx`: `<Route path="/clientas" element={<Clientas />} />`.
3. Añade el enlace en el menú de `App.tsx`: `<NavLink to="/clientas">Clientas</NavLink>`.
4. Sigue el [`DESIGN.md`](../DESIGN.md): cabecera de página, contenido en tarjetas y colores con `var(--pn-...)`.

`Paises.tsx` sirve de ejemplo de pantalla que pide datos a la API, con los estados de cargando, error y sin datos, y con el diseño aplicado.

## Comprobaciones del CI

```powershell
npm run lint
npm run build
```

Las demás están en [`CONTRIBUTING.md`](../CONTRIBUTING.md).
