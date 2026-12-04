from __future__ import annotations

import io
import json
import math
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
from pypdf import PdfReader
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.config import RAG_DIR
from app.services import gemini_service

INDEX_FILE = RAG_DIR / "knowledge_base.json"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _load_index() -> dict[str, Any]:
    if INDEX_FILE.exists():
        try:
            data = json.loads(INDEX_FILE.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                data.setdefault("documents", [])
                data.setdefault("chunks", [])
                return data
        except Exception:
            pass
    return {"documents": [], "chunks": []}


def _save_index(data: dict[str, Any]) -> None:
    INDEX_FILE.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")


def extract_text_from_bytes(filename: str, raw: bytes) -> str:
    ext = Path(filename).suffix.lower()
    if ext == ".pdf":
        reader = PdfReader(io.BytesIO(raw))
        pages: list[str] = []
        for idx, page in enumerate(reader.pages, start=1):
            txt = (page.extract_text() or "").strip()
            if txt:
                pages.append(f"[Halaman {idx}]\n{txt}")
        return "\n\n".join(pages)
    for enc in ("utf-8", "utf-8-sig", "latin-1"):
        try:
            return raw.decode(enc)
        except Exception:
            continue
    return raw.decode("utf-8", errors="ignore")


def chunk_text(text: str, chunk_size: int = 850, overlap: int = 160) -> list[str]:
    clean = "\n".join(line.rstrip() for line in text.replace("\r\n", "\n").splitlines()).strip()
    if not clean:
        return []
    chunks: list[str] = []
    start = 0
    n = len(clean)
    while start < n:
        end = min(n, start + chunk_size)
        if end < n:
            split_at = max(clean.rfind("\n\n", start, end), clean.rfind(". ", start, end))
            if split_at > start + int(chunk_size * 0.45):
                end = split_at + 1
        piece = clean[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= n:
            break
        start = max(start + 1, end - overlap)
    return chunks


def ingest_document(
    filename: str,
    raw: bytes,
    chunk_size: int = 850,
    overlap: int = 160,
    api_key: str | None = None,
) -> dict[str, Any]:
    text = extract_text_from_bytes(filename, raw)
    if not text.strip():
        raise ValueError(f"Tidak ada teks yang dapat diekstrak dari '{filename}'.")

    pieces = chunk_text(text, chunk_size=chunk_size, overlap=overlap)
    if not pieces:
        raise ValueError(f"Dokumen '{filename}' kosong setelah diproses.")

    embeddings = gemini_service.embed_texts(pieces, api_key=api_key)
    embedding_mode = "gemini-embedding" if embeddings else "tfidf-local"

    doc_id = str(uuid.uuid4())[:8]
    doc_meta = {
        "id": doc_id,
        "filename": filename,
        "char_count": len(text),
        "chunk_count": len(pieces),
        "embedding_mode": embedding_mode,
        "created_at": _now_iso(),
    }

    index = _load_index()
    index["documents"].append(doc_meta)
    for idx, piece in enumerate(pieces):
        index["chunks"].append(
            {
                "id": f"{doc_id}_{idx}",
                "doc_id": doc_id,
                "filename": filename,
                "chunk_index": idx,
                "text": piece,
                "embedding": embeddings[idx] if embeddings else None,
            }
        )
    _save_index(index)
    return doc_meta


def list_documents() -> list[dict[str, Any]]:
    index = _load_index()
    docs = list(index.get("documents", []))
    docs.sort(key=lambda d: d.get("created_at") or "", reverse=True)
    return docs


def delete_document(doc_id: str) -> bool:
    index = _load_index()
    before = len(index["documents"])
    index["documents"] = [d for d in index["documents"] if d.get("id") != doc_id]
    index["chunks"] = [c for c in index["chunks"] if c.get("doc_id") != doc_id]
    if len(index["documents"]) < before:
        _save_index(index)
        return True
    return False


def _cosine(a: list[float], b: list[float]) -> float:
    va = np.asarray(a, dtype=np.float32)
    vb = np.asarray(b, dtype=np.float32)
    denom = float(np.linalg.norm(va) * np.linalg.norm(vb))
    if denom == 0.0:
        return 0.0
    val = float(np.dot(va, vb) / denom)
    return 0.0 if math.isnan(val) else val


def search_chunks(
    query: str,
    top_k: int = 4,
    doc_ids: list[str] | None = None,
    api_key: str | None = None,
) -> dict[str, Any]:
    index = _load_index()
    chunks = index.get("chunks", [])
    if doc_ids:
        allowed = set(doc_ids)
        chunks = [c for c in chunks if c.get("doc_id") in allowed]

    if not chunks:
        return {"mode": "empty", "results": []}

    # Try vector similarity if all candidate chunks have embeddings and Gemini query embedding works
    all_have_emb = all(isinstance(c.get("embedding"), list) and len(c["embedding"]) > 0 for c in chunks)
    if all_have_emb:
        q_vecs = gemini_service.embed_texts([query], api_key=api_key)
        if q_vecs and len(q_vecs) == 1:
            qv = q_vecs[0]
            scored = []
            for c in chunks:
                score = _cosine(qv, c["embedding"])
                scored.append((score, c))
            scored.sort(key=lambda x: x[0], reverse=True)
            results = [
                {
                    "chunk_id": c["id"],
                    "doc_id": c["doc_id"],
                    "filename": c["filename"],
                    "chunk_index": c["chunk_index"],
                    "score": round(float(score), 4),
                    "text": c["text"],
                }
                for score, c in scored[:top_k]
            ]
            return {"mode": "gemini-embedding", "results": results}

    # Local TF-IDF cosine fallback (works offline & reliably for any language)
    corpus = [c["text"] for c in chunks]
    vectorizer = TfidfVectorizer(ngram_range=(1, 2), lowercase=True)
    matrix = vectorizer.fit_transform(corpus + [query])
    sims = cosine_similarity(matrix[-1], matrix[:-1]).flatten()
    ranked_indices = np.argsort(sims)[::-1][:top_k]
    results = []
    for idx in ranked_indices:
        c = chunks[int(idx)]
        results.append(
            {
                "chunk_id": c["id"],
                "doc_id": c["doc_id"],
                "filename": c["filename"],
                "chunk_index": c["chunk_index"],
                "score": round(float(sims[int(idx)]), 4),
                "text": c["text"],
            }
        )
    return {"mode": "tfidf-local", "results": results}


def answer_question(
    question: str,
    top_k: int = 4,
    doc_ids: list[str] | None = None,
    model: str | None = None,
    api_key: str | None = None,
) -> dict[str, Any]:
    search_res = search_chunks(question, top_k=top_k, doc_ids=doc_ids, api_key=api_key)
    sources = search_res["results"]
    if not sources:
        return {
            "answer": "Belum ada dokumen di Knowledge Base. Silakan unggah dokumen (PDF, TXT, MD, atau CSV) terlebih dahulu.",
            "retrieval_mode": search_res["mode"],
            "sources": [],
        }

    context_blocks = []
    for i, src in enumerate(sources, start=1):
        context_blocks.append(
            f"[Sumber {i} | File: {src['filename']} | Bagian #{src['chunk_index'] + 1} | Skor: {src['score']}]\n{src['text']}"
        )
    context_text = "\n\n---\n\n".join(context_blocks)

    prompt = (
        "Gunakan potongan dokumen referensi di bawah ini untuk menjawab pertanyaan pengguna secara akurat dalam bahasa Indonesia.\n"
        "Aturan:\n"
        "1. Prioritaskan fakta dari sumber dokumen. Sebutkan rujukan seperti [Sumber 1] saat mengutip.\n"
        "2. Jika informasi tidak ditemukan di dalam dokumen, katakan dengan jujur bahwa dokumen tidak memuat informasi tersebut.\n\n"
        f"=== DOKUMEN REFERENSI ===\n{context_text}\n\n"
        f"=== PERTANYAAN PENGGUNA ===\n{question}"
    )

    try:
        answer = gemini_service.generate_text(
            prompt=prompt,
            model=model,
            system_prompt="Anda adalah asisten RAG yang menjawab berdasarkan konteks dokumen secara faktual dan rapi.",
            temperature=0.25,
            api_key=api_key,
        )
    except Exception as exc:
        answer = (
            f"⚠️ Pencarian dokumen berhasil menemukan {len(sources)} potongan relevan (mode: {search_res['mode']}), "
            f"tetapi sintesis jawaban Gemini gagal: {exc}\n\n"
            "Anda tetap dapat melihat kutipan dokumen yang relevan pada panel Sumber di bawah."
        )

    return {
        "answer": answer,
        "retrieval_mode": search_res["mode"],
        "sources": sources,
    }
