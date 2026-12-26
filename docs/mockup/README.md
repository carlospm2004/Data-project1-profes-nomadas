# Mockup de las pantallas

Cómo tienen que verse las 21 pantallas de la webapp. Antes de hacer o cambiar una pantalla, busca aquí la suya.

## Panel del admin (ordenador, 1440 px de ancho)

| Pantalla | Issue | Captura | HTML |
|---|---|---|---|
| Resumen | [#47](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/47) | [ver](capturas/01-resumen.png) | [01-resumen.html](vistas/01-resumen.html) |
| Clientas y filtros | [#41](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/41) | [ver](capturas/02-clientas.png) | [02-clientas.html](vistas/02-clientas.html) |
| Recorrido de una clienta | [#43](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/43) | [ver](capturas/03-recorrido.png) | [03-recorrido.html](vistas/03-recorrido.html) |
| Ficha de una clienta | [#42](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/42) | [ver](capturas/04-ficha.png) | [04-ficha.html](vistas/04-ficha.html) |
| Documentos | [#44](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/44) | [ver](capturas/05-documentos.png) | [05-documentos.html](vistas/05-documentos.html) |
| Revisar un documento | [#44](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/44) | [ver](capturas/06-revisar-documento.png) | [06-revisar-documento.html](vistas/06-revisar-documento.html) |
| Métricas | [#47](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/47) | [ver](capturas/07-metricas.png) | [07-metricas.html](vistas/07-metricas.html) |
| Perfiles | [#34](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/34), [#41](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/41) | [ver](capturas/08-perfiles.png) | [08-perfiles.html](vistas/08-perfiles.html) |
| Detalle de un perfil | [#34](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/34) | [ver](capturas/09-detalle-perfil.png) | [09-detalle-perfil.html](vistas/09-detalle-perfil.html) |
| Fases | [#34](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/34), [#41](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/41) | [ver](capturas/10-fases.png) | [10-fases.html](vistas/10-fases.html) |
| Detalle de una fase | [#34](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/34) | [ver](capturas/11-detalle-fase.png) | [11-detalle-fase.html](vistas/11-detalle-fase.html) |
| ¿Quién recibe el cambio? | [#45](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/45) | [ver](capturas/12-destinatarias.png) | [12-destinatarias.html](vistas/12-destinatarias.html) |
| Contenidos | [#34](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/34), [#41](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/41) | [ver](capturas/13-contenidos.png) | [13-contenidos.html](vistas/13-contenidos.html) |
| Preguntas frecuentes | [#46](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/46) | [ver](capturas/14-preguntas.png) | [14-preguntas.html](vistas/14-preguntas.html) |
| Países | [#34](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/34) | [ver](capturas/15-paises.png) | [15-paises.html](vistas/15-paises.html) |

## Portal de la profe (móvil, 390 px de ancho)

| Pantalla | Issue | Captura | HTML |
|---|---|---|---|
| Inicio | [#48](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/48) | [ver](capturas/16-inicio.png) | [16-inicio.html](vistas/16-inicio.html) |
| Mi proceso | [#49](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/49) | [ver](capturas/17-proceso.png) | [17-proceso.html](vistas/17-proceso.html) |
| Detalle de un paso | [#49](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/49) | [ver](capturas/18-paso.png) | [18-paso.html](vistas/18-paso.html) |
| Aula | [#50](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/50) | [ver](capturas/19-aula.png) | [19-aula.html](vistas/19-aula.html) |
| Mis papeles | [#51](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/51) | [ver](capturas/20-papeles.png) | [20-papeles.html](vistas/20-papeles.html) |
| Dudas | [#52](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/52) | [ver](capturas/21-dudas.png) | [21-dudas.html](vistas/21-dudas.html) |

## Cómo usarlo

1. Abre la **captura** de tu pantalla: es el resultado que buscamos.
2. Para medidas, espacios e iconos, mira su **HTML** en `vistas/` y los estilos en [`styleC.css`](styleC.css) y [`more.css`](more.css). Se abre en el navegador sin instalar nada.
3. Haz la pantalla con React y los componentes de `frontend/src/`. **No copies estos CSS en el frontend:** llevan otros nombres y los colores a mano. Los colores salen de las variables `--pn-...` de [`DESIGN.md`](../../DESIGN.md).

## Qué manda si algo no coincide

1. La issue y lo que haya acordado el equipo.
2. [`DESIGN.md`](../../DESIGN.md).
3. Este mockup.

El mockup enseña **cómo se ve**, no las reglas de negocio. Si una pantalla muestra algo que no está en su issue ni en la API, pregunta antes de hacerlo.

## Ten en cuenta

- **Los datos son inventados** y solo sirven de ejemplo. En la webapp salen siempre de la API.
- **Métricas y resumen:** las cifras son de ejemplo. Las métricas se acuerdan en la [#32](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/32).
- **Letra:** es la del sistema (`system-ui`), así que en las capturas puede verse distinta que en tu ordenador.
- **Faltan estados:** no hay capturas de cargando, con error ni sin datos, ni del panel en el móvil. Esos casos siguen `DESIGN.md`.
- **Botón «Ver como profe» / «Ver como admin»:** es provisional, hasta que haya login.
