-- =============================================================================
-- 04 · Seguimiento (el recorrido de cada clienta)
-- asignacion    → qué perfil tiene cada clienta
-- asignacion_fase → las fases de su recorrido, en orden
-- tarea_cliente → cada paso de ese perfil para esa clienta, con su estado
-- documento     → ficheros que sube la clienta
-- =============================================================================

-- Perfil asignado a una clienta. Al cambiar de perfil se cierra la
-- asignación (fecha_fin) y se abre otra, para no perder el historial.
CREATE TABLE asignacion (
    id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cliente_id    integer NOT NULL REFERENCES cliente (id),
    perfil_id     integer NOT NULL REFERENCES perfil (id),
    fecha_inicio  date    NOT NULL DEFAULT current_date,
    fecha_fin     date,                                  -- vacía mientras está activa
    CONSTRAINT asignacion_fechas_validas CHECK (fecha_fin >= fecha_inicio)
);

-- Cada clienta tiene como mucho una asignación activa (sin fecha_fin).
CREATE UNIQUE INDEX asignacion_una_activa_por_cliente
    ON asignacion (cliente_id) WHERE fecha_fin IS NULL;

COMMENT ON TABLE  asignacion           IS 'Perfil asignado a cada clienta.';
COMMENT ON COLUMN asignacion.fecha_fin IS 'Vacía mientras la asignación está activa.';

-- Las fases del recorrido de una clienta. Al asignar el perfil se copian de perfil_fase.
-- Si después se añade o se quita una fase del perfil, solo cambian las de las clientas
-- que elige el admin, así que pueden no coincidir con las del perfil.
CREATE TABLE asignacion_fase (
    asignacion_id  integer  NOT NULL REFERENCES asignacion (id) ON DELETE CASCADE,
    -- Una fase con tareas no se puede borrar; si no tiene pasos, se va también de aquí.
    fase_id        integer  NOT NULL REFERENCES fase (id) ON DELETE CASCADE,
    orden          smallint NOT NULL,
    PRIMARY KEY (asignacion_id, fase_id),
    CONSTRAINT asignacion_fase_orden_positivo CHECK (orden > 0)
);

COMMENT ON TABLE  asignacion_fase       IS 'Fases del recorrido de cada clienta; pueden no ser las que tiene ahora su perfil.';
COMMENT ON COLUMN asignacion_fase.orden IS 'Posición de la fase en su recorrido; las fases que van en paralelo comparten número.';

-- Cada paso del perfil asignado, para una clienta concreta.
CREATE TABLE tarea_cliente (
    id              integer     GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    asignacion_id   integer     NOT NULL REFERENCES asignacion (id) ON DELETE CASCADE,
    paso_id         integer     NOT NULL REFERENCES paso (id),
    estado          text        NOT NULL DEFAULT 'pendiente',
    fecha_inicio    date,                  -- cuándo empezó de verdad
    fecha_fin       date,                  -- cuándo terminó de verdad (o se omitió)
    fecha_registro  timestamptz,           -- cuándo se marcó como hecha en la app
    CONSTRAINT tarea_cliente_paso_unico UNIQUE (asignacion_id, paso_id),
    CONSTRAINT tarea_cliente_estado_valido CHECK (
        estado IN ('pendiente', 'en_curso', 'hecha', 'omitida')
    ),
    CONSTRAINT tarea_cliente_fechas_validas CHECK (fecha_fin >= fecha_inicio),
    -- Una tarea hecha siempre tiene fecha de fin.
    CONSTRAINT tarea_cliente_hecha_con_fecha CHECK (estado <> 'hecha' OR fecha_fin IS NOT NULL)
);

COMMENT ON TABLE  tarea_cliente                IS 'Estado de cada paso del recorrido de una clienta.';
COMMENT ON COLUMN tarea_cliente.fecha_fin      IS 'Fecha real en que terminó el paso o se omitió estando en curso.';
COMMENT ON COLUMN tarea_cliente.fecha_registro IS 'Momento en que se marcó en la app; puede ser posterior a fecha_fin.';

