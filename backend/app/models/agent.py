import uuid
from datetime import datetime

from sqlalchemy import JSON, DateTime, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class Agent(Base):
    __tablename__ = "agents"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    name: Mapped[str] = mapped_column(String, nullable=False)
    persona_json: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    model: Mapped[str] = mapped_column(String, nullable=False, default="claude-haiku-4-5-20251001")
    limits_json: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    schedule_json: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    status: Mapped[str] = mapped_column(String, nullable=False, default="active")  # "active" | "stopped"
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), nullable=False)
