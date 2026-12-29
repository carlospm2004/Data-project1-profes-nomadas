"""Tests de las versiones de un paso (#39): quién recibe un cambio y quién no.

Perfil de prueba con dos fases seguidas:
    F: F1, F2 (imprescindible), F3  →  G: G1

Tres clientas con el perfil: Ana, Bea y Cris. Al empezar, las tres tienen F1 en
curso. Cada test deja sus tareas como necesita con `poner`.
"""

from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace

import pytest

from tests.conftest import PREFIJO, conectar

FASES = {"F": (1, ["F1", "F2", "F3"]), "G": (2, ["G1"])}
CLIENTAS = ["Ana", "Bea", "Cris"]


@pytest.fixture
def perfil(cliente):
    """El perfil de prueba con las tres clientas asignadas; se borra al acabar."""
    datos = SimpleNamespace(
        api=cliente, fases={}, pasos={}, clientas={}, asignaciones={}
    )
    with conectar() as db:
        datos.perfil_id, *destino = db.execute(
            "INSERT INTO perfil (nombre, programa_id, pais_origen_id, pais_destino_id)"
            " SELECT %s, programa_id, pais_origen_id, pais_destino_id FROM perfil"
            " WHERE nombre = 'Crèche · España → Irlanda'"
            " RETURNING id, programa_id, pais_origen_id, pais_destino_id",
            (PREFIJO + "Perfil versiones",),
        ).fetchone()
        for letra, (orden, pasos) in FASES.items():
            fase_id = db.execute(
                "INSERT INTO fase (nombre) VALUES (%s) RETURNING id", (PREFIJO + letra,)
            ).fetchone()[0]
            datos.fases[letra] = fase_id
            db.execute(
                "INSERT INTO perfil_fase (perfil_id, fase_id, orden) VALUES (%s, %s, %s)",
                (datos.perfil_id, fase_id, orden),
            )
            for posicion, nombre in enumerate(pasos, start=1):
                datos.pasos[nombre] = db.execute(
                    "INSERT INTO paso (fase_id, orden, nombre, tipo, depende_de, bloqueante)"
                    " VALUES (%s, %s, %s, 'marcar', 'profe', %s) RETURNING id",
                    (fase_id, posicion, PREFIJO + nombre, nombre == "F2"),
                ).fetchone()[0]
        for nombre in CLIENTAS:
            cliente_id = db.execute(
                "INSERT INTO cliente (programa_id, pais_origen_id, pais_destino_id)"
                " VALUES (%s, %s, %s) RETURNING id",
                destino,
            ).fetchone()[0]
            db.execute(
                "INSERT INTO cliente_contacto (cliente_id, nombre, apellidos, email)"
                " VALUES (%s, %s, 'Prueba', %s)",
                (cliente_id, nombre, f"{nombre.lower()}.{cliente_id}@test.invalid"),
            )
            datos.clientas[nombre] = cliente_id
    try:
        for nombre, cliente_id in datos.clientas.items():
            r = cliente.post(
                f"/api/clientas/{cliente_id}/asignaciones",
                json={"perfil_id": datos.perfil_id},
            )
            assert r.status_code == 201
            datos.asignaciones[nombre] = r.json()["asignacion_id"]
        yield datos
    finally:
        # El perfil, las fases y los pasos (con sus copias) los borra la fixture «cliente».
        with conectar() as db:
            ids = list(datos.clientas.values())
            db.execute("DELETE FROM asignacion WHERE cliente_id = ANY(%s)", (ids,))
            db.execute("DELETE FROM cliente WHERE id = ANY(%s)", (ids,))


