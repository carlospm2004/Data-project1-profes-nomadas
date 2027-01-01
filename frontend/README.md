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
├── App.tsx        Lista de rutas (qué pantalla va con cada dirección), separadas por zona
├── index.css      Variables del diseño (colores, formas, fuentes) y estilos generales
├── estilos/       Estilos comunes: componentes.css (tarjetas, botones, tablas…), formularios.css y recorridos.css (fases, pasos y perfiles)
├── atender.ts     Qué clientas salen en «A quién atender hoy» y en qué orden
├── formato.ts     Cómo se escriben las fechas, los días y los programas
├── recursos/      Dibujos del mockup: sellos de los países, trayecto y saludo
├── api/           Llamadas a la API, por tema (clientas.ts, contenidos.ts, fases.ts, perfiles.ts, paises.ts, preguntas.ts, documentos.ts, contacto.ts…) y peticiones.ts, común a todas
├── componentes/   Piezas que usan varias pantallas (ver «Componentes comunes»)
├── zonas/         Las dos zonas de la webapp
│   ├── Panel.tsx      Panel del admin: barra de arriba y menú lateral (con Panel.css)
│   ├── Portal.tsx     Portal de la profe: barra de arriba y menú inferior (con Portal.css)
│   ├── TarjetaViaje.tsx  Primera tarjeta de todas las pantallas del portal: viaje y fase actual
│   ├── CambiarVista.tsx  Enlace para pasar de una zona a otra
│   └── usuarios.ts    Usuario fijo de cada zona mientras no hay login
├── pruebas/       Lo que comparten los tests: API simulada y datos inventados
└── paginas/       Una pantalla por archivo
    ├── profe/                    Pantallas del portal de la profe
    ├── Inicio.tsx                Resumen: a quién atender hoy, documentos por revisar y clientas por fase
    ├── Metricas.tsx              Métricas de docs/metricas.md, con sus filtros
    ├── Documentos.tsx            Bandeja de entregas pendientes, las más antiguas primero
    ├── RecorridoClienta.tsx      Avance por fase, estados y fechas de las tareas
    ├── Clientas.tsx              Listado y asignación de perfiles con AsignarPerfil.tsx
    ├── Contenidos.tsx            Listado de contenidos
    ├── ContenidoFormulario.tsx   Alta y edición de un contenido
    ├── Fases.tsx                 Listado de fases
    ├── FaseFormulario.tsx        Alta y edición de una fase con sus pasos
    ├── Perfiles.tsx              Listado de perfiles
    ├── PerfilFormulario.tsx      Alta y edición de un perfil con sus fases
    ├── Preguntas.tsx             Listado de preguntas frecuentes, con filtros (con Preguntas.css)
    ├── PreguntaFormulario.tsx    Alta, edición y borrado de una pregunta
    ├── Paises.tsx                Destinos, clientas y recorridos (con Paises.css)
    └── NoEncontrada.tsx
