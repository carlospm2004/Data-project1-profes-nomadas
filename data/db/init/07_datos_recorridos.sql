-- =============================================================================
-- 07 · Datos de prueba: catálogos y recorridos
-- Todo es inventado. Los recorridos de Irlanda siguen el proceso que explicó
-- la empresa en la presentación del reto; Noruega es un ejemplo para comprobar
-- que abrir un país nuevo solo requiere filas nuevas.
-- Las filas se enlazan por nombre (no por id) para que el fichero se lea mejor.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Catálogos
-- -----------------------------------------------------------------------------
INSERT INTO pais (codigo_iso, nombre) VALUES
    ('IE', 'Irlanda'),
    ('NO', 'Noruega'),
    ('ES', 'España');

INSERT INTO programa (nombre) VALUES
    ('crèche'),
    ('primaria'),
    ('secundaria');

-- Hitos del CSV de la empresa, más el equivalente para Noruega.
-- Los comunes no llevan país; los propios de un país, sí.
-- El orden sirve para los dos programas: crèche no pasa por el Teaching
-- Council, y primaria y secundaria no tienen "Primer contacto con crèches".
INSERT INTO hito (nombre, pais_id, orden)
SELECT h.nombre, p.id, h.orden
FROM (VALUES
    ('Empieza con nosotras',                   NULL, 1),
    ('Primer contacto con crèches',            NULL, 2),
    ('Envía la solicitud al Teaching Council', 'IE', 3),
    ('Recibe su número del Teaching Council',  'IE', 4),
    ('Primera entrevista',                     NULL, 5),
    ('Primera oferta',                         NULL, 6),
    ('Llega a Irlanda',                        'IE', 7),
    ('Llega a Noruega',                        'NO', 7),
    ('Empieza a trabajar',                     NULL, 8)
) AS h (nombre, pais, orden)
LEFT JOIN pais AS p ON p.codigo_iso = h.pais;

-- -----------------------------------------------------------------------------
-- Contenidos (las rutas del bucket son de ejemplo)
-- -----------------------------------------------------------------------------
INSERT INTO contenido (tipo, titulo, ruta_bucket, url_externa, tipo_mime, tamano_bytes, duracion_seg) VALUES
    ('video',     'Cómo funciona el acompañamiento',     'contenidos/videos/bienvenida.mp4',       NULL, 'video/mp4',       48000000, 420),
    ('video',     'Cómo es trabajar en una crèche',      'contenidos/videos/creche-irlanda.mp4',   NULL, 'video/mp4',       65000000, 610),
    ('video',     'El CV y la carta al estilo irlandés', 'contenidos/videos/cv-irlanda.mp4',       NULL, 'video/mp4',       52000000, 540),
    ('documento', 'Plantilla de CV',                     'contenidos/plantillas/cv.docx',          NULL, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 35000, NULL),
    ('documento', 'Guía de la solicitud al Teaching Council', 'contenidos/guias/teaching-council.pdf', NULL, 'application/pdf', 900000, NULL),
    ('enlace',    'Web del Teaching Council',            NULL, 'https://www.teachingcouncil.ie',   NULL, NULL, NULL),
    ('enlace',    'Reconocimiento del título en Noruega', NULL, 'https://www.udir.no',             NULL, NULL, NULL);

-- -----------------------------------------------------------------------------
-- Fases
-- -----------------------------------------------------------------------------
INSERT INTO fase (nombre, descripcion, pais_id)
SELECT f.nombre, f.descripcion, p.id
FROM (VALUES
    -- Comunes a todos los países
    ('Punto de partida',     'Conoce el proceso y cómo trabajamos.',                   NULL),
    ('CV y carta',           'Prepara el CV y la carta y espera a que los revisemos.', NULL),
    ('Búsqueda en centros',  'Envía candidaturas y haz entrevistas.',                  NULL),
    ('Oferta y papeles',     'Revisamos la oferta y presentas los papeles a tiempo.',  NULL),
    -- Irlanda
    ('Búsqueda en crèches',  'Escribe a crèches y ensaya la entrevista.',              'IE'),
    ('Mudanza a Irlanda',    'Busca piso y llega a Irlanda.',                          'IE'),
    ('Llegada a Irlanda',    'Número fiscal, cuenta en el banco y contrato.',          'IE'),
    ('Papeles para el Teaching Council', 'Título, notas, guías docentes e inglés.',    'IE'),
    ('Solicitud al Teaching Council',    'Pide el alta en el registro de docentes.',   'IE'),
    ('Espera del Teaching Council',      'Estudian tu caso y te dan el número.',       'IE'),
    ('Mudanza y alta en Educación',      'Te mudas y te dan de alta para cobrar.',     'IE'),
    -- Noruega
    ('Reconocimiento del título en Noruega', 'Pide el reconocimiento de tu título.',   'NO'),
    ('Llegada a Noruega',                    'Te mudas y empiezas a trabajar.',        'NO')
) AS f (nombre, descripcion, pais)
LEFT JOIN pais AS p ON p.codigo_iso = f.pais;

