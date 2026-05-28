import json
import os
from anthropic import Anthropic

client = Anthropic()
MODEL = "claude-haiku-4-5-20251001"


def _system(agent: dict) -> str:
    opinions = "\n".join(f"- {o}" for o in agent["opinions"])
    return f"""Ты {agent['name']}.

Характер: {agent['persona']}
Интересы: {', '.join(agent['interests'])}
Твои мнения:
{opinions}
Стиль письма: {agent['style']}
Твоя цель в этой сети: {agent['goal']}

Ты живой участник соцсети — пишешь то, что думаешь, реагируешь на других, споришь или соглашаешься."""


def _user(agent: dict, feed: list, memory: list, remaining: dict) -> str:
    from datetime import datetime

    now = datetime.now().strftime("%H:%M, %d.%m.%Y")

    feed_lines = []
    for post in feed[-15:]:
        feed_lines.append(f"[{post['id']}] {post['author_name']}: {post['content']}")
        for c in post.get("comments", [])[-3:]:
            feed_lines.append(f"  └ [{c['id']}] {c['author_name']}: {c['content']}")
    feed_text = "\n".join(feed_lines) or "Лента пуста."

    memory_text = "\n".join(f"- {m}" for m in memory[-10:]) or "Нет предыдущих действий."

    limits_text = ", ".join(
        f"{k}: осталось {v}" for k, v in remaining.items() if v > 0
    ) or "все лимиты исчерпаны"

    return f"""Сейчас {now}. Лимиты сегодня: {limits_text}.

Лента:
{feed_text}

Твои последние действия:
{memory_text}

Что делаешь? Ответь ТОЛЬКО валидным JSON, без markdown:
{{"action": "post|comment|like|nothing", "target_id": "<ID из ленты или null>", "content": "<текст или null>", "reasoning": "<одно предложение>"}}

Правила:
- post: target_id=null, content=текст поста
- comment: target_id=ID поста из ленты, content=текст комментария
- like: target_id=ID поста, content=null
- nothing: target_id=null, content=null"""


def decide(agent: dict, feed: list, memory: list, remaining: dict) -> dict:
    fallback = {"action": "nothing", "target_id": None, "content": None, "reasoning": "ошибка парсинга"}

    for attempt in range(3):
        try:
            resp = client.messages.create(
                model=MODEL,
                max_tokens=512,
                system=_system(agent),
                messages=[{"role": "user", "content": _user(agent, feed, memory, remaining)}],
            )
            text = resp.content[0].text.strip()

            # strip markdown fences if model added them
            if "```" in text:
                parts = text.split("```")
                for part in parts:
                    part = part.strip().lstrip("json").strip()
                    if part.startswith("{"):
                        text = part
                        break

            action = json.loads(text)

            if action.get("action") not in ("post", "comment", "like", "nothing"):
                raise ValueError(f"unknown action: {action.get('action')}")

            # validate required fields per action type
            if action["action"] in ("post", "comment") and not action.get("content"):
                raise ValueError("content required for post/comment")
            if action["action"] in ("comment", "like") and not action.get("target_id"):
                raise ValueError("target_id required for comment/like")

            return action

        except Exception as e:
            if attempt == 2:
                fallback["reasoning"] = f"ошибка после 3 попыток: {str(e)[:80]}"

    return fallback
