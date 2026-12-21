"""Tests de la API de perfiles (backend/app/perfiles.py).

Usan los datos de prueba: España (id 3) → Irlanda (id 1), programa crèche (id 1).
Lo que crean lleva el prefijo [test] y se borra al acabar (conftest.py).
"""

from tests.conftest import PREFIJO, conectar

IRLANDA, NORUEGA, ESPANA = 1, 2, 3
PERFIL = {
    "nombre": PREFIJO + "Perfil",
    "programa_id": 1,
    "pais_origen_id": ESPANA,
    "pais_destino_id": IRLANDA,
}


def fase_de(pais_id: int | None) -> int:
    """Una fase de los datos de prueba de ese país (None: común)."""
    with conectar() as conexion:
        return conexion.execute(
            "SELECT id FROM fase WHERE pais_id IS NOT DISTINCT FROM %s ORDER BY id LIMIT 1",
            (pais_id,),
        ).fetchone()[0]


def crear(cliente, **datos) -> dict:
    r = cliente.post("/api/perfiles", json={**PERFIL, **datos})
    assert r.status_code == 201, r.text
    return r.json()


def test_crear_perfil_con_fases_en_paralelo(cliente):
    comun, irlanda = fase_de(None), fase_de(IRLANDA)
    perfil = crear(
        cliente,
        fases=[{"fase_id": irlanda, "orden": 2}, {"fase_id": comun, "orden": 1}],
    )
    assert perfil["activo"] is True
    assert perfil["programa"] == "crèche"
    assert (perfil["origen"], perfil["destino"]) == ("España", "Irlanda")
    assert [f["id"] for f in perfil["fases"]] == [comun, irlanda]
    assert perfil["total_fases"] == 2 and perfil["clientas_activas"] == 0


def test_dos_fases_pueden_compartir_orden(cliente):
    perfil = crear(
        cliente,
        fases=[
            {"fase_id": fase_de(None), "orden": 1},
            {"fase_id": fase_de(IRLANDA), "orden": 1},
        ],
    )
    assert [f["orden"] for f in perfil["fases"]] == [1, 1]


def test_perfil_sin_fases(cliente):
    assert crear(cliente)["fases"] == []


def test_perfil_con_datos_no_validos(cliente):
    assert (
        cliente.post("/api/perfiles", json={**PERFIL, "nombre": " "}).status_code == 422
    )
    assert (
        cliente.post("/api/perfiles", json={**PERFIL, "programa_id": 99}).status_code
        == 422
    )
    assert (
        cliente.post("/api/perfiles", json={**PERFIL, "pais_origen_id": 99}).status_code
        == 422
    )
    sin_destino = {k: v for k, v in PERFIL.items() if k != "pais_destino_id"}
    assert cliente.post("/api/perfiles", json=sin_destino).status_code == 422


def test_fases_no_validas(cliente):
    comun = fase_de(None)
    casos = [
        [{"fase_id": comun, "orden": 1}, {"fase_id": comun, "orden": 2}],  # repetida
        [{"fase_id": 999999, "orden": 1}],  # no existe
        [{"fase_id": comun, "orden": 0}],  # orden no positivo
    ]
    for fases in casos:
        assert (
            cliente.post("/api/perfiles", json={**PERFIL, "fases": fases}).status_code
            == 422
        )


def test_no_se_mezclan_fases_de_otro_pais(cliente):
    r = cliente.post(
        "/api/perfiles",
        json={**PERFIL, "fases": [{"fase_id": fase_de(NORUEGA), "orden": 1}]},
    )
    assert r.status_code == 422
    assert "otro país" in r.json()["detail"]


def test_cambiar_las_fases(cliente):
    perfil = crear(cliente, fases=[{"fase_id": fase_de(None), "orden": 1}])
    r = cliente.patch(
        f"/api/perfiles/{perfil['id']}",
        json={"fases": [{"fase_id": fase_de(IRLANDA), "orden": 1}]},
    )
    assert r.status_code == 200
    assert [f["id"] for f in r.json()["fases"]] == [fase_de(IRLANDA)]


