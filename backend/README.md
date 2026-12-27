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
| `GET /api/clientas/{cliente_id}/perfiles` | Perfiles compatibles activos con su número de pasos. Solo incluye perfiles con pasos. |
| `POST /api/clientas/{cliente_id}/asignaciones` | Recibe `{"perfil_id": 3}` y devuelve `asignacion_id` y `tareas_generadas` (201). El primer paso queda en curso. Requiere un perfil activo con pasos del mismo programa, origen y destino. Si ya hay una asignación activa, o la clienta está colocada o de baja, devuelve 409. |
| `GET /api/clientas/{cliente_id}/recorrido` | Programa, origen y destino de la clienta, y sus tareas por fase: las de la asignación activa o la última cerrada. Cada tarea lleva su estado, sus fechas, el tipo de paso, de quién depende, si es bloqueante, su `material`, sus `preguntas` activas y `bloqueada_por`: el paso que hay que completar antes, o nulo. Cada fase lleva su `orden` (las paralelas lo comparten; nulo si el perfil ya no la lleva). Sin asignaciones devuelve perfil nulo y fases vacías. |
| `GET /api/clientas/{cliente_id}/progreso` | Lo mismo que `avance` en el listado, más la fase actual y los avisos. `404` si la clienta no existe |
| `PATCH /api/tareas/{id}` | Completar, omitir o deshacer una tarea, o corregir la fecha de una ya hecha. Recibe `{"estado": "hecha", "fecha": "2026-12-20"}` (`hecha`, `omitida` o `pendiente` para deshacer; la fecha es opcional al completar y al omitir el paso en curso: sin ella, hoy) y devuelve la tarea como queda, con sus fechas y `posteriores_afectadas`. `404` si no existe; `409` si el cambio no está permitido, la frena un paso bloqueante o el recorrido está cerrado; `422` si el estado o la fecha no son válidos |
| `GET /api/clientas` | Clientas con su nombre, apellidos, estado, programa, destino, perfil activo y `avance`: pasos hechos y en total, pasos en curso con su retraso, y ritmo. Sin contacto o perfil activo, los campos correspondientes valen `null`. |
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
| `DELETE /api/pasos/{id}` | Quitar un paso a las clientas de `clientas` que lo tienen pendiente. Devuelve `retirado` y quiénes lo conservan |
| `GET /api/pasos/{id}/clientas` | Quién tiene el paso pendiente o en curso en un recorrido abierto: a quién preguntar al editarlo o quitarlo |
| `GET /api/fases/{id}/clientas` | Quién tiene un recorrido abierto con la fase: a quién preguntar al añadir un paso |
| `PUT /api/fases/{id}/orden` | Reordenar los pasos de la plantilla (todos sus ids en el orden nuevo) |
| `GET /api/hitos` | Los hitos, para elegirlos en los pasos |
| `GET /api/perfiles` | Los perfiles, con sus fases y clientas activas; primero los activos |
| `GET /api/perfiles/{id}` | Un perfil con sus fases en orden |
| `POST /api/perfiles` | Alta de un perfil con sus fases |
| `PATCH /api/perfiles/{id}` | Cambiar sus datos, sus fases o desactivarlo (`{"activo": false}`), todo a la vez |
| `DELETE /api/perfiles/{id}` | Borrarlo; `409` si lo ha tenido alguna clienta (entonces se desactiva) |
| `GET /api/programas` | Los programas, para elegirlos en los perfiles |

La documentación completa se genera sola en http://localhost:8000/docs.

## Fases, pasos y perfiles

- Una **fase** se puede usar en varios perfiles: cambiarla la cambia en todos.
- En un **perfil**, dos fases con el mismo número de orden van a la vez. Solo admite fases comunes o de su país de destino.
- Lo que ya usan las clientas no se borra (`409`): una fase que lleva algún perfil o con pasos en recorridos, o un perfil que ha tenido alguna clienta. Un perfil se desactiva para que no se asigne más.
- Si se quita de un perfil la fase en la que está una clienta, pasa a tener en curso el paso que le toque.

## Cambiar un paso que ya tienen clientas

El admin elige qué clientas reciben el cambio en `clientas` (una lista de ids). Si alguna lo tiene pendiente o en curso en un recorrido abierto, es obligatoria, aunque esté vacía (`422` si falta). Discusión #71.

