# Backend

API de la webapp, hecha con Python 3.12 y FastAPI. Lee los datos de la base de datos PostgreSQL.

## Arrancar en local

Requisitos: Python 3.12 o superior y la base de datos encendida (`docker compose up -d --wait db` desde la raíz).

Desde la carpeta `backend/`:

```powershell
python -m venv .venv                                    # solo la primera vez
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m uvicorn app.main:app --port 8000 --env-file ..\.env
```

- `.venv` es el entorno virtual con las librerías del proyecto. Git lo ignora.
- `--env-file ..\.env` le pasa el usuario y la contraseña de la base de datos.
- Si cambia `requirements.txt`, vuelve a ejecutar la segunda línea.
- Si cambias el código, apaga el servidor con Ctrl + C y vuelve a encenderlo.

Si el contenedor `api` de Docker está encendido, ocupa el puerto 8000: apágalo antes con `docker compose stop api`.

## Endpoints

| Ruta | Qué devuelve |
|---|---|
| `GET /api/health` | `{"status": "ok"}` si la API está encendida |
| `POST /api/clientas` | Alta de una clienta con su contacto. Obligatorios: `nombre`, `apellidos`, `email`, `programa_id`, `pais_origen_id` y `pais_destino_id`. Empieza activa, desde `fecha_alta` (sin ella, hoy). `409` si el email ya lo tiene otra; `422` si un dato no es válido o la responsable no es del equipo |
| `GET /api/clientas/{cliente_id}` | Su ficha: contacto, datos del proceso, estado y desde cuándo, responsable y perfil activo. De baja, los datos personales valen `null` |
| `PATCH /api/clientas/{cliente_id}` | Cambiar solo lo que se envía; con `null` se vacía un dato opcional. `409` si el email ya lo tiene otra, si está de baja o si cambia el programa, el origen o el destino con un perfil asignado |
| `PATCH /api/clientas/{cliente_id}/estado` | Cambiar su estado o corregir la fecha del último cambio. Recibe `{"estado": "pausada", "fecha": "2026-12-20"}` (la fecha es opcional: sin ella, hoy) y devuelve su ficha. `409` si el cambio no está permitido o ya está en ese estado; `422` si la fecha no es válida |
| `POST /api/clientas/{cliente_id}/estado/deshacer` | Quitar su último cambio de estado, si fue un error. Recibe el estado que se quita, `{"estado": "colocada"}`, y devuelve su ficha. `409` si no está en ese estado, si no hay ningún cambio que deshacer, si está de baja o si se le asignó un perfil después de colocarla |
| `POST /api/clientas/{cliente_id}/baja` | Darla de baja y borrar sus datos personales y sus ficheros. **No se puede deshacer.** Admite `{"fecha": "2026-12-20"}`; sin ella, hoy. `409` si ya está de baja; `422` si la fecha no es válida; `500` si no se puede borrar algún fichero: la baja no se hace y se puede repetir |
| `GET /api/equipo` | Las personas del equipo que pueden ser responsables: `id` y `nombre` |
| `GET /api/clientas/{cliente_id}/perfiles` | Perfiles compatibles activos con su número de pasos. Solo incluye perfiles con pasos. `anteriores` lleva los recorridos que ya cerró con ese perfil, del último al primero: `asignacion_id`, `fecha_fin`, `pasos_hechos`, `pasos_omitidos` y `documentos` |
| `POST /api/clientas/{cliente_id}/asignaciones` | Recibe `{"perfil_id": 3}` y devuelve `asignacion_id` y `tareas_generadas` (201). El primer paso queda en curso. Para que siga donde lo dejó en un recorrido cerrado con ese perfil, se añade `seguir_asignacion_id` (uno de los de `anteriores`): se reabre con sus pasos y documentos, sin generar tareas; `409` si no es suyo o no está cerrado. Requiere un perfil activo con pasos del mismo programa, origen y destino. Si ya hay una asignación activa, o la clienta está colocada o de baja, devuelve 409. |
| `GET /api/clientas/{cliente_id}/perfil` | El perfil que tiene asignado y lo que ha hecho con él: `asignacion_id`, `perfil`, `pasos_hechos`, `pasos_omitidos`, `documentos` y `documentos_pendientes` de revisar. `404` si no tiene ninguno |
| `POST /api/clientas/{cliente_id}/perfil/quitar` | Quitarle el perfil, si se asignó por error. Recibe `asignacion_id`, `pasos_hechos`, `pasos_omitidos` y `documentos` tal como los da el `GET` y devuelve su ficha. Sin pasos hechos ni omitidos ni documentos, el recorrido se borra; con algo de eso, se cierra y se conserva, y los documentos sin revisar no se pueden revisar mientras esté cerrado. `409` si no tiene perfil, si está de baja o si su recorrido ha cambiado desde que se consultó |
| `GET /api/clientas/{cliente_id}/recorrido` | Programa, origen y destino de la clienta, y sus tareas por fase: las de la asignación activa o la última cerrada. Cada tarea lleva su estado, sus fechas, el tipo de paso, de quién depende, si es bloqueante, su `material`, sus `preguntas` activas y `bloqueada_por`: el paso que hay que completar antes, o nulo. `documento` es el estado del último que entregó (`pendiente`, `aceptado` o `rechazado`), o nulo. Cada fase lleva su `orden` (las paralelas lo comparten). Sin asignaciones devuelve perfil nulo y fases vacías. |
| `GET /api/clientas/{cliente_id}/progreso` | Lo mismo que `avance` en el listado, más la fase actual y los avisos. `404` si la clienta no existe |
| `PATCH /api/tareas/{id}` | Completar, omitir o deshacer una tarea, o corregir la fecha de una ya hecha. Recibe `{"estado": "hecha", "fecha": "2026-12-20"}` (`hecha`, `omitida` o `pendiente` para deshacer; la fecha es opcional al completar y al omitir el paso en curso: sin ella, hoy) y devuelve la tarea como queda, con sus fechas y `posteriores_afectadas`. `404` si no existe; `409` si el cambio no está permitido, la frena un paso bloqueante o el recorrido está cerrado; `422` si el estado o la fecha no son válidos |
| `GET /api/clientas` | Clientas con su nombre, apellidos, estado, programa, destino, responsable, perfil activo y `avance`: pasos hechos y en total, pasos en curso con su retraso, y ritmo. Sin contacto, responsable o perfil activo, los campos correspondientes valen `null`. |
| `POST /api/tareas/{id}/documentos` | Entrega un documento (formulario multipart con `fichero`) a una tarea `subir`, pendiente o en curso, sin bloqueantes sin terminar ni otro documento pendiente o aceptado y con asignación abierta. Devuelve metadatos (201), sin cambiar estados ni fechas. |
| `PATCH /api/documentos/{id}` | Revisa un pendiente o rectifica un aceptado a rechazado. Recibe `estado` (`aceptado` o `rechazado`) y `comentario_revision` (obligatorio al rechazar). Revisión y avance/retroceso son atómicos. Devuelve metadatos y `tarea` con fechas y `posteriores_afectadas`, o `null` si solo se rechaza un pendiente (200). |
| `GET /api/documentos?estado=pendiente` | Cola de revisión con contexto de clienta, tarea, fase y programa; solo asignaciones abiertas y tareas `subir` pendientes o en curso, incluidas las entregas anticipadas. Ordenada de más antigua a más reciente. Sin `estado`, devuelve todos los intentos; también admite `aceptado` y `rechazado`. |
| `GET /api/tareas/{id}/documentos` | Historial completo de entregas de la tarea, de la primera a la última, con comentarios y datos del revisor. `[]` si no hay entregas; `404` si la tarea no existe. Permite consultar asignaciones cerradas. |
| `GET /api/documentos/{id}/fichero` | PDF e imágenes `inline`; Word `attachment`, con el nombre original. `404` si no existe el documento o su fichero no está disponible. |
| `HEAD /api/documentos/{id}/fichero` | Comprueba existencia y apertura efectiva, sin leer ni enviar el contenido. Devuelve las cabeceras de `GET`, incluido `Content-Disposition`, o `404`. Compatible con `VerFichero`. |
| `GET /api/paises` | Los países de la tabla `pais` |
| `GET /api/paises/resumen` | Cada país con sus clientas de destino (por estado), las que vienen de él y sus recorridos con las fases en orden |
| `GET /api/contenidos?tipo=` | Los contenidos (vídeos, documentos y enlaces), con en cuántos pasos se usa cada uno |
| `GET /api/contenidos/{id}` | Un contenido |
| `POST /api/contenidos` | Alta de un contenido (formulario: un enlace lleva `url_externa`; un vídeo o un documento, su `fichero`) |
| `PATCH /api/contenidos/{id}` | Cambiar el título, la URL o el fichero |
| `DELETE /api/contenidos/{id}` | Borrarlo con su fichero; `409` si lo usa algún paso |
| `GET /api/contenidos/{id}/pasos` | Dónde se usa, agrupado por fase |
| `GET /api/contenidos/{id}/fichero` | El fichero, para verlo en el navegador (un Word se descarga). Con `HEAD`, solo si está disponible |
| `GET /api/fases` | Las fases, con cuántos pasos tienen y en cuántos perfiles se usan |
| `GET /api/fases/{id}` | Una fase con sus pasos en orden y los perfiles que la usan |
| `POST /api/fases` · `PATCH /api/fases/{id}` | Alta y edición de una fase (nombre, descripción y país; sin país es común) |
| `DELETE /api/fases/{id}` | Borrarla con sus pasos; `409` si la usa algún perfil o sus pasos los tienen clientas |
| `POST /api/fases/{id}/pasos` | Paso nuevo, al final de la fase. Llega a las clientas de `clientas` |
| `PATCH /api/pasos/{id}` | Editar un paso. Lo ven las clientas de `clientas`; las demás siguen con el de antes |
| `DELETE /api/pasos/{id}` | Quitar un paso a las clientas de `clientas` que lo tienen pendiente y sin documentos entregados. Devuelve `retirado` y quiénes lo conservan |
| `GET /api/pasos/{id}/clientas` | Quién tiene el paso pendiente o en curso en un recorrido abierto: a quién preguntar al editarlo o quitarlo |
| `GET /api/fases/{id}/clientas` | Quién tiene la fase en un recorrido abierto, aunque su perfil ya no la lleve: a quién preguntar al añadir un paso |
| `PUT /api/fases/{id}/orden` | Reordenar los pasos de la plantilla (todos sus ids en el orden nuevo) |
| `GET /api/hitos` | Los hitos, para elegirlos en los pasos |
| `GET /api/perfiles` | Los perfiles, con sus fases y clientas activas; primero los activos |
| `GET /api/perfiles/{id}` | Un perfil con sus fases en orden |
| `POST /api/perfiles` | Alta de un perfil con sus fases |
| `PATCH /api/perfiles/{id}` | Cambiar sus datos, sus fases o desactivarlo (`{"activo": false}`), todo a la vez. Las fases añadidas o quitadas llegan a las clientas de `clientas_por_fase` |
| `GET /api/perfiles/{id}/fases/{fase_id}/clientas` | A quién preguntar al quitar la fase, si el perfil la lleva, o al añadirla, si no. Con `pasos_que_cambian` (los que se le quitan o recibe) y `pasos_que_conserva` |
| `DELETE /api/perfiles/{id}` | Borrarlo; `409` si lo ha tenido alguna clienta (entonces se desactiva) |
| `GET /api/programas` | Los programas, para elegirlos en los perfiles |
| `GET /api/preguntas` | Todas las preguntas frecuentes, también las ocultas: primero las generales y después las de cada paso, en orden |
| `GET /api/preguntas/pasos` | Los pasos de la plantilla con su fase, para elegir dónde aparece una pregunta |
| `POST /api/preguntas` | Pregunta nueva: `pregunta`, `respuesta`, `paso_id` (sin él, general), `activa` (sin ella, visible) y `orden` (sin él, la última). `422` si un texto está vacío o el paso no está en la plantilla |
| `PATCH /api/preguntas/{id}` | Cambiar solo lo que se envía: los textos, ocultarla o mostrarla (`activa`), moverla (`orden`) o pasarla a otro paso (`paso_id`; con `null`, general) |
| `DELETE /api/preguntas/{id}` | Borrarla. No se puede deshacer |
| `GET /api/clientas/{cliente_id}/preguntas` | Las que ve una clienta (#52): las visibles generales y, después, las de los pasos de su recorrido, cada una con el nombre de su `paso` (nulo si es general). `404` si la clienta no existe |
| `GET /api/metricas` | Las métricas del panel (`docs/metricas.md`): `hoy` (a quién atender), `proceso` (cómo va) y `resultados` (cómo terminan). Admite los filtros `programa_id`, `pais_destino_id` y `responsable_id`. Cada número lleva cuántas clientas, tareas o documentos incluye; con menos de 5, las medianas, medias y porcentajes valen `null`. `422` si un filtro no es un número |
| `GET /api/contacto` | El `whatsapp` del equipo para el portal: solo cifras, con el prefijo del país. Sale de `WHATSAPP_NUMERO`; nulo si está vacío o mal escrito |

La documentación completa se genera sola en http://localhost:8000/docs.

## Fases, pasos y perfiles

- Una **fase** se puede usar en varios perfiles: cambiarla la cambia en todos.
- En un **perfil**, dos fases con el mismo número de orden van a la vez. Solo admite fases comunes o de su país de destino.
- Lo que ya usan las clientas no se borra (`409`): una fase que lleva algún perfil o con pasos en recorridos, o un perfil que ha tenido alguna clienta. Un perfil se desactiva para que no se asigne más.

## Cambiar un paso que ya tienen clientas

El admin elige qué clientas reciben el cambio en `clientas` (una lista de ids). Si alguna lo tiene pendiente o en curso en un recorrido abierto, es obligatoria, aunque esté vacía (`422` si falta). Discusión #71.

| Acción | Las elegidas | Las demás |
|---|---|---|
| Editar | Ven el cambio | Su tarea pasa a una copia del paso de antes |
| Añadir | Se les crea la tarea; si ya habían terminado lo anterior, empieza hoy | No se les crea |
| Quitar | Se les quita si la tenían pendiente; si está en curso o ya entregaron un documento, la conservan | Lo conservan |

- Las tareas hechas u omitidas y las de recorridos cerrados no cambian nunca: pasan a la copia.
- Las copias (`paso.version_de` apunta al original) y los pasos quitados que aún tiene alguien (`paso.retirado_en`) no están en la plantilla: las asignaciones nuevas cogen siempre la última versión.
- Un paso quitado que ya no tiene nadie se borra, y los de detrás suben un puesto. Si alguien lo conserva, se retira sin renumerar, para que nadie tenga dos pasos con el mismo número. Al reordenar, las copias siguen a su original.
- Las preguntas frecuentes no se copian: todas las versiones usan las del paso original. Así, ocultar o corregir una les llega a todas (#46).

## Añadir o quitar una fase de un perfil que ya tienen clientas

Cada recorrido tiene su propia lista de fases (`asignacion_fase`). Al asignar el perfil se copian las suyas; después solo cambian las de las clientas que elige el admin (#81). El recorrido, el avance, los pasos bloqueantes y las métricas usan esa lista, no la del perfil.

Se eligen al guardar las fases, por separado para cada una que se añade o se quita. Si afecta a alguna clienta, es obligatorio, aunque la lista esté vacía (`422` si falta):

```json
{"fases": [{"fase_id": 3, "orden": 1}], "clientas_por_fase": [{"fase_id": 4, "clientas": [7, 12]}]}
```

| Acción | Las elegidas | Las demás |
|---|---|---|
| Añadir | Reciben la fase. Si va antes de lo que están haciendo, empieza hoy y su paso actual vuelve a pendiente | Siguen sin ella |
| Quitar | Se les quitan los pasos pendientes. Conservan los hechos, los omitidos, los que están en curso y los que tienen algún documento; si no queda ninguno, se va la fase entera | La conservan completa |
| Cambiar el orden | No se elige: les llega a todas | |

- Al quitar una fase no se pregunta por quien ya la terminó o solo tiene pasos que se conservan: no le cambia nada.
- Una fase que alguien conserva va detrás de la que tenía delante, aunque se renumere el perfil. Si iba en paralelo con otra, sigue con ella.
- Las copias y los pasos retirados de esa fase que ya no tiene nadie se borran, como al quitar un paso: si no, su contenido no se podría borrar.
- Si se vuelve a añadir, quien la conservaba a medias puede recibir los pasos que le faltan.
- Los recorridos cerrados no cambian. Si uno se reabre, sigue con las fases que tenía al cerrarse.

## Preguntas frecuentes

- Son generales (`paso_id` nulo) o de un paso. `orden` es la posición dentro de su grupo: 1, 2, 3… sin huecos. Al poner una en la 2, las demás se recolocan; si se pide una posición mayor que el número de preguntas, queda la última.
- Una pregunta oculta (`activa` = false) solo sale en `GET /api/preguntas`, que es para el admin.
- Las de un paso retirado que alguna clienta conserva salen con `paso_retirado`, para poder editarlas u ocultarlas. No se pueden añadir más.

## Estados de una clienta

`cliente.estado` dice cómo está hoy y `cambio_estado` guarda cada cambio con su fecha real. Se escriben a la vez.

| Desde | Puede pasar a | Qué pasa con su recorrido |
|---|---|---|
| `activa` | `pausada` o `colocada` | En pausa sigue abierto; al colocarla se cierra ese día |
| `pausada` | `activa` o `colocada` | Lo mismo |
| `colocada` | `activa` | Se reabre donde estaba, si su perfil coincide con el programa y los países de la clienta |
| Cualquiera menos `baja` | `baja`, con su propia ruta | Se cierra, si no lo estaba |

- **Fechas:** ninguna puede ser futura ni anterior al cambio de estado anterior. La de colocarla, tampoco anterior al inicio de su recorrido.
- **Corregir la fecha:** enviar el estado que ya tiene, con `fecha`, cambia la de su último cambio. En una colocada se mueve también el cierre del recorrido. La del primer estado es la fecha de alta y se corrige en la ficha.
- **Deshacer:** quita el último cambio del historial, como si no se hubiera apuntado, y su recorrido se reabre o se cierra como estaba antes. Los pasos marcados mientras tanto se quedan. Es para errores: si una colocada vuelve de verdad, se pasa a `activa` y la colocación se conserva. Una baja no se deshace.
- **Baja:** se borran `cliente_contacto`, su `usuario`, sus `documento`s con sus ficheros, `crm_id`, `objetivo` y `titulacion`. Se quedan su recorrido y sus cambios de estado, sin nombre, para las métricas. Es definitiva: ni la ficha ni la fecha se pueden cambiar. Si vuelve, es un alta nueva, y puede usar el mismo email.
- **Si la baja falla a medias:** los ficheros se borran lo último, justo antes de confirmar. Si alguno falla, la base de datos se queda como estaba y se puede repetir.
- **En pausa** se pueden seguir marcando tareas.
- **Colocada no depende del paso «Empieza a trabajar»:** son dos cosas que se marcan por separado. Con el recorrido cerrado ya no se pueden marcar pasos.

## Tareas

Una tarea es un paso del recorrido de una clienta. Solo se completa: la aplicación la pone `en_curso` sola cuando le toca, así que siempre se guardan el inicio y el fin.

- **Cuándo le toca:** cuando no queda ninguna tarea sin terminar antes que ella. Con fases en paralelo hay una en curso en cada fase, y la fase siguiente espera a que acaben todas.
- **Fecha de inicio:** el día en que se terminó lo anterior; en el primer paso, el inicio del recorrido. Si se omite lo anterior cuando estaba en curso, el día en que se omite; si no había empezado, no cuenta.

| Acción | Desde | Se envía | Qué pasa |
|---|---|---|---|
| Completar | `pendiente` o `en_curso` | `hecha` | Guarda la fecha de fin y cuándo se registró; empieza lo siguiente |
| Corregir la fecha | `hecha` | `hecha` con `fecha` | Cambia la fecha de fin, y lo que empezó ese día pasa a empezar en la nueva. Lo que se adelantó no se mueve |
| Omitir | `pendiente` o `en_curso` | `omitida` | Si estaba en curso, conserva la fecha de inicio y guarda como fin el día en que se omite; empieza lo siguiente |
| Deshacer | `hecha` u `omitida` | `pendiente` | Si le toca, vuelve a `en_curso`; si no, a `pendiente`. Lo que estaba en curso detrás vuelve a `pendiente`; lo hecho no se toca |

- **Fechas:** ninguna puede ser futura ni anterior al inicio de la tarea. La de omitir es el día en que empieza lo siguiente y solo se admite en el paso en curso. Al corregir la de fin, tampoco puede ser posterior al fin de un paso siguiente que empezó cuando acabó este.
- **Deshacer:** la tarea recupera su inicio o, si lo anterior se terminó más tarde, empieza ese día.
- **Adelantarse:** se puede completar una tarea antes de que le toque, si ningún paso bloqueante la frena. Su inicio es el de la tarea en curso de su fase o, si no hay, el más antiguo de las que estén en curso.
- **Pasos bloqueantes:** hasta que se complete u omita, un paso bloqueante no deja completar los pasos posteriores de su fase ni los de las fases siguientes. No frena las fases que van en paralelo. Una tarea frenada sí se puede omitir o deshacer. Si se quita una fase del perfil, siguen frenando a las clientas que los conservan.
- **Deshacer un paso bloqueante:** la respuesta trae en `posteriores_afectadas` los pasos posteriores que siguen hechos; en los demás cambios va vacía.
- **Recorrido cerrado:** si la asignación tiene fecha de fin, sus tareas no se pueden cambiar.
- **Pendiente:** omitir y deshacer serán solo del admin; se comprobará cuando haya login.
- **Documentales:** un paso de tipo `subir` solo se completa al aceptar un documento; el marcado manual devuelve `409`, aunque lleve fecha. Se permite corregir el fin únicamente si ya está hecha y tiene un documento aceptado. El deshacer manual de una tarea con aceptado sigue devolviendo `409`; para rectificar un error se rechaza ese documento mediante la revisión. Una entrega pendiente protege el estado y las fechas de su tarea frente a omisiones, deshacer y modificaciones indirectas incompatibles, también al propagar fechas: el cambio completo se revierte con `409`. La única excepción es su inicio automático al llegarle el turno, con las fechas calculadas por la recolocación existente. Las operaciones compatibles en fases paralelas siguen permitidas. Se conserva el avance de #60 con las reglas de fechas de #68.
- **Inicio de una tarea aceptada:** corregir el fin de una tarea anterior puede modificar indirectamente su inicio. Conserva su estado, fecha de fin, fecha de registro, documentos y revisiones. El nuevo inicio no puede superar su fin ni el día de aceptación: devuelve `422` y revierte toda la corrección. La entrega puede ser anterior al inicio formal, también al corregirlo; se mantienen inicio <= fin y entrega <= aceptación. La comparación con la aceptación se hace por día en PostgreSQL, porque el inicio es una fecha sin hora. No se altera ni se reconstruye el historial.
- **Atomicidad de las correcciones:** la captura de las tareas con documentos pendientes precede a la propagación y a la recolocación; la comprobación final cubre ambas. Se reserva primero la asignación y después, si se revisa, el documento. Una revisión y una corrección simultáneas se ejecutan en ese orden de bloqueo y vuelven a comprobar los datos: una corrección incompatible con un pendiente devuelve `409`; si la revisión ya terminó, se aplican las reglas de su estado resultante.
- **Omisiones antiguas:** las nuevas omisiones de tareas en curso guardan su fecha de fin. Una omisión histórica con fecha nula continúa sin fecha: no se inventa ni se migra una fecha que no se conoce.
- **Tipo del paso:** si ya tiene tareas asignadas, cambiar su tipo desde o hacia `subir` devuelve `409`. Los demás campos siguen siendo editables, y los pasos sin tareas pueden cambiar de tipo.

## Progreso: retrasos y ritmo

Son dos comparaciones distintas, y pueden no coincidir. Se calculan en cada petición; no se guardan.

| | Desde cuándo cuenta | Con qué se compara |
|---|---|---|
| **Retraso** de un paso | Su fecha de inicio | `dias_esperados`, que pone el admin |
| **Ritmo** de la clienta | El último hito alcanzado | `duracion_normal` hasta el hito siguiente: `bien` (hasta p75), `lento` (más de p75) o `empujon` (más de p90) |

- **Sin datos no se inventa nada:** sin `dias_esperados`, `dias_retraso` es `null`. Si el tramo no tiene datos de al menos 5 profes, el ritmo es `sin-datos`; no se salta a otro hito.
- **Último hito:** el más avanzado de los hechos. Si queda uno anterior sin marcar, no se tiene en cuenta.
- **Fuera de Irlanda** el ritmo es `sin-datos`: el histórico es solo de allí y `duracion_normal` no distingue países.
- **En pausa** no hay retraso, ritmo ni avisos.
- **Solo cuentan los días activa:** se restan los que ha estado en pausa o colocada, aquí y en los `dias_en_curso` del recorrido. Con 45 días en un paso y 40 en pausa, lleva 5. El histórico no dice si las otras profes pararon, así que tras una pausa el ritmo sale algo más favorable.
- **Omitidos:** no cuentan en el avance (ni hechos ni en el total) ni como hitos.
- **Pasos en curso:** hay más de uno con fases en paralelo; el primero es el próximo paso.
- **Avisos:** `documento_rechazado` (si el último documento del paso está rechazado), `paso_con_retraso` y `paso_disponible` (el paso depende de la profe y va a tiempo).
- **Esperando revisión:** si el último documento está `pendiente`, se ocultan `paso_disponible` y `paso_con_retraso` de esa tarea. El cliente ya entregó y espera al equipo. Las otras tareas conservan sus avisos. Al rechazar, reaparecen el aviso de rechazo y, si corresponde, el de retraso; una nueva entrega vuelve a ocultarlos.
- **Métricas durante la revisión:** no cambian los estados, las fechas, `pasos_hechos`, `pasos_total`, `pasos_en_curso`, `dias`, `dias_esperados`, `dias_retraso` ni el cálculo de ritmo. Los días describen la duración total del paso, incluida la espera del equipo; no miden el retraso atribuible al cliente. `depende_de` sigue siendo la configuración del paso, no quién debe actuar en cada momento. El listado de clientas y `/progreso` comparten estas métricas. Se mantienen las reglas de pausa y asignación cerrada.

## Métricas

`GET /api/metricas` está en `app/metricas.py` y sigue las fórmulas de [`docs/metricas.md`](../docs/metricas.md).

- **Reutiliza el progreso:** el ritmo, el retraso, el avance y las pausas salen de `progreso.py` y `pausas.py`, así que dicen lo mismo que la ficha y la lista de clientas.
- **Pasos con retraso:** devuelve qué clientas son, no solo cuántas, para que el panel enseñe la misma lista. No cuenta los que tienen el último documento por revisar (como los avisos), y su espera pasa a ser del equipo.
- **Versiones de un paso:** se agrupan con su original (`paso_original_id` en `leer_tareas()`), y el tiempo se compara con los días esperados del original.
- **Tiempo por paso:** usa todas las tareas hechas de las clientas filtradas, también las de recorridos cerrados.
- **Mínimo de 5:** el mismo que el ritmo (`MINIMO_PROFES`).

## Documentos

Entrega, revisión, listado, historial y descarga de documentos (#37). Los contratos
de lectura toman como referencia las issues #44 y #51 y los mockups de Documentos,
Revisar documento y Mis papeles (`docs/mockup/capturas/05-documentos.png`,
`06-revisar-documento.png` y `20-papeles.png`).

```powershell
curl.exe -X POST http://localhost:8000/api/tareas/123/documentos -F "fichero=@titulo.pdf"
```

Sustituye `123` por el identificador de una tarea `subir` pendiente o en curso y
`titulo.pdf` por un fichero de prueba. El cuerpo es `multipart/form-data`.

- **Quién entrega:** la clienta se obtiene de la asignación de la tarea; no se
  recibe un `cliente_id` del formulario.
- **Cuándo se admite:** solo si el paso es de tipo `subir`, la tarea está
  `pendiente` o `en_curso`, la asignación no está cerrada y no hay otro documento
  pendiente o aceptado para esa tarea. Se admite adelantarse si ningún paso
  bloqueante sin terminar la frena, usando las mismas reglas de tareas: su propia
  fase y fases anteriores, sin frenar fases paralelas.
- **Resultado:** crea una fila nueva en `documento` con estado `pendiente`,
  nombre original, tipo MIME, tamaño y fecha de subida. La respuesta incluye
  `id`, `cliente_id`, `tarea_cliente_id`, `nombre_original`, `tipo_mime`,
  `tamano_bytes`, `subido_en`, `estado`, `comentario_revision`, `revisado_por`
  y `revisado_en`. Los tres campos de revisión son inicialmente `null`.
  La clave interna de almacenamiento no se expone.
- **Seguimiento:** entregar no cambia el estado ni las fechas de la tarea,
  ni pone en curso el paso siguiente. Solo aceptar un documento la completa.
- **Inicio posterior a la entrega:** una tarea pendiente con una entrega puede
  entrar automáticamente en curso cuando termine lo anterior. No se crea otra
  tarea en curso en su fase al subir. Por ejemplo, entregar el día 3, entrar en
  curso el día 5 y aceptar el día 6 es válido: la entrega no fija su inicio formal.
- **Historial:** una entrega nueva no modifica ni elimina documentos anteriores.
  Si el anterior está rechazado, se admite otro intento siempre que se cumplan
  las mismas condiciones.
- **Aceptados:** no admiten sustitución ni reapertura manual de su tarea. Si la
  clienta necesita actualizar el documento, debe contactar con el equipo por
  WhatsApp. No se añade todavía un mecanismo de solicitud de actualización.
- **Entregas simultáneas:** la transacción bloquea la asignación, igual que
  la API de tareas, antes de consultar el estado y los documentos pendientes.
  Dos entregas a una misma tarea se ejecutan en orden: una crea el documento
  y la otra recibe `409`. No se modifica el modelo de datos.
- **Ficheros y transacción:** cada entrega usa una clave nueva `documentos/…`.
  Si el fallo está confirmado (por ejemplo, un error SQL o una restricción que
  falla al confirmar), se revierte la operación y se elimina el fichero nuevo.
  Si se pierde la conexión y no se puede determinar si PostgreSQL confirmó la
  transacción, se conserva el fichero y se propaga el error, sin devolver `201`.
  Se registra una incidencia con el id de tarea y la clave técnica del fichero,
  sin nombre original, comentarios, credenciales ni detalles de la excepción.
  La misma precaución se aplica si el contexto termina con la conexión cerrada.
  Se prioriza conservar un posible fichero huérfano antes que borrar uno que
  pudiera estar referenciado por un documento confirmado. No se hace una
  verificación automática con otra conexión ni se implementa reconciliación:
  estos casos requieren revisión manual de PostgreSQL y del almacén antes de
  eliminar nada. Tras un error así, se debe consultar el historial antes de
  repetir la entrega. Tampoco se garantiza recuperación ante la terminación
  abrupta del proceso; PostgreSQL y el almacén no son una transacción distribuida.

| Código | Motivo |
|---|---|
| `201` | Documento entregado y pendiente de revisión |
| `404` | La tarea no existe |
| `409` | Asignación cerrada, paso de otro tipo, tarea hecha u omitida, bloqueante sin terminar o documento ya pendiente o aceptado |
| `413` | El fichero supera `MAXIMO_SUBIDA_MB` (32 MB por defecto) |
| `415` | Tipo MIME no permitido para documentos |
| `422` | Petición incorrecta, falta el fichero, nombre vacío o con NUL, o fichero vacío |

Los formatos y el límite de tamaño son compartidos con contenidos. La validación
de formato usa el tipo MIME declarado, como en la API de contenidos; no verifica
la firma binaria de documentos o imágenes. El acceso sigue pendiente de login,
igual que el resto de rutas actuales.

La revisión usa `PATCH /api/documentos/{id}` con un cuerpo JSON:

```json
{"estado": "rechazado", "comentario_revision": "Falta la firma en la última página."}
```

Para aceptar basta `{"estado": "aceptado"}`. El comentario se recorta y, al
rechazar, no puede faltar ni contener solo espacios. Los caracteres NUL se
rechazan con `422` tanto en nombres de fichero como en comentarios de revisión,
antes de guardar ficheros o modificar la base de datos. No se admiten campos extra:
el revisor, la fecha de revisión y las fechas de tarea no se eligen en la petición.

- **Revisor provisional:** `usuarios.obtener_admin_provisional` devuelve el
  `usuario.id = 1` (Laura), igual que el admin provisional del frontend. Se
  comprueba que existe, tiene rol `admin` y está activo. La dependencia se
  sustituirá al integrar Identity Platform; todavía no autentica peticiones.
- **Condiciones:** el documento debe estar pendiente, ligado a una tarea de tipo
  `subir` pendiente o en curso y a una asignación abierta. Un documento sin tarea no se revisa
  mediante este flujo.
- **Aceptar:** guarda comentario, revisor y momento de revisión; completa la
  tarea con la fecha actual de PostgreSQL y registra el momento de finalización.
  Si estaba en curso conserva el inicio; si estaba pendiente usa
  `inicio_al_adelantarse()`: el inicio de la tarea en curso de su fase, el más
  antiguo de las que estén en curso o el del recorrido. Revalida bloqueantes
  aunque la entrega se hubiera admitido antes. Reutiliza fases paralelas y el
  comienzo automático de las siguientes de #60, sin saltar pasos sin terminar.
- **Respuesta de revisión:** conserva los metadatos habituales del documento y
  añade `tarea`: `id`, `estado`, `fecha_inicio`, `fecha_fin`, `fecha_registro` y
  `posteriores_afectadas`. Se informa al aceptar o rectificar; al rechazar un
  pendiente es `null`. Los avisos de posteriores hechas deben mostrarse al equipo.
- **Rechazar:** guarda la revisión y conserva exactamente el estado y las fechas
  de la tarea, incluso si sigue pendiente o ha aparecido después un bloqueante.
  Admite una nueva entrega si se cumplen sus condiciones, conservando el rechazo.
- **Rectificar una aceptación:** se admite `aceptado` a `rechazado` con motivo
  obligatorio, tarea documental hecha y asignación abierta. El mismo PATCH
  sobrescribe únicamente estado, comentario, revisor y momento de revisión,
  y deshace la finalización con `aplicar_cambio()`. Fin y registro de tarea se
  borran; el inicio se conserva o recalcula como en #68. Puede volver a curso o
  pendiente según el recorrido actual, sin reconstruir el estado anterior exacto.
  El fichero y los metadatos de entrega no cambian. Después puede entregarse un
  documento nuevo, con las condiciones habituales de rechazo.
- **Posteriores tras rectificar:** las hechas y omitidas conservan sus estados,
  fechas y documentos. Las que estaban en curso vuelven a pendiente cuando así
  lo determine la recolocación, incluso si la tarea rectificada no es bloqueante.
  Las fases paralelas que no dependen de ella no cambian. Si era bloqueante,
  `tarea.posteriores_afectadas` devuelve las posteriores hechas que se conservan.
  Si el retroceso alterase una tarea con documento pendiente, devuelve `409` y
  revierte también la rectificación. Una entrega anticipada cuya tarea continúe
  pendiente y no cambie no impide rectificar, aunque pueda quedar bloqueada para
  su aceptación. Otro aceptado en la misma tarea, por datos incoherentes, impide
  el retroceso con `409`.
- **Atomicidad:** documento, tarea y avance se confirman juntos. Un fallo en
  cualquiera de sus actualizaciones o un error SQL confirmado en `COMMIT`
  revierte todos los cambios. Una pérdida de conexión durante la confirmación
  no demuestra que PostgreSQL haya revertido: se debe comprobar el estado
  registrado antes de repetir la revisión. Revisar no modifica ni elimina ficheros.
- **Concurrencia:** primero se bloquea la asignación y después el documento.
  Dos aceptaciones o dos rechazos de un pendiente solo permiten una revisión
  (`200`/`409`). Aceptación y rechazo simultáneos pueden aplicarse ambos si
  primero se acepta y después se rectifica; si primero se rechaza, la aceptación
  devuelve `409`. Dos rectificaciones de un aceptado solo permiten una.
  La entrega y la corrección de fechas usan el mismo bloqueo de asignación y
  vuelven a comprobar los estados confirmados antes de actuar.

| Código de revisión | Motivo |
|---|---|
| `200` | Documento revisado y, si corresponde, tarea completada o rectificada, con sus avisos |
| `404` | El documento no existe |
| `409` | Transición no permitida, documento sin tarea, asignación cerrada, tarea incoherente/bloqueada, otro aceptado o retroceso incompatible con una entrega pendiente |
| `422` | Cuerpo incorrecto, comentario de rechazo vacío, comentario con NUL o campos extra |
| `503` | El administrador provisional no existe, está inactivo o no tiene rol admin |

### Corregir la fecha de una tarea documental aceptada

`PATCH /api/tareas/{id}` con `{"estado":"hecha","fecha":"2026-12-20"}` admite
la corrección si la tarea ya está hecha, tiene un documento aceptado y su
asignación está abierta. No completa una pendiente o en curso, ni acepta un
documento. La fecha es efectiva; `fecha_registro` y todos los datos de revisión,
incluido `revisado_en`, conservan sus valores originales.

La fecha no puede ser futura ni anterior al inicio o a la entrega del aceptado.
Se reutilizan las validaciones y la propagación de #68: los inicios dependientes
se ajustan, los adelantados se conservan y ninguna posterior puede terminar
antes de empezar. Cambiar una tarea protegida con entrega pendiente devuelve
`409`. Las fechas inválidas devuelven `422`; una tarea sin aceptado o asignación
cerrada devuelve `409`. Todos los cambios se confirman juntos.

La respuesta sigue siendo `TareaActualizada`, con sus fechas y avisos. Corregir no
reabre ni modifica el documento. Si una rectificación concurrente ya lo rechazó
y reabrió la tarea, la petición de corrección devuelve `409`, sin recompletarla.
Es una operación administrativa; su autorización real está pendiente del login.

### Listado, historial y descarga

- **Listado del equipo:** `GET /api/documentos` devuelve los metadatos del
  documento y su revisión, más `cliente_nombre`, `cliente_apellidos`,
  `tarea_nombre`, `fase_nombre`, `programa`, `pais_origen`, `pais_destino`,
  `asignacion_id`, `asignacion_cerrada` y `revisor_nombre`. Los identificadores
  permiten abrir el recorrido y pedir el historial de la tarea. No se devuelven
  emails, teléfonos ni claves de almacenamiento. Sin contacto, nombre y apellidos
  son `null`; un documento sin tarea conserva contexto de clienta y los campos
  correspondientes a tarea, fase y asignación son `null`.
- **Filtro:** `estado` admite `pendiente`, `aceptado` y `rechazado`; otro valor
  devuelve `422`. Sin filtro se incluyen todos los intentos, también de
  asignaciones cerradas y documentos sin tarea. Con `estado=pendiente` solo se
  muestran entregas de tareas `subir` pendientes o en curso y asignaciones abiertas.
  Un bloqueante aparecido tras la entrega impide aceptarla, pero no rechazarla.
  El orden siempre es `subido_en`, `id`, ascendente.
  Los filtros de búsqueda del mockup no se añaden en esta issue.
- **Historial:** `GET /api/tareas/{id}/documentos` devuelve un array con todos
  los intentos de esa tarea, incluidos los rechazados, sin modificar ninguno.
  Cada intento incluye sus metadatos, comentario, `revisado_por`, `revisado_en`
  y `revisor_nombre`. Los pendientes llevan los datos de revisión a `null`.
  Solo se conserva la última revisión de cada intento: rectificar sobrescribe
  la aceptación anterior y el historial muestra el rechazo y su motivo. No hay
  un historial de todas las decisiones sobre el mismo documento.
  Se ordenan por fecha de entrega e id, del primero al último. Una tarea
  existente sin entregas devuelve `[]`; una inexistente, `404`. La consulta no
  exige que la tarea esté en curso y funciona en asignaciones cerradas.
- **Portal de la clienta:** la #51 puede obtener el último intento y el motivo
  del rechazo desde el historial, y entregar mediante el POST existente. Las
  tareas que todavía no tienen entregas deben obtenerse del recorrido; este
  incremento no añade un listado de tareas documentales ni amplía ese contrato.
  Desde #49, el recorrido devuelve `tipo`, `depende_de`, `bloqueante`,
  `bloqueada_por`, `material` y `preguntas`, además del estado y las fechas.
  `tipo = subir` permite identificar las tareas documentales; sus entregas
  y revisiones se consultan mediante este historial.
- **Descarga:** `GET /api/documentos/{id}/fichero` obtiene la clave desde
  PostgreSQL y la resuelve exclusivamente mediante `almacenamiento.abrir`.
  No recibe una ruta de fichero del navegador. Se validan también las claves
  almacenadas: una ruta que salga del almacén, incluso por un enlace simbólico,
  se rechaza. Usa `Content-Disposition: inline` para PDF e imágenes, y
  `attachment` para Word (`doc`/`docx`), con `nombre_original` y el MIME
  registrado. El criterio compartido con contenidos usa la extensión de
  almacenamiento, derivada del MIME validado al subir; una extensión engañosa
  en el nombre original no cambia la disposición. La ausencia del documento,
  un fichero perdido o una clave
  no válida devuelve `404` sin exponer la ruta interna. Los ficheros de intentos
  rechazados y de asignaciones cerradas siguen siendo consultables.
  La apertura efectiva se realiza antes de enviar cabeceras; si no se puede
  abrir el fichero, se devuelve `404`. No se delega esa apertura mediante la
  extensión ASGI `pathsend`. `FileResponse` conserva las descargas por rangos
  y garantiza el cierre del descriptor, también ante una desconexión del cliente,
  mediante su contexto de cierre protegido frente a cancelaciones. Si la lectura
  falla después de enviar las cabeceras, el estado HTTP ya no puede cambiarse a
  `404`: la transferencia se interrumpe y el fichero se cierra.
- **Comprobación previa:** `HEAD` aplica las mismas validaciones de id, clave
  y apertura efectiva que `GET`. Abre y cierra sin leer el fichero y devuelve
  las mismas cabeceras, sin cuerpo, para que `VerFichero` decida si mostrarlo o
  descargarlo. Ignora `Range` e `If-Range`: los rangos corresponden a `GET`.
  Comprobar con `HEAD` no reserva el fichero para una petición posterior: si
  desaparece entre ambas, `GET` vuelve a comprobarlo y devuelve `404`.
- **Caché:** las respuestas correctas de listado, historial y descarga llevan
  `Cache-Control: no-store`; la descarga también lleva
  `X-Content-Type-Options: nosniff`.

### Acceso a documentos y datos personales

**Estas rutas todavía no implementan autenticación ni autorización. El admin
provisional solo identifica al revisor; no es un mecanismo de seguridad.** Los
identificadores y la ausencia de rutas internas en JSON tampoco protegen el
acceso. No se deben publicar con documentos o datos personales reales hasta
implementar los controles de acceso.

Al integrar Identity Platform, el backend deberá validar la identidad y comprobar
rol y propiedad antes de consultar o devolver metadatos, comentarios o ficheros:

| Operación | Restricción que debe implementarse con autenticación real |
|---|---|
| Listado global de documentos | Solo rol `admin` |
| Revisión y rectificación | Solo rol `admin`, con revisor obtenido de la identidad verificada |
| Corrección de fecha de tarea aceptada | Solo rol `admin`; no permite completar tareas documentales pendientes o en curso |
| Historial, visualización y comprobación `HEAD` | La clienta propietaria del documento/tarea o un admin autorizado |
| Entrega | Comprobar la propiedad de la tarea y los permisos de la identidad verificada |

La propiedad se debe comprobar en PostgreSQL mediante la relación entre usuario,
clienta, asignación, tarea y documento. Un `cliente_id` enviado por el navegador
no sirve como autorización. Los objetos de Cloud Storage deberán seguir privados;
si se usan URLs firmadas, solo se emitirán después de comprobar estos permisos.

### Límites de revisión y trabajo futuro

La entrega anticipada, la rectificación a rechazado y la corrección de fechas de
tareas ya aceptadas están incluidas sin modificar el modelo. Se conserva el
historial de entregas y ficheros, pero únicamente la última revisión por entrega:
se acepta perder los datos de una aceptación rectificada. Un rechazado no se
revisa de nuevo y un aceptado no pasa directamente a pendiente ni se sustituye.
La actualización voluntaria de un aceptado sigue fuera del alcance: contactar
con el equipo por WhatsApp. La identidad provisional no es una autorización.
Las
[decisiones de alcance de #37](../docs/propuestas/37-entregas-anticipadas-y-revisiones.md)
recogen estas limitaciones y la semántica de las fechas efectivas frente a los
momentos de registro. No se añade auditoría de todas las revisiones.

## Ficheros de contenidos y entregas

- **Dónde se guardan:** en la carpeta de `ALMACENAMIENTO_DIR` (en Docker, el volumen `ficheros`), bajo `contenidos/` o `documentos/`. En la base de datos solo va su clave (`ruta_bucket`), que será la ruta en el bucket de Cloud Storage; cuando llegue, las operaciones de almacenamiento siguen centralizadas en `almacenamiento.py`.
- **Formatos:** vídeos en MP4 (su duración se lee del fichero) y documentos en PDF, Word, PNG o JPG.
- **Tamaño máximo:** 32 MB, que es lo máximo que acepta Cloud Run por petición. Se cambia con `MAXIMO_SUBIDA_MB`, y entonces hay que cambiar también `client_max_body_size` en [`frontend/nginx.conf`](../frontend/nginx.conf). Los vídeos más grandes tendrán que subirse directamente al bucket con una URL firmada.
- **Pendiente:** las rutas no comprueban todavía quién llama; llegará con el login (Identity Platform).

## Estructura

```text
app/
├── main.py             La aplicación y sus endpoints sencillos
├── contenidos.py       API de contenidos (un router aparte)
├── documentos.py       Entrega, revisión, listado, historial y descarga
├── ficheros.py         Validación y subida compartida de ficheros
├── usuarios.py         Dependencia del administrador provisional
├── clientas.py         Listado de clientas y asignación de un perfil
├── asignaciones.py     Quitar el perfil de una clienta
├── fases_asignadas.py  Quién recibe una fase añadida o quitada de un perfil
├── fichas.py           Alta, consulta y edición de una clienta, y lista del equipo
├── estados.py          Cambios de estado de una clienta, su historial y la baja
├── pausas.py           Días en que una clienta ha estado activa
├── tareas.py           Completar, omitir, deshacer y corregir tareas; pone en curso lo siguiente
├── progreso.py         Avance, retrasos, ritmo y avisos de cada clienta
├── contacto.py         WhatsApp del equipo, que se configura en `WHATSAPP_NUMERO`
├── paises.py           Resumen de cada país para la pantalla de Países
├── fases.py            API de fases, pasos e hitos
├── perfiles.py         API de perfiles y programas
├── almacenamiento.py   Guardar, abrir y borrar ficheros
└── db.py               Conexión con la base de datos
tests/                  Tests de la API con pytest
```

`db.py` lee los datos de conexión de variables de entorno (`POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_DB`, `POSTGRES_USER` y `POSTGRES_PASSWORD`). Nunca se escriben en el código.

`WHATSAPP_NUMERO` es el WhatsApp del equipo, con el prefijo del país (`+34 600 000 000`). Va en el `.env` y, al cambiarlo, hay que volver a ejecutar `docker compose up -d`. Sin él, el botón del portal sale desactivado.

## Añadir un endpoint

En `main.py`, un endpoint que lee de la base de datos sigue este patrón:

```python
@app.get("/api/paises")
def listar_paises(conexion: Conexion) -> list[Pais]:
    return conexion.execute(
        "SELECT id, codigo_iso, nombre FROM pais ORDER BY nombre"
    ).fetchall()
```

- `conexion: Conexion` abre una conexión y la cierra al terminar.
- `list[Pais]` es la forma de la respuesta: FastAPI la comprueba y la enseña en `/docs`.
- Necesita al menos un test que reciba una respuesta correcta; si no, el CI falla. Está explicado en [CONTRIBUTING.md](../CONTRIBUTING.md#todos-los-endpoints-necesitan-un-test).

## Tests

Se ejecutan contra la base de datos local, con sus datos de prueba. Lo que crean lleva `[test]` en el título y se borra al acabar; los ficheros van a una carpeta temporal.

```powershell
docker compose up -d --wait db                          # desde la raíz
.\.venv\Scripts\python -m pip install -r requirements.txt -r requirements-dev.txt
.\.venv\Scripts\python -m pytest tests
```

`requirements-dev.txt` tiene lo que solo hace falta para los tests. El CI los ejecuta igual, con la base de datos levantada.

## Comprobaciones del CI

```powershell
pipx run --spec "ruff==0.8.4" ruff check backend
pipx run --spec "ruff==0.8.4" ruff format backend   # corrige el formato
```

Las demás están en [`CONTRIBUTING.md`](../CONTRIBUTING.md).