def poner(perfil, clienta, tareas):
    """Deja las tareas de la clienta como se indica: {"F1": "hecha", ...}."""
    with conectar() as db:
        for nombre, estado in tareas.items():
            db.execute(
                "UPDATE tarea_cliente t SET estado = %(estado)s,"
                " fecha_inicio = CASE WHEN %(estado)s = 'pendiente' THEN NULL"
                "                     ELSE current_date - 5 END,"
                " fecha_fin = CASE WHEN %(estado)s IN ('hecha', 'omitida')"
                "                  THEN current_date - 1 END"
                " FROM paso p WHERE p.id = t.paso_id AND t.asignacion_id = %(asig)s"
                " AND p.nombre = %(nombre)s",
                {
                    "estado": estado,
                    "asig": perfil.asignaciones[clienta],
                    "nombre": PREFIJO + nombre,
                },
            )


def recorrido(perfil, clienta):
    """{nombre del paso: (estado, días esperados, si es copia)} de la clienta."""
    with conectar() as db:
        filas = db.execute(
            "SELECT p.nombre, t.estado, p.dias_esperados, p.version_de IS NOT NULL"
            " FROM tarea_cliente t JOIN paso p ON p.id = t.paso_id"
            " WHERE t.asignacion_id = %s",
            (perfil.asignaciones[clienta],),
        ).fetchall()
    return {n.removeprefix(PREFIJO): (e, d, c) for n, e, d, c in filas}


def editar(perfil, paso, clientas, **cambios):
    ids = None if clientas is None else [perfil.clientas[c] for c in clientas]
    return perfil.api.patch(
        f"/api/pasos/{perfil.pasos[paso]}", json={**cambios, "clientas": ids}
    )


def nombres(perfil, ruta):
    return [c["nombre"] for c in perfil.api.get(ruta).json()]


# --- Quién tiene un paso ---


def test_quien_tiene_un_paso_pendiente_o_en_curso(perfil):
    poner(
        perfil, "Cris", {"F1": "hecha", "F2": "hecha", "F3": "hecha", "G1": "en_curso"}
    )
    afectadas = perfil.api.get(f"/api/pasos/{perfil.pasos['F2']}/clientas").json()
    assert [c["nombre"] for c in afectadas] == ["Ana Prueba", "Bea Prueba"]
    assert {c["estado_tarea"] for c in afectadas} == {"pendiente"}


def test_quien_puede_recibir_un_paso_nuevo(perfil):
    assert nombres(perfil, f"/api/fases/{perfil.fases['G']}/clientas") == [
        "Ana Prueba",
        "Bea Prueba",
        "Cris Prueba",
    ]


# --- Editar un paso ---


@pytest.mark.parametrize(
    ("reciben", "con_el_cambio"),
    [(CLIENTAS, CLIENTAS), (["Ana"], ["Ana"]), ([], [])],
    ids=["todas", "algunas", "ninguna"],
)
def test_editar_un_paso_solo_cambia_a_las_elegidas(perfil, reciben, con_el_cambio):
    r = editar(perfil, "F3", reciben, dias_esperados=7)
    assert r.status_code == 200
    assert r.json()["dias_esperados"] == 7
    for clienta in CLIENTAS:
        _, dias, es_copia = recorrido(perfil, clienta)["F3"]
        if clienta in con_el_cambio:
            assert (dias, es_copia) == (7, False)
        else:
            assert (dias, es_copia) == (None, True)


def test_si_alguna_lo_tiene_hay_que_elegir(perfil):
    r = editar(perfil, "F3", None, dias_esperados=7)
    assert r.status_code == 422
    assert "elige" in r.json()["detail"]
    assert recorrido(perfil, "Ana")["F3"][1] is None  # no ha cambiado nada


def test_solo_se_elige_entre_quien_lo_tiene(perfil):
    poner(
        perfil, "Cris", {"F1": "hecha", "F2": "hecha", "F3": "hecha", "G1": "en_curso"}
    )
    r = editar(perfil, "F3", ["Cris"], dias_esperados=7)
    assert r.status_code == 422


