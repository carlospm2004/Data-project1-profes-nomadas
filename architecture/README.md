# Arquitectura de la webapp

Cómo está hecha la webapp de Profes Nómadas: qué partes tiene, cómo se comunican y dónde se ejecuta cada una.

En los diagramas 1, 2 y 4:

- **Fondo verde y línea continua:** ya funciona.
- **Fondo amarillo y borde discontinuo:** previsto, todavía no está hecho.

Los motivos de cada tecnología están en el [ADR 002](../docs/adr/002-stack-tecnologico.md).

## 1. Vista general

Quién usa la webapp y con qué se comunica.

```mermaid
flowchart TB
    equipo(["Equipo de Profes Nómadas"])
    clienta(["Clienta"])

    subgraph webapp["Webapp"]
        panel["Panel de administración<br/>React · ordenador"]
        portal["Portal de la clienta<br/>React · móvil"]
        api["API<br/>FastAPI · reglas de negocio"]
        bd[("Base de datos<br/>PostgreSQL")]
        ficheros[("Ficheros<br/>vídeos y documentos")]
    end

    login["Identity Platform<br/>inicio de sesión · Google Cloud"]
    crm["CRM de la empresa<br/>externo · por confirmar"]

    equipo --> panel
    clienta -.-> portal
    panel --> api
    portal -.-> api
    api --> bd
    api --> ficheros
    panel -.->|"inicia sesión"| login
    portal -.->|"inicia sesión"| login
    api -.->|"comprueba quién es"| login
    api -..-> crm

    classDef hecho fill:#dfe8df,stroke:#4f6b4e,color:#2e2b26
    classDef previsto fill:#f7e8c7,stroke:#a84800,color:#2e2b26,stroke-dasharray:5 5
    class panel,api,bd,ficheros hecho
    class portal,login,crm previsto
```

- El **frontend** solo muestra pantallas. Nunca se conecta a la base de datos: todo lo pide a la API.
- La **API** valida los datos, aplica las reglas de negocio y es la única que lee y escribe en la base de datos.
- Los **ficheros** no se guardan en la base de datos. En ella solo está su ruta.
- Las conversaciones con las clientas siguen en **WhatsApp**, fuera de la webapp.

## 2. Entorno local

Lo que se levanta con `docker compose up -d --build --wait`. **Ya funciona.**

```mermaid
flowchart TB
    navegador["Navegador"]

    subgraph compose["Docker Compose"]
        frontend["frontend<br/>Nginx con la web compilada"]
        api["api<br/>FastAPI"]
        db[("db<br/>PostgreSQL 18")]
        vficheros[/"Volumen ficheros"/]
        vdatos[/"Volumen db_data"/]
    end

    scripts["data/db/init/<br/>tablas y datos de prueba"]

    navegador -->|"localhost:8080"| frontend
    frontend -->|"/api/ → api:8000"| api
    api -->|"db:5432"| db
    api --> vficheros
    db --> vdatos
    scripts -->|"solo al crear la base de datos"| db

    classDef hecho fill:#dfe8df,stroke:#4f6b4e,color:#2e2b26
    class frontend,api,db,vficheros,vdatos,scripts hecho
```

- **Nginx** entrega la web y reenvía a la API todo lo que empieza por `/api/`. El navegador solo habla con una dirección.
- Los servicios arrancan **en orden**: primero `db`, después `api` y por último `frontend`. Cada uno espera a que el anterior esté listo.
- Los **volúmenes** conservan los datos al apagar. `docker compose down -v` los borra.
- Para desarrollar también se puede entrar directamente a la API (`localhost:8000`) y a la base de datos (`localhost:5432`).

## 3. Camino de una petición

Qué pasa cuando el equipo abre la ficha de un perfil. **Ya funciona.**

```mermaid
sequenceDiagram
    actor E as Equipo
    participant R as React (navegador)
    participant N as Nginx
    participant A as API (FastAPI)
    participant B as PostgreSQL

    E->>R: Abre un perfil
    R->>N: GET /api/perfiles/1
    N->>A: Reenvía la petición
    A->>A: Comprueba que el id es un número
    A->>B: Consulta SQL con parámetros
    alt El perfil existe
        B-->>A: Datos del perfil y sus fases
        A-->>N: 200 y los datos en JSON
        N-->>R: 200 y los datos en JSON
        R-->>E: Muestra el perfil
    else No existe
        B-->>A: Ninguna fila
        A-->>N: 404 y el motivo
        N-->>R: 404 y el motivo
        R-->>E: Muestra un mensaje de error
    end
```

Cada petición abre su propia conexión con la base de datos y la cierra al terminar.

## 4. Arquitectura en Google Cloud

**Prevista: todavía no hay nada desplegado.** Es la que se decidió en el [ADR 002](../docs/adr/002-stack-tecnologico.md).

```mermaid
flowchart TB
    navegador["Navegador"]

    subgraph gcp["Google Cloud"]
        front["Cloud Run · frontend<br/>Nginx con la web compilada"]
        back["Cloud Run · backend<br/>FastAPI"]
        sql[("Cloud SQL<br/>PostgreSQL")]
        gcs[("Cloud Storage<br/>vídeos y documentos")]
        idp["Identity Platform<br/>inicio de sesión"]
        secretos["Secret Manager<br/>contraseñas y claves"]
        registro["Artifact Registry<br/>imágenes Docker"]
    end

    actions["GitHub Actions"]
    terraform["Terraform"]

    navegador -.-> front
    navegador -.->|"inicia sesión"| idp
    front -.->|"/api/"| back
    back -.-> sql
    back -.-> gcs
    back -.->|"comprueba quién es"| idp
    secretos -.-> back
    actions -.->|"sube las imágenes"| registro
    registro -.-> front
    registro -.-> back
    terraform -.->|"crea los recursos"| gcp

    classDef hecho fill:#dfe8df,stroke:#4f6b4e,color:#2e2b26
    classDef previsto fill:#f7e8c7,stroke:#a84800,color:#2e2b26,stroke-dasharray:5 5
    class actions hecho
    class front,back,sql,gcs,idp,secretos,registro,terraform previsto
```

GitHub Actions ya se usa para las comprobaciones del CI. Lo previsto es usarlo también para desplegar.

### Qué cambia al pasar de local a la nube

| Parte | En local | En Google Cloud (previsto) |
|---|---|---|
| Frontend | Contenedor `frontend` | Cloud Run |
| API | Contenedor `api` | Cloud Run |
| Base de datos | Contenedor `db` | Cloud SQL |
| Ficheros | Volumen `ficheros` | Cloud Storage |
| Contraseñas | Fichero `.env` | Secret Manager |
| Inicio de sesión | No hay todavía | Identity Platform |

Por decidir al desplegar: si Nginx sigue reenviando `/api/` al backend, como en local, o el navegador llama a la API directamente.

## Más información

- [Modelo de datos](../docs/modelo-de-datos/diagrama.md): las tablas y cómo se relacionan.
- [Alcance funcional](../docs/adr/001-alcance-funcional.md): qué hace la webapp.
- [CI y forma de trabajo](../CONTRIBUTING.md).