```

## Las dos zonas

| Zona | Direcciones | Estructura |
|---|---|---|
| Panel del admin | `/`, `/clientas`, `/fases`… | `zonas/Panel.tsx` |
| Portal de la profe | `/profe`, `/profe/proceso`… | `zonas/Portal.tsx` |

Mientras no hay login, un botón cambia de una zona a otra y cada una usa un usuario fijo de los datos de prueba (`zonas/usuarios.ts`). El botón **no protege nada**: no se puede publicar con datos reales hasta que haya login.

## Componentes comunes

| Componente | Para qué |
|---|---|
| `Tabla` | Tabla dentro de su tarjeta. Las filas se le pasan dentro |
| `Etiqueta`, `EtiquetaEstado` | Dato corto con color. `EtiquetaEstado` es la del estado de una clienta |
| `Semaforo` | «Va bien», «Va lento», «Necesita un empujón» o «Sin datos todavía» |
| `BarraProgreso` | Avance con un tramo por fase, o con uno solo |
| `BarraFila` | Fila de un gráfico de barras: nombre, barra y dato. Va dentro de `<ul className="barras">` |
| `ClientasPorFase` | Gráfico de clientas por fase, en el resumen y en las métricas |
| `BilleteClienta` | Por dónde va una clienta, con su paso y sus plazos |
| `Filtros` | Buscador y desplegables encima de una tabla. Se usa con `useFiltros` (`filtros.ts`), que recuerda lo elegido hasta recargar la página. Un enlace puede llevar filtros puestos: `/clientas?ritmo=empujon` |
| `Confirmar` | Ventana que pide confirmación antes de borrar. Usa `Ventana`, que sirve para cualquier otra |
| `ElegirClientas` | Ventana con casillas para elegir qué clientas reciben un cambio. La usa `CambiarPaso` al editar, añadir o quitar un paso |
| `Cargando`, `MensajeError`, `SinDatos`, `Aviso` | Los estados de una pantalla con datos y el aviso amarillo (`Mensajes.tsx`) |
| `SinActualizar` | Aviso de que el cambio está guardado, pero no se ha podido volver a pedir lo que se ve |
| `FasesRecorrido` | Las fases de un recorrido, desplegables. Las actuales salen abiertas; cada zona pinta sus pasos |
| `VerFichero` | Botón que abre un fichero (un Word lo descarga) y, si no está, lo explica en una ventana |
| `CabeceraViaje` | Cabecera azul con el programa, el trayecto y el sello del país |
| `Franja` | Barra con lo habitual en otras profes y los días que lleva la clienta |
| `Icono`, `IconoTipo` | Iconos de línea; `IconoTipo` es el de un vídeo, documento o enlace |

En el portal, cada pantalla recibe el recorrido de la profe con `usePortal()` (`zonas/usePortal.ts`), sin volver a pedirlo. `Portal` lo pide al abrirse y cada vez que se cambia de pantalla, por si el equipo ha cambiado algo. Después de cambiar algo, llama a `recargar()`: si falla, `Portal` avisa y deja volver a intentarlo, y `desactualizado` dice que lo que se ve es lo de antes.

En Métricas, al cambiar o limpiar filtros se ocultan las cifras y los enlaces anteriores hasta recibir la nueva respuesta. Si falla la carga de programas, destinos o responsables, se avisa y se pueden reintentar los filtros conservando la selección. Los resultados solo se muestran cuando se pueden resolver todos los filtros elegidos; si alguno ya no está disponible, hay que cambiarlo o limpiar los filtros. La carga y la selección están en `paginas/useMetricas.ts`.

La bandeja `/documentos` consulta `GET /api/documentos?estado=pendiente` y conserva el orden de antigüedad de la API. Muestra clienta, tarea, fase, fichero y fecha de entrega; si falla, permite reintentar. Este incremento incluye solo la consulta de pendientes: el visor y la revisión, el acceso desde el menú, el resumen y la ficha, y los filtros del mockup quedan para los siguientes bloques de la #44.

El portal pide sus datos con `?vista=profe`: la API no manda los tiempos de los pasos en los que el admin no los enseña, así que las pantallas solo pintan lo que llega (`paginas/profe/TiempoPaso.tsx` y `VoyBien.tsx`).

## Añadir una pantalla

1. Crea su archivo en `src/paginas/`, por ejemplo `Clientas.tsx`. Las del portal van en `src/paginas/profe/`.
2. Añade su ruta en `App.tsx`, dentro de su zona: `<Route path="/clientas" element={<Clientas />} />`.
3. Si es del panel, añade el enlace en el menú de `zonas/Panel.tsx`: `<NavLink to="/clientas"><Icono nombre="clientas" /> Clientas</NavLink>`. Si te falta un icono, añádelo en `componentes/Icono.tsx`.
4. Sigue el [`DESIGN.md`](../DESIGN.md): cabecera de página, contenido en tarjetas y colores con `var(--pn-...)`. Compárala con su captura del [mockup](../docs/mockup/README.md).

`Fases.tsx` sirve de ejemplo de pantalla que pide datos a la API, con los estados de cargando, error y sin datos, y con el diseño aplicado.

## Tests

Usan Vitest y Testing Library, y no necesitan ni el backend ni la base de datos. Cada archivo de tests va al lado de lo que prueba: `Fases.tsx` y `Fases.test.tsx`.

```powershell
npm test
```

Para verlos repetirse mientras programas, `npx vitest`.

Al hacer una pantalla nueva, toma `paginas/Fases.test.tsx` como modelo:

- `simularApi` (`pruebas/api.ts`) hace de backend: le dices qué responde cada petición.
- Prueba la carga, el error, el caso sin datos y lo que se puede hacer en la pantalla.
- Busca los elementos como los encuentra una persona, por su texto o su función (`getByRole`), y no por su clase.

## Comprobaciones del CI

```powershell
npm run lint
npm test
npm run build
```

Las demás están en [`CONTRIBUTING.md`](../CONTRIBUTING.md).
