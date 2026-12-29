-- =============================================================================
-- 08 · Datos de prueba: equipo, clientas y su seguimiento
-- Todo es inventado (nombres, emails de example.com y teléfonos).
-- Las fechas son relativas a hoy, para que el panel muestre siempre clientas
-- al día, con retraso y paradas, se levante cuando se levante la base de datos.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Equipo
-- -----------------------------------------------------------------------------
INSERT INTO usuario (auth_uid, rol, nombre, ultimo_acceso) VALUES
    ('demo-admin-1', 'admin', 'Laura',  now() - interval '2 hours'),
    ('demo-admin-2', 'admin', 'Carles', now() - interval '1 day'),
    ('demo-admin-3', 'admin', 'Marta',  now() - interval '3 days');

-- -----------------------------------------------------------------------------
-- Ficha de cada clienta de prueba. Tabla temporal: solo existe mientras se
-- ejecuta este fichero y sirve para generar el resto de filas.
--   dias_alta      → hace cuántos días empezó
--   pasos_hechos   → cuántos pasos de su recorrido ha terminado
--   dias_en_paso   → cuántos días lleva en el paso actual
--   dias_en_estado → hace cuántos días dejó de estar activa (vacío si lo está)
-- -----------------------------------------------------------------------------
CREATE TEMP TABLE demo_clienta (
    crm_id         text PRIMARY KEY,
    nombre         text,
    apellidos      text,
    telefono       text,
    perfil         text,
    estado         text,
    nivel_ingles   text,
    titulacion     text,
    responsable    text,
    con_login      boolean,
    dias_alta      integer,
    pasos_hechos   integer,
    dias_en_paso   integer,
    dias_en_estado integer
);

