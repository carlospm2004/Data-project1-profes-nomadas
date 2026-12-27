-- =============================================================================
-- 02 · Usuarios y clientas
-- Los datos personales de las clientas van solo en cliente_contacto, para
-- poder borrarlos de una vez si piden la baja (RGPD). Las contraseñas no se
-- guardan: el login lo gestiona Identity Platform.
-- =============================================================================

-- Cuentas de acceso a la webapp: equipo de Profes Nómadas y clientas.
CREATE TABLE usuario (
    id             integer     GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    auth_uid       text        NOT NULL UNIQUE,  -- id del usuario en Identity Platform
    rol            text        NOT NULL,
    nombre         text,                         -- solo para el equipo
    activo         boolean     NOT NULL DEFAULT true,
    ultimo_acceso  timestamptz,
    creado_en      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT usuario_rol_valido CHECK (rol IN ('admin', 'clienta')),
    -- El equipo necesita nombre (para mostrar quién es el responsable); las
    -- clientas no lo llevan aquí, porque su nombre va en cliente_contacto.
    CONSTRAINT usuario_nombre_segun_rol CHECK (
        (rol = 'clienta' AND nombre IS NULL) OR (rol <> 'clienta' AND nombre IS NOT NULL)
    )
);

COMMENT ON TABLE  usuario          IS 'Cuentas de acceso: equipo y clientas. Sin contraseñas.';
COMMENT ON COLUMN usuario.auth_uid IS 'Identificador del usuario en Identity Platform.';
COMMENT ON COLUMN usuario.nombre   IS 'Nombre de la persona del equipo; vacío en las clientas.';

-- Una fila por clienta, sin datos personales.
CREATE TABLE cliente (
    id                     integer  GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- Si se borra el usuario (una baja, o alguien que deja el equipo), la
    -- clienta se queda sin login o sin responsable, pero no se borra.
    usuario_id             integer  UNIQUE REFERENCES usuario (id) ON DELETE SET NULL,  -- su login
    responsable_id         integer  REFERENCES usuario (id) ON DELETE SET NULL,         -- quién la lleva
    estado                 text     NOT NULL DEFAULT 'activa',
    programa_id            smallint NOT NULL REFERENCES programa (id),
    pais_origen_id         smallint NOT NULL REFERENCES pais (id),
    pais_destino_id        smallint NOT NULL REFERENCES pais (id),
    nivel_ingles           text,
    titulacion             text,
    objetivo               text,                                     -- comentario libre sobre qué busca
    crm_id                 text     UNIQUE,                          -- su ficha en el CRM
    fecha_alta             date     NOT NULL DEFAULT current_date,
    fecha_prevista_salida  date,
    CONSTRAINT cliente_estado_valido CHECK (estado IN ('activa', 'pausada', 'colocada', 'baja')),
    CONSTRAINT cliente_nivel_ingles_valido CHECK (
        nivel_ingles IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')
    )
);

COMMENT ON TABLE  cliente                IS 'Clientas, sin datos personales.';
COMMENT ON COLUMN cliente.programa_id    IS 'Tipo de centro que busca; sirve para asignarle un perfil.';
COMMENT ON COLUMN cliente.responsable_id IS 'Usuario del equipo que lleva a la clienta.';
COMMENT ON COLUMN cliente.crm_id         IS 'Identificador de la clienta en el CRM.';

-- Una fila por cada cambio de estado, con la primera el día del alta. cliente.estado
-- dice cómo está hoy y esta tabla, cómo ha ido pasando: la API guarda los dos a la
-- vez. Sin datos personales, así que se conserva en una baja.
CREATE TABLE cambio_estado (
    id             integer     GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cliente_id     integer     NOT NULL REFERENCES cliente (id) ON DELETE CASCADE,
    estado         text        NOT NULL,
    fecha          date        NOT NULL,                -- el día real, no el que se apunta
    registrado_en  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT cambio_estado_estado_valido CHECK (
        estado IN ('activa', 'pausada', 'colocada', 'baja')
    )
);

