# AGENTS.md — Profes Nómadas

## 1. Contexto del proyecto

Este repositorio corresponde al primer Data Project del Máster en IA, Big Data & Cloud de EDEM, desarrollado para Profes Nómadas.

El objetivo es construir una WebApp que facilite la gestión, asignación y seguimiento de los recorridos que deben completar los clientes para trabajar en el extranjero.

La aplicación contará con dos portales:

- Portal del cliente: aula virtual con contenidos, tareas, documentación y seguimiento del progreso.
- Portal de administración: gestión de clientes, contenidos, recorridos, documentación y análisis de métricas.

El desarrollo inicial estará centrado en Irlanda, manteniendo una arquitectura preparada para incorporar nuevos países y funcionalidades.

## 2. Documentación de referencia

Antes de comenzar una tarea, consulta:

- La issue correspondiente y sus criterios de aceptación.
- `README.md`: información general del repositorio.
- `CONTRIBUTING.md`: convenciones de desarrollo, Git y CI.
- `docs/adr/`: decisiones funcionales y tecnológicas del proyecto.
- `data/README.md`: estructura, configuración y funcionamiento de la base de datos.
- `docs/modelo-de-datos/diagrama.md`: diagrama entidad-relación.
- `docs/modelo-de-datos/diccionario.md`: diccionario de datos.
- `docs/modelo-de-datos/orden-de-insercion.md`: dependencias y orden de inserción de las tablas.
- `DESIGN.md`: guía visual del frontend (colores, tipografía, componentes y estados).
- `docs/mockup/README.md`: mockup de cada pantalla, con su captura y la issue a la que corresponde.

La documentación del modelo de datos se genera automáticamente a partir de PostgreSQL y no debe editarse manualmente.

Si se modifica el modelo de datos, se deberá actualizar la base de datos local y regenerar la documentación mediante el siguiente comando desde la raíz del repositorio:

`python data/db/generar_docs.py`

Los documentos regenerados deberán incluirse en el mismo commit que los cambios correspondientes al modelo de datos.

Las decisiones acordadas por el equipo tienen prioridad sobre las preferencias del agente.

No inventes requisitos, reglas de negocio, estructuras de datos ni integraciones que no estén documentadas o confirmadas.

Si existen contradicciones entre la documentación y el código, comunícalas antes de realizar cambios relevantes.

## 3. Stack tecnológico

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
| CI/CD | GitHub Actions |

No introduzcas tecnologías alternativas ni dependencias relevantes sin justificar su necesidad y consultar previamente con el equipo.

## 4. Estructura del repositorio

| Directorio | Responsabilidad |
|---|---|
| `backend/` | API y lógica de negocio |
| `frontend/` | Interfaces de usuario |
| `data/` | Base de datos y procesamiento de datos |
| `docs/` | Documentación del proyecto |
| `docs/adr/` | Registro de decisiones |
| `architecture/` | Diagramas y documentación de arquitectura |
| `infra/` | Infraestructura y configuración de GCP |
| `.github/` | Workflows, plantillas y configuración de GitHub |

Respeta la estructura existente y las convenciones de cada directorio.

## 5. Metodología de trabajo

Antes de implementar:

1. Lee la documentación y la issue correspondiente.
2. Revisa el código existente y comprueba la rama de trabajo.
3. Identifica los archivos y componentes afectados.
4. Si existen dudas sobre los requisitos, pregunta antes de asumir.
5. Propón un plan para los cambios relevantes y espera su aprobación.

Durante la implementación:

- Trabaja mediante cambios pequeños, independientes y verificables.
- Limita los cambios al alcance de la issue.
- No modifiques código ajeno a la tarea sin justificación.
- Prioriza soluciones sencillas y mantenibles.
- Reutiliza el código existente cuando sea adecuado.
- Evita abstracciones prematuras y funcionalidades no solicitadas.
- Documenta las nuevas decisiones de arquitectura mediante ADR.

## 6. Convenciones de código

- Utiliza nombres descriptivos y coherentes con el código existente.
- Separa la lógica de negocio de la interfaz de usuario.
- Mantén una responsabilidad clara por módulo, clase o función.
- Evita la duplicación innecesaria de código.
- Mantén los archivos en un tamaño razonable, tomando 500 líneas como referencia, salvo excepciones justificadas.
- Añade comentarios cuando sean necesarios para entender decisiones o lógica no evidente.
- No introduzcas dependencias innecesarias.
- Comprueba que las dependencias propuestas existen y proceden de fuentes fiables.
- Respeta los formatos, versiones y herramientas definidos en `CONTRIBUTING.md`.

### Backend

- Valida los datos recibidos por la API.
- Utiliza códigos de estado HTTP adecuados.
- Centraliza la lógica de negocio en el backend.
- Comprueba la autenticación y los permisos de las operaciones protegidas.

### Frontend

- Sigue `DESIGN.md` en cualquier pantalla o componente nuevo.
- Antes de hacer o cambiar una pantalla, abre su captura en `docs/mockup/` y compara el resultado con ella. Si no coincide con la issue o con `DESIGN.md`, mandan estos.
- Utiliza TypeScript y componentes reutilizables.
- Consume los datos a través de la API del backend.
- Gestiona correctamente los estados de carga y error.
- No incluyas credenciales ni lógica sensible en el navegador.
- No confíes exclusivamente en las validaciones del frontend.

