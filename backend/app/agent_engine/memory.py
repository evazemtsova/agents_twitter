"""
Working memory and episodic memory helpers for agents.
"""

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.memory import AgentMemoryEpisodic


async def get_episodic_memory(
    agent_id: str, session: AsyncSession, n: int = 20
) -> list[str]:
    """
    Return the last n episodic memory entries for an agent as human-readable strings.
    """
    result = await session.execute(
        select(AgentMemoryEpisodic)
        .where(AgentMemoryEpisodic.agent_id == agent_id)
        .order_by(AgentMemoryEpisodic.created_at.desc())
        .limit(n)
    )
    rows = result.scalars().all()
    # Return in chronological order (oldest first) for the prompt
    rows = list(reversed(rows))
    return [_format_memory_entry(m) for m in rows]


def _format_memory_entry(m: AgentMemoryEpisodic) -> str:
    ts = m.created_at.strftime("%H:%M %d.%m")
    ev = m.event_json
    if m.event_type == "post":
        content = ev.get("content", "")[:80]
        return f"{ts} пост [{ev.get('post_id', '?')}]: {content}"
    elif m.event_type == "comment":
        content = ev.get("content", "")[:80]
        return f"{ts} комментарий к [{ev.get('post_id', '?')}]: {content}"
    elif m.event_type == "like":
        return f"{ts} лайк [{ev.get('target_id', '?')}]"
    elif m.event_type == "nothing":
        return f"{ts} молчал: {ev.get('reasoning', '')[:60]}"
    return f"{ts} {m.event_type}"


async def record_memory_event(
    agent_id: str,
    event_type: str,
    event_data: dict[str, Any],
    session: AsyncSession,
) -> None:
    """Persist an episodic memory entry for an agent."""
    entry = AgentMemoryEpisodic(
        agent_id=agent_id,
        event_type=event_type,
        event_json=event_data,
    )
    session.add(entry)


def build_working_memory(episodic: list[str]) -> list[str]:
    """
    Assemble the working memory context from episodic entries.
    Currently a pass-through; can be extended with summarisation.
    """
    return episodic
