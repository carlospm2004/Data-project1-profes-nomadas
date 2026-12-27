"""Tests de los estados de una clienta y de su historial (cambio_estado)."""

import psycopg
import pytest

from tests.conftest import conectar


def test_los_datos_de_prueba_tienen_su_historial():
    """El primer cambio es el alta; el último coincide con cliente.estado."""
    with conectar() as db:
        filas = db.execute(
            """
            SELECT c.id, c.estado, c.fecha_alta,
                   array_agg(ce.estado ORDER BY ce.fecha, ce.id) AS estados,
                   min(ce.fecha) AS primera
            FROM cliente c LEFT JOIN cambio_estado ce ON ce.cliente_id = c.id
            GROUP BY c.id
            """
        ).fetchall()
    assert filas
    for _, estado, fecha_alta, estados, primera in filas:
        assert estados[0] == "activa" and estados[-1] == estado
        assert primera == fecha_alta


def test_las_colocadas_y_las_bajas_tienen_el_recorrido_cerrado():
    with conectar() as db:
        abiertas = db.execute(
            "SELECT c.id FROM cliente c JOIN asignacion a ON a.cliente_id = c.id"
            " WHERE c.estado IN ('colocada', 'baja') AND a.fecha_fin IS NULL"
        ).fetchall()
    assert abiertas == []


def test_la_base_de_datos_rechaza_otros_estados():
    with conectar() as db:
        with pytest.raises(psycopg.errors.CheckViolation) as error:
            db.execute(
                "INSERT INTO cambio_estado (cliente_id, estado, fecha)"
                " SELECT min(id), 'dormida', current_date FROM cliente"
            )
        assert error.value.diag.constraint_name == "cambio_estado_estado_valido"
