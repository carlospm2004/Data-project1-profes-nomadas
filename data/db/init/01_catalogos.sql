-- =============================================================================
-- 01 · Catálogos
-- Listas fijas que usan el resto de tablas. Abrir un país, un programa o un
-- hito nuevo es añadir una fila, sin cambiar la estructura.
-- =============================================================================

-- Países, tanto de origen de las clientas como de destino.
CREATE TABLE pais (
    id          smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo_iso  char(2)  NOT NULL UNIQUE,  -- ISO 3166-1 alfa-2: IE, ES, NO
    nombre      text     NOT NULL,
    CONSTRAINT pais_codigo_iso_mayusculas CHECK (codigo_iso ~ '^[A-Z]{2}$')
);

COMMENT ON TABLE  pais            IS 'Países de origen y de destino de las clientas.';
COMMENT ON COLUMN pais.codigo_iso IS 'Código ISO 3166-1 alfa-2, en mayúsculas.';

-- Tipos de centro o programa educativo.
CREATE TABLE programa (
    id      smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre  text     NOT NULL UNIQUE  -- crèche, primaria, secundaria
);

COMMENT ON TABLE programa IS 'Tipos de centro: crèche, primaria, secundaria.';

-- Hitos del proceso que tienen histórico de plazos. Un paso de un recorrido
-- puede apuntar a un hito para comparar a la clienta con lo normal.
CREATE TABLE hito (
    id       smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre   text     NOT NULL,
    pais_id  smallint REFERENCES pais (id),  -- vacío si es común a todos los países
    orden    smallint NOT NULL,              -- posición en el proceso
    CONSTRAINT hito_orden_positivo CHECK (orden > 0),
    -- El mismo nombre no se repite en un país, ni entre los hitos comunes.
    CONSTRAINT hito_nombre_pais_unico UNIQUE NULLS NOT DISTINCT (nombre, pais_id)
);

COMMENT ON TABLE  hito         IS 'Hitos del proceso con histórico de plazos.';
COMMENT ON COLUMN hito.orden   IS 'Posición del hito en el proceso. Los plazos solo se calculan de un hito a otro posterior; los equivalentes de distintos países comparten número.';
COMMENT ON COLUMN hito.pais_id IS 'País del hito; vacío si es común a todos los países.';

-- Resto de columnas, para el diccionario de datos (docs/modelo-de-datos/).
COMMENT ON COLUMN pais.id         IS 'Identificador del país.';
COMMENT ON COLUMN pais.nombre     IS 'Nombre del país en español.';
COMMENT ON COLUMN programa.id     IS 'Identificador del programa.';
COMMENT ON COLUMN programa.nombre IS 'Tipo de centro: crèche, primaria o secundaria.';
COMMENT ON COLUMN hito.id         IS 'Identificador del hito.';
COMMENT ON COLUMN hito.nombre     IS 'Nombre del hito, igual que en el CSV del histórico.';
