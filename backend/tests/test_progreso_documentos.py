"""La revisión pendiente cambia los avisos, no las métricas ni las fechas."""

from tests import test_progreso as datos_progreso
from tests import test_tareas as datos_tareas
from tests.test_documentos import tareas
from tests.test_protecciones_documentos import preparar_entrega
from tests.test_revision_documentos import revisar

recorrido = datos_tareas.recorrido
plan = datos_progreso.plan


def test_esperar_revision_oculta_retraso_pero_conserva_metricas(plan):
    datos_tareas.poner(plan, datos_tareas.A2_EN_CURSO)
    antes = datos_progreso.ver(plan)
    fechas = tareas(plan)
    assert datos_progreso.avisos(antes) == [("paso_con_retraso", "A2")]
    documento = preparar_entrega(plan, "A2")
    pendiente = datos_progreso.ver(plan)
    assert pendiente["avisos"] == []
    # Lo único que cambia del paso es que está por revisar.
    assert pendiente["pasos_en_curso"] == [
        {**antes["pasos_en_curso"][0], "por_revisar": True}
    ]
    for campo in (
        "pasos_hechos",
        "pasos_total",
        "ritmo",
        "fase_actual",
    ):
        assert pendiente[campo] == antes[campo]
    assert pendiente["pasos_en_curso"][0]["dias_retraso"] == 10
    assert tareas(plan) == fechas

    assert (
        revisar(
            plan, documento, "rechazado", comentario_revision="Firma de prueba"
        ).status_code
        == 200
    )
    rechazado = datos_progreso.ver(plan)
    assert datos_progreso.avisos(rechazado) == [
        ("documento_rechazado", "A2"),
        ("paso_con_retraso", "A2"),
    ]
    assert rechazado["pasos_en_curso"] == antes["pasos_en_curso"]
    assert tareas(plan) == fechas

    nuevo = preparar_entrega(plan, "A2")
    assert datos_progreso.ver(plan)["avisos"] == []
    assert revisar(plan, nuevo).status_code == 200
    aceptado = datos_progreso.ver(plan)
    assert aceptado["pasos_hechos"] == antes["pasos_hechos"] + 1
    assert datos_progreso.avisos(aceptado) == [("paso_disponible", "A3")]


def test_esperar_revision_no_oculta_avisos_de_otra_fase(plan):
    datos_tareas.poner(plan, datos_tareas.B_Y_C)
    antes = datos_progreso.ver(plan)
    assert datos_progreso.avisos(antes) == [
        ("paso_con_retraso", "B1"),
        ("paso_disponible", "C1"),
    ]
    preparar_entrega(plan, "B1")
    despues = datos_progreso.ver(plan)
    assert datos_progreso.avisos(despues) == [("paso_disponible", "C1")]
    entregado, otro = antes["pasos_en_curso"]
    assert despues["pasos_en_curso"] == [{**entregado, "por_revisar": True}, otro]
