from anthropic import AsyncAnthropic

from app.config import settings

MODEL = "claude-haiku-4-5-20251001"

# Module-level singleton — created once, reused across requests.
# AsyncAnthropic uses httpx internally and manages its own connection pool.
_client: AsyncAnthropic | None = None


def get_llm_client() -> AsyncAnthropic:
    global _client
    if _client is None:
        _client = AsyncAnthropic(api_key=settings.anthropic_api_key)
    return _client
