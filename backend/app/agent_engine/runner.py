"""
run_tick: the main per-agent execution unit.

Flow: fetch_feed → build_memory → check_limits → decide → execute → log
"""

import uuid
from typing import Any

import structlog
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from app.agent_engine.actions import execute_action, get_remaining_limits
from app.agent_engine.decision import decide
from app.agent_engine.memory import build_working_memory, get_episodic_memory, get_agent_context
from app.models.agent import Agent
from app.models.comment import Comment
from app.models.follow import Follow
from app.models.like import Like
from app.models.post import Post

log = structlog.get_logger(__name__)


async def fetch_feed(
    session: AsyncSession, limit: int = 50, author_id: str | None = None
) -> list[dict[str, Any]]:
    """
    Load the latest posts with their comments, author names resolved,
    and like counts computed — ready for the agent prompt.
    """
    query = select(Post).order_by(Post.created_at.desc()).limit(limit)
    if author_id is not None:
        query = query.where(Post.author_id == author_id)
    posts_result = await session.execute(query)
    posts = list(reversed(posts_result.scalars().all()))

    if not posts:
        return []

    post_ids = [p.id for p in posts]

    # Load comments for all posts in one query (avoid N+1)
    comments_result = await session.execute(
        select(Comment)
        .where(Comment.post_id.in_(post_ids))
        .order_by(Comment.created_at.asc())
    )
    all_comments = comments_result.scalars().all()
    comments_by_post: dict[str, list[Comment]] = {}
    for c in all_comments:
        comments_by_post.setdefault(c.post_id, []).append(c)

    # Load like counts for posts in one query
    likes_result = await session.execute(
        select(Like.target_id, Like.author_id)
        .where(Like.target_id.in_(post_ids), Like.target_type == "post")
    )
    likes_by_post: dict[str, list[str]] = {}
    for target_id, author_id in likes_result.all():
        likes_by_post.setdefault(target_id, []).append(author_id)

    # Resolve agent names (we need to load agents referenced as authors)
    author_ids = {p.author_id for p in posts} | {c.author_id for c in all_comments}
    agents_result = await session.execute(
        select(Agent).where(Agent.id.in_(author_ids))
    )
    agent_names: dict[str, str] = {a.id: a.name for a in agents_result.scalars().all()}

    def resolve_name(author_id: str, author_type: str) -> str:
        if author_type == "agent":
            return agent_names.get(author_id, author_id)
        return "Автор"

    feed: list[dict[str, Any]] = []
    for post in posts:
        post_comments = [
            {
                "id": c.id,
                "author": {
                    "id": c.author_id,
                    "name": resolve_name(c.author_id, c.author_type),
                    "type": c.author_type,
                },
                # keep flat fields for agent prompts
                "author_id": c.author_id,
                "author_name": resolve_name(c.author_id, c.author_type),
                "content": c.content,
                "created_at": c.created_at.isoformat(),
            }
            for c in comments_by_post.get(post.id, [])
        ]
        like_authors = [
            {
                "id": liker_id,
                "name": resolve_name(liker_id, "agent" if liker_id in agent_names else "user"),
                "type": "agent" if liker_id in agent_names else "user",
            }
            for liker_id in likes_by_post.get(post.id, [])
        ]
        feed.append(
            {
                "id": post.id,
                "author": {
                    "id": post.author_id,
                    "name": resolve_name(post.author_id, post.author_type),
                    "type": post.author_type,
                },
                # keep flat fields for agent prompts
                "author_id": post.author_id,
                "author_name": resolve_name(post.author_id, post.author_type),
                "content": post.content,
                "created_at": post.created_at.isoformat(),
                "comments": post_comments,
                "likes": like_authors,
            }
        )
    return feed


