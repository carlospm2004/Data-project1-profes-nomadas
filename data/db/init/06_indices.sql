-- =============================================================================
-- 06 · Índices
-- PostgreSQL no indexa solo las claves foráneas. Se indexan todas las que no
-- quedan ya cubiertas por una clave primaria o una restricción única que
-- empieza por esa columna. Con el volumen esperado, ocupan muy poco.
-- =============================================================================

-- Catálogos
CREATE INDEX hito_pais_id_idx ON hito (pais_id);

-- Usuarios y clientas (cliente.usuario_id ya es único)
CREATE INDEX cliente_responsable_id_idx  ON cliente (responsable_id);
CREATE INDEX cliente_programa_id_idx     ON cliente (programa_id);
CREATE INDEX cliente_pais_origen_id_idx  ON cliente (pais_origen_id);
CREATE INDEX cliente_pais_destino_id_idx ON cliente (pais_destino_id);
CREATE INDEX cambio_estado_cliente_id_idx ON cambio_estado (cliente_id, fecha);

-- Recorridos (paso.fase_id ya está cubierto por paso_orden_unico y
-- perfil_fase.perfil_id por su clave primaria)
CREATE INDEX fase_pais_id_idx           ON fase (pais_id);
CREATE INDEX paso_contenido_id_idx      ON paso (contenido_id);
CREATE INDEX paso_hito_id_idx           ON paso (hito_id);
CREATE INDEX paso_version_de_idx        ON paso (version_de);
CREATE INDEX faq_paso_id_idx            ON faq (paso_id);
CREATE INDEX perfil_programa_id_idx     ON perfil (programa_id);
CREATE INDEX perfil_pais_origen_id_idx  ON perfil (pais_origen_id);
CREATE INDEX perfil_pais_destino_id_idx ON perfil (pais_destino_id);
CREATE INDEX perfil_fase_fase_id_idx    ON perfil_fase (fase_id);

-- Seguimiento (el índice único parcial de asignacion solo cubre las activas;
-- tarea_cliente.asignacion_id ya está cubierto por tarea_cliente_paso_unico, y
-- asignacion_fase.asignacion_id por su clave primaria)
CREATE INDEX asignacion_cliente_id_idx       ON asignacion (cliente_id);
CREATE INDEX asignacion_perfil_id_idx        ON asignacion (perfil_id);
CREATE INDEX asignacion_fase_fase_id_idx     ON asignacion_fase (fase_id);
CREATE INDEX tarea_cliente_paso_id_idx       ON tarea_cliente (paso_id);
CREATE INDEX documento_cliente_id_idx        ON documento (cliente_id);
CREATE INDEX documento_tarea_cliente_id_idx  ON documento (tarea_cliente_id);
CREATE INDEX documento_revisado_por_idx      ON documento (revisado_por);

-- Plazos (historico_paso.profe ya está cubierto por historico_paso_hito_unico)
CREATE INDEX historico_paso_hito_id_idx ON historico_paso (hito_id);
-- duracion_normal.programa_id ya está cubierto por su clave primaria
CREATE INDEX duracion_normal_hito_desde_id_idx ON duracion_normal (hito_desde_id);
CREATE INDEX duracion_normal_hito_hasta_id_idx ON duracion_normal (hito_hasta_id);

-- Panel del equipo: solo las tareas abiertas, que son las que se consultan
-- para ver en qué paso está cada clienta y si va con retraso.
CREATE INDEX tarea_cliente_abiertas_idx
    ON tarea_cliente (asignacion_id, paso_id)
    WHERE estado IN ('pendiente', 'en_curso');

-- Documentos pendientes de revisar por el equipo.
CREATE INDEX documento_pendientes_idx
    ON documento (subido_en)
    WHERE estado = 'pendiente';