### Base de datos

- Respeta el modelo de datos acordado por el equipo.
- Utiliza consultas parametrizadas.
- Mantén la integridad referencial y las restricciones definidas.
- No modifiques la estructura de la base de datos sin justificar el cambio y coordinarlo con el equipo.
- Actualiza la documentación correspondiente cuando cambie el modelo de datos.

## 7. Pruebas y verificación

Todo cambio funcional debe ir acompañado de las pruebas correspondientes.

- Incluye casos normales, casos límite y entradas incorrectas cuando proceda.
- Al corregir un error, intenta reproducirlo mediante una prueba antes de modificar el código.
- Ejecuta las pruebas existentes para detectar posibles regresiones.
- No desactives pruebas ni comprobaciones para conseguir que el CI pase.
- No consideres una tarea terminada únicamente porque el código se haya generado.
- Comprueba, cuando corresponda, el funcionamiento de la aplicación mediante sus interfaces.

Utiliza las herramientas de comprobación establecidas en `CONTRIBUTING.md`, entre ellas:

- Ruff y pytest para Python.
- ESLint, TypeScript, Vitest y Vite para el frontend.
- Gitleaks para la detección de secretos.
- Hadolint y Docker para los contenedores.
- Terraform fmt y validate para la infraestructura.

Al finalizar, indica qué comprobaciones se han ejecutado, sus resultados y cualquier comprobación pendiente.

### Pruebas de integración

Para que las comprobaciones de integración del CI se ejecuten correctamente:

- El servicio de base de datos en `docker-compose.yml` debe llamarse `db`.
- El servicio del backend en `docker-compose.yml` debe llamarse `api`.
- El backend debe disponer del endpoint `GET /api/health`.

El CI identifica los servicios por sus nombres. Si estos no coinciden con los establecidos, las comprobaciones correspondientes se omitirán, aunque el CI pueda finalizar correctamente.

Comprueba siempre qué pruebas se han ejecutado realmente, no solo el resultado global del CI.

## 8. Git y trabajo colaborativo

Cada tarea debe estar asociada a una issue de GitHub.

Las ramas se crearán desde `develop` siguiendo la convención:

- `feature/N-descripcion`
- `fix/N-descripcion`
- `docs/N-descripcion`
- `chore/N-descripcion`

Donde `N` corresponde al número de la issue.

Reglas:

- No trabajes directamente sobre `main` ni `develop`.
- Realiza commits pequeños, coherentes y descriptivos.
- Referencia la issue correspondiente mediante `Refs #N`.
- No sobrescribas ni descartes cambios de otros desarrolladores.
- No reescribas el historial de Git ni realices force push.
- No realices commits, pushes, merges ni abras pull requests sin autorización del desarrollador.
- Las pull requests deben dirigirse a `develop` y utilizar la plantilla del repositorio.
- Las integraciones deben cumplir las comprobaciones del CI y las aprobaciones establecidas en `CONTRIBUTING.md`.

## 9. Seguridad y protección de datos

La aplicación gestionará información personal y documentación de clientes reales.

Por tanto:

- Nunca almacenes credenciales, contraseñas, tokens o claves de API en el código.
- Utiliza `.env` para el entorno local y Secret Manager en GCP.
- Mantén `.env.example` sin credenciales reales.
- No incluyas datos personales reales ni documentos de clientes en el repositorio.
- No subas archivos CSV, XLSX ni archivos de entorno prohibidos por el CI.
- Utiliza datos sintéticos o anonimizados durante el desarrollo y las pruebas.
- No envíes información personal de los clientes a modelos de IA ni a servicios externos no autorizados.
- No registres credenciales ni información personal innecesaria en los logs.
- Aplica el principio de mínimo privilegio.
- Almacena los documentos de clientes en recursos privados y verifica los permisos antes de permitir su acceso.
- Revisa especialmente los cambios relacionados con autenticación, autorización y tratamiento de datos personales.

## 10. Infraestructura y producción

No realices sin autorización explícita:

- Despliegues en GCP.
- Creación, modificación o eliminación de recursos cloud.
- Ejecución de `terraform apply` o `terraform destroy`.
- Modificaciones sobre bases de datos de producción.
- Cambios en permisos IAM o cuentas de servicio.
- Operaciones que puedan generar costes.
- Publicación o exposición de datos y servicios.

Si una tarea requiere alguna de estas acciones, explica previamente qué se va a realizar y cuáles son sus consecuencias.

Prioriza el entorno de desarrollo local para implementar y verificar los cambios.

## 11. Criterios de finalización

Una tarea se considera terminada cuando:

- Cumple los criterios de aceptación de la issue.
- Los cambios se limitan al alcance acordado.
- Las pruebas y comprobaciones aplicables se han ejecutado correctamente.
- La documentación está actualizada cuando corresponde.
- No se han introducido credenciales ni datos personales reales.
- Los cambios están preparados para su revisión por el equipo.

Al finalizar una tarea, proporciona un resumen de:

- Cambios realizados.
- Archivos modificados.
- Pruebas ejecutadas y resultados.
- Decisiones tomadas.
- Limitaciones o cuestiones pendientes.

## 12. Mejora continua

Si durante el desarrollo se detecta un error recurrente en el comportamiento de los agentes, propón una modificación de este documento para evitar que vuelva a ocurrir.

No modifiques este archivo por iniciativa propia sin autorización del equipo.