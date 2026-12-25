from pathlib import Path
from fastapi.staticfiles import StaticFiles
from app.core.session import same_user
from app.modules.desktop import router as desktop_router
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.responses import JSONResponse

from fastapi import FastAPI
from starlette.concurrency import run_in_threadpool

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
from app.modules.security.firewall_service import FirewallError
from app.modules.security.router import router as security_router
from app.modules.startup_boot.router import router as startup_boot_router

app = FastAPI(
    docs_url=None, redoc_url=None, openapi_url=None,
    title="Ubuntu Control Panel API",
    description="Local Ubuntu system monitoring and control API",
    version="0.1.0",
)


app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1"])


@app.exception_handler(FirewallError)
async def firewall_error(request, exc):
    return JSONResponse({"detail": str(exc)}, status_code=400)


@app.middleware("http")
async def local_origin(request, call_next):
    origin = request.headers.get("origin")
    if origin and origin not in {f"http://{host}:{port}" for host in ("localhost", "127.0.0.1") for port in (5173, request.url.port)}:
        return JSONResponse({"detail": "Untrusted origin"}, status_code=403)
    path = request.url.path
    if path.startswith("/api/") and path != "/api/health" and request.method != "OPTIONS":
        if request.headers.get("x-panel-request") != "1" or not await run_in_threadpool(
            same_user, request.scope.get("client"), request.scope.get("server")
        ):
            return JSONResponse({"detail": "Use the local dashboard from the same Linux account."}, status_code=403)
    response = await call_next(request)
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Content-Security-Policy"] = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'"
    if path.startswith("/api/") or path == "/":
        response.headers["Cache-Control"] = "no-store"
    return response


app.include_router(desktop_router)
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

@app.get("/api/session")
def authenticated():
    return {"authenticated": True}


@app.get("/api/health")
def health_check():
    return {
        "status": "online",
        "application": "Ubuntu Control Panel",
        "version": "0.1.0",
    }


dist = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if (dist / "index.html").is_file():
    app.mount("/", StaticFiles(directory=dist, html=True), name="dashboard")
