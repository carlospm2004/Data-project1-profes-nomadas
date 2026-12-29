"""Tests de quién recibe una fase añadida o quitada de un perfil (#81).

Usan el perfil y las tres clientas de test_versiones.py (Ana, Bea y Cris), con las
fases F (F1, F2 y F3) y G (G1), y una fase X (X1 y X2) que al empezar no está.
"""

import pytest

from app.fases_asignadas import ordenar_fases
from tests.conftest import PREFIJO, conectar
from tests.test_versiones import CLIENTAS, perfil, poner, recorrido  # noqa: F401

F_HECHA = {"F1": "hecha", "F2": "hecha", "F3": "hecha", "G1": "en_curso"}


@pytest.fixture
def plan(perfil):  # noqa: F811
    with conectar() as db:
        perfil.fases["X"] = db.execute(
            "INSERT INTO fase (nombre) VALUES (%s) RETURNING id", (PREFIJO + "X",)
        ).fetchone()[0]
        for orden, nombre in enumerate(("X1", "X2"), start=1):
            perfil.pasos[nombre] = db.execute(
                "INSERT INTO paso (fase_id, orden, nombre, tipo, depende_de)"
                " VALUES (%s, %s, %s, 'marcar', 'profe') RETURNING id",
                (perfil.fases["X"], orden, PREFIJO + nombre),
            ).fetchone()[0]
    return perfil


def cambiar(plan, fases, **elecciones):
    """Deja el perfil con esas fases: cambiar(plan, {"F": 1, "X": 2}, X=["Ana"])."""
    return plan.api.patch(
        f"/api/perfiles/{plan.perfil_id}",
        json={
            "fases": [{"fase_id": plan.fases[f], "orden": n} for f, n in fases.items()],
            "clientas_por_fase": [
                {
                    "fase_id": plan.fases[f],
                    "clientas": [plan.clientas[c] for c in quien],
                }
                for f, quien in elecciones.items()
            ],
        },
    )


def afectadas(plan, fase):
    """{nombre: (pasos que cambian, pasos que conserva)}"""
    r = plan.api.get(
        f"/api/perfiles/{plan.perfil_id}/fases/{plan.fases[fase]}/clientas"
    )
    assert r.status_code == 200
    return {
        c["nombre"].split()[0]: (c["pasos_que_cambian"], c["pasos_que_conserva"])
        for c in r.json()
    }


def estados(plan, clienta):
    return {paso: t[0] for paso, t in recorrido(plan, clienta).items()}


def fases(plan, clienta):
    """Las fases que ve la clienta, con su orden."""
    r = plan.api.get(f"/api/clientas/{plan.clientas[clienta]}/recorrido")
    return {f["nombre"].removeprefix(PREFIJO): f["orden"] for f in r.json()["fases"]}


def progreso(plan, clienta):
    return plan.api.get(f"/api/clientas/{plan.clientas[clienta]}/progreso").json()


def en_curso(plan, clienta):
    return [
        p["nombre"].removeprefix(PREFIJO)
        for p in progreso(plan, clienta)["pasos_en_curso"]
    ]


def dias_desde_inicio(plan, clienta, paso):
    with conectar() as db:
        return db.execute(
            "SELECT current_date - fecha_inicio FROM tarea_cliente"
            " WHERE asignacion_id = %s AND paso_id = %s",
            (plan.asignaciones[clienta], plan.pasos[paso]),
        ).fetchone()[0]


def entregar(plan, clienta, paso):
    with conectar() as db:
        db.execute(
            "INSERT INTO documento (cliente_id, tarea_cliente_id, ruta_bucket,"
            " nombre_original, tipo_mime, tamano_bytes)"
            " SELECT %s, t.id, 'x', 'x.pdf', 'application/pdf', 1 FROM tarea_cliente t"
            " WHERE t.asignacion_id = %s AND t.paso_id = %s",
            (plan.clientas[clienta], plan.asignaciones[clienta], plan.pasos[paso]),
        )


# --- Añadir una fase ---


