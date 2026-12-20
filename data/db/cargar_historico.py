"""Carga en la base de datos LOCAL el CSV real de la empresa.

Sustituye el histórico inventado de historico_paso por el del CSV y recalcula
los plazos de duracion_normal. El CSV es de la empresa y nunca se sube al
repositorio: guárdalo en data/raw/, que git ignora.

Requisitos: la base de datos levantada con `docker compose up -d`.

Uso (desde la raíz del repositorio):
    python data/db/cargar_historico.py                 # el único .csv de data/raw/
    python data/db/cargar_historico.py ruta/al/fichero.csv

Para volver al histórico inventado: docker compose down -v && docker compose up -d
"""

import csv
import subprocess
import sys
from pathlib import Path

CARPETA_RAW = Path(__file__).resolve().parents[1] / "raw"

COLUMNAS = {
    "profe",
    "programa",
    "paso",
    "fecha",
    "fiabilidad",
    "tiempo_desde_que_empezo",
}
PROGRAMAS = {"crèche", "primaria y secundaria"}
FIABILIDADES = {"alta", "media", "baja"}
TIEMPOS = {"menos de 3 meses", "de 3 a 6 meses", "de 6 a 12 meses", "más de 12 meses"}

# psql dentro del contenedor, con el usuario y la base de datos de su entorno.
PSQL = [
    "docker",
    "compose",
    "exec",
    "-T",
    "db",
    "sh",
    "-c",
    'psql -v ON_ERROR_STOP=1 -q -U "$POSTGRES_USER" -d "$POSTGRES_DB"',
]


def elegir_csv(argumentos: list[str]) -> Path:
    if argumentos:
        return Path(argumentos[0])
    ficheros = sorted(CARPETA_RAW.glob("*.csv"))
    if len(ficheros) != 1:
        sys.exit(
            f"Pon un único .csv en {CARPETA_RAW} o indica la ruta del fichero "
            f"(encontrados: {len(ficheros)})."
        )
    return ficheros[0]


def leer_csv(ruta: Path) -> list[dict[str, str]]:
    """Lee el CSV y comprueba columnas y valores antes de tocar la base de datos."""
    with ruta.open(encoding="utf-8-sig", newline="") as fichero:
        lector = csv.DictReader(fichero)
        faltan = COLUMNAS - set(lector.fieldnames or [])
        if faltan:
            sys.exit(f"Faltan columnas en el CSV: {', '.join(sorted(faltan))}")
        filas = list(lector)

    errores = []
    for numero, fila in enumerate(filas, start=2):  # la línea 1 es la cabecera
        if fila["programa"] not in PROGRAMAS:
            errores.append(f"línea {numero}: programa desconocido '{fila['programa']}'")
        if fila["fiabilidad"] not in FIABILIDADES:
            errores.append(
                f"línea {numero}: fiabilidad desconocida '{fila['fiabilidad']}'"
            )
        if fila["tiempo_desde_que_empezo"] not in TIEMPOS:
            errores.append(
                f"línea {numero}: tiempo desconocido '{fila['tiempo_desde_que_empezo']}'"
            )
    if errores:
        sys.exit("El CSV tiene valores no válidos:\n  " + "\n  ".join(errores))
    return filas


def literal(valor: str) -> str:
    """Valor de texto para SQL, con las comillas escapadas."""
    return "'" + valor.replace("'", "''") + "'"


def generar_sql(filas: list[dict[str, str]]) -> str:
    """Todo en una transacción: si algo falla, el histórico anterior se queda."""
    valores = ",\n".join(
        "("
        + ", ".join(
            literal(fila[c])
            for c in (
                "profe",
                "programa",
                "paso",
                "fecha",
                "fiabilidad",
                "tiempo_desde_que_empezo",
            )
        )
        + ")"
        for fila in filas
    )
    return f"""
BEGIN;

CREATE TEMP TABLE csv_historico (
    profe text, programa text, paso text, fecha date, fiabilidad text, tiempo text
);
INSERT INTO csv_historico VALUES
{valores};

-- Cada paso del CSV tiene que existir como hito.
DO $$
DECLARE
    sin_hito text;
BEGIN
    SELECT string_agg(DISTINCT c.paso, ', ') INTO sin_hito
    FROM csv_historico AS c
    LEFT JOIN hito AS h ON h.nombre = c.paso
    WHERE h.id IS NULL;
    IF sin_hito IS NOT NULL THEN
        RAISE EXCEPTION 'Pasos del CSV que no existen como hito: %', sin_hito;
    END IF;
END $$;

DELETE FROM historico_paso;

INSERT INTO historico_paso (profe, programa, hito_id, fecha, fiabilidad, tiempo_desde_que_empezo)
SELECT c.profe, c.programa, h.id, c.fecha, c.fiabilidad, c.tiempo
FROM csv_historico AS c
JOIN hito AS h ON h.nombre = c.paso;

-- Plazos de duracion_normal con el histórico real.
SELECT recalcular_duracion_normal();

COMMIT;
"""


def main() -> None:
    # La consola de Windows no siempre usa UTF-8: así los acentos no rompen el script.
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    ruta = elegir_csv(sys.argv[1:])
    filas = leer_csv(ruta)
    resultado = subprocess.run(
        PSQL, input=generar_sql(filas), text=True, encoding="utf-8"
    )
    if resultado.returncode != 0:
        sys.exit("No se ha cargado nada: el histórico anterior sigue igual.")
    profes = len({fila["profe"] for fila in filas})
    print(f"Cargadas {len(filas)} filas de {profes} profes desde {ruta.name}.")


if __name__ == "__main__":
    main()
