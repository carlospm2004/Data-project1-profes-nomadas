# Backend

API de la webapp, hecha con Python 3.12 y FastAPI. Lee los datos de la base de datos PostgreSQL.

## Arrancar en local

Requisitos: Python 3.12 o superior y la base de datos encendida (`docker compose up -d --wait db` desde la raíz).

Desde la carpeta `backend/`:

```powershell
python -m venv .venv                                    # solo la primera vez
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m uvicorn app.main:app --port 8000 --env-file ..\.env
```

- `.venv` es el entorno virtual con las librerías del proyecto. Git lo ignora.
- `--env-file ..\.env` le pasa el usuario y la contraseña de la base de datos.
- Si cambia `requirements.txt`, vuelve a ejecutar la segunda línea.
- Si cambias el código, apaga el servidor con Ctrl + C y vuelve a encenderlo.

Si el contenedor `api` de Docker está encendido, ocupa el puerto 8000: apágalo antes con `docker compose stop api`.

## Endpoints

| Ruta | Qué devuelve |
|---|---|
| `GET /api/health` | `{"status": "ok"}` si la API está encendida |
| `GET /api/paises` | Los países de la tabla `pais` |

La documentación completa se genera sola en http://localhost:8000/docs.

## Estructura

```text
app/
├── main.py   La aplicación y sus endpoints
└── db.py     Conexión con la base de datos
```

`db.py` lee los datos de conexión de variables de entorno (`POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_DB`, `POSTGRES_USER` y `POSTGRES_PASSWORD`). Nunca se escriben en el código.

## Añadir un endpoint

En `main.py`, un endpoint que lee de la base de datos sigue este patrón:

```python
@app.get("/api/paises")
def listar_paises(conexion: Conexion) -> list[Pais]:
    return conexion.execute(
        "SELECT id, codigo_iso, nombre FROM pais ORDER BY nombre"
    ).fetchall()
```

- `conexion: Conexion` abre una conexión y la cierra al terminar.
- `list[Pais]` es la forma de la respuesta: FastAPI la comprueba y la enseña en `/docs`.

## Comprobaciones del CI

```powershell
pipx run --spec "ruff==0.8.4" ruff check backend
pipx run --spec "ruff==0.8.4" ruff format backend   # corrige el formato
```

Las demás están en [`CONTRIBUTING.md`](../CONTRIBUTING.md).