@pytest.mark.parametrize("reciben", [CLIENTAS, ["Bea"], []])
def test_anadir_una_fase_solo_a_las_elegidas(plan, reciben):
    antes = {c: progreso(plan, c) for c in CLIENTAS}
    assert afectadas(plan, "X") == dict.fromkeys(CLIENTAS, (2, 0))

    assert cambiar(plan, {"F": 1, "X": 2, "G": 3}, X=reciben).status_code == 200

    for clienta in CLIENTAS:
        if clienta in reciben:
            assert fases(plan, clienta) == {"F": 1, "X": 2, "G": 3}
            assert progreso(plan, clienta)["pasos_total"] == 6
            assert en_curso(plan, clienta) == ["F1"]
        else:
            assert list(fases(plan, clienta)) == ["F", "G"]
            assert progreso(plan, clienta) == antes[clienta]


def test_una_fase_anterior_a_la_actual_empieza_hoy(plan):
    poner(plan, "Ana", F_HECHA)
    assert dias_desde_inicio(plan, "Ana", "G1") == 5
    assert cambiar(plan, {"F": 1, "X": 2, "G": 3}, X=["Ana"]).status_code == 200
    # F acabó ayer, pero X empieza hoy. G vuelve a esperar.
    assert estados(plan, "Ana") | {"X1": "en_curso", "X2": "pendiente"} == estados(
        plan, "Ana"
    )
    assert estados(plan, "Ana")["G1"] == "pendiente"
    assert dias_desde_inicio(plan, "Ana", "X1") == 0


def test_una_fase_nueva_para_quien_ya_habia_terminado(plan):
    poner(plan, "Ana", {**F_HECHA, "G1": "hecha"})
    assert cambiar(plan, {"F": 1, "G": 2, "X": 3}, X=["Ana"]).status_code == 200
    assert en_curso(plan, "Ana") == ["X1"]
    assert dias_desde_inicio(plan, "Ana", "X1") == 0


def test_una_asignacion_nueva_lleva_las_fases_de_ahora(plan):
    assert cambiar(plan, {"X": 1, "G": 2}, X=[], F=[]).status_code == 200
    with conectar() as db:
        db.execute("DELETE FROM asignacion WHERE id = %s", (plan.asignaciones["Cris"],))
    r = plan.api.post(
        f"/api/clientas/{plan.clientas['Cris']}/asignaciones",
        json={"perfil_id": plan.perfil_id},
    )
    assert r.status_code == 201 and r.json()["tareas_generadas"] == 3
    assert fases(plan, "Cris") == {"X": 1, "G": 2}


# --- Quitar una fase ---


@pytest.mark.parametrize("reciben", [CLIENTAS, ["Bea"], []])
def test_quitar_una_fase_sin_empezar_solo_a_las_elegidas(plan, reciben):
    antes = {c: progreso(plan, c) for c in CLIENTAS}
    assert afectadas(plan, "G") == dict.fromkeys(CLIENTAS, (1, 0))

    assert cambiar(plan, {"F": 1}, G=reciben).status_code == 200

    for clienta in CLIENTAS:
        if clienta in reciben:
            assert fases(plan, clienta) == {"F": 1}
            assert progreso(plan, clienta)["pasos_total"] == 3
        else:
            assert fases(plan, clienta) == {"F": 1, "G": 2}
            assert progreso(plan, clienta) == antes[clienta]


def test_de_una_fase_empezada_solo_se_quita_lo_pendiente(plan):
    poner(plan, "Ana", {"F1": "hecha", "F2": "en_curso"})
    poner(plan, "Bea", F_HECHA)
    entregar(plan, "Cris", "F3")
    # A Bea, que ya la terminó, no le cambia nada: no se pregunta por ella.
    assert afectadas(plan, "F") == {"Ana": (1, 2), "Cris": (1, 2)}

    assert cambiar(plan, {"G": 1}, F=["Ana", "Cris"]).status_code == 200

    assert estados(plan, "Ana") == {
        "F1": "hecha",
        "F2": "en_curso",
        "G1": "pendiente",
    }
    assert set(estados(plan, "Cris")) == {"F1", "F3", "G1"}
    assert estados(plan, "Bea") == F_HECHA
    assert all(fases(plan, c) == {"F": 1, "G": 2} for c in CLIENTAS)
    # Al terminar el que tenía en curso, pasa a la fase siguiente.
    tareas = plan.api.get(f"/api/clientas/{plan.clientas['Ana']}/recorrido").json()
    f2 = tareas["fases"][0]["tareas"][1]["id"]
    assert plan.api.patch(f"/api/tareas/{f2}", json={"estado": "hecha"}).is_success
    assert en_curso(plan, "Ana") == ["G1"]


