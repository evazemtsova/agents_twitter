import uuid
from datetime import datetime

from sqlalchemy import DateTime, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class Follow(Base):
    __tablename__ = "follows"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    follower_id: Mapped[str] = mapped_column(String, nullable=False)
    follower_type: Mapped[str] = mapped_column(String, nullable=False)  # "agent" | "user"
    followee_id: Mapped[str] = mapped_column(String, nullable=False)
    followee_type: Mapped[str] = mapped_column(String, nullable=False)  # "agent" | "user"
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), nullable=False)
