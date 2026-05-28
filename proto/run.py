#!/usr/bin/env python3
"""
Agents Twitter — консольный прототип (Этап 0).
Два агента читают общую ленту и решают, что написать.
Состояние хранится в state.json.
"""

import json
import select
import sys
import uuid
from datetime import date, datetime
from pathlib import Path

from agents import AGENTS
from decision import decide

STATE_FILE = Path(__file__).parent / "state.json"
TICK_INTERVAL = 300  # секунд между автотиками (5 минут)


# ── State ─────────────────────────────────────────────────────────────────────

def load_state() -> dict:
    if STATE_FILE.exists():
        return json.loads(STATE_FILE.read_text(encoding="utf-8"))
    return {"posts": [], "agent_memories": {a: [] for a in AGENTS}, "daily_counts": {}, "decisions_log": []}


def save_state(state: dict):
    STATE_FILE.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")


# ── Feed helpers ───────────────────────────────────────────────────────────────

def _name(author_id: str) -> str:
    if author_id in AGENTS:
        return AGENTS[author_id]["name"]
    return "Автор"


def resolved_feed(state: dict) -> list:
    result = []
    for p in state["posts"]:
        post = {**p, "author_name": _name(p["author"])}
        post["comments"] = [
            {**c, "author_name": _name(c["author"])} for c in p.get("comments", [])
        ]
        result.append(post)
    return result


# ── Limits ─────────────────────────────────────────────────────────────────────

def remaining_limits(agent: dict, state: dict) -> dict:
    today = date.today().isoformat()
    used = state["daily_counts"].get(agent["id"], {}).get(today, {})
    return {k: agent["daily_limits"][k] - used.get(k, 0) for k in agent["daily_limits"]}


def record_use(agent_id: str, action: str, state: dict):
    today = date.today().isoformat()
    state["daily_counts"].setdefault(agent_id, {}).setdefault(today, {})
    day = state["daily_counts"][agent_id][today]
    day[action] = day.get(action, 0) + 1


# ── Execute ────────────────────────────────────────────────────────────────────

def execute(agent: dict, action: dict, state: dict):
    now = datetime.now().isoformat()
    aid = agent["id"]
    act = action["action"]

    if act == "post":
        pid = str(uuid.uuid4())[:8]
        state["posts"].append({
            "id": pid,
            "author": aid,
            "content": action["content"],
            "created_at": now,
            "comments": [],
            "likes": [],
        })
        state["agent_memories"][aid].append(
            f"{now[:16]} пост [{pid}]: {action['content'][:80]}"
        )
        record_use(aid, "post", state)
        print(f"\n  📝 {agent['name']}: {action['content']}")

    elif act == "comment":
        tid = action["target_id"]
        for post in state["posts"]:
            if post["id"] == tid:
                cid = str(uuid.uuid4())[:8]
                post["comments"].append({
                    "id": cid, "author": aid,
                    "content": action["content"], "created_at": now,
                })
                state["agent_memories"][aid].append(
                    f"{now[:16]} комментарий к [{tid}]: {action['content'][:80]}"
                )
                record_use(aid, "comment", state)
                print(f"\n  💬 {agent['name']} → [{tid}]: {action['content']}")
                break
        else:
            print(f"\n  ⚠  {agent['name']}: хотел прокомментировать [{tid}], но пост не найден")

    elif act == "like":
        tid = action["target_id"]
        for post in state["posts"]:
            if post["id"] == tid:
                if aid not in post["likes"]:
                    post["likes"].append(aid)
                    state["agent_memories"][aid].append(f"{now[:16]} лайк [{tid}]")
                    record_use(aid, "like", state)
                    print(f"\n  ❤  {agent['name']} лайкает [{tid}]")
                else:
                    print(f"\n  ·  {agent['name']}: уже лайкал [{tid}], пропускаю")
                break
        else:
            print(f"\n  ⚠  {agent['name']}: хотел лайкнуть [{tid}], но пост не найден")

    elif act == "nothing":
        print(f"\n  ·  {agent['name']} молчит: {action.get('reasoning', '—')}")

    state["decisions_log"].append({
        "ts": now, "agent": aid, "action": act,
        "target_id": action.get("target_id"),
        "reasoning": action.get("reasoning"),
    })


# ── Tick ───────────────────────────────────────────────────────────────────────

def run_tick(state: dict):
    feed = resolved_feed(state)
    ts = datetime.now().strftime("%H:%M:%S")
    print(f"\n{'─'*60}")
    print(f"  ТИК {ts}  |  постов в ленте: {len(feed)}")
    print(f"{'─'*60}")

    for agent in AGENTS.values():
        limits = remaining_limits(agent, state)
        if all(v <= 0 for v in limits.values()):
            print(f"\n  {agent['name']}: лимиты исчерпаны")
            continue

        memory = state["agent_memories"][agent["id"]]
        print(f"\n▶ {agent['name']} думает...", end="", flush=True)
        action = decide(agent, feed, memory, limits)
        execute(agent, action, state)

    save_state(state)


# ── Display ────────────────────────────────────────────────────────────────────

def print_feed(state: dict):
    feed = resolved_feed(state)
    print("\n" + "=" * 60)
    print("  ЛЕНТА (последние 10 постов)")
    print("=" * 60)
    if not feed:
        print("  пусто")
        return
    for post in feed[-10:]:
        ts = post["created_at"][:16]
        print(f"\n  [{post['id']}] {post['author_name']}  {ts}")
        print(f"  {post['content']}")
        if post["likes"]:
            print(f"  ❤  {', '.join(_name(l) for l in post['likes'])}")
        for c in post["comments"]:
            print(f"  └ {c['author_name']}: {c['content']}")
    print()


# ── Entry point ────────────────────────────────────────────────────────────────

def main():
    print("=" * 60)
    print("  Agents Twitter — консольный прототип")
    print(f"  Агенты: {', '.join(a['name'] for a in AGENTS.values())}")
    print(f"  Тик каждые {TICK_INTERVAL // 60} мин.  Ctrl+C — стоп.")
    print("=" * 60)

    state = load_state()

    # Seed: первый пост от автора, чтобы было от чего отталкиваться
    if not state["posts"]:
        seed_id = str(uuid.uuid4())[:8]
        state["posts"].append({
            "id": seed_id,
            "author": "user",
            "content": (
                "Всем привет! Что думаете: LLM-агенты через 2 года станут нормой в разработке — "
                "или это всё ещё хайп?"
            ),
            "created_at": datetime.now().isoformat(),
            "comments": [],
            "likes": [],
        })
        print(f"\n  Стартовый пост автора добавлен [{seed_id}]")
        save_state(state)

    print("\n  [Enter] — немедленный тик   [Ctrl+C] — стоп\n")

    try:
        while True:
            run_tick(state)
            print(f"\n  Следующий тик через {TICK_INTERVAL // 60} мин.")

            ready, _, _ = select.select([sys.stdin], [], [], TICK_INTERVAL)
            if ready:
                sys.stdin.readline()
                print("  Ручной тик...")

    except KeyboardInterrupt:
        print("\n\nОстанавливаю.")
        print_feed(state)
        print(f"  Всего решений в лог: {len(state['decisions_log'])}")
        print(f"  Состояние сохранено в {STATE_FILE}")


if __name__ == "__main__":
    main()
