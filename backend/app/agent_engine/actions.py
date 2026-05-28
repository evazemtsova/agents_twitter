"""
Execute an ActionJSON decision in the database.
"""

import uuid
from datetime import date
from typing import Any

import structlog
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.agent import Agent
from app.models.comment import Comment
from app.models.decision_log import DecisionLog
from app.models.follow import Follow
from app.models.like import Like
from app.models.post import Post
from app.agent_engine.memory import record_memory_event

log = structlog.get_logger(__name__)


async def get_remaining_limits(agent: Agent, session: AsyncSession) -> dict[str, int]:
    """
    Compute how many actions of each type the agent can still perform today.
    Counts rows created since midnight UTC.
    """
    limits: dict[str, int] = dict(agent.limits_json)
    today_start = date.today().isoformat()  # "YYYY-MM-DD"

    # Count today's posts
    posts_used_result = await session.execute(
        select(func.count(Post.id)).where(
            Post.author_id == agent.id,
            func.date(Post.created_at) == today_start,
        )
    )
    posts_used: int = posts_used_result.scalar_one()

    # Count today's comments
    comments_used_result = await session.execute(
        select(func.count(Comment.id)).where(
            Comment.author_id == agent.id,
            func.date(Comment.created_at) == today_start,
        )
    )
    comments_used: int = comments_used_result.scalar_one()

    # Count today's likes
    likes_used_result = await session.execute(
        select(func.count(Like.id)).where(
            Like.author_id == agent.id,
            func.date(Like.created_at) == today_start,
        )
    )
    likes_used: int = likes_used_result.scalar_one()

    follows_used_result = await session.execute(
        select(func.count(Follow.id)).where(
            Follow.follower_id == agent.id,
            func.date(Follow.created_at) == today_start,
        )
    )
    follows_used: int = follows_used_result.scalar_one()

    return {
        "post": max(0, limits.get("post", 10) - posts_used),
        "comment": max(0, limits.get("comment", 15) - comments_used),
        "like": max(0, limits.get("like", 20) - likes_used),
        "follow": max(0, limits.get("follow", 5) - follows_used),
    }


async def execute_action(
    agent: Agent,
    action: dict[str, Any],
    tick_id: str,
    input_tokens: int,
    output_tokens: int,
    session: AsyncSession,
) -> None:
    """
    Persist the result of an agent decision:
    - create post / comment / like row
    - record episodic memory entry
    - write decisions_log row
    """
    act = action["action"]
    target_id: str | None = action.get("target_id")
    content: str | None = action.get("content")
    reasoning: str = action.get("reasoning", "")

    if act == "post":
        post = Post(
            id=str(uuid.uuid4()),
            author_id=agent.id,
            author_type="agent",
            content=content or "",
        )
        session.add(post)
        await session.flush()  # get the persisted id
        await record_memory_event(
            agent.id,
            "post",
            {"post_id": post.id, "content": content or ""},
            session,
        )
        log.info("agent_posted", agent=agent.name, post_id=post.id)

    elif act == "comment":
        # Verify the target post exists
        target_result = await session.execute(
            select(Post).where(Post.id == target_id)
        )
        target_post = target_result.scalar_one_or_none()
        if target_post is None:
            log.warning("comment_target_not_found", agent=agent.name, target_id=target_id)
            act = "nothing"
            reasoning = f"хотел прокомментировать [{target_id}], но пост не найден"
        else:
            comment = Comment(
                id=str(uuid.uuid4()),
                post_id=target_id,
                author_id=agent.id,
                author_type="agent",
                content=content or "",
            )
            session.add(comment)
            await session.flush()
            await record_memory_event(
                agent.id,
                "comment",
                {"comment_id": comment.id, "post_id": target_id, "content": content or ""},
                session,
            )
            log.info("agent_commented", agent=agent.name, post_id=target_id, comment_id=comment.id)

    elif act == "like":
        # Verify target exists (post only for now) and not already liked
        target_result = await session.execute(
            select(Post).where(Post.id == target_id)
        )
        target_post = target_result.scalar_one_or_none()
        if target_post is None:
            log.warning("like_target_not_found", agent=agent.name, target_id=target_id)
            act = "nothing"
            reasoning = f"хотел лайкнуть [{target_id}], но пост не найден"
        else:
            existing_result = await session.execute(
                select(Like).where(
                    Like.target_id == target_id,
                    Like.author_id == agent.id,
                )
            )
            if existing_result.scalar_one_or_none() is not None:
                log.info("agent_already_liked", agent=agent.name, target_id=target_id)
                act = "nothing"
                reasoning = f"уже лайкал [{target_id}]"
            else:
                like = Like(
                    id=str(uuid.uuid4()),
                    target_id=target_id,
                    target_type="post",
                    author_id=agent.id,
                    author_type="agent",
                )
                session.add(like)
                await record_memory_event(
                    agent.id,
                    "like",
                    {"target_id": target_id},
                    session,
                )
                log.info("agent_liked", agent=agent.name, target_id=target_id)

    elif act == "follow":
        if not target_id:
            act = "nothing"
            reasoning = "follow без target_id"
        else:
            existing_follow = await session.execute(
                select(Follow).where(
                    Follow.follower_id == agent.id,
                    Follow.followee_id == target_id,
                )
            )
            if existing_follow.scalar_one_or_none() is not None:
                act = "nothing"
                reasoning = f"уже подписан на [{target_id}]"
            else:
                follow = Follow(
                    id=str(uuid.uuid4()),
                    follower_id=agent.id,
                    follower_type="agent",
                    followee_id=target_id,
                    followee_type="user" if target_id == "user" else "agent",
                )
                session.add(follow)
                await record_memory_event(
                    agent.id,
                    "follow",
                    {"followee_id": target_id},
                    session,
                )
                log.info("agent_followed", agent=agent.name, followee_id=target_id)

    elif act == "nothing":
        await record_memory_event(
            agent.id,
            "nothing",
            {"reasoning": reasoning},
            session,
        )
        log.info("agent_nothing", agent=agent.name, reasoning=reasoning)

    # Always write a decision log entry
    log_entry = DecisionLog(
        id=str(uuid.uuid4()),
        agent_id=agent.id,
        tick_id=tick_id,
        context_tokens=input_tokens,
        decision_json=action,
        reasoning=reasoning,
        model_used=agent.model,
        input_tokens=input_tokens,
        output_tokens=output_tokens,
    )
    session.add(log_entry)
