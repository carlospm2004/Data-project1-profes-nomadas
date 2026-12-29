-- =============================================================================
-- 03 · Recorridos (la plantilla que monta la administradora)
-- paso  → una tarea concreta
-- fase  → un bloque de pasos en orden; se reutiliza en varios perfiles
-- perfil → el recorrido completo: una lista de fases en orden
-- =============================================================================

-- Material reutilizable: vídeos, documentos y enlaces.
CREATE TABLE contenido (
    id            integer     GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tipo          text        NOT NULL,
    titulo        text        NOT NULL,
    ruta_bucket   text,                  -- fichero en Cloud Storage
    url_externa   text,                  -- o enlace a otra web
    tipo_mime     text,
    tamano_bytes  bigint,
    duracion_seg  integer,               -- solo vídeos
    fecha_subida  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT contenido_tipo_valido CHECK (tipo IN ('video', 'documento', 'enlace')),
    -- Está en el bucket o es un enlace externo: siempre uno de los dos, nunca ambos.
    CONSTRAINT contenido_una_ubicacion CHECK (num_nonnulls(ruta_bucket, url_externa) = 1),
    CONSTRAINT contenido_tamano_positivo CHECK (tamano_bytes > 0),
    CONSTRAINT contenido_duracion_positiva CHECK (duracion_seg > 0)
);

COMMENT ON TABLE  contenido             IS 'Vídeos, documentos y enlaces que se usan en los pasos.';
COMMENT ON COLUMN contenido.ruta_bucket IS 'Ruta del fichero en Cloud Storage; vacía si es un enlace externo.';

-- Bloque de pasos ("CV y carta"). Se reutiliza en varios perfiles.
CREATE TABLE fase (
    id           integer  GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre       text     NOT NULL,
    descripcion  text,
    pais_id      smallint REFERENCES pais (id)  -- vacío si es común a todos los países
);

COMMENT ON TABLE  fase         IS 'Bloque de pasos que se reutiliza en varios perfiles.';
COMMENT ON COLUMN fase.pais_id IS 'País de la fase; vacío si es común a todos los países.';

