# Profes Nómadas · Data Project 1

Webapp para que Profes Nómadas siga el proceso de cada profe que se va a trabajar al extranjero: el equipo monta los recorridos (fases y pasos), se los asigna a cada clienta y ve en qué punto está cada una.

Proyecto del máster MDIA de EDEM. Todos los datos del repositorio son **inventados**.

## Tecnologías

| Parte | Tecnología | Carpeta |
|---|---|---|
| Base de datos | PostgreSQL 18 | [`data/`](data/README.md) |
| Backend (API) | Python 3.12 + FastAPI | [`backend/`](backend/README.md) |
| Frontend | React + TypeScript + Vite | [`frontend/`](frontend/README.md) |
| Entorno local | Docker Compose | `docker-compose.yml` |

Cómo se conectan estas partes, con diagramas: [`architecture/`](architecture/README.md).

## Arrancar todo con Docker

Requisitos: Docker Desktop abierto.

Desde la raíz del repositorio:

```powershell
Copy-Item .env.example .env   # solo la primera vez; .env no se sube nunca
docker compose up -d --build --wait
```

La primera vez tarda unos minutos, porque construye las imágenes y crea la base de datos con los datos de prueba.

| Servicio | Dirección |
|---|---|
| Webapp | http://localhost:8080 |
| API | http://localhost:8000/api/health |
| Documentación de la API | http://localhost:8000/docs |
| Base de datos | `localhost:5432` (usuario y contraseña en tu `.env`) |

```powershell
docker compose ps             # qué está encendido
docker compose logs api       # ver los mensajes de un servicio (api, frontend o db)
docker compose stop           # apagar todo y conservar los datos
docker compose down -v        # borrar todo, también la base de datos
```

Si cambias código del backend o del frontend, vuelve a ejecutar `docker compose up -d --build --wait` para reconstruir las imágenes.

## Desarrollar sin Docker

Para ver los cambios al momento, puedes levantar solo la base de datos con Docker y el backend y el frontend en tu ordenador:

```powershell
docker compose up -d --wait db
```

Después sigue los pasos de [`backend/README.md`](backend/README.md) y de [`frontend/README.md`](frontend/README.md).

## Estructura

```text
backend/       API (FastAPI)
frontend/      Webapp (React)
data/          Base de datos: scripts SQL y datos de prueba
docs/          Documentación del proyecto
architecture/  Diagramas y decisiones de arquitectura
infra/         Infraestructura en GCP (Terraform)
```

## Cómo trabajamos

El flujo de ramas, las Pull Requests y lo que comprueba el CI están en [`CONTRIBUTING.md`](CONTRIBUTING.md).
