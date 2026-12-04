from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.config import CHATS_DIR, load_config


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _chat_path(chat_id: str) -> Path:
    safe_id = "".join(c for c in chat_id if c.isalnum() or c in "-_")
    return CHATS_DIR / f"{safe_id}.json"


def create_conversation(
    title: str | None = None,
    model: str | None = None,
    system_prompt: str | None = None,
    temperature: float | None = None,
) -> dict[str, Any]:
    cfg = load_config()
    chat_id = str(uuid.uuid4())[:8]
    now = _now_iso()
    conv = {
        "id": chat_id,
        "title": title or "Percakapan Baru",
        "model": model or cfg.get("default_model", "gemini-3.5-flash-lite"),
        "system_prompt": system_prompt if system_prompt is not None else cfg.get("system_prompt", ""),
        "temperature": cfg.get("temperature", 0.7) if temperature is None else float(temperature),
        "created_at": now,
        "updated_at": now,
        "messages": [],
    }
    _chat_path(chat_id).write_text(json.dumps(conv, indent=2, ensure_ascii=False), encoding="utf-8")
    return conv


def list_conversations() -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    for p in CHATS_DIR.glob("*.json"):
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
            items.append(
                {
                    "id": data["id"],
                    "title": data.get("title", "Percakapan"),
                    "model": data.get("model", "gemini-3.5-flash-lite"),
                    "message_count": len(data.get("messages", [])),
                    "created_at": data.get("created_at"),
                    "updated_at": data.get("updated_at"),
                }
            )
        except Exception:
            continue
    items.sort(key=lambda x: x.get("updated_at") or "", reverse=True)
    return items


def get_conversation(chat_id: str) -> dict[str, Any] | None:
    p = _chat_path(chat_id)
    if not p.exists():
        return None
    return json.loads(p.read_text(encoding="utf-8"))


def save_conversation(conv: dict[str, Any]) -> dict[str, Any]:
    conv["updated_at"] = _now_iso()
    _chat_path(conv["id"]).write_text(json.dumps(conv, indent=2, ensure_ascii=False), encoding="utf-8")
    return conv


def update_conversation_meta(
    chat_id: str,
    title: str | None = None,
    model: str | None = None,
    system_prompt: str | None = None,
    temperature: float | None = None,
) -> dict[str, Any] | None:
    conv = get_conversation(chat_id)
    if not conv:
        return None
    if title is not None:
        conv["title"] = title
    if model is not None:
        conv["model"] = model
    if system_prompt is not None:
        conv["system_prompt"] = system_prompt
    if temperature is not None:
        conv["temperature"] = float(temperature)
    return save_conversation(conv)


def append_message(
    chat_id: str,
    role: str,
    content: str,
    attachments: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    conv = get_conversation(chat_id)
    if not conv:
        conv = create_conversation()
    msg = {
        "id": str(uuid.uuid4())[:8],
        "role": role,
        "content": content,
        "attachments": attachments or [],
        "created_at": _now_iso(),
    }
    conv.setdefault("messages", []).append(msg)
    if role == "user" and (conv.get("title") in ("Percakapan Baru", "", None)):
        clean = content.strip().replace("\n", " ")
        if clean:
            conv["title"] = clean[:42] + ("..." if len(clean) > 42 else "")
    save_conversation(conv)
    return conv


def delete_conversation(chat_id: str) -> bool:
    p = _chat_path(chat_id)
    if p.exists():
        p.unlink()
        return True
    return False
