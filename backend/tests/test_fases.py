"""Tests de la API de fases y pasos (backend/app/fases.py).

Lo que crean lleva el prefijo [test] y se borra al acabar (conftest.py).
Para los casos de "ya lo usan las clientas" tiran de los datos de prueba.
"""

import pytest

from tests.conftest import PREFIJO, conectar

PASO = {"nombre": PREFIJO + "Paso", "tipo": "marcar", "depende_de": "profe"}


def crear_fase(cliente, **datos) -> dict:
    r = cliente.post("/api/fases", json={"nombre": PREFIJO + "Fase", **datos})
    assert r.status_code == 201, r.text
    return r.json()


def crear_pasos(cliente, fase_id: int, nombres: list[str]) -> list[dict]:
    pasos = []
    for nombre in nombres:
        r = cliente.post(f"/api/fases/{fase_id}/pasos", json={**PASO, "nombre": nombre})
        assert r.status_code == 201, r.text
        pasos.append(r.json())
    return pasos


def nombres_en_orden(cliente, fase_id: int) -> list[str]:
    return [
        paso["nombre"] for paso in cliente.get(f"/api/fases/{fase_id}").json()["pasos"]
    ]


def una_de_los_datos(sql: str) -> int:
    with conectar() as conexion:
        return conexion.execute(sql).fetchone()[0]


# --- Fases ---


def test_crear_fase_y_verla(cliente):
    fase = crear_fase(cliente, descripcion="  Para probar  ", pais_id=1)
    assert fase["descripcion"] == "Para probar"
    assert fase["pais"] == "Irlanda"
    assert fase["pasos"] == [] and fase["perfiles"] == []
    listado = cliente.get("/api/fases").json()
    assert fase["id"] in [f["id"] for f in listado]


def test_una_fase_sin_pais_es_comun(cliente):
    assert crear_fase(cliente)["pais"] is None


def test_fase_sin_nombre(cliente):
    r = cliente.post("/api/fases", json={"nombre": "   "})
    assert r.status_code == 422
    assert r.json()["detail"] == "El nombre no puede estar vacío."


def test_fase_con_pais_que_no_existe(cliente):
    r = cliente.post("/api/fases", json={"nombre": PREFIJO + "Fase", "pais_id": 999})
    assert r.status_code == 422


def test_editar_fase_y_quitarle_el_pais(cliente):
    fase = crear_fase(cliente, pais_id=1)
    r = cliente.patch(
        f"/api/fases/{fase['id']}", json={"nombre": PREFIJO + "Otra", "pais_id": None}
    )
    assert r.status_code == 200
    assert r.json()["nombre"] == PREFIJO + "Otra"
    assert r.json()["pais"] is None


def test_editar_solo_la_descripcion_no_toca_el_resto(cliente):
    fase = crear_fase(cliente, pais_id=1)
    r = cliente.patch(f"/api/fases/{fase['id']}", json={"descripcion": "Nueva"})
    assert r.json()["pais_id"] == 1
    assert r.json()["nombre"] == PREFIJO + "Fase"


def test_fase_que_no_existe(cliente):
    assert cliente.get("/api/fases/999999").status_code == 404
    assert cliente.patch("/api/fases/999999", json={}).status_code == 404
    assert cliente.delete("/api/fases/999999").status_code == 404


def test_borrar_fase_con_sus_pasos(cliente):
    fase = crear_fase(cliente)
    crear_pasos(cliente, fase["id"], [PREFIJO + "A", PREFIJO + "B"])
    assert cliente.delete(f"/api/fases/{fase['id']}").status_code == 204
    assert cliente.get(f"/api/fases/{fase['id']}").status_code == 404


def test_no_se_borra_una_fase_que_usa_un_perfil(cliente):
    fase_id = una_de_los_datos("SELECT fase_id FROM perfil_fase LIMIT 1")
    r = cliente.delete(f"/api/fases/{fase_id}")
    assert r.status_code == 409
    assert "perfil" in r.json()["detail"]


def test_la_fase_dice_que_perfiles_la_usan(cliente):
    fase_id = una_de_los_datos(
        "SELECT fase_id FROM perfil_fase GROUP BY fase_id HAVING count(*) > 1 LIMIT 1"
    )
    fase = cliente.get(f"/api/fases/{fase_id}").json()
    assert fase["total_perfiles"] == len(fase["perfiles"]) > 1


# --- Pasos ---


