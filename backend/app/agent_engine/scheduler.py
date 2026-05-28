"""
APScheduler-based tick scheduler.

On startup: schedules a recurring job for every active agent.
Agents can be started/stopped dynamically via add_agent_job / remove_agent_job.
"""

import structlog
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from sqlalchemy import select

from app.config import settings
from app.database import async_session_factory

log = structlog.get_logger(__name__)

scheduler = AsyncIOScheduler()


async def _tick_job(agent_id: str) -> None:
    """Wrapper executed by APScheduler — creates its own DB session."""
    from app.agent_engine.runner import run_tick  # local import to avoid circular

    async with async_session_factory() as session:
        try:
            result = await run_tick(agent_id, session)
            await session.commit()
            log.info("scheduled_tick_done", **result)
        except Exception as exc:
            await session.rollback()
            log.error("scheduled_tick_error", agent_id=agent_id, error=str(exc))


def _job_id(agent_id: str) -> str:
    return f"agent_tick_{agent_id}"


def add_agent_job(agent_id: str) -> None:
    """Schedule a recurring tick job for an agent (idempotent)."""
    jid = _job_id(agent_id)
    if scheduler.get_job(jid):
        log.debug("scheduler_job_already_exists", job_id=jid)
        return
    scheduler.add_job(
        _tick_job,
        trigger="interval",
        minutes=settings.tick_interval,
        id=jid,
        args=[agent_id],
        replace_existing=True,
        max_instances=1,
        coalesce=True,
    )
    log.info("scheduler_job_added", job_id=jid, interval_minutes=settings.tick_interval)


def remove_agent_job(agent_id: str) -> None:
    """Remove a scheduled tick job for an agent (idempotent)."""
    jid = _job_id(agent_id)
    if scheduler.get_job(jid):
        scheduler.remove_job(jid)
        log.info("scheduler_job_removed", job_id=jid)


async def start_scheduler() -> None:
    """
    Called during app lifespan startup.
    Loads all active agents from DB and schedules their tick jobs.
    """
    from app.models.agent import Agent  # local import to avoid early model import

    async with async_session_factory() as session:
        result = await session.execute(select(Agent).where(Agent.status == "active"))
        active_agents = result.scalars().all()

    for agent in active_agents:
        add_agent_job(agent.id)

    scheduler.start()
    log.info("scheduler_started", active_agents=len(active_agents))


def stop_scheduler() -> None:
    if scheduler.running:
        scheduler.shutdown(wait=False)
        log.info("scheduler_stopped")
