"""Genera un histórico de plazos inventado para historico_paso.

Escribe data/db/init/09_datos_historico.sql con profes ficticias que siguen la
estructura del CSV de la empresa (programa, hito, fecha y fiabilidad), pero
con fechas inventadas a partir de rangos propios, no de los datos reales.

La semilla es fija: cada ejecución genera exactamente el mismo fichero.

Uso (desde la raíz del repositorio):
    python data/db/generar_historico.py
"""

import random
from datetime import date, timedelta
from pathlib import Path

SEMILLA = 20261220
SALIDA = Path(__file__).parent / "init" / "09_datos_historico.sql"

# Fecha máxima de cualquier hito, para que el resultado no dependa del día en
# que se ejecute el script.
FECHA_LIMITE = date(2026, 12, 1)
INICIO_MINIMO = date(2024, 1, 1)
INICIO_MAXIMO = date(2026, 9, 30)

# Recorrido de cada programa: cada hito con los días (mínimo, máximo) que se
# tarda desde el anterior. Rangos inventados por el equipo.
RECORRIDOS = {
    "crèche": [
        ("Empieza con nosotras", (0, 0)),
        ("Primer contacto con crèches", (5, 100)),
        ("Primera entrevista", (1, 25)),
        ("Primera oferta", (0, 20)),
        ("Llega a Irlanda", (10, 90)),
        ("Empieza a trabajar", (1, 10)),
    ],
    "primaria y secundaria": [
        ("Empieza con nosotras", (0, 0)),
        ("Envía la solicitud al Teaching Council", (40, 320)),
        ("Recibe su número del Teaching Council", (30, 160)),
        ("Primera oferta", (10, 120)),
    ],
}

PROFES_POR_PROGRAMA = {"crèche": 40, "primaria y secundaria": 60}

# Probabilidad de quedarse en cada hito sin llegar al siguiente.
PROBABILIDAD_ABANDONO = 0.25

# Probabilidad de que dos hitos seguidos aparezcan en orden inverso, como pasa
# en el CSV (por ejemplo, una oferta antes del número del Teaching Council).
PROBABILIDAD_DESORDEN = 0.1

FIABILIDADES = ["alta", "media", "baja"]
PESOS_FIABILIDAD = [0.86, 0.12, 0.02]


def tiempo_desde_que_empezo(inicio: date) -> str:
    """Tramo de tiempo observado, como en el CSV: desde el inicio hasta FECHA_LIMITE."""
    meses = (FECHA_LIMITE - inicio).days / 30.4
    if meses < 3:
        return "menos de 3 meses"
    if meses < 6:
        return "de 3 a 6 meses"
    if meses <= 12:
        return "de 6 a 12 meses"
    return "más de 12 meses"


def generar_profe(
    rng: random.Random, programa: str
) -> tuple[list[tuple[str, date, str]], str]:
    """Devuelve los hitos (nombre, fecha, fiabilidad) de una profe inventada y
    el tiempo que se la ha podido observar."""
    inicio = INICIO_MINIMO + timedelta(
        days=rng.randint(0, (INICIO_MAXIMO - INICIO_MINIMO).days)
    )
    hitos = []
    fecha = inicio
    for nombre, (minimo, maximo) in RECORRIDOS[programa]:
        fecha = fecha + timedelta(days=rng.randint(minimo, maximo))
        if fecha > FECHA_LIMITE:
            break
        fiabilidad = rng.choices(FIABILIDADES, PESOS_FIABILIDAD)[0]
        hitos.append((nombre, fecha, fiabilidad))
        if rng.random() < PROBABILIDAD_ABANDONO:
            break

    # Algún par de hitos seguidos con las fechas intercambiadas (nunca el primero).
    for i in range(2, len(hitos)):
        if rng.random() < PROBABILIDAD_DESORDEN:
            anterior, actual = hitos[i - 1], hitos[i]
            hitos[i - 1] = (anterior[0], actual[1], anterior[2])
            hitos[i] = (actual[0], anterior[1], actual[2])
    return hitos, tiempo_desde_que_empezo(inicio)


def generar_sql() -> str:
    rng = random.Random(SEMILLA)
    filas = []
    numero = 1
    for programa, total in PROFES_POR_PROGRAMA.items():
        for _ in range(total):
            # Prefijo D (de "demo") para que no coincida con ningún código real.
            profe = f"Profe D{numero:03d}"
            numero += 1
            hitos, tiempo = generar_profe(rng, programa)
            for hito, fecha, fiabilidad in hitos:
                filas.append(
                    f"    ('{profe}', '{programa}', '{hito}', '{fecha}', "
                    f"'{fiabilidad}', '{tiempo}')"
                )

    cabecera = [
        "-- =============================================================================",
        "-- 09 · Datos de prueba: histórico de plazos (INVENTADO)",
        "-- Generado por data/db/generar_historico.py. No editar a mano: cambia el",
        "-- script y vuelve a ejecutarlo.",
        "-- Estructura del CSV de la empresa, con profes y fechas ficticias.",
        "-- =============================================================================",
        "",
        "INSERT INTO historico_paso (profe, programa, hito_id, fecha, fiabilidad, "
        "tiempo_desde_que_empezo)",
        "SELECT v.profe, v.programa, h.id, v.fecha::date, v.fiabilidad, v.tiempo",
        "FROM (VALUES",
    ]
    pie = [
        ") AS v (profe, programa, hito, fecha, fiabilidad, tiempo)",
        "JOIN hito AS h ON h.nombre = v.hito;",
        "",
        "-- Calcula los plazos de duracion_normal con este histórico.",
        "SELECT recalcular_duracion_normal();",
        "",
    ]
    return "\n".join(cabecera + [",\n".join(filas)] + pie)


def main() -> None:
    sql = generar_sql()
    SALIDA.write_text(sql, encoding="utf-8", newline="\n")
    print(f"Escrito {SALIDA.name}: {sql.count('Profe D')} filas")


if __name__ == "__main__":
    main()