| Acción | Las elegidas | Las demás |
|---|---|---|
| Editar | Ven el cambio | Su tarea pasa a una copia del paso de antes |
| Añadir | Se les crea la tarea; si ya habían terminado lo anterior, empieza hoy | No se les crea |
| Quitar | Se les quita si la tenían pendiente; en curso la conservan | Lo conservan |

- Las tareas hechas u omitidas y las de recorridos cerrados no cambian nunca: pasan a la copia.
- Las copias (`paso.version_de` apunta al original) y los pasos quitados que aún tiene alguien (`paso.retirado_en`) no están en la plantilla: las asignaciones nuevas cogen siempre la última versión.
- Un paso quitado que ya no tiene nadie se borra, y los de detrás suben un puesto. Si alguien lo conserva, se retira sin renumerar, para que nadie tenga dos pasos con el mismo número. Al reordenar, las copias siguen a su original.

## Estados de una clienta

`cliente.estado` dice cómo está hoy y `cambio_estado` guarda cada cambio con su fecha real. Se escriben a la vez.

| Desde | Puede pasar a | Qué pasa con su recorrido |
|---|---|---|
| `activa` | `pausada` o `colocada` | En pausa sigue abierto; al colocarla se cierra ese día |
| `pausada` | `activa` o `colocada` | Lo mismo |
| `colocada` | `activa` | Se reabre donde estaba |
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
- **Pasos bloqueantes:** hasta que se complete u omita, un paso bloqueante no deja completar los pasos posteriores de su fase ni los de las fases siguientes. No frena las fases que van en paralelo. Una tarea frenada sí se puede omitir o deshacer. Si se quita una fase del perfil, sus pasos dejan de frenar.
- **Deshacer un paso bloqueante:** la respuesta trae en `posteriores_afectadas` los pasos posteriores que siguen hechos; en los demás cambios va vacía.
- **Recorrido cerrado:** si la asignación tiene fecha de fin, sus tareas no se pueden cambiar.
- **Pendiente:** omitir y deshacer serán solo del admin; se comprobará cuando haya login.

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

## Ficheros de los contenidos

- **Dónde se guardan:** en la carpeta de `ALMACENAMIENTO_DIR` (en Docker, el volumen `ficheros`). En la base de datos solo va su clave (`contenido.ruta_bucket`), que será la ruta en el bucket de Cloud Storage; cuando llegue, solo cambia `almacenamiento.py`.
- **Formatos:** vídeos en MP4 (su duración se lee del fichero) y documentos en PDF, Word, PNG o JPG.
- **Tamaño máximo:** 32 MB, que es lo máximo que acepta Cloud Run por petición. Se cambia con `MAXIMO_SUBIDA_MB`, y entonces hay que cambiar también `client_max_body_size` en [`frontend/nginx.conf`](../frontend/nginx.conf). Los vídeos más grandes tendrán que subirse directamente al bucket con una URL firmada.
- **Pendiente:** las rutas no comprueban todavía quién llama; llegará con el login (Identity Platform).

## Estructura

```text
app/
├── main.py             La aplicación y sus endpoints sencillos
├── contenidos.py       API de contenidos (un router aparte)
├── clientas.py         Listado de clientas y perfil activo
├── fichas.py           Alta, consulta y edición de una clienta, y lista del equipo
├── estados.py          Cambios de estado de una clienta, su historial y la baja
├── pausas.py           Días en que una clienta ha estado activa
├── tareas.py           Completar, omitir, deshacer y corregir tareas; pone en curso lo siguiente
├── progreso.py         Avance, retrasos, ritmo y avisos de cada clienta
├── paises.py           Resumen de cada país para la pantalla de Países
├── fases.py            API de fases, pasos e hitos
├── perfiles.py         API de perfiles y programas
├── almacenamiento.py   Guardar, abrir y borrar ficheros
└── db.py               Conexión con la base de datos
tests/                  Tests de la API con pytest
```

`db.py` lee los datos de conexión de variables de entorno (`POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_DB`, `POSTGRES_USER` y `POSTGRES_PASSWORD`). Nunca se escriben en el código.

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
