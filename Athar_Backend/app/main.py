import os
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from . import config
from .database import Base, engine
from .routers import (analysis, app_context, demo, auth, customer_analysis, dashboard, data, export, help as help_router, notifications,
                      recommendations, security as security_router, segments, settings, users)
from .database import SessionLocal
from .migrate import add_missing_columns
from .services.runner import fail_stale_runs


@asynccontextmanager
async def lifespan(app: FastAPI):
    config.check_production_config()
    os.makedirs("data", exist_ok=True)
    Base.metadata.create_all(bind=engine)   # creates tables on first run (no migrations needed for a course project)
    add_missing_columns(engine, Base)
    with SessionLocal() as db:
        fail_stale_runs(db)
    yield


app = FastAPI(title="Athar API", description="Customer Behavior Discovery & Segmentation", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(data.router)
app.include_router(analysis.router)
app.include_router(dashboard.router)
app.include_router(customer_analysis.router)
app.include_router(segments.router)
app.include_router(recommendations.router)
for r in (app_context.router, demo.router, notifications.router, settings.router, security_router.router, export.router, help_router.router):
    app.include_router(r)


@app.get("/api/health", tags=["System"])
def health():
    return {"status": "ok"}


def _friendly(err: dict) -> str:
    """Turn pydantic errors into the inline messages the UI shows under each field."""
    field = str(err["loc"][-1]) if err["loc"] else ""
    kind, msg = err["type"], err.get("msg", "")
    if "email" in field and kind != "missing" or (field == "email" and kind == "missing"):
        return "Enter a valid email address, like name@example.com."
    if field == "password" and (kind == "missing" or (kind == "string_too_short" and err.get("ctx", {}).get("min_length") == 1)):
        return "Enter your password."
    if kind == "string_too_short" and "password" in field:
        return f"Use at least {err['ctx']['min_length']} characters."
    if kind == "string_too_short" and field == "full_name":
        return "Enter your full name."
    if kind == "string_too_short":
        return f"Enter at least {err['ctx']['min_length']} characters."
    if kind in ("literal_error", "enum"):
        return "Choose a valid option."
    if kind == "missing":
        return f"{field.replace('_', ' ').capitalize()} is required."
    return msg.removeprefix("Value error, ")


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request: Request, exc: RequestValidationError):
    errors = [{"field": ".".join(str(p) for p in e["loc"] if p not in ("body", "query", "path")), "message": _friendly(e)}
              for e in exc.errors()]
    return JSONResponse(status_code=422, content={"detail": errors[0]["message"] if errors else "Invalid request", "errors": errors})
