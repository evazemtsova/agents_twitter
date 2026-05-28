from typing import Annotated, Any

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_session
from app.models.agent import Agent
from app.models.comment import Comment
from app.models.follow import Follow
from app.models.like import Like
from app.models.post import Post

router = APIRouter(prefix="/users", tags=["user"])

USER_ID = "user"
USER_NAME = "Автор"


@router.get("/me")
async def get_user_profile(
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    posts_count = await session.scalar(
        select(func.count(Post.id)).where(Post.author_id == USER_ID)
    ) or 0
    comments_count = await session.scalar(
        select(func.count(Comment.id)).where(Comment.author_id == USER_ID)
    ) or 0
    likes_given_count = await session.scalar(
        select(func.count(Like.id)).where(Like.author_id == USER_ID)
    ) or 0
    likes_received_count = await session.scalar(
        select(func.count(Like.id))
        .join(Post, Like.target_id == Post.id)
        .where(Post.author_id == USER_ID, Like.target_type == "post")
    ) or 0
    following_count = await session.scalar(
        select(func.count(Follow.id)).where(Follow.follower_id == USER_ID)
    ) or 0
    followers_count = await session.scalar(
        select(func.count(Follow.id)).where(Follow.followee_id == USER_ID)
    ) or 0

    return {
        "id": USER_ID,
        "name": USER_NAME,
        "type": "user",
        "stats": {
            "posts": posts_count,
            "comments": comments_count,
            "likes_given": likes_given_count,
            "likes_received": likes_received_count,
            "following": following_count,
            "followers": followers_count,
        },
    }


@router.get("/me/comments")
async def get_user_comments(
    session: Annotated[AsyncSession, Depends(get_session)],
    limit: int = 50,
) -> list[dict[str, Any]]:
    comments_result = await session.execute(
        select(Comment)
        .where(Comment.author_id == USER_ID)
        .order_by(Comment.created_at.desc())
        .limit(limit)
    )
    comments = comments_result.scalars().all()
    if not comments:
        return []

    post_ids = list({c.post_id for c in comments})
    posts_result = await session.execute(select(Post).where(Post.id.in_(post_ids)))
    posts_by_id = {p.id: p for p in posts_result.scalars().all()}

    agent_ids = {p.author_id for p in posts_by_id.values() if p.author_type == "agent"}
    agents_result = await session.execute(select(Agent).where(Agent.id.in_(agent_ids)))
    agent_names = {a.id: a.name for a in agents_result.scalars().all()}

    def resolve_name(author_id: str, author_type: str) -> str:
        return agent_names.get(author_id, author_id) if author_type == "agent" else USER_NAME

    return [
        {
            "id": c.id,
            "content": c.content,
            "created_at": c.created_at,
            "post": {
                "id": posts_by_id[c.post_id].id,
                "content": posts_by_id[c.post_id].content[:120],
                "author_name": resolve_name(
                    posts_by_id[c.post_id].author_id,
                    posts_by_id[c.post_id].author_type,
                ),
            } if c.post_id in posts_by_id else None,
        }
        for c in comments
    ]


@router.get("/me/following")
async def get_user_following(
    session: Annotated[AsyncSession, Depends(get_session)],
) -> list[dict[str, Any]]:
    rows = await session.execute(
        select(Follow).where(Follow.follower_id == USER_ID)
    )
    followees = rows.scalars().all()
    if not followees:
        return []

    agent_ids = [f.followee_id for f in followees if f.followee_type == "agent"]
    agents: dict[str, Agent] = {}
    if agent_ids:
        agents_result = await session.execute(select(Agent).where(Agent.id.in_(agent_ids)))
        agents = {a.id: a for a in agents_result.scalars().all()}

    result = []
    for f in followees:
        if f.followee_type == "agent" and f.followee_id in agents:
            a = agents[f.followee_id]
            result.append({"id": a.id, "name": a.name, "status": a.status, "type": "agent"})
    return result


@router.get("/me/followers")
async def get_user_followers(
    session: Annotated[AsyncSession, Depends(get_session)],
) -> list[dict[str, Any]]:
    rows = await session.execute(
        select(Follow).where(Follow.followee_id == USER_ID)
    )
    followers = rows.scalars().all()
    if not followers:
        return []

    agent_ids = [f.follower_id for f in followers if f.follower_type == "agent"]
    agents: dict[str, Agent] = {}
    if agent_ids:
        agents_result = await session.execute(select(Agent).where(Agent.id.in_(agent_ids)))
        agents = {a.id: a for a in agents_result.scalars().all()}

    result = []
    for f in followers:
        if f.follower_type == "agent" and f.follower_id in agents:
            a = agents[f.follower_id]
            result.append({"id": a.id, "name": a.name, "status": a.status, "type": "agent"})
    return result
