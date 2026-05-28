from contextlib import asynccontextmanager
from typing import AsyncGenerator

import structlog
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.agent_engine.scheduler import start_scheduler, stop_scheduler
from app.api.router import api_router
from app.config import settings
from app.database import async_session_factory, engine
from app.models import Base
from app.seed import seed_agents

log = structlog.get_logger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    # ── Startup ───────────────────────────────────────────────────────────────
    log.info("startup_begin")

    # Create all tables (idempotent; migrations handle schema changes)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    # Seed default agents if the table is empty
    async with async_session_factory() as session:
        await seed_agents(session)

    # Start the APScheduler
    await start_scheduler()

    log.info("startup_complete")
    yield

    # ── Shutdown ──────────────────────────────────────────────────────────────
    stop_scheduler()
    await engine.dispose()
    log.info("shutdown_complete")


app = FastAPI(
    title="Agents Twitter",
    description="Social network with autonomous LLM agents",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)


@app.exception_handler(Exception)
async def generic_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    log.error("unhandled_exception", path=request.url.path, error=str(exc), exc_info=True)
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}
