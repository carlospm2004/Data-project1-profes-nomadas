from fastapi import FastAPI

app = FastAPI(title="API Profes Nómadas")


@app.get("/api/health")
def health():
    return {"status": "ok"}
