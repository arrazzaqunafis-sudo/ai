from __future__ import annotations

import base64
from typing import Any, Generator
from google import genai
from google.genai import types

from app.config import load_config


def resolve_api_key(override_key: str | None = None) -> str:
    if override_key and override_key.strip():
        return override_key.strip()
    return (load_config().get("gemini_api_key") or "").strip()


def get_client(api_key: str | None = None) -> genai.Client:
    key = resolve_api_key(api_key)
    if not key:
        raise ValueError(
            "API key Gemini belum diatur. Silakan masukkan GEMINI_API_KEY di menu Pengaturan."
        )
    return genai.Client(api_key=key)


def _build_contents(
    messages: list[dict[str, Any]],
) -> list[types.Content]:
    contents: list[types.Content] = []
    for msg in messages:
        role = "model" if msg.get("role") == "assistant" else "user"
        parts: list[types.Part] = []
        text = (msg.get("content") or "").strip()
        if text:
            parts.append(types.Part.from_text(text=text))
        for att in msg.get("attachments") or []:
            b64 = att.get("data_base64")
            mime = att.get("mime_type") or "image/png"
            if b64:
                try:
                    raw = base64.b64decode(b64)
                    parts.append(types.Part.from_bytes(data=raw, mime_type=mime))
                except Exception:
                    pass
        if parts:
            contents.append(types.Content(role=role, parts=parts))
    return contents


def stream_chat(
    messages: list[dict[str, Any]],
    model: str | None = None,
    system_prompt: str | None = None,
    temperature: float | None = None,
    api_key: str | None = None,
) -> Generator[str, None, None]:
    cfg = load_config()
    client = get_client(api_key)
    use_model = model or cfg.get("default_model") or "gemini-3.5-flash-lite"
    use_temp = cfg.get("temperature", 0.7) if temperature is None else float(temperature)
    use_sys = system_prompt if system_prompt is not None else cfg.get("system_prompt", "")

    config = types.GenerateContentConfig(
        temperature=use_temp,
        system_instruction=use_sys or None,
    )
    contents = _build_contents(messages)

    response = client.models.generate_content_stream(
        model=use_model,
        contents=contents,
        config=config,
    )
    for chunk in response:
        text = getattr(chunk, "text", None)
        if text:
            yield text


def generate_text(
    prompt: str,
    model: str | None = None,
    system_prompt: str | None = None,
    temperature: float | None = None,
    api_key: str | None = None,
) -> str:
    cfg = load_config()
    client = get_client(api_key)
    use_model = model or cfg.get("default_model") or "gemini-3.5-flash-lite"
    use_temp = cfg.get("temperature", 0.4) if temperature is None else float(temperature)
    config = types.GenerateContentConfig(
        temperature=use_temp,
        system_instruction=system_prompt or None,
    )
    resp = client.models.generate_content(
        model=use_model,
        contents=prompt,
        config=config,
    )
    return (resp.text or "").strip()


def embed_texts(
    texts: list[str],
    api_key: str | None = None,
) -> list[list[float]] | None:
    key = resolve_api_key(api_key)
    if not key or not texts:
        return None

    cfg = load_config()
    embed_model = cfg.get("embedding_model") or "text-embedding-004"
    client = genai.Client(api_key=key)

    vectors: list[list[float]] = []
    batch_size = 32
    try:
        for i in range(0, len(texts), batch_size):
            batch = texts[i : i + batch_size]
            res = client.models.embed_content(
                model=embed_model,
                contents=batch,
            )
            embeddings = getattr(res, "embeddings", None) or []
            for emb in embeddings:
                vals = getattr(emb, "values", None)
                if not vals:
                    return None
                vectors.append(list(vals))
        return vectors if len(vectors) == len(texts) else None
    except Exception:
        # Try fallback embedding model name if text-embedding-004 isn't enabled
        if embed_model != "gemini-embedding-001":
            try:
                vectors = []
                for i in range(0, len(texts), batch_size):
                    batch = texts[i : i + batch_size]
                    res = client.models.embed_content(
                        model="gemini-embedding-001",
                        contents=batch,
                    )
                    embeddings = getattr(res, "embeddings", None) or []
                    for emb in embeddings:
                        vals = getattr(emb, "values", None)
                        if not vals:
                            return None
                        vectors.append(list(vals))
                return vectors if len(vectors) == len(texts) else None
            except Exception:
                return None
        return None


def test_connection(api_key: str | None = None, model: str | None = None) -> dict[str, Any]:
    cfg = load_config()
    use_model = model or cfg.get("default_model") or "gemini-3.5-flash-lite"
    try:
        reply = generate_text(
            prompt="Balas singkat dengan satu kalimat: Koneksi AetherAI Engine ke Gemini API berhasil.",
            model=use_model,
            temperature=0.1,
            api_key=api_key,
        )
        return {"ok": True, "model": use_model, "message": reply}
    except Exception as exc:
        return {"ok": False, "model": use_model, "message": str(exc)}
