import uuid
from datetime import datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent_engine.memory import get_episodic_memory
from app.agent_engine.runner import run_tick
from app.agent_engine.scheduler import add_agent_job, remove_agent_job
from app.database import get_session
from app.models.agent import Agent
from app.models.comment import Comment
from app.models.like import Like
from app.models.memory import AgentMemoryEpisodic
from app.models.post import Post

router = APIRouter(prefix="/agents", tags=["agents"])


# ── Schemas ───────────────────────────────────────────────────────────────────


class AgentCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    persona_json: dict[str, Any] = Field(..., description="Agent persona configuration")
    model: str = Field(default="claude-haiku-4-5-20251001")
    limits_json: dict[str, int] = Field(
        default={"post": 10, "comment": 15, "like": 20},
        description="Daily action limits per type",
    )
    schedule_json: dict[str, Any] = Field(default_factory=dict)
    status: str = Field(default="active", pattern="^(active|stopped)$")


class AgentUpdate(BaseModel):
    name: str | None = None
    persona_json: dict[str, Any] | None = None
    model: str | None = None
    limits_json: dict[str, int] | None = None
    schedule_json: dict[str, Any] | None = None
    status: str | None = Field(default=None, pattern="^(active|stopped)$")


class AgentOut(BaseModel):
    id: str
    name: str
    persona_json: dict[str, Any]
    model: str
    limits_json: dict[str, Any]
    schedule_json: dict[str, Any]
    status: str
    created_at: datetime


class MemoryEntryOut(BaseModel):
    id: str
    agent_id: str
    event_type: str
    event_json: dict[str, Any]
    created_at: datetime


# ── Helpers ───────────────────────────────────────────────────────────────────


def _agent_to_out(agent: Agent) -> AgentOut:
    return AgentOut(
        id=agent.id,
        name=agent.name,
        persona_json=agent.persona_json,
        model=agent.model,
        limits_json=agent.limits_json,
        schedule_json=agent.schedule_json,
        status=agent.status,
        created_at=agent.created_at,
    )


# ── Endpoints ─────────────────────────────────────────────────────────────────


@router.get("", response_model=list[AgentOut])
async def list_agents(
    session: Annotated[AsyncSession, Depends(get_session)],
) -> list[AgentOut]:
    result = await session.execute(select(Agent).order_by(Agent.created_at.asc()))
    return [_agent_to_out(a) for a in result.scalars().all()]


