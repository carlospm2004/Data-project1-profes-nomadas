-- =============================================================================
-- 04 · Seguimiento (el recorrido de cada clienta)
-- asignacion    → qué perfil tiene cada clienta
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

-- Cada paso del perfil asignado, para una clienta concreta.
CREATE TABLE tarea_cliente (
    id              integer     GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    asignacion_id   integer     NOT NULL REFERENCES asignacion (id) ON DELETE CASCADE,
    paso_id         integer     NOT NULL REFERENCES paso (id),
    estado          text        NOT NULL DEFAULT 'pendiente',
    fecha_inicio    date,                  -- cuándo empezó de verdad
    fecha_fin       date,                  -- cuándo terminó de verdad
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
COMMENT ON COLUMN tarea_cliente.fecha_fin      IS 'Fecha real en que terminó el paso.';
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