def test_no_hace_falta_elegir_si_no_le_cambia_nada_a_nadie(plan):
    for clienta in CLIENTAS:
        poner(plan, clienta, F_HECHA)
    assert afectadas(plan, "F") == {}
    assert cambiar(plan, {"G": 1}).status_code == 200
    assert estados(plan, "Ana") == F_HECHA


def test_volver_a_anadir_la_fase_completa_a_quien_la_tenia_a_medias(plan):
    poner(plan, "Ana", {"F1": "hecha", "F2": "en_curso"})
    assert cambiar(plan, {"G": 1}, F=["Ana"]).status_code == 200
    # Bea y Cris la conservaron entera, así que no hay nada que darles.
    assert afectadas(plan, "F") == {"Ana": (1, 2)}
    assert cambiar(plan, {"F": 1, "G": 2}, F=["Ana"]).status_code == 200
    assert estados(plan, "Ana")["F3"] == "pendiente"
    assert estados(plan, "Ana")["F2"] == "en_curso"


def test_una_version_anterior_de_un_paso_cuenta_como_que_lo_tiene(plan):
    r = plan.api.patch(
        f"/api/pasos/{plan.pasos['F3']}", json={"dias_esperados": 9, "clientas": []}
    )
    assert r.status_code == 200
    assert cambiar(plan, {"G": 1}, F=[]).status_code == 200
    assert afectadas(plan, "F") == {}


def test_anadir_y_quitar_a_la_vez_con_elecciones_distintas(plan):
    r = cambiar(plan, {"F": 1, "X": 2}, X=["Ana", "Bea"], G=["Bea", "Cris"])
    assert r.status_code == 200
    # G se queda detrás de F, donde estaba.
    assert list(fases(plan, "Ana")) == ["F", "G", "X"]
    assert list(fases(plan, "Bea")) == ["F", "X"]
    assert list(fases(plan, "Cris")) == ["F"]


def test_un_paso_nuevo_llega_a_quien_conserva_la_fase(plan):
    assert cambiar(plan, {"F": 1}, G=["Ana"]).status_code == 200
    r = plan.api.get(f"/api/fases/{plan.fases['G']}/clientas")
    assert [c["nombre"].split()[0] for c in r.json()] == ["Bea", "Cris"]


def test_una_fase_sin_pasos_no_impide_borrarla(plan):
    with conectar() as db:
        vacia = db.execute(
            "INSERT INTO fase (nombre) VALUES (%s) RETURNING id", (PREFIJO + "V",)
        ).fetchone()[0]
    plan.fases["V"] = vacia
    assert afectadas(plan, "V") == dict.fromkeys(CLIENTAS, (0, 0))
    assert cambiar(plan, {"F": 1, "G": 2, "V": 3}, V=["Ana"]).status_code == 200
    # Sin pasos no hay nada que conservar ni que elegir.
    assert afectadas(plan, "V") == {}
    assert cambiar(plan, {"F": 1, "G": 2}).status_code == 200
    assert plan.api.delete(f"/api/fases/{vacia}").status_code == 204


# --- El orden y los recorridos cerrados ---


def test_el_orden_les_cambia_a_todas_sin_preguntar(plan):
    poner(plan, "Ana", F_HECHA)
    assert cambiar(plan, {"G": 1, "F": 2}).status_code == 200
    assert all(fases(plan, c) == {"G": 1, "F": 2} for c in CLIENTAS)
    assert en_curso(plan, "Ana") == ["G1"] and en_curso(plan, "Bea") == ["G1"]