def test_las_tareas_hechas_no_cambian_nunca(perfil):
    poner(perfil, "Ana", {"F1": "hecha", "F2": "hecha", "F3": "en_curso"})
    poner(
        perfil, "Bea", {"F1": "hecha", "F2": "hecha", "F3": "hecha", "G1": "en_curso"}
    )
    assert editar(perfil, "F3", ["Ana"], nombre=PREFIJO + "F3").status_code == 200
    assert editar(perfil, "F3", ["Ana"], dias_esperados=4).status_code == 200
    assert recorrido(perfil, "Ana")["F3"] == ("en_curso", 4, False)
    assert recorrido(perfil, "Bea")["F3"] == ("hecha", None, True)


def test_la_copia_usa_las_preguntas_del_original(perfil):
    """Ocultar o corregir una pregunta les llega a todas, tengan la versión que tengan (#46)."""
    pregunta = perfil.api.post(
        "/api/preguntas",
        json={"pregunta": "¿Cuándo?", "respuesta": "Ya", "paso_id": perfil.pasos["F3"]},
    ).json()
    editar(perfil, "F3", ["Ana"], dias_esperados=7)  # Bea se queda con una copia

    def respuestas(clienta):
        """Lo que lee en el paso y en Dudas."""
        ruta = f"/api/clientas/{perfil.clientas[clienta]}"
        fases = perfil.api.get(f"{ruta}/recorrido").json()["fases"]
        en_el_paso = [
            p["respuesta"]
            for fase in fases
            for tarea in fase["tareas"]
            for p in tarea["preguntas"]
            if tarea["nombre"] == PREFIJO + "F3"
        ]
        en_dudas = [
            p["respuesta"]
            for p in perfil.api.get(f"{ruta}/preguntas").json()
            if p["paso"] == PREFIJO + "F3"
        ]
        return en_el_paso, en_dudas

    assert recorrido(perfil, "Bea")["F3"][2] is True
    assert respuestas("Ana") == respuestas("Bea") == (["Ya"], ["Ya"])

    ruta = f"/api/preguntas/{pregunta['id']}"
    perfil.api.patch(ruta, json={"respuesta": "Mañana"})
    assert respuestas("Ana") == respuestas("Bea") == (["Mañana"], ["Mañana"])
    perfil.api.patch(ruta, json={"activa": False})
    assert respuestas("Ana") == respuestas("Bea") == ([], [])


def test_una_segunda_edicion_apunta_al_original(perfil):
    editar(
        perfil, "F3", ["Ana", "Bea"], dias_esperados=5
    )  # Cris se queda con una copia
    editar(perfil, "F3", ["Ana"], dias_esperados=9)  # Bea, con otra
    with conectar() as db:
        originales = db.execute(
            "SELECT DISTINCT version_de FROM paso WHERE version_de IS NOT NULL"
            " AND fase_id = %s",
            (perfil.fases["F"],),
        ).fetchall()
    assert originales == [(perfil.pasos["F3"],)]
    # Las dos que siguen con una versión anterior salen al volver a preguntar…
    afectadas = perfil.api.get(f"/api/pasos/{perfil.pasos['F3']}/clientas").json()
    anteriores = {c["nombre"] for c in afectadas if c["version_anterior"]}
    assert anteriores == {"Bea Prueba", "Cris Prueba"}
    # …y si la eligen, vuelven a la versión actual.
    editar(perfil, "F3", ["Ana", "Cris"], dias_esperados=10)
    assert recorrido(perfil, "Cris")["F3"] == ("pendiente", 10, False)
    assert recorrido(perfil, "Bea")["F3"] == ("pendiente", 5, True)


def test_una_asignacion_nueva_recibe_la_ultima_version(perfil):
    editar(perfil, "F3", [], dias_esperados=7)
    with conectar() as db:
        db.execute(
            "DELETE FROM asignacion WHERE id = %s", (perfil.asignaciones["Cris"],)
        )
    r = perfil.api.post(
        f"/api/clientas/{perfil.clientas['Cris']}/asignaciones",
        json={"perfil_id": perfil.perfil_id},
    )
    perfil.asignaciones["Cris"] = r.json()["asignacion_id"]
    tareas = recorrido(perfil, "Cris")
    assert len(tareas) == 4
    assert tareas["F3"] == ("pendiente", 7, False)


