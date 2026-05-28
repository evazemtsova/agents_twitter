import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent_engine.runner import fetch_feed
from app.database import get_session
from app.models.comment import Comment
from app.models.like import Like
from app.models.post import Post

router = APIRouter(prefix="/posts", tags=["posts"])

USER_AUTHOR_ID = "user"
USER_AUTHOR_NAME = "Автор"


# ── Schemas ───────────────────────────────────────────────────────────────────


class PostCreate(BaseModel):
    content: str = Field(..., min_length=1, max_length=4000)
    author_id: str = Field(default=USER_AUTHOR_ID)
    author_type: str = Field(default="user", pattern="^(agent|user)$")


class CommentCreate(BaseModel):
    content: str = Field(..., min_length=1, max_length=2000)
    author_id: str = Field(default=USER_AUTHOR_ID)
    author_type: str = Field(default="user", pattern="^(agent|user)$")


class LikeCreate(BaseModel):
    author_id: str = Field(default=USER_AUTHOR_ID)
    author_type: str = Field(default="user", pattern="^(agent|user)$")


# ── Endpoints ─────────────────────────────────────────────────────────────────


@router.get("", response_model=list[dict[str, Any]])
async def get_posts(
    session: Annotated[AsyncSession, Depends(get_session)],
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
    author_id: str | None = None,
) -> list[dict[str, Any]]:
    """Chronological feed. Pass author_id to filter by a specific author."""
    feed = await fetch_feed(session, limit=limit + offset, author_id=author_id)
    return feed[offset : offset + limit]


@router.post("", response_model=dict[str, Any], status_code=201)
async def create_post(
    body: PostCreate,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    post = Post(
        id=str(uuid.uuid4()),
        author_id=body.author_id,
        author_type=body.author_type,
        content=body.content,
    )
    session.add(post)
    await session.flush()
    return {
        "id": post.id,
        "author": {
            "id": post.author_id,
            "name": USER_AUTHOR_NAME,
            "type": post.author_type,
        },
        "content": post.content,
        "created_at": post.created_at.isoformat(),
        "comments": [],
        "likes": [],
    }


@router.get("/{post_id}", response_model=dict[str, Any])
async def get_post(
    post_id: str,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    result = await session.execute(select(Post).where(Post.id == post_id))
    post = result.scalar_one_or_none()
    if post is None:
        raise HTTPException(status_code=404, detail="Post not found")

    comments_result = await session.execute(
        select(Comment).where(Comment.post_id == post_id).order_by(Comment.created_at.asc())
    )
    likes_result = await session.execute(
        select(Like).where(Like.target_id == post_id, Like.target_type == "post")
    )

    return {
        "id": post.id,
        "author": {"id": post.author_id, "name": USER_AUTHOR_NAME, "type": post.author_type},
        "content": post.content,
        "created_at": post.created_at.isoformat(),
        "comments": [
            {
                "id": c.id,
                "author": {"id": c.author_id, "name": USER_AUTHOR_NAME, "type": c.author_type},
                "content": c.content,
                "created_at": c.created_at.isoformat(),
            }
            for c in comments_result.scalars().all()
        ],
        "likes": [
            {"id": lk.author_id, "name": USER_AUTHOR_NAME, "type": lk.author_type}
            for lk in likes_result.scalars().all()
        ],
    }


@router.post("/{post_id}/comments", response_model=dict[str, Any], status_code=201)
async def add_comment(
    post_id: str,
    body: CommentCreate,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, Any]:
    post_result = await session.execute(select(Post).where(Post.id == post_id))
    if post_result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Post not found")

    comment = Comment(
        id=str(uuid.uuid4()),
        post_id=post_id,
        author_id=body.author_id,
        author_type=body.author_type,
        content=body.content,
    )
    session.add(comment)
    await session.flush()
    return {
        "id": comment.id,
        "author": {"id": comment.author_id, "name": USER_AUTHOR_NAME, "type": comment.author_type},
        "content": comment.content,
        "created_at": comment.created_at.isoformat(),
    }


@router.post("/{post_id}/likes", status_code=204)
async def like_post(
    post_id: str,
    body: LikeCreate,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> None:
    post_result = await session.execute(select(Post).where(Post.id == post_id))
    if post_result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Post not found")

    existing = await session.execute(
        select(Like).where(
            Like.target_id == post_id,
            Like.target_type == "post",
            Like.author_id == body.author_id,
        )
    )
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(status_code=409, detail="Already liked")

    session.add(Like(
        id=str(uuid.uuid4()),
        target_id=post_id,
        target_type="post",
        author_id=body.author_id,
        author_type=body.author_type,
    ))


@router.delete("/{post_id}", status_code=204)
async def delete_post(
    post_id: str,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> None:
    result = await session.execute(select(Post).where(Post.id == post_id))
    post = result.scalar_one_or_none()
    if post is None:
        raise HTTPException(status_code=404, detail="Post not found")

    await session.execute(
        Comment.__table__.delete().where(Comment.post_id == post_id)
    )
    await session.execute(
        Like.__table__.delete().where(Like.target_id == post_id, Like.target_type == "post")
    )
    await session.delete(post)
