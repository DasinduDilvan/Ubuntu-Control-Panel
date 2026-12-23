
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.modules.overview.router import router as overview_router
from app.modules.monitoring.router import router as monitoring_router
from app.modules.device_health.router import router as device_health_router
from app.modules.power_battery.router import router as power_battery_router
from app.modules.storage.router import router as storage_router
from app.modules.network.router import router as network_router
from app.modules.backup_cloud.router import router as backup_cloud_router

from app.modules.applications.router import router as applications_router
from app.modules.services.router import router as services_router
from app.modules.updates.router import router as updates_router
from app.modules.security.router import router as security_router
from app.modules.startup_boot.router import router as startup_boot_router

app = FastAPI(
    title="Ubuntu Control Panel API",
    description="Local Ubuntu system monitoring and control API",
    version="0.1.0",
)


app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


app.include_router(overview_router, prefix="/api")
app.include_router(monitoring_router, prefix="/api")
app.include_router(device_health_router, prefix="/api")
app.include_router(power_battery_router, prefix="/api")
app.include_router(storage_router, prefix="/api")
app.include_router(network_router, prefix="/api")
app.include_router(backup_cloud_router, prefix="/api")

app.include_router(applications_router,prefix="/api")
app.include_router(services_router)
app.include_router(updates_router)
app.include_router(security_router)
app.include_router(startup_boot_router)

@app.get("/api/health")
def health_check():
    return {
        "status": "online",
        "application": "Ubuntu Control Panel",
        "version": "0.1.0",
    }