INSERT INTO demo_clienta VALUES
    -- Crèche: al día, en la entrevista, parada, colocada y recién llegada
    ('CRM-0001', 'Lucía',  'Martín Vega',    '+34 600 000 001', 'Crèche · España → Irlanda',     'activa',   'B2', 'Técnica en Educación Infantil', 'Carles', true,   20,   3,  5, NULL),
    ('CRM-0002', 'Elena',  'García Soler',   '+34 600 000 002', 'Crèche · España → Irlanda',     'activa',   'C1', 'Grado en Educación Infantil',   'Carles', true,   75,   9, 12, NULL),
    ('CRM-0003', 'Paula',  'Sánchez Mora',   '+34 600 000 003', 'Crèche · España → Irlanda',     'activa',   'B2', 'Técnica en Educación Infantil', 'Marta',  true,  120,   9, 60, NULL),
    ('CRM-0004', 'Sara',   'López Prieto',   '+34 600 000 004', 'Crèche · España → Irlanda',     'colocada', 'C1', 'Grado en Educación Infantil',   'Marta',  true,  200, 999,  5,    5),
    ('CRM-0005', 'Inés',   'Moreno Gil',     NULL,              'Crèche · España → Irlanda',     'activa',   'B1', NULL,                            NULL,     false,   2,   0,  2, NULL),
    -- Primaria y secundaria: papeles, certificado de inglés, espera del TC, pausada y búsqueda
    ('CRM-0006', 'Irene',  'Romero Pastor',  '+34 600 000 006', 'Primaria · España → Irlanda',   'activa',   'C1', 'Grado en Educación Primaria',   'Carles', true,   30,   2, 25, NULL),
    ('CRM-0007', 'Clara',  'Navarro Ruiz',   '+34 600 000 007', 'Primaria · España → Irlanda',   'activa',   'B2', 'Grado en Educación Primaria',   'Carles', true,  100,   4, 70, NULL),
    ('CRM-0008', 'Nuria',  'Torres Blanco',  '+34 600 000 008', 'Secundaria · España → Irlanda', 'activa',   'C1', 'Máster en Profesorado',         'Marta',  true,  160,   8, 50, NULL),
    ('CRM-0009', 'Andrea', 'Ruiz Campos',    '+34 600 000 009', 'Secundaria · España → Irlanda', 'pausada',  'C1', 'Máster en Profesorado',         'Marta',  true,  140,   5, 45,   40),
    ('CRM-0010', 'Carmen', 'Díaz Ortega',    '+34 600 000 010', 'Primaria · España → Irlanda',   'activa',   'C2', 'Grado en Educación Primaria',   'Carles', true,  240,  15, 12, NULL),
    -- Noruega
    ('CRM-0011', 'Laia',   'Puig Ferrer',    '+34 600 000 011', 'Primaria · España → Noruega',   'activa',   'B2', 'Grado en Educación Primaria',   'Marta',  true,   40,   3, 20, NULL),
    -- Baja: se anonimiza al final del fichero
    ('CRM-0012', 'Rocío',  'Iglesias Peña',  '+34 600 000 012', 'Crèche · España → Irlanda',     'baja',     'B2', 'Técnica en Educación Infantil', 'Carles', true,   90,   6, 30,   10),
    -- Más clientas para las métricas (#83): al menos 5 con recorrido abierto en cada
    -- perfil, más colocadas y bajas. Crèche: necesita un empujón, buscando piso con retraso,
    -- colocada y una baja sin haber sido colocada.
    ('CRM-0013', 'Alba',     'Herrero Cano',    '+34 600 000 013', 'Crèche · España → Irlanda',     'activa',   'B2', 'Técnica en Educación Infantil', 'Laura',  true,  100,   7, 10, NULL),
    ('CRM-0014', 'Beatriz',  'Molina Ríos',     '+34 600 000 014', 'Crèche · España → Irlanda',     'activa',   'C1', 'Grado en Educación Infantil',   'Laura',  true,  150,  10, 40, NULL),
    ('CRM-0015', 'Cristina', 'Vidal Sanz',      '+34 600 000 015', 'Crèche · España → Irlanda',     'colocada', 'C1', 'Grado en Educación Infantil',   'Laura',  true,  260, 999, 20,   20),
    ('CRM-0016', 'Diana',    'Cabrera León',    '+34 600 000 016', 'Crèche · España → Irlanda',     'baja',     'B1', 'Técnica en Educación Infantil', 'Marta',  true,   60,   3, 25,   15),
    -- Primaria en Irlanda: certificado de inglés, candidaturas con retraso, espera del TC
    -- (va lenta, aunque sin contar su pausa) y una colocada que luego pidió la baja
    ('CRM-0017', 'Eva',      'Ramos Fuentes',   '+34 600 000 017', 'Primaria · España → Irlanda',   'activa',   'C1', 'Grado en Educación Primaria',   'Laura',  true,   50,   4, 10, NULL),
    ('CRM-0018', 'Fátima',   'Benítez Lara',    '+34 600 000 018', 'Primaria · España → Irlanda',   'activa',   'C2', 'Grado en Educación Primaria',   'Marta',  true,  210,  13, 35, NULL),
    ('CRM-0019', 'Gloria',   'Serrano Calvo',   '+34 600 000 019', 'Primaria · España → Irlanda',   'activa',   'C1', 'Grado en Educación Primaria',   'Carles', true,  260,   8, 160, NULL),
    ('CRM-0020', 'Helena',   'Castro Rubio',    '+34 600 000 020', 'Primaria · España → Irlanda',   'baja',     'C1', 'Grado en Educación Primaria',   'Laura',  true,  300, 999, 40,   10),
    -- Secundaria: papeles, solicitud al TC (va lenta), CV rechazado, pausada y colocada
    ('CRM-0021', 'Julia',    'Ortiz Medina',    '+34 600 000 021', 'Secundaria · España → Irlanda', 'activa',   'C1', 'Máster en Profesorado',         'Laura',  true,   25,   2, 20, NULL),
    ('CRM-0022', 'Lorena',   'Gil Morales',     '+34 600 000 022', 'Secundaria · España → Irlanda', 'activa',   'C2', 'Máster en Profesorado',         'Carles', true,  310,   6, 10, NULL),
    ('CRM-0023', 'María',    'Delgado Rey',     '+34 600 000 023', 'Secundaria · España → Irlanda', 'activa',   'C1', 'Máster en Profesorado',         'Marta',  true,  200,  10, 20, NULL),
    ('CRM-0024', 'Noelia',   'Lozano Vera',     '+34 600 000 024', 'Secundaria · España → Irlanda', 'pausada',  'C1', 'Máster en Profesorado',         'Laura',  true,  170,   9, 30,   20),
    ('CRM-0025', 'Olga',     'Méndez Soto',     '+34 600 000 025', 'Secundaria · España → Irlanda', 'colocada', 'C1', 'Máster en Profesorado',         'Carles', true,  330, 999, 60,   60),
    -- Noruega: recién llegadas, reconocimiento del título con retraso, candidaturas
    -- y una baja sin haber sido colocada
    ('CRM-0026', 'Patricia', 'Cruz Ibáñez',     '+34 600 000 026', 'Primaria · España → Noruega',   'activa',   'B2', 'Grado en Educación Primaria',   'Laura',  true,   10,   1,  8, NULL),
    ('CRM-0027', 'Raquel',   'Marín Esteban',   '+34 600 000 027', 'Primaria · España → Noruega',   'activa',   'C1', 'Grado en Educación Primaria',   'Carles', true,  120,   4, 100, NULL),
    ('CRM-0028', 'Silvia',   'Pascual Nieto',   '+34 600 000 028', 'Primaria · España → Noruega',   'activa',   'B2', 'Grado en Educación Primaria',   'Marta',  true,  160,   9, 15, NULL),
    ('CRM-0029', 'Teresa',   'Vargas Rojas',    NULL,              'Primaria · España → Noruega',   'activa',   'C1', 'Grado en Educación Primaria',   'Laura',  false,   3,   0,  3, NULL),
    ('CRM-0030', 'Valeria',  'Santos Arias',    '+34 600 000 030', 'Primaria · España → Noruega',   'baja',     'B1', 'Grado en Educación Primaria',   'Carles', true,  100,   5, 40,   30),
    -- Sin perfil todavía: el perfil solo da su programa y su destino (ver al final)
    ('CRM-0031', 'Yolanda',  'Fernández Gómez', NULL,              'Crèche · España → Irlanda',     'activa',   'B2', 'Grado en Educación Infantil',   'Marta',  false,   1,   0,  1, NULL),
    -- Dos colocadas más, para los resultados: una en menos de 3 meses y otra que
    -- empezó hace más de un año
    ('CRM-0032', 'Zoe',      'Aguilar Bravo',   '+34 600 000 032', 'Primaria · España → Noruega',   'colocada', 'C1', 'Grado en Educación Primaria',   'Marta',  true,  200, 999, 120, 120),
    ('CRM-0033', 'Ainhoa',   'Etxeberria Sola', '+34 600 000 033', 'Crèche · España → Irlanda',     'colocada', 'C1', 'Grado en Educación Infantil',   'Carles', true,  420, 999, 90,   90);

-- -----------------------------------------------------------------------------
-- Logins de las clientas
-- -----------------------------------------------------------------------------
INSERT INTO usuario (auth_uid, rol, ultimo_acceso)
SELECT 'demo-' || lower(d.crm_id), 'clienta', now() - make_interval(days => least(d.dias_en_paso, 7))
FROM demo_clienta AS d
WHERE d.con_login
ORDER BY d.crm_id;

-- -----------------------------------------------------------------------------
-- Clientas y sus datos personales
-- -----------------------------------------------------------------------------
INSERT INTO cliente (usuario_id, responsable_id, estado, programa_id, pais_origen_id, pais_destino_id,
                     nivel_ingles, titulacion, crm_id, fecha_alta)
SELECT u.id, r.id, d.estado, pf.programa_id, pf.pais_origen_id, pf.pais_destino_id,
       d.nivel_ingles, d.titulacion, d.crm_id, current_date - d.dias_alta
FROM demo_clienta AS d
JOIN perfil AS pf ON pf.nombre = d.perfil
LEFT JOIN usuario AS u ON u.auth_uid = 'demo-' || lower(d.crm_id)
LEFT JOIN usuario AS r ON r.nombre = d.responsable
ORDER BY d.crm_id;

INSERT INTO cliente_contacto (cliente_id, nombre, apellidos, email, telefono)
SELECT c.id, d.nombre, d.apellidos,
       lower(translate(d.nombre, 'áéíóúÁÉÍÓÚ', 'aeiouAEIOU')) || '.' || lower(d.crm_id) || '@example.com',
       d.telefono
FROM demo_clienta AS d
JOIN cliente AS c ON c.crm_id = d.crm_id;

-- Todas empiezan activas el día de su alta; algunas cambiaron después.
INSERT INTO cambio_estado (cliente_id, estado, fecha, registrado_en)
SELECT c.id, 'activa', c.fecha_alta, c.fecha_alta
FROM cliente AS c
ORDER BY c.id;

INSERT INTO cambio_estado (cliente_id, estado, fecha, registrado_en)
SELECT c.id, d.estado, current_date - d.dias_en_estado, current_date - d.dias_en_estado
FROM demo_clienta AS d
JOIN cliente AS c ON c.crm_id = d.crm_id
WHERE d.estado <> 'activa'
ORDER BY c.id;

-- -----------------------------------------------------------------------------
-- Asignación del perfil (las colocadas y las bajas la tienen cerrada)
-- -----------------------------------------------------------------------------
INSERT INTO asignacion (cliente_id, perfil_id, fecha_inicio, fecha_fin)
SELECT c.id, pf.id, c.fecha_alta,
       CASE WHEN d.estado IN ('colocada', 'baja') THEN current_date - d.dias_en_estado END
FROM demo_clienta AS d
JOIN cliente AS c ON c.crm_id = d.crm_id
JOIN perfil AS pf ON pf.nombre = d.perfil;

-- Las fases de cada recorrido: las de su perfil.
INSERT INTO asignacion_fase (asignacion_id, fase_id, orden)
SELECT a.id, pfa.fase_id, pfa.orden
FROM asignacion AS a
JOIN perfil_fase AS pfa ON pfa.perfil_id = a.perfil_id;

-- -----------------------------------------------------------------------------
-- Tareas: todos los pasos del perfil, numerados en el orden del recorrido.
-- Los primeros pasos_hechos quedan hechos, con fechas repartidas desde el alta;
-- el siguiente, en curso desde hace dias_en_paso días; el resto, pendientes.
-- -----------------------------------------------------------------------------
INSERT INTO tarea_cliente (asignacion_id, paso_id, estado, fecha_inicio, fecha_fin, fecha_registro)
WITH recorrido AS (
    SELECT
        a.id                AS asignacion_id,
        p.id                AS paso_id,
        d.dias_alta,
        d.dias_en_paso,
        least(d.pasos_hechos, count(*) OVER (PARTITION BY a.id)) AS hechos,
        row_number() OVER (PARTITION BY a.id ORDER BY pfa.orden, pfa.fase_id, p.orden) AS n
    FROM demo_clienta AS d
    JOIN cliente     AS c   ON c.crm_id = d.crm_id
    JOIN asignacion  AS a   ON a.cliente_id = c.id
    JOIN perfil_fase AS pfa ON pfa.perfil_id = a.perfil_id
    JOIN paso        AS p   ON p.fase_id = pfa.fase_id
),
fechas AS (
    SELECT r.*,
           -- Día (contado desde el alta) en que terminó el paso n.
           ((r.dias_alta - r.dias_en_paso) * r.n / greatest(r.hechos, 1))::integer       AS dia_fin,
           ((r.dias_alta - r.dias_en_paso) * (r.n - 1) / greatest(r.hechos, 1))::integer AS dia_inicio
    FROM recorrido AS r
)
SELECT
    f.asignacion_id,
    f.paso_id,
    CASE WHEN f.n <= f.hechos THEN 'hecha'
         WHEN f.n =  f.hechos + 1 THEN 'en_curso'
         ELSE 'pendiente' END,
    CASE WHEN f.n <= f.hechos THEN current_date - f.dias_alta + f.dia_inicio
         WHEN f.n =  f.hechos + 1 THEN current_date - f.dias_en_paso END,
    CASE WHEN f.n <= f.hechos THEN current_date - f.dias_alta + f.dia_fin END,
    -- Se marca en la app un día después de terminarlo.
    CASE WHEN f.n <= f.hechos THEN (current_date - f.dias_alta + f.dia_fin + 1)::timestamptz END
FROM fechas AS f;

-- Un paso omitido: a Carmen no le pidieron más papeles en el Teaching Council.
UPDATE tarea_cliente AS t
SET estado = 'omitida', fecha_inicio = NULL, fecha_fin = NULL, fecha_registro = NULL
FROM asignacion AS a, cliente AS c, paso AS p
WHERE t.asignacion_id = a.id AND a.cliente_id = c.id AND t.paso_id = p.id
  AND c.crm_id = 'CRM-0010' AND p.nombre = 'Responde si te piden más papeles';

-- Dos fases en paralelo: mientras Nuria espera al Teaching Council, prepara el CV.
UPDATE tarea_cliente AS t
SET estado = 'en_curso', fecha_inicio = anterior.fecha_fin
FROM asignacion AS a, cliente AS c, paso AS p, fase AS f,
     tarea_cliente AS anterior, paso AS pa
WHERE t.asignacion_id = a.id AND a.cliente_id = c.id
  AND t.paso_id = p.id AND p.fase_id = f.id
  AND anterior.asignacion_id = a.id AND anterior.paso_id = pa.id
  AND c.crm_id = 'CRM-0008' AND f.nombre = 'CV y carta' AND p.orden = 1
  AND pa.nombre = 'Envía la solicitud al Teaching Council';

-- -----------------------------------------------------------------------------
-- Documentos: el CV de quien ya lo subió (aceptado) o lo está subiendo (pendiente)
-- -----------------------------------------------------------------------------
INSERT INTO documento (cliente_id, tarea_cliente_id, ruta_bucket, nombre_original, tipo_mime,
                       tamano_bytes, subido_en, estado, revisado_por, revisado_en)
SELECT c.id, t.id,
       'clientas/' || c.id || '/cv.pdf', 'CV ' || cc.nombre || '.pdf', 'application/pdf', 250000,
       coalesce(t.fecha_fin, current_date)::timestamptz,
       CASE WHEN t.estado = 'hecha' THEN 'aceptado' ELSE 'pendiente' END,
       CASE WHEN t.estado = 'hecha' THEN c.responsable_id END,
       CASE WHEN t.estado = 'hecha' THEN (t.fecha_fin + 1)::timestamptz END
FROM tarea_cliente AS t
JOIN paso             AS p  ON p.id = t.paso_id
JOIN asignacion       AS a  ON a.id = t.asignacion_id
JOIN cliente          AS c  ON c.id = a.cliente_id
JOIN cliente_contacto AS cc ON cc.cliente_id = c.id
WHERE p.nombre = 'Subir tu CV'
  AND t.estado IN ('hecha', 'en_curso');

-- Un documento sin paso: un certificado de antecedentes que subió Nuria.
INSERT INTO documento (cliente_id, ruta_bucket, nombre_original, tipo_mime, tamano_bytes, subido_en)
SELECT c.id, 'clientas/' || c.id || '/antecedentes.pdf', 'Certificado de antecedentes.pdf',
       'application/pdf', 180000, now() - interval '4 days'
FROM cliente AS c
WHERE c.crm_id = 'CRM-0008';

-- -----------------------------------------------------------------------------
-- Casos que no salen de una sola fila (#83)
-- -----------------------------------------------------------------------------

-- Gloria estuvo en pausa un mes y volvió: sus días en pausa no cuentan en el ritmo.
INSERT INTO cambio_estado (cliente_id, estado, fecha, registrado_en)
SELECT c.id, cambio.estado, current_date - cambio.dias, current_date - cambio.dias
FROM cliente AS c,
     (VALUES ('pausada', 120), ('activa', 90)) AS cambio (estado, dias)
WHERE c.crm_id = 'CRM-0019';

-- Helena se colocó y, un mes después, pidió la baja: cuenta como que terminó, no
-- como abandono. Su recorrido se cerró el día en que la colocaron.
INSERT INTO cambio_estado (cliente_id, estado, fecha, registrado_en)
SELECT c.id, 'colocada', current_date - 40, current_date - 40
FROM cliente AS c
WHERE c.crm_id = 'CRM-0020';

UPDATE asignacion SET fecha_fin = current_date - 40
WHERE cliente_id = (SELECT id FROM cliente WHERE crm_id = 'CRM-0020');

-- A María le rechazaron el CV y todavía no ha subido otro.
UPDATE documento AS d
SET estado = 'rechazado', subido_en = now() - interval '7 days',
    revisado_por = c.responsable_id, revisado_en = now() - interval '5 days',
    comentario_revision = 'Falta la experiencia en prácticas y la foto no es profesional.'
FROM cliente AS c
WHERE d.cliente_id = c.id AND c.crm_id = 'CRM-0023' AND d.nombre_original LIKE 'CV %';

-- Yolanda se acaba de dar de alta y todavía no tiene perfil.
DELETE FROM asignacion
WHERE cliente_id = (SELECT id FROM cliente WHERE crm_id = 'CRM-0031');

-- -----------------------------------------------------------------------------
-- Bajas (Rocío, Diana, Helena y Valeria): se borran sus datos personales, su
-- login y sus documentos, y se vacían crm_id, objetivo y titulacion. Su recorrido
-- se queda cerrado y anónimo, para las métricas.
-- -----------------------------------------------------------------------------
CREATE TEMP TABLE demo_baja AS
SELECT id, usuario_id FROM cliente WHERE estado = 'baja';

DELETE FROM cliente_contacto WHERE cliente_id IN (SELECT id FROM demo_baja);

DELETE FROM documento WHERE cliente_id IN (SELECT id FROM demo_baja);

-- Al borrar su usuario, cliente.usuario_id se vacía solo (ON DELETE SET NULL).
DELETE FROM usuario WHERE id IN (SELECT usuario_id FROM demo_baja);

UPDATE cliente SET crm_id = NULL, objetivo = NULL, titulacion = NULL
WHERE id IN (SELECT id FROM demo_baja);

DROP TABLE demo_baja;

DROP TABLE demo_clienta;
