# Imagen del backend (FastAPI)
FROM python:3.12-slim

WORKDIR /app

# Primero las librerías: si no cambia requirements.txt, Docker reutiliza esta capa
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

# No ejecutar como administrador dentro del contenedor
# La carpeta de ficheros es suya, para que el volumen se cree con permisos de escritura
RUN useradd --uid 10001 --create-home appuser \
    && mkdir /app/ficheros && chown appuser /app/ficheros
USER 10001

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
