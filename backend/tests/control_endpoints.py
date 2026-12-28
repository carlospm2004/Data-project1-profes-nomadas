"""Comprueba que todos los endpoints de la API tienen al menos un test.

Un endpoint cuenta como probado cuando algún test recibe de él una respuesta
correcta (2xx o 3xx): uno que solo prueba sus errores no demuestra que funcione.
Si falta alguno, pytest falla, también en el CI.

Solo se comprueba al ejecutar todos los tests y si pasan: con un fichero suelto
faltarían casi todos. Los endpoints se sacan de la documentación de la API, así
que no se ven los que llevan include_in_schema=False.
"""

from pathlib import Path

import pytest

CARPETA = Path(__file__).parent
probados: set[tuple[str, str]] = set()
resultado = pytest.StashKey[tuple[bool, list[str]]]()
descartados = pytest.StashKey[bool]()


def anotar(app):
    """Envuelve la API para apuntar qué endpoints responden bien en los tests."""

    async def app_anotada(scope, receive, send):
        async def enviar(mensaje):
            if mensaje["type"] == "http.response.start" and mensaje["status"] < 400:
                # FastAPI deja en scope la ruta que atiende la petición. Las que no
                # son de la API, como /docs, no están en su documentación.
                ruta = getattr(scope.get("route"), "path", None)
                if ruta:
                    probados.add((scope["method"], ruta))
            await send(mensaje)

        await app(scope, receive, enviar)

    return app_anotada


def sin_test(app) -> list[str]:
    """Los endpoints de la API que ningún test ha llamado con éxito."""
    endpoints = {
        (metodo.upper(), ruta)
        for ruta, metodos in app.openapi()["paths"].items()
        for metodo in metodos
    }
    return [f"{metodo} {ruta}" for metodo, ruta in sorted(endpoints - probados)]


def pytest_deselected(items):
    """Con -k, -m o --lf no se ejecutan todos los tests."""
    if items:
        items[0].config.stash[descartados] = True


def pytest_sessionfinish(session, exitstatus):
    config = session.config
    ejecutados = {item.path for item in session.items}
    completa = (
        exitstatus == pytest.ExitCode.OK
        and not config.stash.get(descartados, False)
        and not config.option.collectonly
        # Un test elegido por su nombre (fichero.py::test) tampoco es todo.
        and not any("::" in argumento for argumento in config.args)
        and ejecutados >= set(CARPETA.glob("test_*.py"))
    )
    faltan = []
    if completa:
        from app.main import app

        faltan = sin_test(app)
        if faltan:
            session.exitstatus = pytest.ExitCode.TESTS_FAILED
    config.stash[resultado] = (completa, faltan)


def pytest_terminal_summary(terminalreporter, config):
    completa, faltan = config.stash.get(resultado, (False, []))
    terminalreporter.section("endpoints sin test")
    if not completa:
        terminalreporter.line(
            "No se ha comprobado: solo se hace al ejecutar todos los tests y si pasan."
        )
    elif not faltan:
        terminalreporter.line("Todos los endpoints tienen test.", green=True)
    else:
        terminalreporter.line(
            f"ERROR: ningún test recibe una respuesta correcta de {len(faltan)}:",
            red=True,
        )
        for endpoint in faltan:
            terminalreporter.line(f"  - {endpoint}", red=True)
        terminalreporter.line("Añade al menos un test que lo llame y funcione.")
