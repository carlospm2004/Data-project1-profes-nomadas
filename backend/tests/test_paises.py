"""Tests de la API de países (backend/app/paises.py).

Usan los datos de prueba de data/db/init/ (Irlanda, Noruega y España).
"""


def resumen(cliente) -> dict[str, dict]:
    r = cliente.get("/api/paises/resumen")
    assert r.status_code == 200
    return {pais["codigo_iso"]: pais for pais in r.json()}


def test_resumen_trae_todos_los_paises(cliente):
    paises = resumen(cliente)
    total = cliente.get("/api/paises").json()
    assert set(paises) == {pais["codigo_iso"] for pais in total}


def test_clientas_de_destino_por_estado(cliente):
    estados = resumen(cliente)["IE"]["clientas_destino"]
    assert set(estados) == {"activa", "pausada", "colocada", "baja"}
    assert sum(estados.values()) > 0


def test_un_pais_solo_de_origen_no_tiene_recorridos(cliente):
    espana = resumen(cliente)["ES"]
    assert espana["clientas_origen"] > 0
    assert sum(espana["clientas_destino"].values()) == 0
    assert espana["perfiles"] == []


def test_los_recorridos_llevan_sus_fases_en_orden(cliente):
    for perfil in resumen(cliente)["IE"]["perfiles"]:
        ordenes = [fase["orden"] for fase in perfil["fases"]]
        assert ordenes == sorted(ordenes)
        assert all(fase["pasos"] >= 0 for fase in perfil["fases"])


def test_primero_los_paises_con_mas_clientas(cliente):
    r = cliente.get("/api/paises/resumen").json()
    totales = [sum(pais["clientas_destino"].values()) for pais in r]
    assert totales == sorted(totales, reverse=True)