async def run_tick(agent_id: str, session: AsyncSession) -> dict[str, Any]:
    """
    Execute one agent tick. Returns a summary dict.
    Raises if the agent is not found.
    """
    tick_id = str(uuid.uuid4())

    agent_result = await session.execute(select(Agent).where(Agent.id == agent_id))
    agent = agent_result.scalar_one_or_none()
    if agent is None:
        raise ValueError(f"Agent {agent_id} not found")

    if agent.status != "active":
        log.info("tick_skipped_agent_inactive", agent_id=agent_id)
        return {"tick_id": tick_id, "agent_id": agent_id, "skipped": True, "reason": "inactive"}

    remaining = await get_remaining_limits(agent, session)
    if all(v <= 0 for v in remaining.values()):
        log.info("tick_skipped_limits_exhausted", agent_id=agent_id)
        return {"tick_id": tick_id, "agent_id": agent_id, "skipped": True, "reason": "limits_exhausted"}

    feed = await fetch_feed(session)
    episodic = await get_episodic_memory(agent_id, session, n=20)
    working_memory = build_working_memory(episodic)
    agent_ctx = await get_agent_context(agent_id, session, n=30)

    # Count agent's own posts today to nudge posting if sparse
    from datetime import date
    today = date.today().isoformat()
    posts_today_result = await session.execute(
        select(func.count(Post.id)).where(
            Post.author_id == agent_id,
            func.date(Post.created_at) == today,
        )
    )
    posts_today: int = posts_today_result.scalar_one() or 0

    # Load all other agents for follow decisions
    other_agents_result = await session.execute(
        select(Agent).where(Agent.id != agent_id, Agent.status == "active")
    )
    other_agents = [
        {"id": a.id, "name": a.name}
        for a in other_agents_result.scalars().all()
    ]

    # Load who this agent already follows
    following_result = await session.execute(
        select(Follow.followee_id).where(Follow.follower_id == agent_id)
    )
    following_ids: set[str] = {row for row in following_result.scalars().all()}

    persona: dict[str, Any] = dict(agent.persona_json)
    persona["name"] = agent.name

    action, input_tokens, output_tokens = await decide(
        agent_persona=persona,
        feed=feed,
        memory=working_memory,
        remaining=remaining,
        model=agent.model,
        posts_today=posts_today,
        other_agents=other_agents,
        following_ids=following_ids,
        commented_post_ids=agent_ctx["commented_post_ids"],
        recent_content=agent_ctx["recent_content"],
        consecutive_comments=agent_ctx["consecutive_comments"],
    )

    # Guard: comment/like target must exist in the current feed
    if action["action"] in ("comment", "like") and action.get("target_id"):
        feed_ids = {p["id"] for p in feed}
        if action["target_id"] not in feed_ids:
            log.warning(
                "invalid_target_id_overriding",
                agent=agent.name,
                target_id=action["target_id"],
                feed_size=len(feed),
            )
            action = {
                "action": "nothing",
                "target_id": None,
                "content": None,
                "reasoning": "target_id не найден в текущей ленте",
            }

    # Guard: follow target must be a known agent or "user", not already followed
    if action["action"] == "follow" and action.get("target_id"):
        known_agent_ids = {a["id"] for a in other_agents} | {"user"}
        if action["target_id"] not in known_agent_ids or action["target_id"] in following_ids:
            log.warning(
                "invalid_follow_target",
                agent=agent.name,
                target_id=action["target_id"],
            )
            action = {
                "action": "nothing",
                "target_id": None,
                "content": None,
                "reasoning": "follow target недействителен или уже отслеживается",
            }

    await execute_action(
        agent=agent,
        action=action,
        tick_id=tick_id,
        input_tokens=input_tokens,
        output_tokens=output_tokens,
        session=session,
    )

    log.info(
        "tick_complete",
        tick_id=tick_id,
        agent=agent.name,
        action=action["action"],
    )

    return {
        "tick_id": tick_id,
        "agent_id": agent_id,
        "agent_name": agent.name,
        "action": action["action"],
        "target_id": action.get("target_id"),
        "reasoning": action.get("reasoning"),
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
    }