def test_los_pasos_nuevos_van_al_final(cliente):
    fase = crear_fase(cliente)
    pasos = crear_pasos(
        cliente, fase["id"], [PREFIJO + "A", PREFIJO + "B", PREFIJO + "C"]
    )
    assert [paso["orden"] for paso in pasos] == [1, 2, 3]


def test_paso_con_contenido_e_hito(cliente):
    fase = crear_fase(cliente)
    r = cliente.post(
        f"/api/fases/{fase['id']}/pasos",
        json={
            **PASO,
            "tipo": "ver",
            "contenido_id": 1,
            "hito_id": 1,
            "dias_esperados": 7,
        },
    )
    assert r.status_code == 201
    paso = r.json()
    assert paso["contenido"] and paso["hito"]
    assert paso["dias_esperados"] == 7 and paso["tareas"] == 0


def test_paso_con_datos_no_validos(cliente):
    fase = crear_fase(cliente)
    url = f"/api/fases/{fase['id']}/pasos"
    assert cliente.post(url, json={**PASO, "tipo": "leer"}).status_code == 422
    assert cliente.post(url, json={**PASO, "depende_de": "nadie"}).status_code == 422
    assert cliente.post(url, json={**PASO, "dias_esperados": 0}).status_code == 422
    assert cliente.post(url, json={**PASO, "nombre": ""}).status_code == 422
    assert cliente.post(url, json={**PASO, "contenido_id": 999999}).status_code == 422
    assert cliente.post(url, json={"nombre": PREFIJO + "Paso"}).status_code == 422


def test_paso_en_una_fase_que_no_existe(cliente):
    assert cliente.post("/api/fases/999999/pasos", json=PASO).status_code == 404


def test_editar_paso_y_quitarle_el_contenido(cliente):
    fase = crear_fase(cliente)
    paso = cliente.post(
        f"/api/fases/{fase['id']}/pasos", json={**PASO, "contenido_id": 1}
    ).json()
    r = cliente.patch(
        f"/api/pasos/{paso['id']}", json={"bloqueante": True, "contenido_id": None}
    )
    assert r.status_code == 200
    assert r.json()["bloqueante"] is True
    assert r.json()["contenido_id"] is None
    assert r.json()["tipo"] == "marcar"


def test_un_paso_no_se_queda_sin_tipo(cliente):
    fase = crear_fase(cliente)
    (paso,) = crear_pasos(cliente, fase["id"], [PREFIJO + "A"])
    assert (
        cliente.patch(f"/api/pasos/{paso['id']}", json={"tipo": None}).status_code
        == 422
    )


def test_reordenar_pasos(cliente):
    fase = crear_fase(cliente)
    a, b, c = crear_pasos(
        cliente, fase["id"], [PREFIJO + "A", PREFIJO + "B", PREFIJO + "C"]
    )
    r = cliente.put(
        f"/api/fases/{fase['id']}/orden", json={"pasos": [c["id"], a["id"], b["id"]]}
    )
    assert r.status_code == 200
    assert [p["nombre"] for p in r.json()["pasos"]] == [
        PREFIJO + "C",
        PREFIJO + "A",
        PREFIJO + "B",
    ]
    assert [p["orden"] for p in r.json()["pasos"]] == [1, 2, 3]


def test_el_orden_tiene_que_llevar_todos_los_pasos(cliente):
    fase = crear_fase(cliente)
    a, b = crear_pasos(cliente, fase["id"], [PREFIJO + "A", PREFIJO + "B"])
    url = f"/api/fases/{fase['id']}/orden"
    assert cliente.put(url, json={"pasos": [a["id"]]}).status_code == 422
    assert cliente.put(url, json={"pasos": [a["id"], a["id"]]}).status_code == 422
    assert (
        cliente.put(url, json={"pasos": [a["id"], b["id"], 999999]}).status_code == 422
    )
    assert nombres_en_orden(cliente, fase["id"]) == [PREFIJO + "A", PREFIJO + "B"]


def test_borrar_un_paso_sube_los_de_detras(cliente):
    fase = crear_fase(cliente)
    a, b, c = crear_pasos(
        cliente, fase["id"], [PREFIJO + "A", PREFIJO + "B", PREFIJO + "C"]
    )
    r = cliente.delete(f"/api/pasos/{a['id']}")
    assert r.status_code == 200
    assert r.json() == {"retirado": False, "conservan": []}
    pasos = cliente.get(f"/api/fases/{fase['id']}").json()["pasos"]
    assert [(p["nombre"], p["orden"]) for p in pasos] == [
        (PREFIJO + "B", 1),
        (PREFIJO + "C", 2),
    ]


