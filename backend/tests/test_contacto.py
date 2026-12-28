"""Tests de la API de contacto (backend/app/contacto.py). Los números son inventados."""

import pytest


def whatsapp(cliente) -> str | None:
    r = cliente.get("/api/contacto")
    assert r.status_code == 200
    return r.json()["whatsapp"]


@pytest.mark.parametrize(
    "configurado", ["+34600000000", "+34 600 000 000", " +34 (600) 000-000 "]
)
def test_da_el_numero_solo_con_cifras(cliente, monkeypatch, configurado):
    monkeypatch.setenv("WHATSAPP_NUMERO", configurado)
    assert whatsapp(cliente) == "34600000000"


def test_sin_configurar_va_vacio(cliente, monkeypatch):
    monkeypatch.delenv("WHATSAPP_NUMERO", raising=False)
    assert whatsapp(cliente) is None


@pytest.mark.parametrize(
    "configurado",
    ["", "  ", "600 000 000", "0034600000000", "+34 600", "+34 600 00O 000", "+" * 9],
)
def test_un_numero_que_no_vale_va_vacio(cliente, monkeypatch, configurado):
    """Mejor sin botón que con uno que abre el chat de otra persona."""
    monkeypatch.setenv("WHATSAPP_NUMERO", configurado)
    assert whatsapp(cliente) is None