def test_cambiar_destino_y_fases_a_la_vez(cliente):
    perfil = crear(cliente, fases=[{"fase_id": fase_de(IRLANDA), "orden": 1}])
    r = cliente.patch(
        f"/api/perfiles/{perfil['id']}",
        json={
            "pais_destino_id": NORUEGA,
            "fases": [{"fase_id": fase_de(NORUEGA), "orden": 1}],
        },
    )
    assert r.status_code == 200
    assert r.json()["destino"] == "Noruega"
    assert [f["id"] for f in r.json()["fases"]] == [fase_de(NORUEGA)]


def test_si_algo_falla_no_se_cambia_nada(cliente):
    perfil = crear(cliente, fases=[{"fase_id": fase_de(None), "orden": 1}])
    r = cliente.patch(
        f"/api/perfiles/{perfil['id']}",
        json={
            "nombre": PREFIJO + "Otro",
            "fases": [{"fase_id": fase_de(NORUEGA), "orden": 1}],
        },
    )
    assert r.status_code == 422
    despues = cliente.get(f"/api/perfiles/{perfil['id']}").json()
    assert despues["nombre"] == PREFIJO + "Perfil"
    assert [f["id"] for f in despues["fases"]] == [fase_de(None)]


def test_desactivar_y_editar(cliente):
    perfil = crear(cliente)
    r = cliente.patch(
        f"/api/perfiles/{perfil['id']}",
        json={"activo": False, "descripcion": "Retirado"},
    )
    assert r.status_code == 200
    assert r.json()["activo"] is False
    assert r.json()["descripcion"] == "Retirado"
    assert r.json()["nombre"] == PREFIJO + "Perfil"


def test_campos_obligatorios_no_se_vacian(cliente):
    perfil = crear(cliente)
    url = f"/api/perfiles/{perfil['id']}"
    assert cliente.patch(url, json={"fases": None}).status_code == 422
    assert (
        cliente.patch(
            f"/api/perfiles/{perfil['id']}", json={"activo": None}
        ).status_code
        == 422
    )
    assert (
        cliente.patch(f"/api/perfiles/{perfil['id']}", json={"nombre": ""}).status_code
        == 422
    )


def test_cambiar_de_destino_con_fases_del_anterior(cliente):
    perfil = crear(cliente, fases=[{"fase_id": fase_de(IRLANDA), "orden": 1}])
    r = cliente.patch(
        f"/api/perfiles/{perfil['id']}", json={"pais_destino_id": NORUEGA}
    )
    assert r.status_code == 422
    assert cliente.get(f"/api/perfiles/{perfil['id']}").json()["destino"] == "Irlanda"


def test_borrar_perfil_sin_clientas(cliente):
    perfil = crear(cliente, fases=[{"fase_id": fase_de(None), "orden": 1}])
    assert cliente.delete(f"/api/perfiles/{perfil['id']}").status_code == 204
    assert cliente.get(f"/api/perfiles/{perfil['id']}").status_code == 404


def test_no_se_borra_un_perfil_que_han_tenido_clientas(cliente):
    r = cliente.delete("/api/perfiles/1")
    assert r.status_code == 409
    assert "Desactívalo" in r.json()["detail"]


def test_listado_activos_primero(cliente):
    crear(cliente, nombre=PREFIJO + "AAA inactivo")
    inactivo = [
        p
        for p in cliente.get("/api/perfiles").json()
        if p["nombre"] == PREFIJO + "AAA inactivo"
    ][0]
    cliente.patch(f"/api/perfiles/{inactivo['id']}", json={"activo": False})
    activos = [p["activo"] for p in cliente.get("/api/perfiles").json()]
    assert activos == sorted(activos, reverse=True)


def test_perfil_que_no_existe(cliente):
    assert cliente.get("/api/perfiles/999999").status_code == 404
    assert cliente.patch("/api/perfiles/999999", json={}).status_code == 404
    assert (
        cliente.put("/api/perfiles/999999/fases", json={"fases": []}).status_code == 404
    )
    assert cliente.delete("/api/perfiles/999999").status_code == 404


def test_programas_para_elegir(cliente):
    assert [p["nombre"] for p in cliente.get("/api/programas").json()] == [
        "crèche",
        "primaria",
        "secundaria",
    ]
