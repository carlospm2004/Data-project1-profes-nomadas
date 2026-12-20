-- =============================================================================
-- 05 · Plazos
-- historico_paso  → fechas de los hitos de profes pasadas (estructura del CSV
--                   de la empresa; en el repositorio solo hay datos inventados)
-- duracion_normal → vista con lo que se suele tardar entre dos hitos
-- =============================================================================

-- Una fila por profe y hito alcanzado. No guarda inicio, que es la fecha de
-- "Empieza con nosotras".
CREATE TABLE historico_paso (
    id          integer  GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    profe       text     NOT NULL,                    -- código anónimo: "Profe 1316"
    programa    text     NOT NULL,
    hito_id     smallint NOT NULL REFERENCES hito (id),
    fecha       date     NOT NULL,
    fiabilidad  text     NOT NULL,
    -- Cuánto tiempo se ha podido observar a la profe. No se puede calcular,
    -- porque las fechas del CSV están desplazadas.
    tiempo_desde_que_empezo  text  NOT NULL,
    CONSTRAINT historico_paso_hito_unico UNIQUE (profe, hito_id),
    -- Como en el CSV: primaria y secundaria vienen juntas.
    CONSTRAINT historico_paso_programa_valido CHECK (
        programa IN ('crèche', 'primaria y secundaria')
    ),
    CONSTRAINT historico_paso_fiabilidad_valida CHECK (fiabilidad IN ('alta', 'media', 'baja')),
    CONSTRAINT historico_paso_tiempo_valido CHECK (
        tiempo_desde_que_empezo IN (
            'menos de 3 meses', 'de 3 a 6 meses', 'de 6 a 12 meses', 'más de 12 meses'
        )
    )
);

COMMENT ON TABLE  historico_paso            IS 'Histórico de hitos de profes pasadas, con la estructura del CSV de la empresa.';
COMMENT ON COLUMN historico_paso.profe      IS 'Código anónimo de la profe, sin nombre.';
COMMENT ON COLUMN historico_paso.programa   IS 'Programa tal como viene en el CSV; primaria y secundaria van juntas.';
COMMENT ON COLUMN historico_paso.tiempo_desde_que_empezo IS 'Tiempo que se ha podido observar a la profe; sirve para no confundir a quien empezó hace poco con quien se ha atascado.';
COMMENT ON COLUMN historico_paso.fiabilidad IS 'Fiabilidad de la fecha; las de fiabilidad baja no cuentan en los plazos.';

-- Días que se suelen tardar entre dos hitos, por programa. Se calcula sola a
-- partir de historico_paso cada vez que se consulta.
--   · Cada par de hitos de una misma profe es un tramo, si el segundo va
--     después en el proceso (hito.orden). Si sus fechas están al revés (en el
--     CSV hay hitos fuera de orden), el tramo no cuenta.
--   · No entran las fechas con fiabilidad baja.
--   · "primaria y secundaria" se reparte a los dos programas, con los mismos plazos.
CREATE VIEW duracion_normal AS
WITH tramo AS (
    SELECT
        desde.programa,
        desde.hito_id              AS hito_desde_id,
        hasta.hito_id              AS hito_hasta_id,
        hasta.fecha - desde.fecha  AS dias
    FROM historico_paso AS desde
    JOIN hito           AS hd ON hd.id = desde.hito_id
    JOIN historico_paso AS hasta
      ON  hasta.profe = desde.profe
      AND hasta.fecha >= desde.fecha
    JOIN hito           AS hh ON hh.id = hasta.hito_id AND hh.orden > hd.orden
    WHERE desde.fiabilidad <> 'baja'
      AND hasta.fiabilidad <> 'baja'
)
SELECT
    p.id                                                                 AS programa_id,
    t.hito_desde_id,
    t.hito_hasta_id,
    percentile_cont(0.25) WITHIN GROUP (ORDER BY t.dias)::numeric(6, 1)  AS dias_p25,
    percentile_cont(0.50) WITHIN GROUP (ORDER BY t.dias)::numeric(6, 1)  AS dias_mediana,
    percentile_cont(0.75) WITHIN GROUP (ORDER BY t.dias)::numeric(6, 1)  AS dias_p75,
    percentile_cont(0.90) WITHIN GROUP (ORDER BY t.dias)::numeric(6, 1)  AS dias_p90,
    count(*)                                                             AS muestras
FROM tramo AS t
JOIN programa AS p
  ON  p.nombre = t.programa
  OR (t.programa = 'primaria y secundaria' AND p.nombre IN ('primaria', 'secundaria'))
GROUP BY p.id, t.hito_desde_id, t.hito_hasta_id;

COMMENT ON VIEW   duracion_normal          IS 'Días que se suelen tardar entre dos hitos, por programa, calculados del histórico.';
COMMENT ON COLUMN duracion_normal.dias_p75 IS 'Por encima, aviso naranja.';
COMMENT ON COLUMN duracion_normal.dias_p90 IS 'Por encima, aviso rojo.';
COMMENT ON COLUMN duracion_normal.muestras IS 'Número de profes con las que se ha calculado el tramo.';