def test_la_plantilla_no_ensena_las_copias(perfil):
    editar(perfil, "F3", [], dias_esperados=7)
    fase = perfil.api.get(f"/api/fases/{perfil.fases['F']}").json()
    assert [p["nombre"] for p in fase["pasos"]] == [
        PREFIJO + n for n in ["F1", "F2", "F3"]
    ]
    assert fase["total_pasos"] == 3


def test_un_contenido_que_usa_una_copia_no_se_borra(perfil):
    contenido = perfil.api.post(
        "/api/contenidos",
        data={
            "tipo": "enlace",
            "titulo": PREFIJO + "Guía",
            "url_externa": "https://a.es",
        },
    ).json()
    editar(perfil, "F3", CLIENTAS, contenido_id=contenido["id"])
    editar(perfil, "F3", ["Ana"], contenido_id=None)  # Bea y Cris lo conservan
    r = perfil.api.delete(f"/api/contenidos/{contenido['id']}")
    assert r.status_code == 409


# --- Quitar el perfil a quien tenía una versión anterior (#75) ---


def quitar_perfil(perfil, clienta):
    ruta = f"/api/clientas/{perfil.clientas[clienta]}/perfil"
    visto = perfil.api.get(ruta).json()
    campos = ("asignacion_id", "pasos_hechos", "pasos_omitidos", "documentos")
    r = perfil.api.post(f"{ruta}/quitar", json={c: visto[c] for c in campos})
    assert r.status_code == 200


def poner_contenido(perfil, paso):
    """Un contenido nuevo, en el paso y en el recorrido de las tres."""
    r = perfil.api.post(
        "/api/contenidos",
        data={
            "titulo": PREFIJO + "Guía",
            "tipo": "enlace",
            "url_externa": "https://a.es",
        },
    )
    assert r.status_code == 201
    contenido_id = r.json()["id"]
    assert editar(perfil, paso, CLIENTAS, contenido_id=contenido_id).is_success
    return f"/api/contenidos/{contenido_id}"


def test_al_quitar_el_perfil_se_borran_las_copias_que_ya_no_tiene_nadie(perfil):
    contenido = poner_contenido(perfil, "F3")
    # Ana y Bea siguen con la versión que lleva el contenido.
    assert editar(perfil, "F3", ["Cris"], contenido_id=None).is_success

    quitar_perfil(perfil, "Ana")
    assert perfil.api.delete(contenido).status_code == 409  # Bea aún la tiene
    assert recorrido(perfil, "Bea")["F3"][2]

    quitar_perfil(perfil, "Bea")
    assert perfil.api.delete(contenido).status_code == 204
    assert recorrido(perfil, "Cris")["F3"] == ("pendiente", None, False)


def test_al_quitar_el_perfil_se_borran_los_pasos_retirados_sin_nadie(perfil):
    contenido = poner_contenido(perfil, "F2")
    # Ana conserva el paso retirado; Bea, una copia. A Cris se le quita.
    assert editar(perfil, "F2", ["Ana", "Cris"], dias_esperados=4).is_success
    r = perfil.api.request(
        "DELETE",
        f"/api/pasos/{perfil.pasos['F2']}",
        json={"clientas": [perfil.clientas["Cris"]]},
    )
    assert r.json()["retirado"]

    quitar_perfil(perfil, "Ana")
    assert perfil.api.delete(contenido).status_code == 409
    assert "F2" in recorrido(perfil, "Bea")

    quitar_perfil(perfil, "Bea")
    assert perfil.api.delete(contenido).status_code == 204
    # Los de detrás suben un puesto, como al quitar un paso que no tiene nadie.
    pasos = perfil.api.get(f"/api/fases/{perfil.fases['F']}").json()["pasos"]
    assert [(p["nombre"], p["orden"]) for p in pasos] == [
        (PREFIJO + "F1", 1),
        (PREFIJO + "F3", 2),
    ]
    assert recorrido(perfil, "Cris")["F3"][0] == "pendiente"


