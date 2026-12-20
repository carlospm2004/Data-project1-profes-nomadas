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
├── App.tsx        Menú y lista de rutas (qué pantalla va con cada dirección)
├── App.css        Estilos del menú y de las tablas
├── index.css      Estilos generales
└── paginas/       Una pantalla por archivo
    ├── Inicio.tsx
    ├── Paises.tsx
    └── NoEncontrada.tsx
```

## Añadir una pantalla

1. Crea su archivo en `src/paginas/`, por ejemplo `Clientas.tsx`.
2. Añade su ruta en `App.tsx`: `<Route path="/clientas" element={<Clientas />} />`.
3. Añade el enlace en el menú de `App.tsx`: `<NavLink to="/clientas">Clientas</NavLink>`.

`Paises.tsx` sirve de ejemplo de pantalla que pide datos a la API, con los estados de cargando, error y datos.

## Comprobaciones del CI

```powershell
npm run lint
npm run build
```

Las demás están en [`CONTRIBUTING.md`](../CONTRIBUTING.md).