-- Tarea concreta dentro de una fase ("Subir tu CV").
-- Cuando se cambia un paso que ya tienen clientas, las que siguen con lo que tenían
-- pasan a una copia del paso antiguo (version_de), que no está en la plantilla
-- (retirado_en). Un paso que se quita y aún tienen clientas también se retira.
CREATE TABLE paso (
    id              integer  GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    fase_id         integer  NOT NULL REFERENCES fase (id),
    orden           smallint NOT NULL,
    nombre          text     NOT NULL,
    tipo            text     NOT NULL,
    contenido_id    integer  REFERENCES contenido (id),
    hito_id         smallint REFERENCES hito (id),  -- la etiqueta para comparar con el histórico
    depende_de      text     NOT NULL,
    bloqueante      boolean  NOT NULL DEFAULT false,
    dias_esperados  smallint,                       -- plazo puesto a mano
    tiempos_visibles boolean NOT NULL DEFAULT false, -- si la profe ve los tiempos (#66)
    version_de      integer  REFERENCES paso (id),  -- en una copia, el paso original
    retirado_en     timestamptz,                    -- vacío mientras está en la plantilla
    CONSTRAINT paso_orden_positivo CHECK (orden > 0),
    CONSTRAINT paso_tipo_valido CHECK (tipo IN ('ver', 'subir', 'marcar')),
    CONSTRAINT paso_depende_de_valido CHECK (depende_de IN ('profe', 'equipo', 'externo')),
    CONSTRAINT paso_dias_esperados_positivo CHECK (dias_esperados > 0),
    -- Una copia nunca está en la plantilla.
    CONSTRAINT paso_copia_retirada CHECK (version_de IS NULL OR retirado_en IS NOT NULL)
);

-- Dos pasos originales de una fase no comparten número, aunque alguno esté retirado:
-- si no, una clienta que conserva el retirado tendría dos pasos a la vez. Las copias
-- llevan el número de su original, así que no cuentan.
CREATE UNIQUE INDEX paso_orden_unico ON paso (fase_id, orden) WHERE version_de IS NULL;

COMMENT ON TABLE  paso                IS 'Tarea concreta dentro de una fase.';
COMMENT ON COLUMN paso.tipo           IS 'ver: un contenido; subir: un documento; marcar: confirmar que está hecho.';
COMMENT ON COLUMN paso.hito_id        IS 'Hito del histórico al que corresponde; vacío si no tiene histórico.';
COMMENT ON COLUMN paso.depende_de     IS 'De quién depende avanzar: la profe, el equipo o alguien externo.';
COMMENT ON COLUMN paso.bloqueante     IS 'Si es true, no se puede avanzar hasta completarlo.';
COMMENT ON COLUMN paso.dias_esperados IS 'Días que el admin espera que dure el paso; si se superan, va con retraso. Vacío: no se avisa.';
COMMENT ON COLUMN paso.tiempos_visibles IS 'Si la profe ve los tiempos de este paso, el «¿Voy bien?» y el aviso de retraso. El admin los ve siempre.';
COMMENT ON COLUMN paso.version_de     IS 'En una copia, el paso original del que es copia; vacío en los originales.';
COMMENT ON COLUMN paso.retirado_en    IS 'Cuándo salió de la plantilla; vacío si está en ella. Lo conservan las clientas que lo tenían.';

-- Preguntas frecuentes, de un paso o generales.
CREATE TABLE faq (
    id         integer  GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    paso_id    integer  REFERENCES paso (id) ON DELETE CASCADE,  -- vacío si es general
    pregunta   text     NOT NULL,
    respuesta  text     NOT NULL,
    orden      smallint NOT NULL DEFAULT 1,
    activa     boolean  NOT NULL DEFAULT true,
    CONSTRAINT faq_orden_positivo CHECK (orden > 0)
);

COMMENT ON TABLE  faq         IS 'Preguntas frecuentes.';
COMMENT ON COLUMN faq.paso_id IS 'Paso al que pertenece; vacío si es una pregunta general.';

-- Recorrido completo para un tipo de clienta ("Secundaria · España → Irlanda").
CREATE TABLE perfil (
    id               integer  GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre           text     NOT NULL,
    descripcion      text,
    programa_id      smallint NOT NULL REFERENCES programa (id),
    pais_origen_id   smallint NOT NULL REFERENCES pais (id),
    pais_destino_id  smallint NOT NULL REFERENCES pais (id),
    activo           boolean  NOT NULL DEFAULT true  -- para retirarlo sin borrarlo
);

COMMENT ON TABLE  perfil        IS 'Recorrido completo según programa, país de origen y de destino.';
COMMENT ON COLUMN perfil.activo IS 'Si es false, ya no se asigna, pero se conserva el historial.';

-- Fases de cada perfil y su orden.
CREATE TABLE perfil_fase (
    perfil_id  integer  NOT NULL REFERENCES perfil (id) ON DELETE CASCADE,
    fase_id    integer  NOT NULL REFERENCES fase (id),
    orden      smallint NOT NULL,
    PRIMARY KEY (perfil_id, fase_id),
    CONSTRAINT perfil_fase_orden_positivo CHECK (orden > 0)
);

COMMENT ON TABLE  perfil_fase       IS 'Fases que forman cada perfil.';
COMMENT ON COLUMN perfil_fase.orden IS 'Posición de la fase; las fases que van en paralelo comparten número.';

-- Resto de columnas, para el diccionario de datos (docs/modelo-de-datos/).
COMMENT ON COLUMN contenido.id           IS 'Identificador del contenido.';
COMMENT ON COLUMN contenido.tipo         IS 'Qué es: vídeo, documento o enlace.';
COMMENT ON COLUMN contenido.titulo       IS 'Título que ve la clienta.';
COMMENT ON COLUMN contenido.url_externa  IS 'Enlace, si el contenido no está en el bucket.';
COMMENT ON COLUMN contenido.tipo_mime    IS 'Tipo del fichero, por ejemplo video/mp4.';
COMMENT ON COLUMN contenido.tamano_bytes IS 'Tamaño del fichero.';
COMMENT ON COLUMN contenido.duracion_seg IS 'Duración del vídeo, en segundos.';
COMMENT ON COLUMN contenido.fecha_subida IS 'Cuándo se subió el contenido.';
COMMENT ON COLUMN fase.id                IS 'Identificador de la fase.';
COMMENT ON COLUMN fase.nombre            IS 'Nombre de la fase.';
COMMENT ON COLUMN fase.descripcion       IS 'Explicación de la fase para la clienta.';
COMMENT ON COLUMN paso.id                IS 'Identificador del paso.';
COMMENT ON COLUMN paso.fase_id           IS 'Fase a la que pertenece el paso.';
COMMENT ON COLUMN paso.orden             IS 'Posición del paso dentro de su fase.';
COMMENT ON COLUMN paso.nombre            IS 'Nombre del paso que ve la clienta.';
COMMENT ON COLUMN paso.contenido_id      IS 'Vídeo, documento o enlace que acompaña al paso.';
COMMENT ON COLUMN faq.id                 IS 'Identificador de la pregunta.';
COMMENT ON COLUMN faq.pregunta           IS 'Pregunta frecuente.';
COMMENT ON COLUMN faq.respuesta          IS 'Respuesta a la pregunta.';
COMMENT ON COLUMN faq.orden              IS 'Posición de la pregunta en la lista.';
COMMENT ON COLUMN faq.activa             IS 'Si se muestra a las clientas.';
COMMENT ON COLUMN perfil.id              IS 'Identificador del perfil.';
COMMENT ON COLUMN perfil.nombre          IS 'Nombre del perfil, por ejemplo Crèche · España → Irlanda.';
COMMENT ON COLUMN perfil.descripcion     IS 'Explicación del perfil para el equipo.';
COMMENT ON COLUMN perfil.programa_id     IS 'Programa al que va dirigido.';
COMMENT ON COLUMN perfil.pais_origen_id  IS 'País de origen al que va dirigido.';
COMMENT ON COLUMN perfil.pais_destino_id IS 'País de destino al que va dirigido.';
COMMENT ON COLUMN perfil_fase.perfil_id  IS 'Perfil que incluye la fase.';
COMMENT ON COLUMN perfil_fase.fase_id    IS 'Fase incluida en el perfil.';
