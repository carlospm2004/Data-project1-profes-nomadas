# Diccionario de datos

<!-- Generado con data/db/generar_docs.py. No lo edites a mano. -->

17 tablas en PostgreSQL 18, agrupadas por bloques. Claves: **PK** clave primaria, **FK** clave foránea, **UQ** valor único.

- **Catálogos:** [`pais`](#pais), [`programa`](#programa), [`hito`](#hito)
- **Usuarios y clientas:** [`usuario`](#usuario), [`cliente`](#cliente), [`cliente_contacto`](#cliente_contacto)
- **Recorridos:** [`contenido`](#contenido), [`fase`](#fase), [`paso`](#paso), [`faq`](#faq), [`perfil`](#perfil), [`perfil_fase`](#perfil_fase)
- **Seguimiento:** [`asignacion`](#asignacion), [`tarea_cliente`](#tarea_cliente), [`documento`](#documento)
- **Plazos:** [`historico_paso`](#historico_paso), [`duracion_normal`](#duracion_normal)

## Catálogos

### pais

Países de origen y de destino de las clientas.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | smallint | no | `identidad` | PK |  |
| `codigo_iso` | character(2) | no |  | UQ | Código ISO 3166-1 alfa-2, en mayúsculas. |
| `nombre` | text | no |  |  |  |

**Reglas:**

- `codigo_iso ~ '^[A-Z]{2}$'`

### programa

Tipos de centro: crèche, primaria, secundaria.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | smallint | no | `identidad` | PK |  |
| `nombre` | text | no |  | UQ |  |

### hito

Hitos del proceso con histórico de plazos.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | smallint | no | `identidad` | PK |  |
| `nombre` | text | no |  |  |  |
| `pais_id` | smallint | sí |  | FK → `pais` | País del hito; vacío si es común a todos los países. |
| `orden` | smallint | no |  |  | Posición del hito en el proceso. Los plazos solo se calculan de un hito a otro posterior; los equivalentes de distintos países comparten número. |

**Reglas:**

- `orden > 0`
- `UNIQUE NULLS NOT DISTINCT (nombre, pais_id)`

## Usuarios y clientas

### usuario

Cuentas de acceso: equipo y clientas. Sin contraseñas.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | integer | no | `identidad` | PK |  |
| `auth_uid` | text | no |  | UQ | Identificador del usuario en Identity Platform. |
| `rol` | text | no |  |  |  |
| `nombre` | text | sí |  |  | Nombre de la persona del equipo; vacío en las clientas. |
| `activo` | boolean | no | `true` |  |  |
| `ultimo_acceso` | timestamp with time zone | sí |  |  |  |
| `creado_en` | timestamp with time zone | no | `now()` |  |  |

**Reglas:**

- `((rol = 'clienta') AND (nombre IS NULL)) OR ((rol <> 'clienta') AND (nombre IS NOT NULL))`
- `rol ∈ {'admin', 'equipo', 'clienta'}`

### cliente

Clientas, sin datos personales.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | integer | no | `identidad` | PK |  |
| `usuario_id` | integer | sí |  | FK → `usuario`, UQ |  |
| `responsable_id` | integer | sí |  | FK → `usuario` | Usuario del equipo que lleva a la clienta. |
| `estado` | text | no | `'activa'::text` |  |  |
| `programa_id` | smallint | no |  | FK → `programa` | Tipo de centro que busca; sirve para asignarle un perfil. |
| `pais_origen_id` | smallint | no |  | FK → `pais` |  |
| `pais_destino_id` | smallint | no |  | FK → `pais` |  |
| `nivel_ingles` | text | sí |  |  |  |
| `titulacion` | text | sí |  |  |  |
| `objetivo` | text | sí |  |  |  |
| `crm_id` | text | sí |  | UQ | Identificador de la clienta en el CRM. |
| `fecha_alta` | date | no | `CURRENT_DATE` |  |  |
| `fecha_prevista_salida` | date | sí |  |  |  |

**Reglas:**

- `estado ∈ {'activa', 'pausada', 'colocada', 'baja'}`
- `nivel_ingles ∈ {'A1', 'A2', 'B1', 'B2', 'C1', 'C2'}`
- Al borrar la fila de `usuario`: `SET NULL` en `responsable_id`
- Al borrar la fila de `usuario`: `SET NULL` en `usuario_id`

### cliente_contacto

Datos personales de las clientas. Se borran en una baja (RGPD).

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `cliente_id` | integer | no |  | FK → `cliente`, PK |  |
| `nombre` | text | no |  |  |  |
| `apellidos` | text | no |  |  |  |
| `email` | text | no |  |  |  |
| `telefono` | text | sí |  |  |  |

**Reglas:**

- Al borrar la fila de `cliente`: `CASCADE` en `cliente_id`
- Índice único: `(lower(email))`

## Recorridos

### contenido

Vídeos, documentos y enlaces que se usan en los pasos.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | integer | no | `identidad` | PK |  |
| `tipo` | text | no |  |  |  |
| `titulo` | text | no |  |  |  |
| `ruta_bucket` | text | sí |  |  | Ruta del fichero en Cloud Storage; vacía si es un enlace externo. |
| `url_externa` | text | sí |  |  |  |
| `tipo_mime` | text | sí |  |  |  |
| `tamano_bytes` | bigint | sí |  |  |  |
| `duracion_seg` | integer | sí |  |  |  |
| `fecha_subida` | timestamp with time zone | no | `now()` |  |  |

**Reglas:**

- `duracion_seg > 0`
- `tamano_bytes > 0`
- `tipo ∈ {'video', 'documento', 'enlace'}`
- `num_nonnulls(ruta_bucket, url_externa) = 1`

### fase

Bloque de pasos que se reutiliza en varios perfiles.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | integer | no | `identidad` | PK |  |
| `nombre` | text | no |  |  |  |
| `descripcion` | text | sí |  |  |  |
| `pais_id` | smallint | sí |  | FK → `pais` | País de la fase; vacío si es común a todos los países. |

### paso

Tarea concreta dentro de una fase.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | integer | no | `identidad` | PK |  |
| `fase_id` | integer | no |  | FK → `fase` |  |
| `orden` | smallint | no |  |  |  |
| `nombre` | text | no |  |  |  |
| `tipo` | text | no |  |  | ver: un contenido; subir: un documento; marcar: confirmar que está hecho. |
| `contenido_id` | integer | sí |  | FK → `contenido` |  |
| `hito_id` | smallint | sí |  | FK → `hito` | Hito del histórico al que corresponde; vacío si no tiene histórico. |
| `depende_de` | text | no |  |  | De quién depende avanzar: la profe, el equipo o alguien externo. |
| `bloqueante` | boolean | no | `false` |  | Si es true, no se puede avanzar hasta completarlo. |
| `dias_esperados` | smallint | sí |  |  | Plazo puesto a mano, para los pasos sin histórico. |

**Reglas:**

- `depende_de ∈ {'profe', 'equipo', 'externo'}`
- `dias_esperados > 0`
- `orden > 0`
- `tipo ∈ {'ver', 'subir', 'marcar'}`
- `UNIQUE (fase_id, orden)`

### faq

Preguntas frecuentes.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | integer | no | `identidad` | PK |  |
| `paso_id` | integer | sí |  | FK → `paso` | Paso al que pertenece; vacío si es una pregunta general. |
| `pregunta` | text | no |  |  |  |
| `respuesta` | text | no |  |  |  |
| `orden` | smallint | no | `1` |  |  |
| `activa` | boolean | no | `true` |  |  |

**Reglas:**

- `orden > 0`
- Al borrar la fila de `paso`: `CASCADE` en `paso_id`

### perfil

Recorrido completo según programa, país de origen y de destino.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | integer | no | `identidad` | PK |  |
| `nombre` | text | no |  |  |  |
| `descripcion` | text | sí |  |  |  |
| `programa_id` | smallint | no |  | FK → `programa` |  |
| `pais_origen_id` | smallint | no |  | FK → `pais` |  |
| `pais_destino_id` | smallint | no |  | FK → `pais` |  |
| `activo` | boolean | no | `true` |  | Si es false, ya no se asigna, pero se conserva el historial. |

### perfil_fase

Fases que forman cada perfil.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `perfil_id` | integer | no |  | FK → `perfil`, PK |  |
| `fase_id` | integer | no |  | FK → `fase`, PK |  |
| `orden` | smallint | no |  |  | Posición de la fase; las fases que van en paralelo comparten número. |

**Reglas:**

- `orden > 0`
- Al borrar la fila de `perfil`: `CASCADE` en `perfil_id`
- Clave primaria compuesta: `PRIMARY KEY (perfil_id, fase_id)`

## Seguimiento

### asignacion

Perfil asignado a cada clienta.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | integer | no | `identidad` | PK |  |
| `cliente_id` | integer | no |  | FK → `cliente` |  |
| `perfil_id` | integer | no |  | FK → `perfil` |  |
| `fecha_inicio` | date | no | `CURRENT_DATE` |  |  |
| `fecha_fin` | date | sí |  |  | Vacía mientras la asignación está activa. |

**Reglas:**

- `fecha_fin >= fecha_inicio`
- Índice único: `(cliente_id) WHERE (fecha_fin IS NULL)`

### tarea_cliente

Estado de cada paso del recorrido de una clienta.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | integer | no | `identidad` | PK |  |
| `asignacion_id` | integer | no |  | FK → `asignacion` |  |
| `paso_id` | integer | no |  | FK → `paso` |  |
| `estado` | text | no | `'pendiente'::text` |  |  |
| `fecha_inicio` | date | sí |  |  |  |
| `fecha_fin` | date | sí |  |  | Fecha real en que terminó el paso. |
| `fecha_registro` | timestamp with time zone | sí |  |  | Momento en que se marcó en la app; puede ser posterior a fecha_fin. |

**Reglas:**

- `estado ∈ {'pendiente', 'en_curso', 'hecha', 'omitida'}`
- `fecha_fin >= fecha_inicio`
- `(estado <> 'hecha') OR (fecha_fin IS NOT NULL)`
- Al borrar la fila de `asignacion`: `CASCADE` en `asignacion_id`
- `UNIQUE (asignacion_id, paso_id)`

### documento

Ficheros subidos por las clientas. Se borran en una baja (RGPD).

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | integer | no | `identidad` | PK |  |
| `cliente_id` | integer | no |  | FK → `cliente` |  |
| `tarea_cliente_id` | integer | sí |  | FK → `tarea_cliente` | Paso al que corresponde; vacío si no va ligado a ninguno. |
| `ruta_bucket` | text | no |  |  |  |
| `nombre_original` | text | no |  |  |  |
| `tipo_mime` | text | no |  |  |  |
| `tamano_bytes` | bigint | no |  |  |  |
| `subido_en` | timestamp with time zone | no | `now()` |  |  |
| `estado` | text | no | `'pendiente'::text` |  |  |
| `comentario_revision` | text | sí |  |  |  |
| `revisado_por` | integer | sí |  | FK → `usuario` |  |
| `revisado_en` | timestamp with time zone | sí |  |  |  |

**Reglas:**

- `estado ∈ {'pendiente', 'aceptado', 'rechazado'}`
- `(estado = 'pendiente') OR ((revisado_por IS NOT NULL) AND (revisado_en IS NOT NULL))`
- `tamano_bytes > 0`
- Al borrar la fila de `cliente`: `CASCADE` en `cliente_id`
- Al borrar la fila de `tarea_cliente`: `SET NULL` en `tarea_cliente_id`

## Plazos

### historico_paso

Histórico de hitos de profes pasadas, con la estructura del CSV de la empresa.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | integer | no | `identidad` | PK |  |
| `profe` | text | no |  |  | Código anónimo de la profe, sin nombre. |
| `programa` | text | no |  |  | Programa tal como viene en el CSV; primaria y secundaria van juntas. |
| `hito_id` | smallint | no |  | FK → `hito` |  |
| `fecha` | date | no |  |  |  |
| `fiabilidad` | text | no |  |  | Fiabilidad de la fecha; las de fiabilidad baja no cuentan en los plazos. |
| `tiempo_desde_que_empezo` | text | no |  |  | Tiempo que se ha podido observar a la profe; sirve para no confundir a quien empezó hace poco con quien se ha atascado. |

**Reglas:**

- `fiabilidad ∈ {'alta', 'media', 'baja'}`
- `programa ∈ {'crèche', 'primaria y secundaria'}`
- `tiempo_desde_que_empezo ∈ {'menos de 3 meses', 'de 3 a 6 meses', 'de 6 a 12 meses', 'más de 12 meses'}`
- `UNIQUE (profe, hito_id)`

### duracion_normal

Días que se suelen tardar entre dos hitos, por programa. Se recalcula con recalcular_duracion_normal().

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `programa_id` | smallint | no |  | FK → `programa`, PK |  |
| `hito_desde_id` | smallint | no |  | FK → `hito`, PK |  |
| `hito_hasta_id` | smallint | no |  | FK → `hito`, PK |  |
| `dias_p25` | numeric(6,1) | no |  |  |  |
| `dias_mediana` | numeric(6,1) | no |  |  |  |
| `dias_p75` | numeric(6,1) | no |  |  | Por encima, aviso naranja. |
| `dias_p90` | numeric(6,1) | no |  |  | Por encima, aviso rojo. |
| `muestras` | integer | no |  |  | Número de profes con las que se ha calculado el tramo. |
| `calculado_en` | timestamp with time zone | no | `now()` |  | Cuándo se calcularon los plazos. |

**Reglas:**

- `muestras > 0`
- Clave primaria compuesta: `PRIMARY KEY (programa_id, hito_desde_id, hito_hasta_id)`