def test_si_se_quita_a_las_dos_ultimas_a_la_vez_tambien_se_borra(perfil):
    contenido = poner_contenido(perfil, "F3")
    assert editar(perfil, "F3", ["Cris"], contenido_id=None).is_success
    with ThreadPoolExecutor() as hilos:
        list(hilos.map(lambda c: quitar_perfil(perfil, c), ["Ana", "Bea"]))
    assert perfil.api.delete(contenido).status_code == 204


def test_un_recorrido_que_se_cierra_conserva_sus_versiones(perfil):
    contenido = poner_contenido(perfil, "F3")
    assert editar(perfil, "F3", ["Bea", "Cris"], contenido_id=None).is_success
    poner(perfil, "Ana", {"F1": "hecha", "F2": "en_curso"})
    antes = recorrido(perfil, "Ana")

    quitar_perfil(perfil, "Ana")
    assert recorrido(perfil, "Ana") == antes
    assert perfil.api.delete(contenido).status_code == 409


# --- Añadir un paso ---


def test_un_paso_nuevo_solo_llega_a_las_elegidas(perfil):
    r = perfil.api.post(
        f"/api/fases/{perfil.fases['F']}/pasos",
        json={
            "nombre": PREFIJO + "F4",
            "tipo": "marcar",
            "depende_de": "profe",
            "clientas": [perfil.clientas["Ana"]],
        },
    )
    assert r.status_code == 201
    assert "F4" in recorrido(perfil, "Ana")
    assert "F4" not in recorrido(perfil, "Bea")


def test_un_paso_nuevo_sin_elegir_da_error(perfil):
    r = perfil.api.post(
        f"/api/fases/{perfil.fases['F']}/pasos",
        json={"nombre": PREFIJO + "F4", "tipo": "marcar", "depende_de": "profe"},
    )
    assert r.status_code == 422


def test_un_paso_nuevo_en_una_fase_terminada_empieza_hoy(perfil):
    poner(
        perfil, "Ana", {"F1": "hecha", "F2": "hecha", "F3": "hecha", "G1": "en_curso"}
    )
    perfil.api.post(
        f"/api/fases/{perfil.fases['F']}/pasos",
        json={
            "nombre": PREFIJO + "F4",
            "tipo": "marcar",
            "depende_de": "profe",
            "clientas": [perfil.clientas["Ana"]],
        },
    )
    with conectar() as db:
        inicio = db.execute(
            "SELECT t.fecha_inicio = current_date FROM tarea_cliente t"
            " JOIN paso p ON p.id = t.paso_id"
            " WHERE t.asignacion_id = %s AND p.nombre = %s",
            (perfil.asignaciones["Ana"], PREFIJO + "F4"),
        ).fetchone()[0]
    assert inicio
    tareas = recorrido(perfil, "Ana")
    assert tareas["F4"][0] == "en_curso"
    assert tareas["G1"][0] == "pendiente"  # vuelve atrás a hacerlo


# --- Quitar un paso ---


def test_quitar_un_paso_a_algunas(perfil):
    poner(perfil, "Bea", {"F1": "hecha", "F2": "en_curso"})
    r = perfil.api.request(
        "DELETE",
        f"/api/pasos/{perfil.pasos['F2']}",
        json={"clientas": [perfil.clientas["Ana"], perfil.clientas["Bea"]]},
    )
    assert r.status_code == 200
    # A Bea no se le quita, porque lo tiene en curso; Cris no estaba elegida.
    assert r.json() == {"retirado": True, "conservan": ["Bea Prueba", "Cris Prueba"]}
    assert "F2" not in recorrido(perfil, "Ana")
    assert recorrido(perfil, "Bea")["F2"][0] == "en_curso"
    assert "F2" in recorrido(perfil, "Cris")
    fase = perfil.api.get(f"/api/fases/{perfil.fases['F']}").json()
    assert [p["nombre"] for p in fase["pasos"]] == [PREFIJO + "F1", PREFIJO + "F3"]


