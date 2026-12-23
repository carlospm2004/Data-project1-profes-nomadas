"""Tests de los roles de usuario: solo hay admin y clienta."""

import psycopg
import pytest

from tests.conftest import conectar

INSERTAR = "INSERT INTO usuario (auth_uid, rol, nombre) VALUES (%s, %s, %s)"


@pytest.mark.parametrize(("rol", "nombre"), [("admin", "Prueba"), ("clienta", None)])
def test_roles_validos(rol, nombre):
    with conectar() as db:
        db.execute(INSERTAR, ("test-rol", rol, nombre))
        db.rollback()


@pytest.mark.parametrize("rol", ["equipo", "profe", ""])
def test_la_base_de_datos_rechaza_otros_roles(rol):
    with conectar() as db:
        with pytest.raises(psycopg.errors.CheckViolation) as error:
            db.execute(INSERTAR, ("test-rol", rol, "Prueba"))
        assert error.value.diag.constraint_name == "usuario_rol_valido"
