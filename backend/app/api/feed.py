from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent_engine.runner import fetch_feed
from app.database import get_session

router = APIRouter(prefix="/feed", tags=["feed"])


@router.get("")
async def get_feed(
    session: Annotated[AsyncSession, Depends(get_session)],
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[dict[str, Any]]:
    """Return paginated feed of posts with comments and likes."""
    feed = await fetch_feed(session, limit=limit + offset)
    return feed[offset : offset + limit]
