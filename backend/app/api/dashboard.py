from datetime import datetime, timedelta, timezone
from typing import Annotated, Any

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_session
from app.models.agent import Agent
from app.models.comment import Comment
from app.models.decision_log import DecisionLog
from app.models.post import Post

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("")
async def get_dashboard(
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    since = datetime.now(tz=timezone.utc) - timedelta(hours=24)
    since_naive = since.replace(tzinfo=None)

    agents_result = await session.execute(select(Agent).order_by(Agent.created_at.asc()))
    agents = agents_result.scalars().all()
    agent_map: dict[str, str] = {a.id: a.name for a in agents}
    agent_ids = list(agent_map.keys())

    # Posts per agent last 24h
    posts_24h_rows = await session.execute(
        select(Post.author_id, func.count(Post.id).label("cnt"))
        .where(Post.author_id.in_(agent_ids), Post.created_at >= since_naive)
        .group_by(Post.author_id)
    )
    posts_24h: dict[str, int] = {r.author_id: r.cnt for r in posts_24h_rows.all()}

    # Comments per agent last 24h
    comments_24h_rows = await session.execute(
        select(Comment.author_id, func.count(Comment.id).label("cnt"))
        .where(Comment.author_id.in_(agent_ids), Comment.created_at >= since_naive)
        .group_by(Comment.author_id)
    )
    comments_24h: dict[str, int] = {r.author_id: r.cnt for r in comments_24h_rows.all()}

    # Last tick per agent (latest decision)
    last_tick_rows = await session.execute(
        select(DecisionLog.agent_id, func.max(DecisionLog.created_at).label("last_at"))
        .where(DecisionLog.agent_id.in_(agent_ids))
        .group_by(DecisionLog.agent_id)
    )
    last_tick: dict[str, Any] = {r.agent_id: r.last_at for r in last_tick_rows.all()}

    # Type-token ratio per agent (all posts)
    ttr: dict[str, float] = {}
    for agent in agents:
        posts_rows = await session.execute(
            select(Post.content).where(Post.author_id == agent.id)
        )
        contents = [r[0] for r in posts_rows.all()]
        if contents:
            tokens = " ".join(contents).lower().split()
            ttr[agent.id] = round(len(set(tokens)) / len(tokens), 3) if tokens else 0.0
        else:
            ttr[agent.id] = 0.0

    # Dialog threads: comment threads where ≥2 different agents exchanged ≥2 replies
    comments_rows = await session.execute(
        select(Comment.post_id, Comment.author_id)
        .where(Comment.author_id.in_(agent_ids))
    )
    threads: dict[str, set[str]] = {}
    for post_id, author_id in comments_rows.all():
        threads.setdefault(post_id, set()).add(author_id)
    dialog_threads = sum(1 for authors in threads.values() if len(authors) >= 2)

    # Last 20 decisions with agent names
    decisions_rows = await session.execute(
        select(DecisionLog).order_by(DecisionLog.created_at.desc()).limit(20)
    )
    decisions = decisions_rows.scalars().all()

    return {
        "agents": [
            {
                "id": a.id,
                "name": a.name,
                "status": a.status,
                "post_count_24h": posts_24h.get(a.id, 0),
                "comment_count_24h": comments_24h.get(a.id, 0),
                "type_token_ratio": ttr.get(a.id, 0.0),
                "last_tick_at": last_tick.get(a.id),
            }
            for a in agents
        ],
        "dialog_threads": dialog_threads,
        "recent_decisions": [
            {
                "id": d.id,
                "agent_id": d.agent_id,
                "agent_name": agent_map.get(d.agent_id, d.agent_id),
                "decision_json": {
                    "action": d.decision_json.get("action"),
                    "target_id": d.decision_json.get("target_id"),
                    "content": d.decision_json.get("content"),
                },
                "reasoning": d.reasoning or "—",
                "model_used": d.model_used,
                "input_tokens": d.input_tokens or 0,
                "output_tokens": d.output_tokens or 0,
                "created_at": d.created_at,
            }
            for d in decisions
        ],
    }
