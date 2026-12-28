"""Configuración común de los tests de la API.

Los tests usan la base de datos de verdad (docker compose up -d --wait db),
con los datos de prueba de data/db/init/. En local, las variables de conexión
se leen del .env de la raíz; en el CI, del entorno.
"""

import os
from pathlib import Path

import psycopg
import pytest
from dotenv import load_dotenv
from fastapi.testclient import TestClient

from tests import control_endpoints

load_dotenv(Path(__file__).resolve().parents[2] / ".env")
os.environ.setdefault("POSTGRES_HOST", "localhost")

# Todo lo que creen los tests lleva este prefijo en el título o el nombre,
# para borrarlo al acabar.
PREFIJO = "[test] "


def pytest_configure(config):
    """Al acabar, comprueba que ningún endpoint se queda sin test."""
    config.pluginmanager.register(control_endpoints)


@pytest.fixture
def cliente(tmp_path, monkeypatch):
    """Cliente de la API con los ficheros en una carpeta temporal."""
    monkeypatch.setenv("ALMACENAMIENTO_DIR", str(tmp_path))
    from app.main import app

    with TestClient(control_endpoints.anotar(app)) as cliente:
        yield cliente
    with conectar() as conexion:
        conexion.execute(
            "UPDATE paso SET contenido_id = NULL WHERE contenido_id IN"
            " (SELECT id FROM contenido WHERE titulo LIKE %s)",
            (PREFIJO + "%",),
        )
        conexion.execute("DELETE FROM contenido WHERE titulo LIKE %s", (PREFIJO + "%",))
        conexion.execute("DELETE FROM perfil WHERE nombre LIKE %s", (PREFIJO + "%",))
        conexion.execute(
            "DELETE FROM paso WHERE nombre LIKE %s OR fase_id IN"
            " (SELECT id FROM fase WHERE nombre LIKE %s)",
            (PREFIJO + "%", PREFIJO + "%"),
        )
        conexion.execute("DELETE FROM fase WHERE nombre LIKE %s", (PREFIJO + "%",))


def conectar() -> psycopg.Connection:
    return psycopg.connect(
        host=os.environ["POSTGRES_HOST"],
        port=os.getenv("POSTGRES_PORT", "5432"),
        dbname=os.environ["POSTGRES_DB"],
        user=os.environ["POSTGRES_USER"],
        password=os.environ["POSTGRES_PASSWORD"],
    )