COMMENT ON TABLE  cambio_estado       IS 'Cada cambio de estado de una clienta, con su fecha. Se conserva en una baja.';
COMMENT ON COLUMN cambio_estado.fecha IS 'Día real del cambio. El estado dura hasta el cambio siguiente.';

-- Datos personales de cada clienta (relación 1 a 1 con cliente).
-- Se borran solos si se borra la clienta.
CREATE TABLE cliente_contacto (
    cliente_id  integer PRIMARY KEY REFERENCES cliente (id) ON DELETE CASCADE,
    nombre      text    NOT NULL,
    apellidos   text    NOT NULL,
    email       text    NOT NULL,
    telefono    text
);

-- Un email no se repite, sin distinguir mayúsculas (Ana@... y ana@... son el mismo).
CREATE UNIQUE INDEX cliente_contacto_email_unico ON cliente_contacto (lower(email));

COMMENT ON TABLE cliente_contacto IS 'Datos personales de las clientas. Se borran en una baja (RGPD).';

-- Resto de columnas, para el diccionario de datos (docs/modelo-de-datos/).
COMMENT ON COLUMN usuario.id                    IS 'Identificador del usuario.';
COMMENT ON COLUMN usuario.rol                   IS 'Qué puede hacer en la app: admin (todo el equipo, con los mismos derechos) o clienta.';
COMMENT ON COLUMN usuario.activo                IS 'Si puede entrar en la app; para quitar acceso sin borrar el usuario.';
COMMENT ON COLUMN usuario.ultimo_acceso         IS 'Última vez que entró en la app.';
COMMENT ON COLUMN usuario.creado_en             IS 'Cuándo se creó el usuario.';
COMMENT ON COLUMN cliente.id                    IS 'Identificador de la clienta.';
COMMENT ON COLUMN cliente.usuario_id            IS 'Su login en la app; vacío si aún no lo tiene o tras una baja.';
COMMENT ON COLUMN cliente.estado                IS 'Situación de la clienta: activa, pausada, colocada o baja.';
COMMENT ON COLUMN cliente.pais_origen_id        IS 'País desde el que viene; sirve para asignarle un perfil.';
COMMENT ON COLUMN cliente.pais_destino_id       IS 'País donde quiere trabajar; sirve para asignarle un perfil.';
COMMENT ON COLUMN cliente.nivel_ingles          IS 'Nivel de inglés según el MCER (A1 a C2).';
COMMENT ON COLUMN cliente.titulacion            IS 'Titulación de la clienta.';
COMMENT ON COLUMN cliente.objetivo              IS 'Qué busca la clienta, en sus palabras.';
COMMENT ON COLUMN cliente.fecha_alta            IS 'Día en que empezó con la empresa.';
COMMENT ON COLUMN cliente.fecha_prevista_salida IS 'Día en que prevé irse al país de destino.';
COMMENT ON COLUMN cambio_estado.id              IS 'Identificador del cambio.';
COMMENT ON COLUMN cambio_estado.cliente_id      IS 'Clienta que cambia de estado.';
COMMENT ON COLUMN cambio_estado.estado          IS 'Estado al que pasa: activa, pausada, colocada o baja.';
COMMENT ON COLUMN cambio_estado.registrado_en   IS 'Momento en que se apuntó en la app; puede ser posterior a fecha.';
COMMENT ON COLUMN cliente_contacto.cliente_id   IS 'Clienta a la que pertenecen estos datos; se borran con ella.';
COMMENT ON COLUMN cliente_contacto.nombre       IS 'Nombre de la clienta.';
COMMENT ON COLUMN cliente_contacto.apellidos    IS 'Apellidos de la clienta.';
COMMENT ON COLUMN cliente_contacto.email        IS 'Email de contacto; único sin distinguir mayúsculas.';
COMMENT ON COLUMN cliente_contacto.telefono     IS 'Teléfono de contacto.';