-- -----------------------------------------------------------------------------
-- Pasos de cada fase. Los días esperados son inventados: los pondrá el admin.
-- -----------------------------------------------------------------------------
INSERT INTO paso (fase_id, orden, nombre, tipo, contenido_id, hito_id, depende_de, bloqueante, dias_esperados)
SELECT f.id, s.orden, s.nombre, s.tipo, c.id, h.id, s.depende_de, s.bloqueante, s.dias_esperados
FROM (VALUES
    -- fase, orden, nombre, tipo, contenido, hito, depende_de, bloqueante, dias_esperados
    ('Punto de partida', 1, 'Empieza con nosotras', 'marcar', NULL, 'Empieza con nosotras', 'equipo', false, 3),
    ('Punto de partida', 2, 'Ver el vídeo de bienvenida', 'ver', 'Cómo funciona el acompañamiento', NULL, 'profe', false, 3),

    ('CV y carta', 1, 'Ver el vídeo del CV y la carta', 'ver', 'El CV y la carta al estilo irlandés', NULL, 'profe', false, 3),
    ('CV y carta', 2, 'Subir tu CV',                    'subir', 'Plantilla de CV', NULL, 'profe', false, 7),
    ('CV y carta', 3, 'Subir tu carta',                 'subir', NULL, NULL, 'profe', false, 7),
    ('CV y carta', 4, 'Revisamos tu CV y tu carta',     'marcar', NULL, NULL, 'equipo', true, 5),

    ('Búsqueda en centros', 1, 'Envía candidaturas a centros', 'marcar', NULL, NULL, 'profe', false, 30),
    ('Búsqueda en centros', 2, 'Primera entrevista',           'marcar', NULL, 'Primera entrevista', 'externo', false, 30),

    ('Oferta y papeles', 1, 'Primera oferta',              'marcar', NULL, 'Primera oferta', 'externo', false, 21),
    ('Oferta y papeles', 2, 'Revisamos la oferta contigo', 'marcar', NULL, NULL, 'equipo', false, 2),
    ('Oferta y papeles', 3, 'Presenta los papeles',        'subir',  NULL, NULL, 'profe', true, 14),

    ('Búsqueda en crèches', 1, 'Ver el vídeo sobre las crèches', 'ver', 'Cómo es trabajar en una crèche', NULL, 'profe', false, 3),
    ('Búsqueda en crèches', 2, 'Primer contacto con crèches',    'marcar', NULL, 'Primer contacto con crèches', 'profe', false, 21),
    ('Búsqueda en crèches', 3, 'Ensayo de entrevista',           'marcar', NULL, NULL, 'equipo', false, 7),
    ('Búsqueda en crèches', 4, 'Primera entrevista',             'marcar', NULL, 'Primera entrevista', 'externo', false, 30),

    ('Mudanza a Irlanda', 1, 'Busca piso',                  'marcar', NULL, NULL, 'profe', false, 30),
    ('Mudanza a Irlanda', 2, 'Revisamos el piso contigo',   'marcar', NULL, NULL, 'equipo', false, 3),
    ('Mudanza a Irlanda', 3, 'Llega a Irlanda',             'marcar', NULL, 'Llega a Irlanda', 'profe', false, 30),

    ('Llegada a Irlanda', 1, 'Saca tu número fiscal (PPS)', 'marcar', NULL, NULL, 'externo', false, 14),
    ('Llegada a Irlanda', 2, 'Abre una cuenta en el banco', 'marcar', NULL, NULL, 'profe', false, 7),
    ('Llegada a Irlanda', 3, 'Empieza a trabajar',          'marcar', NULL, 'Empieza a trabajar', 'externo', false, 14),

    ('Papeles para el Teaching Council', 1, 'Pide el título y las notas a tu universidad', 'subir', NULL, NULL, 'externo', false, 30),
    ('Papeles para el Teaching Council', 2, 'Pide las guías docentes',                     'subir', NULL, NULL, 'externo', false, 30),
    ('Papeles para el Teaching Council', 3, 'Consigue el certificado de inglés C1',        'subir', NULL, NULL, 'profe', true, 90),

    ('Solicitud al Teaching Council', 1, 'Lee la guía de la solicitud',            'ver', 'Guía de la solicitud al Teaching Council', NULL, 'profe', false, 3),
    ('Solicitud al Teaching Council', 2, 'Envía la solicitud al Teaching Council', 'marcar', 'Web del Teaching Council', 'Envía la solicitud al Teaching Council', 'profe', true, 14),

    ('Espera del Teaching Council', 1, 'Responde si te piden más papeles',      'marcar', NULL, NULL, 'externo', false, NULL),
    ('Espera del Teaching Council', 2, 'Recibe su número del Teaching Council', 'marcar', NULL, 'Recibe su número del Teaching Council', 'externo', true, 84),

    ('Mudanza y alta en Educación', 1, 'Busca piso',             'marcar', NULL, NULL, 'profe', false, 30),
    ('Mudanza y alta en Educación', 2, 'Llega a Irlanda',        'marcar', NULL, 'Llega a Irlanda', 'profe', false, 30),
    ('Mudanza y alta en Educación', 3, 'Alta en Educación',      'marcar', NULL, NULL, 'externo', true, 21),
    ('Mudanza y alta en Educación', 4, 'Empieza a trabajar',     'marcar', NULL, 'Empieza a trabajar', 'externo', false, 14),

    ('Reconocimiento del título en Noruega', 1, 'Consulta los requisitos', 'ver', 'Reconocimiento del título en Noruega', NULL, 'profe', false, 3),
    ('Reconocimiento del título en Noruega', 2, 'Solicita el reconocimiento del título', 'subir', NULL, NULL, 'profe', true, 14),
    ('Reconocimiento del título en Noruega', 3, 'Recibe el reconocimiento',  'marcar', NULL, NULL, 'externo', true, 90),

    ('Llegada a Noruega', 1, 'Busca piso',         'marcar', NULL, NULL, 'profe', false, 30),
    ('Llegada a Noruega', 2, 'Llega a Noruega',    'marcar', NULL, 'Llega a Noruega', 'profe', false, 30),
    ('Llegada a Noruega', 3, 'Empieza a trabajar', 'marcar', NULL, 'Empieza a trabajar', 'externo', false, 14)
) AS s (fase, orden, nombre, tipo, contenido, hito, depende_de, bloqueante, dias_esperados)
JOIN fase AS f ON f.nombre = s.fase
LEFT JOIN contenido AS c ON c.titulo = s.contenido
LEFT JOIN hito AS h ON h.nombre = s.hito;