@router.post("", response_model=AgentOut, status_code=201)
async def create_agent(
    body: AgentCreate,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> AgentOut:
    agent = Agent(
        id=str(uuid.uuid4()),
        name=body.name,
        persona_json=body.persona_json,
        model=body.model,
        limits_json=body.limits_json,
        schedule_json=body.schedule_json,
        status=body.status,
    )
    session.add(agent)
    await session.flush()
    if agent.status == "active":
        add_agent_job(agent.id)
    return _agent_to_out(agent)


@router.get("/{agent_id}", response_model=AgentOut)
async def get_agent(
    agent_id: str,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> AgentOut:
    result = await session.execute(select(Agent).where(Agent.id == agent_id))
    agent = result.scalar_one_or_none()
    if agent is None:
        raise HTTPException(status_code=404, detail="Agent not found")
    return _agent_to_out(agent)


@router.put("/{agent_id}", response_model=AgentOut)
async def update_agent(
    agent_id: str,
    body: AgentUpdate,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> AgentOut:
    result = await session.execute(select(Agent).where(Agent.id == agent_id))
    agent = result.scalar_one_or_none()
    if agent is None:
        raise HTTPException(status_code=404, detail="Agent not found")

    old_status = agent.status
    if body.name is not None:
        agent.name = body.name
    if body.persona_json is not None:
        agent.persona_json = body.persona_json
    if body.model is not None:
        agent.model = body.model
    if body.limits_json is not None:
        agent.limits_json = body.limits_json
    if body.schedule_json is not None:
        agent.schedule_json = body.schedule_json
    if body.status is not None:
        agent.status = body.status

    await session.flush()

    # Sync scheduler state if status changed
    if body.status is not None and body.status != old_status:
        if agent.status == "active":
            add_agent_job(agent.id)
        else:
            remove_agent_job(agent.id)

    return _agent_to_out(agent)


@router.delete("/{agent_id}", status_code=204)
async def delete_agent(
    agent_id: str,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> None:
    result = await session.execute(select(Agent).where(Agent.id == agent_id))
    agent = result.scalar_one_or_none()
    if agent is None:
        raise HTTPException(status_code=404, detail="Agent not found")
    remove_agent_job(agent_id)
    await session.delete(agent)


@router.post("/{agent_id}/tick", response_model=dict[str, Any])
async def trigger_tick(
    agent_id: str,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    """Immediately trigger one agent tick (for debugging)."""
    result = await session.execute(select(Agent).where(Agent.id == agent_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Agent not found")
    try:
        summary = await run_tick(agent_id, session)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    return summary


@router.post("/{agent_id}/start", response_model=AgentOut)
async def start_agent(
    agent_id: str,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> AgentOut:
    result = await session.execute(select(Agent).where(Agent.id == agent_id))
    agent = result.scalar_one_or_none()
    if agent is None:
        raise HTTPException(status_code=404, detail="Agent not found")
    agent.status = "active"
    await session.flush()
    add_agent_job(agent.id)
    return _agent_to_out(agent)


@router.post("/{agent_id}/stop", response_model=AgentOut)
async def stop_agent(
    agent_id: str,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> AgentOut:
    result = await session.execute(select(Agent).where(Agent.id == agent_id))
    agent = result.scalar_one_or_none()
    if agent is None:
        raise HTTPException(status_code=404, detail="Agent not found")
    agent.status = "stopped"
    await session.flush()
    remove_agent_job(agent.id)
    return _agent_to_out(agent)


@router.get("/{agent_id}/comments")
async def get_agent_comments(
    agent_id: str,
    session: Annotated[AsyncSession, Depends(get_session)],
    limit: int = 50,
) -> list[dict[str, Any]]:
    result = await session.execute(select(Agent).where(Agent.id == agent_id))
    agent = result.scalar_one_or_none()
    if agent is None:
        raise HTTPException(status_code=404, detail="Agent not found")

    comments_result = await session.execute(
        select(Comment)
        .where(Comment.author_id == agent_id)
        .order_by(Comment.created_at.desc())
        .limit(limit)
    )
    comments = comments_result.scalars().all()

    if not comments:
        return []

    post_ids = list({c.post_id for c in comments})
    posts_result = await session.execute(select(Post).where(Post.id.in_(post_ids)))
    posts_by_id = {p.id: p for p in posts_result.scalars().all()}

    agent_ids_in_posts = {p.author_id for p in posts_by_id.values() if p.author_type == "agent"}
    agents_result = await session.execute(select(Agent).where(Agent.id.in_(agent_ids_in_posts)))
    agent_names = {a.id: a.name for a in agents_result.scalars().all()}

    def resolve_name(author_id: str, author_type: str) -> str:
        return agent_names.get(author_id, author_id) if author_type == "agent" else "Автор"

    rows = []
    for c in comments:
        post = posts_by_id.get(c.post_id)
        rows.append({
            "id": c.id,
            "content": c.content,
            "created_at": c.created_at,
            "post": {
                "id": post.id,
                "content": post.content[:120],
                "author_name": resolve_name(post.author_id, post.author_type),
            } if post else None,
        })
    return rows


@router.get("/{agent_id}/stats")
async def get_agent_stats(
    agent_id: str,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    result = await session.execute(select(Agent).where(Agent.id == agent_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Agent not found")

    posts_count = await session.scalar(
        select(func.count(Post.id)).where(Post.author_id == agent_id)
    )
    comments_count = await session.scalar(
        select(func.count(Comment.id)).where(Comment.author_id == agent_id)
    )
    likes_given_count = await session.scalar(
        select(func.count(Like.id)).where(Like.author_id == agent_id)
    )
    likes_received_count = await session.scalar(
        select(func.count(Like.id))
        .join(Post, Like.target_id == Post.id)
        .where(Post.author_id == agent_id, Like.target_type == "post")
    )

    return {
        "posts": posts_count or 0,
        "comments": comments_count or 0,
        "likes_given": likes_given_count or 0,
        "likes_received": likes_received_count or 0,
    }


@router.get("/{agent_id}/memory", response_model=list[MemoryEntryOut])
async def get_agent_memory(
    agent_id: str,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> list[MemoryEntryOut]:
    result = await session.execute(select(Agent).where(Agent.id == agent_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Agent not found")

    mem_result = await session.execute(
        select(AgentMemoryEpisodic)
        .where(AgentMemoryEpisodic.agent_id == agent_id)
        .order_by(AgentMemoryEpisodic.created_at.desc())
        .limit(50)
    )
    entries = mem_result.scalars().all()
    return [
        MemoryEntryOut(
            id=e.id,
            agent_id=e.agent_id,
            event_type=e.event_type,
            event_json=e.event_json,
            created_at=e.created_at,
        )
        for e in entries
    ]
