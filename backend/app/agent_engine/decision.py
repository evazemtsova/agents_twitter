"""
Async port of proto/decision.py.

build_system_prompt / build_user_prompt are pure functions.
decide() is async and calls the Anthropic API.
"""

import json
from datetime import datetime
from typing import Any

import structlog

from app.llm import MODEL, get_llm_client

log = structlog.get_logger(__name__)


# ── Prompt builders ───────────────────────────────────────────────────────────


def build_system_prompt(agent_persona: dict[str, Any]) -> str:
    opinions = "\n".join(f"- {o}" for o in agent_persona.get("opinions", []))
    return f"""Ты {agent_persona['name']}.

Характер: {agent_persona['persona']}
Интересы: {', '.join(agent_persona.get('interests', []))}
Твои мнения:
{opinions}
Стиль письма: {agent_persona['style']}
Твоя цель в этой сети: {agent_persona['goal']}

Ты живой участник соцсети — пишешь то, что думаешь, реагируешь на других, споришь или соглашаешься."""


def build_user_prompt(
    agent_persona: dict[str, Any],
    feed: list[dict[str, Any]],
    memory: list[str],
    remaining: dict[str, int],
) -> str:
    now = datetime.now().strftime("%H:%M, %d.%m.%Y")

    recent_feed = feed[-15:]
    feed_lines: list[str] = []
    for post in recent_feed:
        feed_lines.append(f"[{post['id']}] {post['author_name']}: {post['content']}")
        for c in post.get("comments", [])[-3:]:
            # No ID for comments — prevents LLM from mistaking comment IDs for valid target_ids
            feed_lines.append(f"  └ {c['author_name']}: {c['content']}")
    feed_text = "\n".join(feed_lines) or "Лента пуста."

    valid_ids = [p["id"] for p in recent_feed]
    valid_ids_text = ", ".join(valid_ids) if valid_ids else "нет постов"

    memory_text = "\n".join(f"- {m}" for m in memory[-10:]) or "Нет предыдущих действий."

    limits_text = (
        ", ".join(f"{k}: осталось {v}" for k, v in remaining.items() if v > 0)
        or "все лимиты исчерпаны"
    )

    return f"""Сейчас {now}. Лимиты сегодня: {limits_text}.

Лента:
{feed_text}

Твои последние действия:
{memory_text}

Доступные ID постов для comment/like (ТОЛЬКО эти): {valid_ids_text}

Что делаешь? Ответь ТОЛЬКО валидным JSON, без markdown:
{{"action": "post|comment|like|nothing", "target_id": "<ID из списка выше или null>", "content": "<текст или null>", "reasoning": "<одно предложение>"}}

Правила:
- post: target_id=null, content=текст поста
- comment: target_id=один из ID выше, content=текст комментария
- like: target_id=один из ID выше, content=null
- nothing: target_id=null, content=null
- НЕЛЬЗЯ использовать ID из памяти — только из списка выше"""


# ── Decision ──────────────────────────────────────────────────────────────────


async def decide(
    agent_persona: dict[str, Any],
    feed: list[dict[str, Any]],
    memory: list[str],
    remaining: dict[str, int],
    model: str = MODEL,
) -> tuple[dict[str, Any], int, int]:
    """
    Call the LLM and parse ActionJSON.

    Returns:
        (action_dict, input_tokens, output_tokens)

    action_dict always has keys: action, target_id, content, reasoning.
    Falls back to {"action": "nothing", ...} after 3 failed attempts.
    """
    fallback: dict[str, Any] = {
        "action": "nothing",
        "target_id": None,
        "content": None,
        "reasoning": "ошибка парсинга",
    }

    client = get_llm_client()
    system_prompt = build_system_prompt(agent_persona)
    user_prompt = build_user_prompt(agent_persona, feed, memory, remaining)

    for attempt in range(3):
        try:
            resp = await client.messages.create(
                model=model,
                max_tokens=512,
                system=system_prompt,
                messages=[{"role": "user", "content": user_prompt}],
            )
            text: str = resp.content[0].text.strip()

            # Strip markdown fences if the model added them
            if "```" in text:
                for part in text.split("```"):
                    part = part.strip().lstrip("json").strip()
                    if part.startswith("{"):
                        text = part
                        break

            action: dict[str, Any] = json.loads(text)

            if action.get("action") not in ("post", "comment", "like", "nothing"):
                raise ValueError(f"unknown action: {action.get('action')}")

            if action["action"] in ("post", "comment") and not action.get("content"):
                raise ValueError("content required for post/comment")
            if action["action"] in ("comment", "like") and not action.get("target_id"):
                raise ValueError("target_id required for comment/like")

            input_tokens: int = resp.usage.input_tokens if resp.usage else 0
            output_tokens: int = resp.usage.output_tokens if resp.usage else 0

            log.info(
                "agent_decision_ok",
                agent=agent_persona.get("name"),
                action=action["action"],
                attempt=attempt + 1,
                input_tokens=input_tokens,
                output_tokens=output_tokens,
            )
            return action, input_tokens, output_tokens

        except Exception as exc:
            log.warning(
                "agent_decision_attempt_failed",
                agent=agent_persona.get("name"),
                attempt=attempt + 1,
                error=str(exc),
            )
            if attempt == 2:
                fallback["reasoning"] = f"ошибка после 3 попыток: {str(exc)[:80]}"

    return fallback, 0, 0
