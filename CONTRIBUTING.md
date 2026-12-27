# Cómo contribuir

## Flujo de trabajo

1. Cada tarea parte de una issue.
2. Crea una rama desde `develop` con el formato `tipo/N-descripcion`, donde `N` es el número de la issue:
   - `feature/` para funcionalidades nuevas
   - `fix/` para arreglos
   - `docs/` para documentación
   - `chore/` para configuración
3. Haz commits pequeños y frecuentes, y referencia la issue (`Refs #N`).
4. Abre una PR hacia `develop` y rellena la plantilla. `main` solo recibe promociones desde `develop`; el CI falla si la PR viene de otra rama.
5. Para mergear, el CI tiene que estar en verde y la PR necesita aprobaciones de code owners:
   - PR a `develop`: una aprobación.
   - PR a `main` (promoción desde `develop`): dos aprobaciones.

## Qué comprueba el CI

El CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) se ejecuta en cada push a cualquier rama y en cada PR hacia `develop` o `main`.

Cada job detecta primero si existe el código que tiene que revisar. Si no existe, termina en verde sin comprobar nada y lo indica en el informe que publica en la PR (columna "¿Ha comprobado algo?").

| Job | Qué comprueba | Cuándo se ejecuta |
|---|---|---|
| `actionlint` | Que los workflows de GitHub Actions son válidos y que las PR a `main` vienen de `develop` | Siempre; lo de `main`, solo en las PR a `main` |
| `secrets` | Que no hay secretos (claves, tokens, contraseñas) en ningún commit del historial, con gitleaks | Siempre |
| `ficheros` | Que no hay ficheros `.csv`, `.xlsx` ni `.env` (salvo `.env.example`) en ningún commit del historial | Siempre |
| `format` | Linter y formato de Python con ruff | Si hay ficheros `.py` en `backend/` o `data/` |
| `security` | Vulnerabilidades en dependencias (pip-audit y `npm audit`, solo altas y críticas) | Si hay `requirements.txt` en `backend/` o `data/`, o `frontend/package-lock.json` |
| `tests` | Tests de Python con pytest, con la base de datos de `docker-compose.yml` levantada; instala `requirements.txt` y, si existe, `requirements-dev.txt` | Si existe `backend/tests/` o `data/tests/` |
| `frontend` | ESLint, tipos con `tsc`, tests con Vitest y build con Vite | Si existe `frontend/package.json` |
| `docker` | Dockerfiles con hadolint y que las imágenes se construyen (no se publican) | Si existe `backend/Dockerfile` o `frontend/Dockerfile` |
| `integration` | Levanta `docker compose`; comprueba que la base de datos tiene tablas y que la API responde en `/api/health` | Si existe `docker-compose.yml` (cada prueba, si existe su servicio `db` o `api`) |
| `terraform` | `terraform fmt -check` y `terraform validate`, sin credenciales | Si hay ficheros `.tf` en `infra/` |
| `report` | Publica o actualiza un comentario con el resultado en la PR | En las PR |

Convenciones del CI:

- Las acciones se fijan por el SHA completo del commit.
- Las herramientas se fijan en versiones concretas y, cuando se descargan, se verifica su checksum.
- Los permisos son mínimos: solo lectura, salvo el job `report`, que escribe comentarios en la PR.

### Scripts que necesita el frontend

El job `frontend` ejecuta estos scripts de `frontend/package.json`:

- `lint`: obligatorio
- `build`: obligatorio
- `typecheck` (por ejemplo, `tsc --noEmit`): opcional
- `test`: obligatorio; falla también si no encuentra ningún test

## Ejecutar las comprobaciones en local

Versiones que usa el CI: Python 3.12, Node.js 22 y Terraform 1.17.

### Python (backend y data)

```bash
pipx run --spec "ruff==0.8.4" ruff check backend data
pipx run --spec "ruff==0.8.4" ruff format --check backend data   # sin --check, corrige el formato
pipx run --spec "pip-audit==2.7.3" pip-audit -r backend/requirements.txt
docker compose up -d --wait db          # los tests usan la base de datos local (.env)
cd backend && pip install -r requirements.txt -r requirements-dev.txt && python -m pytest tests
```

### Frontend

```bash
cd frontend
npm ci
npm run lint
npm run typecheck
npm test
npm run build
npm audit --audit-level=high
```

### Secretos

```bash
docker run --rm -v "$PWD:/repo" zricethezav/gitleaks:v8.30.1 git --redact --verbose /repo
```

### Docker

```bash
docker run --rm -i hadolint/hadolint < backend/Dockerfile
docker build -t profes-nomadas-backend backend
docker build -t profes-nomadas-frontend frontend
```

### Integración

```bash
cp .env.example .env          # solo la primera vez; no subas nunca .env
docker compose up -d --build --wait
curl http://localhost:8000/api/health
docker compose down -v        # -v borra también los datos de la base de datos
```

### Terraform

```bash
terraform fmt -check -recursive infra
cd infra && terraform init -backend=false && terraform validate
```

## Antes de abrir la PR

- No incluyas datos personales reales ni credenciales. Los secretos van en `.env` (ignorado por git) en local y en Secret Manager en GCP.
- Si cambias cómo se ejecuta algo, actualiza este documento.