-- Ficheros que sube la clienta, ligados o no a un paso.
CREATE TABLE documento (
    id                   integer     GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cliente_id           integer     NOT NULL REFERENCES cliente (id) ON DELETE CASCADE,
    tarea_cliente_id     integer     REFERENCES tarea_cliente (id) ON DELETE SET NULL,
    ruta_bucket          text        NOT NULL,
    nombre_original      text        NOT NULL,
    tipo_mime            text        NOT NULL,
    tamano_bytes         bigint      NOT NULL,
    subido_en            timestamptz NOT NULL DEFAULT now(),
    estado               text        NOT NULL DEFAULT 'pendiente',
    comentario_revision  text,
    revisado_por         integer     REFERENCES usuario (id),
    revisado_en          timestamptz,
    CONSTRAINT documento_estado_valido CHECK (estado IN ('pendiente', 'aceptado', 'rechazado')),
    CONSTRAINT documento_tamano_positivo CHECK (tamano_bytes > 0),
    -- Un documento aceptado o rechazado siempre dice quién lo revisó y cuándo.
    CONSTRAINT documento_revision_completa CHECK (
        estado = 'pendiente' OR (revisado_por IS NOT NULL AND revisado_en IS NOT NULL)
    )
);

COMMENT ON TABLE  documento                  IS 'Ficheros subidos por las clientas. Se borran en una baja (RGPD).';
COMMENT ON COLUMN documento.tarea_cliente_id IS 'Paso al que corresponde; vacío si no va ligado a ninguno.';

-- Resto de columnas, para el diccionario de datos (docs/modelo-de-datos/).
COMMENT ON COLUMN asignacion.id                 IS 'Identificador de la asignación.';
COMMENT ON COLUMN asignacion.cliente_id         IS 'Clienta a la que se asigna el perfil.';
COMMENT ON COLUMN asignacion.perfil_id          IS 'Perfil (recorrido) que sigue la clienta.';
COMMENT ON COLUMN asignacion.fecha_inicio       IS 'Día en que empieza el recorrido.';
COMMENT ON COLUMN asignacion_fase.asignacion_id IS 'Asignación a la que pertenece la fase.';
COMMENT ON COLUMN asignacion_fase.fase_id       IS 'Fase incluida en el recorrido.';
COMMENT ON COLUMN tarea_cliente.id              IS 'Identificador de la tarea.';
COMMENT ON COLUMN tarea_cliente.asignacion_id   IS 'Asignación a la que pertenece la tarea.';
COMMENT ON COLUMN tarea_cliente.paso_id         IS 'Paso de la plantilla que corresponde a esta tarea.';
COMMENT ON COLUMN tarea_cliente.estado          IS 'Cómo va la tarea: pendiente, en_curso, hecha u omitida.';
COMMENT ON COLUMN tarea_cliente.fecha_inicio    IS 'Día en que empezó la tarea.';
COMMENT ON COLUMN documento.id                  IS 'Identificador del documento.';
COMMENT ON COLUMN documento.cliente_id          IS 'Clienta que lo subió; se borra con ella.';
COMMENT ON COLUMN documento.ruta_bucket         IS 'Ruta del fichero en el bucket de GCP.';
COMMENT ON COLUMN documento.nombre_original     IS 'Nombre del fichero tal como lo subió la clienta.';
COMMENT ON COLUMN documento.tipo_mime           IS 'Tipo del fichero, por ejemplo application/pdf.';
COMMENT ON COLUMN documento.tamano_bytes        IS 'Tamaño del fichero.';
COMMENT ON COLUMN documento.subido_en           IS 'Cuándo se subió.';
COMMENT ON COLUMN documento.estado              IS 'Revisión: pendiente, aceptado o rechazado.';
COMMENT ON COLUMN documento.comentario_revision IS 'Comentario del equipo al revisarlo, por ejemplo por qué se rechaza.';
COMMENT ON COLUMN documento.revisado_por        IS 'Persona del equipo que lo revisó; se conserva aunque deje el equipo.';
COMMENT ON COLUMN documento.revisado_en         IS 'Cuándo se revisó.';
