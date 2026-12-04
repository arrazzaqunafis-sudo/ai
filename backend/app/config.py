from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
CHATS_DIR = DATA_DIR / "chats"
RAG_DIR = DATA_DIR / "rag"
UPLOADS_DIR = DATA_DIR / "uploads"
DATASETS_DIR = DATA_DIR / "datasets"
MODELS_DIR = DATA_DIR / "models"
CONFIG_FILE = DATA_DIR / "config.json"

for _d in (DATA_DIR, CHATS_DIR, RAG_DIR, UPLOADS_DIR, DATASETS_DIR, MODELS_DIR):
    _d.mkdir(parents=True, exist_ok=True)

load_dotenv(BASE_DIR / ".env")

DEFAULT_MODELS = [
    {
        "id": "gemini-3.5-flash-lite",
        "name": "Gemini 3.5 Flash-Lite",
        "description": "Cepat, serbaguna, dan ideal untuk chat, RAG, & agent",
    },
    {
        "id": "gemini-3.1-flash-lite",
        "name": "Gemini 3.1 Flash-Lite",
        "description": "Model ringan berlatensi rendah untuk respons instan",
    },
    {
        "id": "gemini-3.5-flash",
        "name": "Gemini 3.5 Flash",
        "description": "Model penalaran lebih mendalam untuk tugas kompleks",
    },
]

DEFAULT_CONFIG: dict[str, Any] = {
    "gemini_api_key": os.getenv("GEMINI_API_KEY", ""),
    "default_model": "gemini-3.5-flash-lite",
    "embedding_model": "text-embedding-004",
    "temperature": 0.7,
    "system_prompt": (
        "Anda adalah AetherAI, asisten mesin AI cerdas berbahasa Indonesia yang "
        "membantu pengguna dalam tanya jawab, analisis dokumen, machine learning, "
        "dan eksekusi tugas berbasis tool secara akurat dan terstruktur."
    ),
}


def load_config() -> dict[str, Any]:
    cfg = dict(DEFAULT_CONFIG)
    if CONFIG_FILE.exists():
        try:
            saved = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
            if isinstance(saved, dict):
                cfg.update({k: v for k, v in saved.items() if v is not None})
        except Exception:
            pass
    env_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not cfg.get("gemini_api_key") and env_key:
        cfg["gemini_api_key"] = env_key
    return cfg


def save_config(updates: dict[str, Any]) -> dict[str, Any]:
    cfg = load_config()
    for key in ("gemini_api_key", "default_model", "embedding_model", "temperature", "system_prompt"):
        if key in updates and updates[key] is not None:
            cfg[key] = updates[key]
    CONFIG_FILE.write_text(json.dumps(cfg, indent=2, ensure_ascii=False), encoding="utf-8")
    return cfg


def mask_api_key(key: str) -> str:
    key = (key or "").strip()
    if not key:
        return ""
    if len(key) <= 8:
        return "*" * len(key)
    return f"{key[:4]}{'*' * (len(key) - 8)}{key[-4:]}"
