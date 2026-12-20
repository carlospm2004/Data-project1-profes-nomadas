import os
from collections.abc import Iterator

import psycopg
from psycopg.rows import dict_row


def obtener_conexion() -> Iterator[psycopg.Connection]:
    """Abre una conexión con la base de datos y la cierra al terminar la petición."""
    with psycopg.connect(
        host=os.getenv("POSTGRES_HOST", "localhost"),
        port=os.getenv("POSTGRES_PORT", "5432"),
        dbname=os.environ["POSTGRES_DB"],
        user=os.environ["POSTGRES_USER"],
        password=os.environ["POSTGRES_PASSWORD"],
        connect_timeout=5,
        row_factory=dict_row,
    ) as conexion:
        yield conexion
