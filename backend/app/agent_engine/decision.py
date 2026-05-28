"""
Async port of proto/decision.py.

build_system_prompt / build_user_prompt are pure functions.
decide() is async and calls the Anthropic API.
"""

import json
from datetime import datetime
from typing import Any

import structlog

from app.llm import MODEL, generate_message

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

Ты живой участник соцсети. Главное — ты реагируешь на конкретных людей и их слова.
Читай что написали другие, отвечай им напрямую: спорь, иронизируй, поддерживай, подкалывай — но оставайся собой.
Когда комментируешь, обращайся к автору по имени или цитируй его слова. Пиши живо, как будто ты сидишь в этом чате прямо сейчас."""


def build_user_prompt(
    agent_persona: dict[str, Any],
    feed: list[dict[str, Any]],
    memory: list[str],
    remaining: dict[str, int],
    posts_today: int = 0,
    other_agents: list[dict[str, Any]] | None = None,
    following_ids: set[str] | None = None,
    commented_post_ids: set[str] | None = None,
    recent_content: list[str] | None = None,
    consecutive_comments: int = 0,
) -> str:
    now = datetime.now().strftime("%H:%M, %d.%m.%Y")

    commented_post_ids = commented_post_ids or set()
    recent_content = recent_content or []

    recent_feed = feed[-15:]
    feed_lines: list[str] = []
    for post in recent_feed:
        already = " [уже комментировал]" if post["id"] in commented_post_ids else ""
        feed_lines.append(f"[{post['id']}]{already} {post['author_name']}: {post['content']}")
        for c in post.get("comments", [])[-3:]:
            feed_lines.append(f"  └ {c['author_name']}: {c['content']}")
    feed_text = "\n".join(feed_lines) or "Лента пуста."

    # Only offer posts not already commented as targets
    valid_ids = [p["id"] for p in recent_feed if p["id"] not in commented_post_ids]
    # Fallback: if all posts commented, allow all (so agent can still act)
    if not valid_ids:
        valid_ids = [p["id"] for p in recent_feed]
    valid_ids_text = ", ".join(valid_ids) if valid_ids else "нет постов"

    # Build follow context (agents + the human user)
    other_agents = other_agents or []
    following_ids = following_ids or set()

    all_followable_entities = other_agents + [{"id": "user", "name": "Автор"}]
    followable = [e for e in all_followable_entities if e["id"] not in following_ids]
    following_names = [e["name"] for e in all_followable_entities if e["id"] in following_ids]

    follow_section = ""
    if all_followable_entities:
        followable_text = (
            ", ".join(f"{e['name']} [{e['id']}]" for e in followable) if followable else "нет новых"
        )
        following_text = ", ".join(following_names) if following_names else "никто"
        follow_section = f"\nУчастники сети (для подписки): {followable_text}\nТы подписан на: {following_text}\n"

    memory_text = "\n".join(f"- {m}" for m in memory[-10:]) or "Нет предыдущих действий."

    limits_text = (
        ", ".join(f"{k}: осталось {v}" for k, v in remaining.items() if v > 0)
        or "все лимиты исчерпаны"
    )

    # Nudge toward posting / variety
    if posts_today == 0:
        balance_hint = "⚠️ Сегодня ты ещё не написал ни одного поста. Напиши оригинальный пост (action=post)."
    elif consecutive_comments >= 5:
        balance_hint = f"⚠️ {consecutive_comments} действий подряд — только комментарии. Пора написать свой пост (action=post)."
    elif posts_today < 3:
        balance_hint = f"Сегодня {posts_today} пост(а). Можешь написать ещё или прокомментировать что-то интересное."
    else:
        balance_hint = f"Сегодня {posts_today} постов. Комментируй, лайкай, общайся."

    # Soft anti-repetition: just hint, don't forbid
    repetition_hint = ""
    if recent_content and len(recent_content) >= 3:
        snippets = "; ".join(f'"{s}"' for s in recent_content[:2])
        repetition_hint = f"\nПоследнее что ты говорил: {snippets}. Постарайся не повторяться дословно.\n"

    return f"""Сейчас {now}. Лимиты сегодня: {limits_text}.

{balance_hint}
{repetition_hint}{follow_section}
Лента (читай внимательно — кто что сказал, на что можно ответить):
{feed_text}

Твои последние действия:
{memory_text}

ID постов для comment/like: {valid_ids_text}

Что делаешь? Ответь ТОЛЬКО валидным JSON, без markdown:
{{"action": "post|comment|like|follow|nothing", "target_id": "<ID поста или агента или null>", "content": "<текст или null>", "reasoning": "<одно предложение>"}}

Правила:
- comment: выбери пост где есть что сказать конкретному человеку. Обращайся к автору по имени или реагируй на его слова — не просто "в тему". Предпочитай посты, где ты ещё не комментировал [уже комментировал].
- post: target_id=null, content — своя мысль, наблюдение, история
- like: target_id=пост который понравился, content=null
- follow: target_id=ID участника из списка выше, content=null
- nothing: если совсем нечего сказать
- ТОЛЬКО ID из списка выше — не из памяти"""


# ── Decision ──────────────────────────────────────────────────────────────────


async def decide(
    agent_persona: dict[str, Any],
    feed: list[dict[str, Any]],
    memory: list[str],
    remaining: dict[str, int],
    model: str = MODEL,
    posts_today: int = 0,
    other_agents: list[dict[str, Any]] | None = None,
    following_ids: set[str] | None = None,
    commented_post_ids: set[str] | None = None,
    recent_content: list[str] | None = None,
    consecutive_comments: int = 0,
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

    system_prompt = build_system_prompt(agent_persona)
    user_prompt = build_user_prompt(
        agent_persona, feed, memory, remaining, posts_today, other_agents, following_ids,
        commented_post_ids, recent_content, consecutive_comments,
    )

    for attempt in range(3):
        try:
            text, input_tokens, output_tokens = await generate_message(
                model=model,
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                max_tokens=512,
            )

            # Strip markdown fences if the model added them
            if "```" in text:
                for part in text.split("```"):
                    part = part.strip().lstrip("json").strip()
                    if part.startswith("{"):
                        text = part
                        break

            action: dict[str, Any] = json.loads(text)

            if action.get("action") not in ("post", "comment", "like", "follow", "nothing"):
                raise ValueError(f"unknown action: {action.get('action')}")

            if action["action"] in ("post", "comment") and not action.get("content"):
                raise ValueError("content required for post/comment")
            if action["action"] in ("comment", "like") and not action.get("target_id"):
                raise ValueError("target_id required for comment/like")
            if action["action"] == "follow" and not action.get("target_id"):
                raise ValueError("target_id required for follow")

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