def test_quitar_un_paso_a_todas_lo_borra(perfil):
    todas = list(perfil.clientas.values())
    r = perfil.api.request(
        "DELETE", f"/api/pasos/{perfil.pasos['F3']}", json={"clientas": todas}
    )
    assert r.json() == {"retirado": False, "conservan": []}
    fase = perfil.api.get(f"/api/fases/{perfil.fases['F']}").json()
    assert [(p["nombre"], p["orden"]) for p in fase["pasos"]] == [
        (PREFIJO + "F1", 1),
        (PREFIJO + "F2", 2),
    ]


def test_un_paso_retirado_ya_no_se_edita(perfil):
    perfil.api.request(
        "DELETE", f"/api/pasos/{perfil.pasos['F2']}", json={"clientas": []}
    )
    assert editar(perfil, "F2", [], nombre="Otro").status_code == 409


def test_quien_conserva_un_paso_quitado_no_tiene_dos_pasos_con_el_mismo_numero(perfil):
    # Ana conserva F2; después se reordena la fase y se añade un paso.
    perfil.api.request(
        "DELETE",
        f"/api/pasos/{perfil.pasos['F2']}",
        json={"clientas": [perfil.clientas["Bea"], perfil.clientas["Cris"]]},
    )
    r = perfil.api.put(
        f"/api/fases/{perfil.fases['F']}/orden",
        json={"pasos": [perfil.pasos["F3"], perfil.pasos["F1"]]},
    )
    assert r.status_code == 200
    perfil.api.post(
        f"/api/fases/{perfil.fases['F']}/pasos",
        json={
            "nombre": PREFIJO + "F4",
            "tipo": "marcar",
            "depende_de": "profe",
            "clientas": [perfil.clientas["Ana"]],
        },
    )
    with conectar() as db:
        ordenes = db.execute(
            "SELECT p.orden FROM tarea_cliente t JOIN paso p ON p.id = t.paso_id"
            " WHERE t.asignacion_id = %s AND p.fase_id = %s",
            (perfil.asignaciones["Ana"], perfil.fases["F"]),
        ).fetchall()
    ordenes = [o[0] for o in ordenes]
    assert len(ordenes) == len(set(ordenes)) == 4


def test_las_copias_siguen_a_su_original_al_reordenar(perfil):
    editar(perfil, "F1", ["Ana"], dias_esperados=3)  # Bea y Cris con una copia de F1
    perfil.api.put(
        f"/api/fases/{perfil.fases['F']}/orden",
        json={"pasos": [perfil.pasos["F2"], perfil.pasos["F3"], perfil.pasos["F1"]]},
    )
    with conectar() as db:
        filas = db.execute(
            "SELECT p.nombre, p.orden FROM tarea_cliente t JOIN paso p ON p.id = t.paso_id"
            " WHERE t.asignacion_id = %s AND p.fase_id = %s ORDER BY p.orden",
            (perfil.asignaciones["Bea"], perfil.fases["F"]),
        ).fetchall()
    assert [n.removeprefix(PREFIJO) for n, _ in filas] == ["F2", "F3", "F1"]


# --- Quitar una fase de un perfil ---


def test_al_quitar_la_fase_en_curso_pasa_a_la_siguiente(perfil):
    r = perfil.api.patch(
        f"/api/perfiles/{perfil.perfil_id}",
        json={"fases": [{"fase_id": perfil.fases["G"], "orden": 1}]},
    )
    assert r.status_code == 200
    assert recorrido(perfil, "Ana")["G1"][0] == "en_curso"


