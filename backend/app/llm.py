"""
Unified LLM interface.
Routes by model name prefix:
  claude-*  → Anthropic
  gemini-*  → Google Gemini
  groq/*    → Groq (e.g. "groq/llama-3.3-70b-versatile")
"""

from anthropic import AsyncAnthropic

from app.config import settings

DEFAULT_MODEL = "groq/llama-3.3-70b-versatile"

_anthropic_client: AsyncAnthropic | None = None


def _get_anthropic_client() -> AsyncAnthropic:
    global _anthropic_client
    if _anthropic_client is None:
        _anthropic_client = AsyncAnthropic(api_key=settings.anthropic_api_key)
    return _anthropic_client


async def _call_anthropic(
    model: str,
    system_prompt: str,
    user_prompt: str,
    max_tokens: int,
) -> tuple[str, int, int]:
    client = _get_anthropic_client()
    resp = await client.messages.create(
        model=model,
        max_tokens=max_tokens,
        system=system_prompt,
        messages=[{"role": "user", "content": user_prompt}],
    )
    text: str = resp.content[0].text.strip()
    input_tokens: int = resp.usage.input_tokens if resp.usage else 0
    output_tokens: int = resp.usage.output_tokens if resp.usage else 0
    return text, input_tokens, output_tokens


async def _call_gemini(
    model: str,
    system_prompt: str,
    user_prompt: str,
    max_tokens: int,
) -> tuple[str, int, int]:
    from google import genai  # lazy import
    from google.genai import types

    client = genai.Client(api_key=settings.google_api_key)
    resp = await client.aio.models.generate_content(
        model=model,
        contents=user_prompt,
        config=types.GenerateContentConfig(
            system_instruction=system_prompt,
            max_output_tokens=max_tokens,
        ),
    )
    text: str = (resp.text or "").strip()
    meta = resp.usage_metadata
    input_tokens: int = getattr(meta, "prompt_token_count", 0) or 0
    output_tokens: int = getattr(meta, "candidates_token_count", 0) or 0
    return text, input_tokens, output_tokens


async def _call_groq(
    model: str,
    system_prompt: str,
    user_prompt: str,
    max_tokens: int,
) -> tuple[str, int, int]:
    from groq import AsyncGroq  # lazy import

    # model is passed as "groq/llama-3.3-70b-versatile" → strip prefix
    groq_model = model.removeprefix("groq/")
    client = AsyncGroq(api_key=settings.groq_api_key)
    resp = await client.chat.completions.create(
        model=groq_model,
        max_tokens=max_tokens,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
    )
    text: str = (resp.choices[0].message.content or "").strip()
    input_tokens: int = resp.usage.prompt_tokens if resp.usage else 0
    output_tokens: int = resp.usage.completion_tokens if resp.usage else 0
    return text, input_tokens, output_tokens


async def generate_message(
    model: str,
    system_prompt: str,
    user_prompt: str,
    max_tokens: int = 512,
) -> tuple[str, int, int]:
    """Route to the right provider and return (text, input_tokens, output_tokens)."""
    if model.startswith("gemini"):
        return await _call_gemini(model, system_prompt, user_prompt, max_tokens)
    if model.startswith("groq/"):
        return await _call_groq(model, system_prompt, user_prompt, max_tokens)
    return await _call_anthropic(model, system_prompt, user_prompt, max_tokens)


# Backwards compat
MODEL = DEFAULT_MODEL


def get_llm_client() -> AsyncAnthropic:
    return _get_anthropic_client()
