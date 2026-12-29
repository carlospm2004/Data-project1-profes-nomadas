# Diccionario de datos

<!-- Generado con data/db/generar_docs.py. No lo edites a mano. -->

19 tablas en PostgreSQL 18, agrupadas por bloques. Claves: **PK** clave primaria, **FK** clave foránea, **UQ** valor único.

- **Catálogos:** [`pais`](#pais), [`programa`](#programa), [`hito`](#hito)
- **Usuarios y clientas:** [`usuario`](#usuario), [`cliente`](#cliente), [`cambio_estado`](#cambio_estado), [`cliente_contacto`](#cliente_contacto)
- **Recorridos:** [`contenido`](#contenido), [`fase`](#fase), [`paso`](#paso), [`faq`](#faq), [`perfil`](#perfil), [`perfil_fase`](#perfil_fase)
- **Seguimiento:** [`asignacion`](#asignacion), [`asignacion_fase`](#asignacion_fase), [`tarea_cliente`](#tarea_cliente), [`documento`](#documento)
- **Plazos:** [`historico_paso`](#historico_paso), [`duracion_normal`](#duracion_normal)

## Catálogos

### pais

Países de origen y de destino de las clientas.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | smallint | no | `identidad` | PK | Identificador del país. |
| `codigo_iso` | character(2) | no |  | UQ | Código ISO 3166-1 alfa-2, en mayúsculas. |
| `nombre` | text | no |  |  | Nombre del país en español. |

**Reglas:**

- `codigo_iso ~ '^[A-Z]{2}$'`

### programa

Tipos de centro: crèche, primaria, secundaria.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | smallint | no | `identidad` | PK | Identificador del programa. |
| `nombre` | text | no |  | UQ | Tipo de centro: crèche, primaria o secundaria. |

### hito

Hitos del proceso con histórico de plazos.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | smallint | no | `identidad` | PK | Identificador del hito. |
| `nombre` | text | no |  |  | Nombre del hito, igual que en el CSV del histórico. |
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
| `id` | integer | no | `identidad` | PK | Identificador del usuario. |
| `auth_uid` | text | no |  | UQ | Identificador del usuario en Identity Platform. |
| `rol` | text | no |  |  | Qué puede hacer en la app: admin (todo el equipo, con los mismos derechos) o clienta. |
| `nombre` | text | sí |  |  | Nombre de la persona del equipo; vacío en las clientas. |
| `activo` | boolean | no | `true` |  | Si puede entrar en la app; para quitar acceso sin borrar el usuario. |
| `ultimo_acceso` | timestamp with time zone | sí |  |  | Última vez que entró en la app. |
| `creado_en` | timestamp with time zone | no | `now()` |  | Cuándo se creó el usuario. |

**Reglas:**

- `((rol = 'clienta') AND (nombre IS NULL)) OR ((rol <> 'clienta') AND (nombre IS NOT NULL))`
- `rol ∈ {'admin', 'clienta'}`

### cliente

Clientas, sin datos personales.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | integer | no | `identidad` | PK | Identificador de la clienta. |
| `usuario_id` | integer | sí |  | FK → `usuario`, UQ | Su login en la app; vacío si aún no lo tiene o tras una baja. |
| `responsable_id` | integer | sí |  | FK → `usuario` | Usuario del equipo que lleva a la clienta. |
| `estado` | text | no | `'activa'::text` |  | Situación de la clienta: activa, pausada, colocada o baja. |
| `programa_id` | smallint | no |  | FK → `programa` | Tipo de centro que busca; sirve para asignarle un perfil. |
| `pais_origen_id` | smallint | no |  | FK → `pais` | País desde el que viene; sirve para asignarle un perfil. |
| `pais_destino_id` | smallint | no |  | FK → `pais` | País donde quiere trabajar; sirve para asignarle un perfil. |
| `nivel_ingles` | text | sí |  |  | Nivel de inglés según el MCER (A1 a C2). |
| `titulacion` | text | sí |  |  | Titulación de la clienta. |
| `objetivo` | text | sí |  |  | Qué busca la clienta, en sus palabras. |
| `crm_id` | text | sí |  | UQ | Identificador de la clienta en el CRM. |
| `fecha_alta` | date | no | `CURRENT_DATE` |  | Día en que empezó con la empresa. |
| `fecha_prevista_salida` | date | sí |  |  | Día en que prevé irse al país de destino. |

**Reglas:**

- `estado ∈ {'activa', 'pausada', 'colocada', 'baja'}`
- `nivel_ingles ∈ {'A1', 'A2', 'B1', 'B2', 'C1', 'C2'}`
- Al borrar la fila de `usuario`: `SET NULL` en `responsable_id`
- Al borrar la fila de `usuario`: `SET NULL` en `usuario_id`

### cambio_estado

Cada cambio de estado de una clienta, con su fecha. Se conserva en una baja.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | integer | no | `identidad` | PK | Identificador del cambio. |
| `cliente_id` | integer | no |  | FK → `cliente` | Clienta que cambia de estado. |
| `estado` | text | no |  |  | Estado al que pasa: activa, pausada, colocada o baja. |
| `fecha` | date | no |  |  | Día real del cambio. El estado dura hasta el cambio siguiente. |
| `registrado_en` | timestamp with time zone | no | `now()` |  | Momento en que se apuntó en la app; puede ser posterior a fecha. |

**Reglas:**

- `estado ∈ {'activa', 'pausada', 'colocada', 'baja'}`
- Al borrar la fila de `cliente`: `CASCADE` en `cliente_id`

### cliente_contacto

Datos personales de las clientas. Se borran en una baja (RGPD).

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `cliente_id` | integer | no |  | FK → `cliente`, PK | Clienta a la que pertenecen estos datos; se borran con ella. |
| `nombre` | text | no |  |  | Nombre de la clienta. |
| `apellidos` | text | no |  |  | Apellidos de la clienta. |
| `email` | text | no |  |  | Email de contacto; único sin distinguir mayúsculas. |
| `telefono` | text | sí |  |  | Teléfono de contacto. |

**Reglas:**

- Al borrar la fila de `cliente`: `CASCADE` en `cliente_id`
- Índice único: `(lower(email))`

## Recorridos

### contenido

Vídeos, documentos y enlaces que se usan en los pasos.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | integer | no | `identidad` | PK | Identificador del contenido. |
| `tipo` | text | no |  |  | Qué es: vídeo, documento o enlace. |
| `titulo` | text | no |  |  | Título que ve la clienta. |
| `ruta_bucket` | text | sí |  |  | Ruta del fichero en Cloud Storage; vacía si es un enlace externo. |
| `url_externa` | text | sí |  |  | Enlace, si el contenido no está en el bucket. |
| `tipo_mime` | text | sí |  |  | Tipo del fichero, por ejemplo video/mp4. |
| `tamano_bytes` | bigint | sí |  |  | Tamaño del fichero. |
| `duracion_seg` | integer | sí |  |  | Duración del vídeo, en segundos. |
| `fecha_subida` | timestamp with time zone | no | `now()` |  | Cuándo se subió el contenido. |

**Reglas:**

- `duracion_seg > 0`
- `tamano_bytes > 0`
- `tipo ∈ {'video', 'documento', 'enlace'}`
- `num_nonnulls(ruta_bucket, url_externa) = 1`

### fase

Bloque de pasos que se reutiliza en varios perfiles.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | integer | no | `identidad` | PK | Identificador de la fase. |
| `nombre` | text | no |  |  | Nombre de la fase. |
| `descripcion` | text | sí |  |  | Explicación de la fase para la clienta. |
| `pais_id` | smallint | sí |  | FK → `pais` | País de la fase; vacío si es común a todos los países. |

### paso

Tarea concreta dentro de una fase.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | integer | no | `identidad` | PK | Identificador del paso. |
| `fase_id` | integer | no |  | FK → `fase` | Fase a la que pertenece el paso. |
| `orden` | smallint | no |  |  | Posición del paso dentro de su fase. |
| `nombre` | text | no |  |  | Nombre del paso que ve la clienta. |
| `tipo` | text | no |  |  | ver: un contenido; subir: un documento; marcar: confirmar que está hecho. |
| `contenido_id` | integer | sí |  | FK → `contenido` | Vídeo, documento o enlace que acompaña al paso. |
| `hito_id` | smallint | sí |  | FK → `hito` | Hito del histórico al que corresponde; vacío si no tiene histórico. |
| `depende_de` | text | no |  |  | De quién depende avanzar: la profe, el equipo o alguien externo. |
| `bloqueante` | boolean | no | `false` |  | Si es true, no se puede avanzar hasta completarlo. |
| `dias_esperados` | smallint | sí |  |  | Días que el admin espera que dure el paso; si se superan, va con retraso. Vacío: no se avisa. |
| `version_de` | integer | sí |  | FK → `paso` | En una copia, el paso original del que es copia; vacío en los originales. |
| `retirado_en` | timestamp with time zone | sí |  |  | Cuándo salió de la plantilla; vacío si está en ella. Lo conservan las clientas que lo tenían. |

**Reglas:**

- `(version_de IS NULL) OR (retirado_en IS NOT NULL)`
- `depende_de ∈ {'profe', 'equipo', 'externo'}`
- `dias_esperados > 0`
- `orden > 0`
- `tipo ∈ {'ver', 'subir', 'marcar'}`
- Índice único: `(fase_id, orden) WHERE (version_de IS NULL)`

### faq

Preguntas frecuentes.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | integer | no | `identidad` | PK | Identificador de la pregunta. |
| `paso_id` | integer | sí |  | FK → `paso` | Paso al que pertenece; vacío si es una pregunta general. |
| `pregunta` | text | no |  |  | Pregunta frecuente. |
| `respuesta` | text | no |  |  | Respuesta a la pregunta. |
| `orden` | smallint | no | `1` |  | Posición de la pregunta en la lista. |
| `activa` | boolean | no | `true` |  | Si se muestra a las clientas. |

**Reglas:**

- `orden > 0`
- Al borrar la fila de `paso`: `CASCADE` en `paso_id`

### perfil

Recorrido completo según programa, país de origen y de destino.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | integer | no | `identidad` | PK | Identificador del perfil. |
| `nombre` | text | no |  |  | Nombre del perfil, por ejemplo Crèche · España → Irlanda. |
| `descripcion` | text | sí |  |  | Explicación del perfil para el equipo. |
| `programa_id` | smallint | no |  | FK → `programa` | Programa al que va dirigido. |
| `pais_origen_id` | smallint | no |  | FK → `pais` | País de origen al que va dirigido. |
| `pais_destino_id` | smallint | no |  | FK → `pais` | País de destino al que va dirigido. |
| `activo` | boolean | no | `true` |  | Si es false, ya no se asigna, pero se conserva el historial. |

### perfil_fase

Fases que forman cada perfil.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `perfil_id` | integer | no |  | FK → `perfil`, PK | Perfil que incluye la fase. |
| `fase_id` | integer | no |  | FK → `fase`, PK | Fase incluida en el perfil. |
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
| `id` | integer | no | `identidad` | PK | Identificador de la asignación. |
| `cliente_id` | integer | no |  | FK → `cliente` | Clienta a la que se asigna el perfil. |
| `perfil_id` | integer | no |  | FK → `perfil` | Perfil (recorrido) que sigue la clienta. |
| `fecha_inicio` | date | no | `CURRENT_DATE` |  | Día en que empieza el recorrido. |
| `fecha_fin` | date | sí |  |  | Vacía mientras la asignación está activa. |

**Reglas:**

- `fecha_fin >= fecha_inicio`
- Índice único: `(cliente_id) WHERE (fecha_fin IS NULL)`

### asignacion_fase

Fases del recorrido de cada clienta; pueden no ser las que tiene ahora su perfil.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `asignacion_id` | integer | no |  | FK → `asignacion`, PK | Asignación a la que pertenece la fase. |
| `fase_id` | integer | no |  | FK → `fase`, PK | Fase incluida en el recorrido. |
| `orden` | smallint | no |  |  | Posición de la fase en su recorrido; las fases que van en paralelo comparten número. |

**Reglas:**

- `orden > 0`
- Al borrar la fila de `asignacion`: `CASCADE` en `asignacion_id`
- Al borrar la fila de `fase`: `CASCADE` en `fase_id`
- Clave primaria compuesta: `PRIMARY KEY (asignacion_id, fase_id)`

### tarea_cliente

Estado de cada paso del recorrido de una clienta.

| Campo | Tipo | Nulo | Por defecto | Claves | Descripción |
|---|---|---|---|---|---|
| `id` | integer | no | `identidad` | PK | Identificador de la tarea. |
| `asignacion_id` | integer | no |  | FK → `asignacion` | Asignación a la que pertenece la tarea. |
| `paso_id` | integer | no |  | FK → `paso` | Paso de la plantilla que corresponde a esta tarea. |
| `estado` | text | no | `'pendiente'::text` |  | Cómo va la tarea: pendiente, en_curso, hecha u omitida. |
| `fecha_inicio` | date | sí |  |  | Día en que empezó la tarea. |
| `fecha_fin` | date | sí |  |  | Fecha real en que terminó el paso o se omitió estando en curso. |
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
| `id` | integer | no | `identidad` | PK | Identificador del documento. |
| `cliente_id` | integer | no |  | FK → `cliente` | Clienta que lo subió; se borra con ella. |
| `tarea_cliente_id` | integer | sí |  | FK → `tarea_cliente` | Paso al que corresponde; vacío si no va ligado a ninguno. |
| `ruta_bucket` | text | no |  |  | Ruta del fichero en el bucket de GCP. |
| `nombre_original` | text | no |  |  | Nombre del fichero tal como lo subió la clienta. |
| `tipo_mime` | text | no |  |  | Tipo del fichero, por ejemplo application/pdf. |
| `tamano_bytes` | bigint | no |  |  | Tamaño del fichero. |
| `subido_en` | timestamp with time zone | no | `now()` |  | Cuándo se subió. |
| `estado` | text | no | `'pendiente'::text` |  | Revisión: pendiente, aceptado o rechazado. |
| `comentario_revision` | text | sí |  |  | Comentario del equipo al revisarlo, por ejemplo por qué se rechaza. |
| `revisado_por` | integer | sí |  | FK → `usuario` | Persona del equipo que lo revisó; se conserva aunque deje el equipo. |
| `revisado_en` | timestamp with time zone | sí |  |  | Cuándo se revisó. |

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
| `id` | integer | no | `identidad` | PK | Identificador de la fila. |
| `profe` | text | no |  |  | Código anónimo de la profe, sin nombre. |
| `programa` | text | no |  |  | Programa tal como viene en el CSV; primaria y secundaria van juntas. |
| `hito_id` | smallint | no |  | FK → `hito` | Hito que alcanzó la profe. |
| `fecha` | date | no |  |  | Día en que alcanzó el hito (desplazado en el CSV real). |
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
| `programa_id` | smallint | no |  | FK → `programa`, PK | Programa al que se aplican los plazos. |
| `hito_desde_id` | smallint | no |  | FK → `hito`, PK | Hito donde empieza el tramo. |
| `hito_hasta_id` | smallint | no |  | FK → `hito`, PK | Hito donde acaba el tramo. |
| `dias_p25` | numeric(6,1) | no |  |  | El 25 % de las profes tardó como mucho estos días. |
| `dias_mediana` | numeric(6,1) | no |  |  | Lo que tardó la profe típica (la mitad tardó menos). |
| `dias_p75` | numeric(6,1) | no |  |  | Por encima, aviso naranja. |
| `dias_p90` | numeric(6,1) | no |  |  | Por encima, aviso rojo. |
| `muestras` | integer | no |  |  | Número de profes con las que se ha calculado el tramo. |
| `calculado_en` | timestamp with time zone | no | `now()` |  | Cuándo se calcularon los plazos. |

**Reglas:**

- `muestras > 0`
- Clave primaria compuesta: `PRIMARY KEY (programa_id, hito_desde_id, hito_hasta_id)`