-- La profe solo ve los tiempos si el admin lo elige en el paso. Aquí, en los que dependen
-- de alguien externo y en el CV, para que el portal de prueba los enseñe.
UPDATE paso SET tiempos_visibles = true
WHERE depende_de = 'externo' OR nombre = 'Subir tu CV';

-- -----------------------------------------------------------------------------
-- Preguntas frecuentes
-- -----------------------------------------------------------------------------
INSERT INTO faq (paso_id, pregunta, respuesta, orden)
SELECT p.id, q.pregunta, q.respuesta, q.orden
FROM (VALUES
    (NULL, NULL, '¿Cuánto dura todo el proceso?',
        'Depende del programa: en crèche suele ser más corto, porque primero se busca trabajo; en primaria y secundaria hay que esperar al Teaching Council.', 1),
    (NULL, NULL, '¿Puedo hablar con el equipo si me atasco?',
        'Sí. Escríbenos por WhatsApp y te respondemos.', 2),
    ('Envía la solicitud al Teaching Council', 'Solicitud al Teaching Council', '¿Qué pasa si me piden más papeles?',
        'Es habitual. Te avisamos y te ayudamos a prepararlos.', 1),
    ('Subir tu CV', 'CV y carta', '¿En qué formato subo el CV?',
        'En PDF, usando la plantilla de este paso.', 1)
) AS q (paso, fase, pregunta, respuesta, orden)
LEFT JOIN fase AS f ON f.nombre = q.fase
LEFT JOIN paso AS p ON p.nombre = q.paso AND p.fase_id = f.id;