# --- Errores de las consultas ---


def test_clientas_de_un_paso_o_una_fase_que_no_existen(cliente):
    assert cliente.get("/api/pasos/999999/clientas").status_code == 404
    assert cliente.get("/api/fases/999999/clientas").status_code == 404


def test_clientas_de_un_paso_retirado(perfil):
    perfil.api.request(
        "DELETE", f"/api/pasos/{perfil.pasos['F2']}", json={"clientas": []}
    )
    r = perfil.api.get(f"/api/pasos/{perfil.pasos['F2']}/clientas")
    assert r.status_code == 409


def test_quitar_un_paso_cuya_copia_ya_no_tiene_nadie(perfil):
    # Todas pasan a la copia y luego vuelven al original: la copia se queda vacía.
    assert editar(perfil, "F2", [], nombre=PREFIJO + "F2 v2").status_code == 200
    assert editar(perfil, "F2", CLIENTAS, nombre=PREFIJO + "F2 v3").status_code == 200
    with conectar() as db:
        copias = db.execute(
            "SELECT count(*) FROM paso WHERE version_de = %s", (perfil.pasos["F2"],)
        ).fetchone()[0]
    assert copias == 0

    todas = list(perfil.clientas.values())
    r = perfil.api.request(
        "DELETE", f"/api/pasos/{perfil.pasos['F2']}", json={"clientas": todas}
    )
    assert r.status_code == 200
    assert r.json() == {"retirado": False, "conservan": []}


def test_quitar_un_paso_con_un_documento_entregado_lo_conserva(perfil):
    # Ana entrega por adelantado el documento de F2, que aún tiene pendiente.
    with conectar() as db:
        tarea = db.execute(
            "SELECT id FROM tarea_cliente WHERE asignacion_id = %s AND paso_id = %s",
            (perfil.asignaciones["Ana"], perfil.pasos["F2"]),
        ).fetchone()[0]
        documento = db.execute(
            "INSERT INTO documento (cliente_id, tarea_cliente_id, ruta_bucket,"
            " nombre_original, tipo_mime, tamano_bytes)"
            " VALUES (%s, %s, 'prueba/titulo.pdf', 'titulo.pdf', 'application/pdf', 10)"
            " RETURNING id",
            (perfil.clientas["Ana"], tarea),
        ).fetchone()[0]
    todas = list(perfil.clientas.values())
    r = perfil.api.request(
        "DELETE", f"/api/pasos/{perfil.pasos['F2']}", json={"clientas": todas}
    )
    assert r.status_code == 200
    assert r.json() == {"retirado": True, "conservan": ["Ana Prueba"]}
    assert recorrido(perfil, "Ana")["F2"][0] == "pendiente"
    assert "F2" not in recorrido(perfil, "Bea")
    with conectar() as db:
        assert (
            db.execute(
                "SELECT tarea_cliente_id FROM documento WHERE id = %s", (documento,)
            ).fetchone()[0]
            == tarea
        )


def test_ensenar_los_tiempos_solo_llega_a_las_elegidas(perfil):
    assert editar(perfil, "F1", ["Ana"], tiempos_visibles=True).status_code == 200
    # Una segunda edición copia el valor que tenía el paso.
    assert editar(perfil, "F1", [], dias_esperados=9).status_code == 200
    vistos = {}
    for clienta in CLIENTAS:
        with conectar() as db:
            vistos[clienta] = db.execute(
                "SELECT p.tiempos_visibles FROM tarea_cliente t"
                " JOIN paso p ON p.id = t.paso_id"
                " WHERE t.asignacion_id = %s AND p.nombre = %s",
                (perfil.asignaciones[clienta], PREFIJO + "F1"),
            ).fetchone()[0]
    assert vistos == {clienta: clienta == "Ana" for clienta in CLIENTAS}
