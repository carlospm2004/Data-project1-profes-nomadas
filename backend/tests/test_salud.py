"""Test de GET /api/health, la dirección que usa Docker para saber si la API funciona."""


def test_la_api_responde(cliente):
    r = cliente.get("/api/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}