-- -----------------------------------------------------------------------------
-- Perfiles y sus fases (las que comparten orden van en paralelo)
-- -----------------------------------------------------------------------------
INSERT INTO perfil (nombre, descripcion, programa_id, pais_origen_id, pais_destino_id)
SELECT pf.nombre, pf.descripcion, pr.id, o.id, d.id
FROM (VALUES
    ('Crèche · España → Irlanda',    'Primero el trabajo, luego los papeles.',  'crèche',     'ES', 'IE'),
    ('Primaria · España → Irlanda',  'Primero el registro, luego el trabajo.',  'primaria',   'ES', 'IE'),
    ('Secundaria · España → Irlanda','Primero el registro, luego el trabajo.',  'secundaria', 'ES', 'IE'),
    ('Primaria · España → Noruega',  'Reconocimiento del título y búsqueda.',   'primaria',   'ES', 'NO')
) AS pf (nombre, descripcion, programa, origen, destino)
JOIN programa AS pr ON pr.nombre = pf.programa
JOIN pais AS o ON o.codigo_iso = pf.origen
JOIN pais AS d ON d.codigo_iso = pf.destino;

INSERT INTO perfil_fase (perfil_id, fase_id, orden)
SELECT pf.id, f.id, x.orden
FROM (VALUES
    ('Crèche · España → Irlanda', 'Punto de partida',    1),
    ('Crèche · España → Irlanda', 'CV y carta',          2),
    ('Crèche · España → Irlanda', 'Búsqueda en crèches', 3),
    ('Crèche · España → Irlanda', 'Oferta y papeles',    4),
    ('Crèche · España → Irlanda', 'Mudanza a Irlanda',   4),  -- en paralelo con la oferta
    ('Crèche · España → Irlanda', 'Llegada a Irlanda',   5),

    ('Primaria · España → Irlanda', 'Punto de partida',                 1),
    ('Primaria · España → Irlanda', 'Papeles para el Teaching Council', 2),
    ('Primaria · España → Irlanda', 'Solicitud al Teaching Council',    3),
    ('Primaria · España → Irlanda', 'Espera del Teaching Council',      4),
    ('Primaria · España → Irlanda', 'CV y carta',                       4),  -- mientras espera
    ('Primaria · España → Irlanda', 'Búsqueda en centros',              5),
    ('Primaria · España → Irlanda', 'Oferta y papeles',                 6),
    ('Primaria · España → Irlanda', 'Mudanza y alta en Educación',      7),

    ('Secundaria · España → Irlanda', 'Punto de partida',                 1),
    ('Secundaria · España → Irlanda', 'Papeles para el Teaching Council', 2),
    ('Secundaria · España → Irlanda', 'Solicitud al Teaching Council',    3),
    ('Secundaria · España → Irlanda', 'Espera del Teaching Council',      4),
    ('Secundaria · España → Irlanda', 'CV y carta',                       4),  -- mientras espera
    ('Secundaria · España → Irlanda', 'Búsqueda en centros',              5),
    ('Secundaria · España → Irlanda', 'Oferta y papeles',                 6),
    ('Secundaria · España → Irlanda', 'Mudanza y alta en Educación',      7),

    ('Primaria · España → Noruega', 'Punto de partida',                     1),
    ('Primaria · España → Noruega', 'Reconocimiento del título en Noruega', 2),
    ('Primaria · España → Noruega', 'CV y carta',                           3),
    ('Primaria · España → Noruega', 'Búsqueda en centros',                  4),
    ('Primaria · España → Noruega', 'Oferta y papeles',                     5),
    ('Primaria · España → Noruega', 'Llegada a Noruega',                    6)
) AS x (perfil, fase, orden)
JOIN perfil AS pf ON pf.nombre = x.perfil
JOIN fase AS f ON f.nombre = x.fase;
