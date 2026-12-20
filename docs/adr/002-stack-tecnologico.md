# ADR 002 — Stack tecnológico

- **Estado:** Aceptado
- **Fecha:** 2026-12-20
- **Issue:** #5
- **Discussion:** #14

## Contexto

El proyecto requiere desarrollar una WebApp que permita gestionar los recorridos de los clientes de Profes Nómadas, realizar el seguimiento de su progreso y analizar las métricas asociadas.

El uso de Google Cloud Platform (GCP) es un requisito del proyecto.

Se busca una arquitectura sencilla, que aproveche los servicios gestionados de GCP, facilite el desarrollo por parte del equipo y permita incorporar nuevas funcionalidades conforme evolucionen las necesidades de la empresa.

## Decisión

### Backend — Python + FastAPI

Se utilizará Python junto con FastAPI para desarrollar una API REST que centralice la lógica de negocio y la comunicación entre el frontend, la base de datos y los servicios externos.

Motivos:

- Familiaridad del equipo con Python.
- Facilidad de desarrollo y mantenimiento.
- Validación de datos y generación automática de documentación mediante OpenAPI y Swagger UI.
- Facilidad de integración con el CRM y los servicios de GCP.

### Frontend — React + TypeScript + Vite

Se utilizará el mismo stack para desarrollar el portal de administración y el aula virtual.

- React: desarrollo de interfaces mediante componentes reutilizables.
- TypeScript: tipado estático y reducción de errores en la comunicación con la API.
- Vite: entorno de desarrollo y compilación del frontend.

Motivos:

- Amplia documentación y ecosistema de librerías.
- Reutilización de componentes entre ambos portales.
- Disponibilidad de herramientas para desarrollar formularios, tablas y gráficos.
- Posibilidad de generar tipos a partir del esquema OpenAPI del backend.

### Base de datos — PostgreSQL + Cloud SQL

Se utilizará PostgreSQL como sistema de gestión de bases de datos relacionales, desplegado mediante Cloud SQL.

Motivos:

- Adecuación al modelo de datos relacional definido.
- Integridad y consistencia de los datos.
- Familiaridad del equipo con SQL y PostgreSQL.
- Reducción de las tareas de administración y mantenimiento de la base de datos mediante un servicio gestionado.

### Almacenamiento — Google Cloud Storage

Se utilizará Google Cloud Storage para almacenar:

- Vídeos.
- Documentos y plantillas.
- Archivos entregados por los clientes.
- Otros recursos multimedia.

En PostgreSQL se almacenarán las referencias y los metadatos de los archivos, evitando almacenar directamente su contenido binario en la base de datos.

### Analítica — SQL sobre PostgreSQL

Las métricas de la aplicación se calcularán inicialmente mediante consultas SQL sobre PostgreSQL.

Teniendo en cuenta el volumen de datos esperado, no se considera necesario incorporar BigQuery en esta primera fase.

### Despliegue — Cloud Run

Tanto el backend como el frontend se desplegarán mediante Cloud Run:

- Backend: aplicación FastAPI contenerizada.
- Frontend: aplicación compilada con Vite y servida mediante Nginx en un contenedor.

Motivos:

- No requiere gestionar máquinas virtuales.
- Escalado automático en función de la demanda.
- Posibilidad de escalar a cero instancias.
- Modelo de pago por uso.
- Integración con el resto de los servicios de GCP.

### Autenticación — Identity Platform

Se utilizará Identity Platform, el servicio nativo de GCP para la autenticación y gestión de identidades.

Las credenciales de los usuarios serán gestionadas por este servicio. En PostgreSQL se almacenará el identificador de autenticación (`auth_uid`) junto con el rol del usuario.

La comprobación de permisos y la autorización de las operaciones se realizarán desde el backend.

### Gestión de secretos — Secret Manager

Se utilizará Secret Manager para almacenar y gestionar las credenciales y los secretos necesarios en el entorno de GCP.

En ningún caso se almacenarán credenciales o secretos en el repositorio.

### Contenedores e infraestructura como código

- **Docker:** contenerización de la aplicación.
- **Docker Compose:** configuración y ejecución del entorno de desarrollo local.
- **Artifact Registry:** almacenamiento de las imágenes Docker en GCP.
- **Terraform:** definición y aprovisionamiento de los recursos de GCP mediante código.

La configuración de CI/CD se tratará en su correspondiente issue.

## Resumen del stack tecnológico

| Componente | Tecnología |
|---|---|
| Backend | Python + FastAPI |
| Frontend | React + TypeScript + Vite |
| Base de datos | PostgreSQL + Cloud SQL |
| Almacenamiento | Google Cloud Storage |
| Analítica | SQL sobre PostgreSQL |
| Despliegue del backend | Cloud Run |
| Despliegue del frontend | Nginx + Cloud Run |
| Autenticación | Identity Platform |
| Gestión de secretos | Secret Manager |
| Contenedores | Docker |
| Desarrollo local | Docker Compose |
| Registro de imágenes | Artifact Registry |
| Infraestructura como código | Terraform |

## Alternativas consideradas

| Alternativa | Motivo por el que no se incorpora inicialmente |
|---|---|
| Compute Engine | Requiere gestionar máquinas virtuales sin que existan necesidades de infraestructura que lo justifiquen. |
| BigQuery | El volumen de datos esperado permite calcular las métricas directamente sobre PostgreSQL. |
| Sistema de autenticación propio | Identity Platform permite delegar la gestión de identidades y credenciales, reduciendo la complejidad del desarrollo. |

## Consecuencias

- Se reduce la complejidad operativa mediante servicios gestionados de GCP.
- Se mantiene una separación entre frontend, backend, base de datos y almacenamiento.
- Se facilita la reproducción del entorno de desarrollo entre los miembros del equipo.
- Se adquiere cierta dependencia de los servicios de GCP.
- Será necesario supervisar los costes de los recursos desplegados.
- El stack podrá evolucionar si aumentan el volumen de datos o las necesidades de la empresa.

## Referencias

- [Issue #5 — Definir la solución](https://github.com/carlospm2004/Data-project1-profes-nomadas/issues/5)
- [Discussion #14 — Stack tecnológico](https://github.com/carlospm2004/Data-project1-profes-nomadas/discussions/14)
- [ADR 001 — Alcance funcional](001-alcance-funcional.md)