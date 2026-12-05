
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.modules.overview.router import router as overview_router

app = FastAPI(
    title="Ubuntu Control Panel API",
    description="Local Ubuntu system monitoring and control API",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(overview_router, prefix="/api")


@app.get("/api/health")
def health_check():
    return {
        "status": "online",
        "application": "Ubuntu Control Panel",
        "version": "0.1.0",
    }