def test_quitar_un_paso_que_tienen_clientas_pide_elegirlas(cliente):
    paso_id = una_de_los_datos(
        "SELECT t.paso_id FROM tarea_cliente t"
        " JOIN asignacion a ON a.id = t.asignacion_id AND a.fecha_fin IS NULL"
        " WHERE t.estado IN ('pendiente', 'en_curso') LIMIT 1"
    )
    r = cliente.delete(f"/api/pasos/{paso_id}")
    assert r.status_code == 422
    assert "elige" in r.json()["detail"]


def test_paso_que_no_existe(cliente):
    assert cliente.patch("/api/pasos/999999", json={}).status_code == 404
    assert cliente.delete("/api/pasos/999999").status_code == 404


def test_hitos_para_elegir(cliente):
    hitos = cliente.get("/api/hitos").json()
    assert hitos and {"id", "nombre", "pais"} <= set(hitos[0])


# --- País de una fase que ya está en perfiles ---


def test_no_se_cambia_a_otro_pais_una_fase_de_un_perfil(cliente):
    # "Búsqueda en crèches" es de Irlanda y la lleva un perfil a Irlanda.
    fase_id = una_de_los_datos(
        "SELECT pf.fase_id FROM perfil_fase pf JOIN fase ON fase.id = pf.fase_id"
        " WHERE fase.pais_id = 1 LIMIT 1"
    )
    r = cliente.patch(f"/api/fases/{fase_id}", json={"pais_id": 2})
    assert r.status_code == 422
    assert "perfil" in r.json()["detail"]
    assert cliente.get(f"/api/fases/{fase_id}").json()["pais_id"] == 1


def test_una_fase_de_un_perfil_si_puede_pasar_a_comun(cliente):
    fase = crear_fase(cliente, pais_id=1)
    perfil = cliente.post(
        "/api/perfiles",
        json={
            "nombre": PREFIJO + "Perfil",
            "programa_id": 1,
            "pais_origen_id": 3,
            "pais_destino_id": 1,
            "fases": [{"fase_id": fase["id"], "orden": 1}],
        },
    ).json()
    r = cliente.patch(f"/api/fases/{fase['id']}", json={"pais_id": None})
    assert r.status_code == 200
    # Y de común puede volver al país de destino del perfil, pero no a otro.
    assert (
        cliente.patch(f"/api/fases/{fase['id']}", json={"pais_id": 1}).status_code
        == 200
    )
    assert (
        cliente.patch(f"/api/fases/{fase['id']}", json={"pais_id": 2}).status_code
        == 422
    )
    assert (
        cliente.get(f"/api/perfiles/{perfil['id']}").json()["fases"][0]["pais"]
        == "Irlanda"
    )


# --- Si la profe ve los tiempos de un paso (#66) ---


def test_un_paso_nuevo_oculta_los_tiempos_a_la_profe(cliente):
    paso = crear_pasos(cliente, crear_fase(cliente)["id"], [PREFIJO + "Uno"])[0]
    assert paso["tiempos_visibles"] is False


def test_elegir_si_la_profe_ve_los_tiempos(cliente):
    fase = crear_fase(cliente)
    paso = cliente.post(
        f"/api/fases/{fase['id']}/pasos", json={**PASO, "tiempos_visibles": True}
    ).json()
    assert paso["tiempos_visibles"] is True
    url = f"/api/pasos/{paso['id']}"
    # Editar otra cosa no lo cambia.
    r = cliente.patch(url, json={"dias_esperados": 5})
    assert r.json()["tiempos_visibles"] is True
    assert (
        cliente.patch(url, json={"tiempos_visibles": False}).json()["tiempos_visibles"]
        is False
    )
    pasos = cliente.get(f"/api/fases/{fase['id']}").json()["pasos"]
    assert [p["tiempos_visibles"] for p in pasos] == [False]


@pytest.mark.parametrize("valor", [None, "quizá", 2])
def test_tiempos_visibles_no_valido(cliente, valor):
    fase = crear_fase(cliente)
    paso = crear_pasos(cliente, fase["id"], [PREFIJO + "Uno"])[0]
    datos = {"tiempos_visibles": valor}
    assert cliente.patch(f"/api/pasos/{paso['id']}", json=datos).status_code == 422
    r = cliente.post(f"/api/fases/{fase['id']}/pasos", json={**PASO, **datos})
    assert r.status_code == 422
