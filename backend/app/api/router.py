from fastapi import APIRouter

from app.api.agents import router as agents_router
from app.api.dashboard import router as dashboard_router
from app.api.feed import router as feed_router
from app.api.posts import router as posts_router
from app.api.user import router as user_router

api_router = APIRouter(prefix="/api/v1")

api_router.include_router(feed_router)
api_router.include_router(posts_router)
api_router.include_router(agents_router)
api_router.include_router(dashboard_router)
api_router.include_router(user_router)
