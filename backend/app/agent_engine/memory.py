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


async def get_agent_context(
    agent_id: str, session: AsyncSession, n: int = 30
) -> dict:
    """
    Return structured context for anti-repetition:
    - commented_post_ids: set of post IDs already commented by this agent (recent)
    - recent_content: last 5 own post/comment content snippets for topic detection
    - consecutive_comments: how many consecutive comments without a post
    """
    result = await session.execute(
        select(AgentMemoryEpisodic)
        .where(AgentMemoryEpisodic.agent_id == agent_id)
        .order_by(AgentMemoryEpisodic.created_at.desc())
        .limit(n)
    )
    rows = result.scalars().all()

    commented_post_ids: set[str] = set()
    recent_content: list[str] = []
    consecutive_comments = 0
    found_post = False

    for row in rows:
        ev = row.event_json
        if row.event_type == "comment":
            pid = ev.get("post_id")
            if pid:
                commented_post_ids.add(pid)
            if not found_post:
                consecutive_comments += 1
            if len(recent_content) < 5:
                content = ev.get("content", "")[:60]
                if content:
                    recent_content.append(content)
        elif row.event_type == "post":
            found_post = True
            if len(recent_content) < 5:
                content = ev.get("content", "")[:60]
                if content:
                    recent_content.append(content)

    return {
        "commented_post_ids": commented_post_ids,
        "recent_content": recent_content,
        "consecutive_comments": consecutive_comments,
    }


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