def test_una_fase_conservada_no_pasa_a_ir_en_paralelo_al_renumerar(plan):
    assert cambiar(plan, {"F": 1, "X": 2, "G": 3}, X=CLIENTAS).status_code == 200
    assert cambiar(plan, {"F": 1, "G": 3}, X=[]).status_code == 200
    # G pasa al 2, que era el número de X.
    assert cambiar(plan, {"F": 1, "G": 2}).status_code == 200
    assert fases(plan, "Ana") == {"F": 1, "X": 2, "G": 3}


@pytest.mark.parametrize(
    "suyas, perfil_nuevo, esperado",
    [
        # Sin nada conservado, el orden del perfil, sin huecos.
        ({1: 1, 2: 2}, {2: 1, 1: 5}, {2: 1, 1: 2}),
        # Las paralelas siguen en paralelo.
        ({1: 1, 2: 2, 3: 2}, {1: 1, 2: 2, 3: 2}, {1: 1, 2: 2, 3: 2}),
        # La conservada (9) va detrás de la que tenía delante, aunque se mueva.
        ({1: 1, 9: 2, 2: 3}, {2: 1, 1: 2}, {2: 1, 1: 2, 9: 3}),
        # Era la primera: sigue siéndolo.
        ({9: 1, 1: 2}, {1: 1}, {9: 1, 1: 2}),
        # Iba en paralelo con otra: sigue con ella.
        ({1: 1, 2: 2, 9: 2, 3: 3}, {1: 1, 3: 2, 2: 3}, {1: 1, 3: 2, 2: 3, 9: 3}),
        # Dos conservadas seguidas no se juntan, ni con una nueva (4).
        ({1: 1, 8: 2, 9: 3}, {1: 1, 4: 2}, {1: 1, 8: 2, 9: 3, 4: 4}),
        # Ya no comparte ninguna con el perfil.
        ({8: 4, 9: 4}, {}, {8: 1, 9: 1}),
    ],
)
def test_ordenar_fases(suyas, perfil_nuevo, esperado):
    assert ordenar_fases(suyas, perfil_nuevo) == esperado


def test_un_recorrido_cerrado_no_cambia(plan):
    with conectar() as db:
        db.execute(
            "UPDATE asignacion SET fecha_fin = current_date WHERE id = %s",
            (plan.asignaciones["Ana"],),
        )
    antes = plan.api.get(f"/api/clientas/{plan.clientas['Ana']}/recorrido").json()
    avance = progreso(plan, "Ana")
    assert set(afectadas(plan, "X")) == {"Bea", "Cris"}
    r = cambiar(plan, {"X": 1, "F": 2}, X=["Bea"], G=["Bea", "Cris"])
    assert r.status_code == 200
    despues = plan.api.get(f"/api/clientas/{plan.clientas['Ana']}/recorrido").json()
    assert despues == antes and progreso(plan, "Ana") == avance


# --- Errores ---


def sin_cambios(plan):
    fases_perfil = plan.api.get(f"/api/perfiles/{plan.perfil_id}").json()["fases"]
    assert [f["id"] for f in fases_perfil] == [plan.fases["F"], plan.fases["G"]]
    assert all(set(estados(plan, c)) == {"F1", "F2", "F3", "G1"} for c in CLIENTAS)


@pytest.mark.parametrize("fases_nuevas", [{"F": 1}, {"F": 1, "G": 2, "X": 3}])
def test_elegir_es_obligatorio_si_afecta_a_alguna(plan, fases_nuevas):
    r = cambiar(plan, fases_nuevas)
    assert r.status_code == 422
    assert "afecta a 3 clienta(s)" in r.json()["detail"]
    sin_cambios(plan)


def test_no_se_elige_a_quien_no_le_afecta(plan):
    poner(plan, "Ana", F_HECHA)
    r = cambiar(plan, {"G": 1}, F=["Ana", "Bea"])
    assert r.status_code == 422 and "ya no le afecta" in r.json()["detail"]
    sin_cambios(plan)


