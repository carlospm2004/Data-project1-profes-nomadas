"""Días en que una clienta ha estado activa.

En pausa o colocada no avanza, así que esos días no cuentan en el retraso, en el
ritmo ni en los días que lleva en un paso. Salen de cambio_estado.
"""

from datetime import date

import psycopg

# Desde cuándo y hasta cuándo no estuvo activa. Sin final si sigue así.
Parada = tuple[date, date | None]


def leer_paradas(
    conexion: psycopg.Connection, clientas: list[int]
) -> dict[int, list[Parada]]:
    """Las paradas de cada clienta. Cada estado dura hasta el cambio siguiente."""
    filas = conexion.execute(
        """
        SELECT cliente_id, estado, fecha AS desde,
               lead(fecha) OVER (PARTITION BY cliente_id ORDER BY fecha, id) AS hasta
        FROM cambio_estado
        WHERE cliente_id = ANY(%s)
        """,
        (clientas,),
    ).fetchall()
    paradas: dict[int, list[Parada]] = {id_: [] for id_ in clientas}
    for fila in filas:
        if fila["estado"] != "activa":
            paradas[fila["cliente_id"]].append((fila["desde"], fila["hasta"]))
    return paradas


def contar_dias_activa(desde: date, hasta: date, paradas: list[Parada]) -> int:
    """Los días entre dos fechas, sin los que estuvo parada."""
    dias = (hasta - desde).days
    for inicio, fin in paradas:
        dias -= max((min(fin or hasta, hasta) - max(inicio, desde)).days, 0)
    return max(dias, 0)
