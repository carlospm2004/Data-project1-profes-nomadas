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
| `GET /api/paises/resumen` | Cada país con sus clientas de destino (por estado), las que vienen de él y sus recorridos con las fases en orden |
| `GET /api/contenidos?tipo=` | Los contenidos (vídeos, documentos y enlaces), con en cuántos pasos se usa cada uno |
| `GET /api/contenidos/{id}` | Un contenido |
| `POST /api/contenidos` | Alta de un contenido (formulario: un enlace lleva `url_externa`; un vídeo o un documento, su `fichero`) |
| `PATCH /api/contenidos/{id}` | Cambiar el título, la URL o el fichero |
| `DELETE /api/contenidos/{id}` | Borrarlo con su fichero; `409` si lo usa algún paso |
| `GET /api/contenidos/{id}/pasos` | Dónde se usa, agrupado por fase |
| `GET /api/contenidos/{id}/fichero` | El fichero, para verlo en el navegador |

La documentación completa se genera sola en http://localhost:8000/docs.

## Ficheros de los contenidos

- **Dónde se guardan:** en la carpeta de `ALMACENAMIENTO_DIR` (en Docker, el volumen `ficheros`). En la base de datos solo va su clave (`contenido.ruta_bucket`), que será la ruta en el bucket de Cloud Storage; cuando llegue, solo cambia `almacenamiento.py`.
- **Formatos:** vídeos en MP4 (su duración se lee del fichero) y documentos en PDF, Word, PNG o JPG.
- **Tamaño máximo:** 32 MB, que es lo máximo que acepta Cloud Run por petición. Se cambia con `MAXIMO_SUBIDA_MB`, y entonces hay que cambiar también `client_max_body_size` en [`frontend/nginx.conf`](../frontend/nginx.conf). Los vídeos más grandes tendrán que subirse directamente al bucket con una URL firmada.
- **Pendiente:** las rutas no comprueban todavía quién llama; llegará con el login (Identity Platform).

## Estructura

```text
app/
├── main.py             La aplicación y sus endpoints sencillos
├── contenidos.py       API de contenidos (un router aparte)
├── paises.py           Resumen de cada país para la pantalla de Países
├── almacenamiento.py   Guardar, abrir y borrar ficheros
└── db.py               Conexión con la base de datos
tests/                  Tests de la API con pytest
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

## Tests

Se ejecutan contra la base de datos local, con sus datos de prueba. Lo que crean lleva `[test]` en el título y se borra al acabar; los ficheros van a una carpeta temporal.

```powershell
docker compose up -d --wait db                          # desde la raíz
.\.venv\Scripts\python -m pip install -r requirements.txt -r requirements-dev.txt
.\.venv\Scripts\python -m pytest tests
```

`requirements-dev.txt` tiene lo que solo hace falta para los tests. El CI los ejecuta igual, con la base de datos levantada.

## Comprobaciones del CI

```powershell
pipx run --spec "ruff==0.8.4" ruff check backend
pipx run --spec "ruff==0.8.4" ruff format backend   # corrige el formato
```

Las demás están en [`CONTRIBUTING.md`](../CONTRIBUTING.md).