def test_no_se_elige_para_una_fase_que_no_cambia_ni_dos_veces(plan):
    assert cambiar(plan, {"F": 1, "G": 2}, F=[]).status_code == 422
    eleccion = {"fase_id": plan.fases["G"], "clientas": []}
    fases_nuevas = [{"fase_id": plan.fases["F"], "orden": 1}]
    url = f"/api/perfiles/{plan.perfil_id}"
    dos = {"fases": fases_nuevas, "clientas_por_fase": [eleccion, eleccion]}
    assert plan.api.patch(url, json=dos).status_code == 422
    # Sin las fases no se sabe qué cambia.
    r = plan.api.patch(url, json={"clientas_por_fase": [eleccion]})
    assert r.status_code == 422
    sin_cambios(plan)


def test_consultar_un_perfil_o_una_fase_que_no_existen(plan):
    ruta = "/api/perfiles/{}/fases/{}/clientas"
    r = plan.api.get(ruta.format(999999, plan.fases["F"]))
    assert r.status_code == 404 and r.json()["detail"] == "El perfil no existe."
    r = plan.api.get(ruta.format(plan.perfil_id, 999999))
    assert r.status_code == 404 and r.json()["detail"] == "La fase no existe."


# --- Los pasos que ya no tiene nadie ---


def contenido_en(plan, paso):
    with conectar() as db:
        contenido_id = db.execute(
            "INSERT INTO contenido (tipo, titulo, url_externa)"
            " VALUES ('enlace', %s, 'https://example.com') RETURNING id",
            (PREFIJO + "Enlace",),
        ).fetchone()[0]
        db.execute(
            "UPDATE paso SET contenido_id = %s WHERE id = %s",
            (contenido_id, plan.pasos[paso]),
        )
    return f"/api/contenidos/{contenido_id}"


def editar_sin_contenido(plan, paso):
    """Todas siguen con una copia que lleva el contenido; la plantilla ya no lo usa."""
    r = plan.api.patch(
        f"/api/pasos/{plan.pasos[paso]}", json={"contenido_id": None, "clientas": []}
    )
    assert r.status_code == 200


def retirar(plan, paso):
    """Sale de la plantilla, pero lo conservan las tres."""
    url = f"/api/pasos/{plan.pasos[paso]}"
    r = plan.api.request("DELETE", url, json={"clientas": []})
    assert r.status_code == 200 and r.json()["retirado"]


@pytest.mark.parametrize("dejar_de_usar", [editar_sin_contenido, retirar])
def test_al_quitar_una_fase_se_borran_los_pasos_que_ya_no_tiene_nadie(
    plan, dejar_de_usar
):
    contenido = contenido_en(plan, "F2")
    dejar_de_usar(plan, "F2")
    assert cambiar(plan, {"G": 1}, F=CLIENTAS).status_code == 200
    assert plan.api.delete(contenido).status_code == 204


def test_se_borra_un_paso_retirado_que_ademas_tenia_copias(plan):
    contenido = contenido_en(plan, "F2")
    editar_sin_contenido(plan, "F2")
    retirar(plan, "F2")
    assert cambiar(plan, {"G": 1}, F=CLIENTAS).status_code == 200
    assert plan.api.delete(contenido).status_code == 204
    with conectar() as db:
        quedan = db.execute(
            "SELECT id, orden FROM paso WHERE fase_id = %s ORDER BY orden",
            (plan.fases["F"],),
        ).fetchall()
    # Los de la plantilla siguen, sin hueco, para los perfiles que lleven la fase.
    assert quedan == [(plan.pasos["F1"], 1), (plan.pasos["F3"], 2)]


@pytest.mark.parametrize("dejar_de_usar", [editar_sin_contenido, retirar])
def test_no_se_borra_un_paso_que_aun_conserva_alguna(plan, dejar_de_usar):
    contenido = contenido_en(plan, "F2")
    dejar_de_usar(plan, "F2")
    assert cambiar(plan, {"G": 1}, F=["Ana", "Bea"]).status_code == 200
    assert set(estados(plan, "Cris")) == {"F1", "F2", "F3", "G1"}
    assert plan.api.delete(contenido).status_code == 409
