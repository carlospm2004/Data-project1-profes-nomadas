# ADR 001 — Alcance funcional de la WebApp

- **Estado:** Aceptado
- **Fecha:** 2026-12-20
- **Issue:** #5
- **Discussion:** #13

## Contexto

Profes Nómadas necesita una plataforma que facilite la gestión, asignación y seguimiento de los recorridos que deben completar sus clientes para trabajar en el extranjero.

Actualmente, la empresa opera en Irlanda. La solución debe cubrir sus necesidades actuales y estar preparada para incorporar nuevos países en el futuro.

## Decisión

Se desarrollará una WebApp con dos interfaces diferenciadas según el tipo de usuario.

### Portal del cliente

El portal tendrá una estructura similar a la de un aula virtual y permitirá:

- Consultar el progreso individual, las tareas pendientes y los próximos objetivos.
- Visualizar las fases y pasos del recorrido asignado.
- Acceder a vídeos, documentos, plantillas y enlaces.
- Completar tareas y entregar documentación.
- Consultar preguntas frecuentes asociadas a cada paso.
- Recibir notificaciones relevantes sobre el recorrido.

### Portal de administración

El equipo de Profes Nómadas podrá gestionar los recorridos, realizar el seguimiento de los clientes y analizar su progreso.

#### Gestión de contenidos y recorridos

- Creación y edición de contenidos, pasos, fases y perfiles.
- Asignación y personalización de recorridos.
- Actualización de recorridos ya asignados.
- Gestión y publicación de preguntas frecuentes.

#### Gestión de clientes

- Consulta y gestión de las fichas de los clientes.
- Seguimiento individual del progreso.
- Revisión de tareas y documentación entregada.
- Integración de los datos procedentes del CRM.

#### Análisis de métricas

- Número de clientes activos.
- Progreso individual y medio por perfil o fase.
- Tiempo medio de realización de cada tarea.
- Identificación de clientes que superan los tiempos esperados.
- Identificación de los pasos en los que más clientes se quedan estancados.
- Tasa de finalización y abandono de los recorridos.
- Identificación de los pasos en los que se producen los abandonos.
- Tiempo medio de finalización de los recorridos.

### Roles

La aplicación tendrá dos roles:

- **`admin`:** todas las personas que trabajan en Profes Nómadas, con los mismos derechos. Acceden al portal de administración.
- **`clienta`:** cada clienta. Accede solo al portal del cliente y a su propia información.

Decidido el 2026-12-23 y confirmado por la empresa. Sustituye a los tres roles previstos al principio (`admin`, `equipo` y `clienta`).

### Funcionalidades fuera del alcance inicial

- Integración y gestión del correo electrónico desde la WebApp.
- Sistema de mensajería propio. Se mantendrá WhatsApp como canal de comunicación con los clientes.
- Incorporación efectiva de nuevos países, aunque la arquitectura estará preparada para ello.

## Justificación

La separación en dos portales permite adaptar la plataforma a las necesidades de los clientes y del equipo de Profes Nómadas.

Se priorizan las funcionalidades relacionadas con la gestión y el seguimiento de los recorridos, evitando incorporar complejidad adicional en esta primera versión.

## Consecuencias

- El desarrollo inicial estará centrado en Irlanda.
- La arquitectura deberá permitir incorporar nuevos destinos sin rediseñar completamente la aplicación.
- Los permisos y el acceso a la información deberán diferenciarse según el tipo de usuario.
- Las funcionalidades excluidas podrán incorporarse en futuras fases.

## Actualización (diciembre de 2026): cambios en recorridos ya asignados

Al editar, añadir o quitar un paso que ya tienen clientas, el admin elige cuáles reciben el cambio; las demás siguen con lo que tenían. Las tareas hechas y los recorridos cerrados no cambian nunca, y las asignaciones nuevas reciben siempre la última versión. Para guardar la versión anterior se copia el paso antiguo en la misma tabla `paso` (columnas `version_de` y `retirado_en`), en vez de usar una tabla de versiones. Las preguntas frecuentes no se copian: todas las versiones usan las del paso original, para que ocultar o corregir una les llegue a todas (issue #46). Decidido en la [Discussion #71](https://github.com/carlospm2004/Data-project1-profes-nomadas/discussions/71) e implementado en la issue #39.

Al añadir o quitar una fase de un perfil también se elige a quién le llega (issue #81). Cada recorrido guarda su propia lista de fases en la tabla `asignacion_fase`, en vez de marcar las fases como retiradas en el perfil: así una clienta puede conservar una fase que el perfil ya no lleva, y los recorridos cerrados no cambian. De una fase quitada se conserva lo hecho, lo que está en curso y lo que tiene documentos. Una fase añadida antes de la actual empieza el día en que se añade. El orden de las fases no se pregunta: cambia para todas.

## Cuestiones pendientes

- Confirmar el CRM utilizado, los datos disponibles y el mecanismo de integración.

## Referencias

- [Issue #5 — Definir la solución](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/5)
- [Discussion #13 — Alcance funcional](https://github.com/carlospm2004/Data-project1-profes-nomadas/discussions/13)