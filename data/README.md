# Base de datos

Base de datos PostgreSQL 18 de la webapp de Profes Nómadas. En local se levanta con Docker Compose; en producción irá a Cloud SQL con la misma versión.

Todos los datos del repositorio son **inventados**. El CSV real de la empresa solo se usa en local y nunca se sube (ver [Cargar el histórico real](#cargar-el-histórico-real)).

## Arrancar

Requisitos: Docker Desktop abierto.

Desde la raíz del repositorio:

```powershell
Copy-Item .env.example .env   # solo la primera vez; .env no se sube nunca
docker compose up -d --wait
```

La primera vez, Postgres crea la base de datos y ejecuta en orden los scripts de [`db/init/`](db/init): tablas, índices y datos de prueba. Las siguientes veces arranca con los datos que ya tenía.

## Conectarse

Con los valores de `.env.example`:

| Parámetro | Valor |
|---|---|
| Host | `localhost` |
| Puerto | `5432` (o el `POSTGRES_PORT` de tu `.env`) |
| Base de datos | `profes_nomadas` |
| Usuario | `profes_nomadas` |
| Contraseña | la de tu `.env` |

Desde la terminal, sin instalar nada:

```powershell
docker compose exec db psql -U profes_nomadas -d profes_nomadas
```

## Parar y reiniciar

```powershell
docker compose stop          # para el contenedor y conserva los datos
docker compose down -v       # borra el contenedor y los datos (-v borra el volumen)
docker compose up -d --wait  # al volver a levantarla, se crea de cero con los datos de prueba
```

Los scripts de `db/init/` solo se ejecutan cuando la base de datos se crea. Si cambias alguno, haz `docker compose down -v` y vuelve a levantarla para ver el cambio.

## Estructura

19 tablas. Los scripts se ejecutan en este orden, porque cada uno usa tablas de los anteriores:

| Script | Contenido |
|---|---|
| [`01_catalogos.sql`](db/init/01_catalogos.sql) | `pais`, `programa`, `hito` |
| [`02_usuarios_clientas.sql`](db/init/02_usuarios_clientas.sql) | `usuario`, `cliente`, `cambio_estado`, `cliente_contacto` |
| [`03_recorridos.sql`](db/init/03_recorridos.sql) | `contenido`, `fase`, `paso`, `faq`, `perfil`, `perfil_fase` |
| [`04_seguimiento.sql`](db/init/04_seguimiento.sql) | `asignacion`, `asignacion_fase`, `tarea_cliente`, `documento` |
| [`05_plazos.sql`](db/init/05_plazos.sql) | `historico_paso`, `duracion_normal` y la función `recalcular_duracion_normal()` |
| [`06_indices.sql`](db/init/06_indices.sql) | Índices de claves foráneas y parciales para el panel |
| [`07_datos_recorridos.sql`](db/init/07_datos_recorridos.sql) | Datos de prueba: países, programas, hitos, contenidos, fases, pasos, FAQ y perfiles |
| [`08_datos_clientas.sql`](db/init/08_datos_clientas.sql) | Datos de prueba: equipo, clientas, asignaciones, tareas y documentos |
| [`09_datos_historico.sql`](db/init/09_datos_historico.sql) | Datos de prueba: histórico de plazos (generado) |

Cada tabla y sus columnas tienen su descripción guardada en la base de datos (`COMMENT ON`), visible en DBeaver, pgAdmin o con `\d+ nombre_tabla` en psql.

La documentación completa del modelo está en [`docs/modelo-de-datos/`](../docs/modelo-de-datos/): [diagrama entidad-relación](../docs/modelo-de-datos/diagrama.md), [diccionario de datos](../docs/modelo-de-datos/diccionario.md) y [orden de inserción](../docs/modelo-de-datos/orden-de-insercion.md).

### Cómo encaja todo

- **Plantilla (la monta la administradora):** un `perfil` es el recorrido completo de un tipo de clienta (por ejemplo, "Crèche · España → Irlanda") y está formado por `fase`s en orden (`perfil_fase`). Cada fase es un bloque de `paso`s y se reutiliza en varios perfiles. Las fases que comparten `orden` van en paralelo.
- **Seguimiento (uno por clienta):** una `asignacion` le da un perfil a una `cliente`, `asignacion_fase` guarda las fases de su recorrido (empiezan siendo las del perfil, pero pueden dejar de coincidir si este cambia) y `tarea_cliente` guarda cada paso de ese perfil para ella, con su estado y sus fechas.
- **Estados:** `cliente.estado` dice cómo está hoy una clienta. `cambio_estado` guarda cada cambio con su fecha real, y la API escribe los dos a la vez. Un estado dura hasta el cambio siguiente. Sirve para descontar las pausas y para saber si una baja estuvo antes colocada.
- **Plazos:** `historico_paso` guarda las fechas de los hitos de profes pasadas y cuánto tiempo se ha podido observar a cada una (`tiempo_desde_que_empezo`). La tabla `duracion_normal` guarda cuánto se suele tardar entre dos hitos (p25, mediana, p75 y p90), solo de un hito a otro posterior según `hito.orden`. Con ella se mide el **ritmo** de una clienta: los días desde su último hito hasta el siguiente. El **retraso** de un paso es otra cosa: se compara con su `dias_esperados`, que pone el admin en cualquier paso, tenga hito o no.
- **Recalcular los plazos:** `SELECT recalcular_duracion_normal();`. Se ejecuta solo al crear la base de datos y al cargar el histórico real. Si el histórico está vacío no toca nada, así que los plazos se conservan aunque se borre.
- **Privacidad:** los datos personales de las clientas van solo en `cliente_contacto`. En una baja se borran su `cliente_contacto`, su `usuario` y sus `documento`s, y se vacían `crm_id`, `objetivo` y `titulacion` (los dos últimos son textos libres). Su recorrido se cierra y queda anónimo para las métricas, con sus cambios de estado.

## Datos de prueba

| Datos | Detalle |
|---|---|
| Países | Irlanda y Noruega como destino; España como origen |
| Perfiles | Crèche, Primaria y Secundaria de España a Irlanda, y Primaria de España a Noruega |
| Equipo | Laura, Carles y Marta (admin) |
| Clientas | 33, con al menos 5 con recorrido abierto en cada perfil para que las métricas no salgan vacías. Hay de todo: al día, con retraso, con el ritmo bien, lento o necesitando un empujón, en pausa o con una pausa ya terminada, colocadas, una colocada que luego pidió la baja, bajas anonimizadas, un CV rechazado y una sin perfil |
| Histórico | 100 profes inventadas (`Profe D001`…), con la estructura del CSV de la empresa |

Las fechas de las clientas son relativas al día en que se crea la base de datos, así que siempre se ven las mismas situaciones.

### Regenerar el histórico inventado

`09_datos_historico.sql` no se edita a mano: lo genera [`db/generar_historico.py`](db/generar_historico.py) con una semilla fija, así que siempre sale el mismo fichero. Para cambiarlo, modifica el script y ejecútalo:

```powershell
python data/db/generar_historico.py
```

## Cargar el histórico real

El CSV de la empresa **no se sube nunca al repositorio**. Para trabajar con él en local:

1. Guárdalo en `data/raw/`, que git ignora.
2. Con la base de datos levantada, ejecuta:

   ```powershell
   python data/db/cargar_historico.py
   ```

El script comprueba el fichero, sustituye el histórico inventado por el real y recalcula `duracion_normal`, todo en una transacción: si algo falla, no se carga nada. Para volver al histórico inventado, recrea la base de datos con `docker compose down -v` y `docker compose up -d --wait`.

## Regenerar la documentación del modelo

Los ficheros de `docs/modelo-de-datos/` se generan a partir de la base de datos, así que no se editan a mano. Si cambias algún script de `db/init/`:

1. Recrea la base de datos con `docker compose down -v` y `docker compose up -d --wait`.
2. Regenera la documentación:

   ```powershell
   python data/db/generar_docs.py
   ```

3. Sube los ficheros de `docs/modelo-de-datos/` en el mismo commit que el cambio del script.

Si creas una tabla nueva, añádela a `BLOQUES` en [`generar_docs.py`](db/generar_docs.py); si no, el script falla para que no se quede sin documentar. Las descripciones salen de los `COMMENT ON` de los scripts.
