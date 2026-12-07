from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from app.config import DEFAULT_MODELS, load_config, mask_api_key, save_config
from app.services import agent_service, chat_service, gemini_service, ml_service, rag_service

app = FastAPI(title="AetherAI Engine API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _sse(event: dict[str, Any]) -> str:
    return f"data: {json.dumps(event, ensure_ascii=False)}\n\n"


# -------------------- Settings & Health --------------------


class SettingsUpdate(BaseModel):
    gemini_api_key: str | None = None
    default_model: str | None = None
    embedding_model: str | None = None
    temperature: float | None = Field(default=None, ge=0.0, le=2.0)
    system_prompt: str | None = None


class TestKeyRequest(BaseModel):
    gemini_api_key: str | None = None
    model: str | None = None


@app.get("/api/health")
def health() -> dict[str, Any]:
    cfg = load_config()
    return {
        "status": "ok",
        "has_api_key": bool((cfg.get("gemini_api_key") or "").strip()),
        "default_model": cfg.get("default_model"),
    }


@app.get("/api/settings")
def get_settings() -> dict[str, Any]:
    cfg = load_config()
    raw_key = (cfg.get("gemini_api_key") or "").strip()
    return {
        "has_api_key": bool(raw_key),
        "api_key_masked": mask_api_key(raw_key),
        "default_model": cfg.get("default_model", "gemini-3.5-flash-lite"),
        "embedding_model": cfg.get("embedding_model", "text-embedding-004"),
        "temperature": cfg.get("temperature", 0.7),
        "system_prompt": cfg.get("system_prompt", ""),
        "available_models": DEFAULT_MODELS,
    }


@app.post("/api/settings")
def update_settings(payload: SettingsUpdate) -> dict[str, Any]:
    updates = payload.model_dump(exclude_none=True)
    # Keep existing key if user didn't pass a new non-empty string unless explicitly clearing?
    # Wait: if frontend sends empty string when unchanged, don't overwrite unless clear_key is intended.
    if "gemini_api_key" in updates and updates["gemini_api_key"] == "":
        updates.pop("gemini_api_key")
    save_config(updates)
    return get_settings()


@app.post("/api/settings/clear-key")
def clear_api_key() -> dict[str, Any]:
    save_config({"gemini_api_key": ""})
    return get_settings()


@app.post("/api/settings/test")
def test_gemini_key(
    payload: TestKeyRequest,
    x_gemini_api_key: str | None = Header(default=None),
) -> dict[str, Any]:
    key = payload.gemini_api_key or x_gemini_api_key
    return gemini_service.test_connection(api_key=key, model=payload.model)


# -------------------- Chat Engine --------------------


class CreateChatRequest(BaseModel):
    title: str | None = None
    model: str | None = None
    system_prompt: str | None = None
    temperature: float | None = None


class UpdateChatRequest(BaseModel):
    title: str | None = None
    model: str | None = None
    system_prompt: str | None = None
    temperature: float | None = None


class AttachmentPayload(BaseModel):
    name: str
    mime_type: str
    data_base64: str


class SendMessageRequest(BaseModel):
    content: str
    model: str | None = None
    system_prompt: str | None = None
    temperature: float | None = None
    attachments: list[AttachmentPayload] = Field(default_factory=list)


@app.get("/api/chats")
def list_chats() -> list[dict[str, Any]]:
    return chat_service.list_conversations()


@app.post("/api/chats")
def create_chat(payload: CreateChatRequest) -> dict[str, Any]:
    return chat_service.create_conversation(
        title=payload.title,
        model=payload.model,
        system_prompt=payload.system_prompt,
        temperature=payload.temperature,
    )


@app.get("/api/chats/{chat_id}")
def get_chat(chat_id: str) -> dict[str, Any]:
    conv = chat_service.get_conversation(chat_id)
    if not conv:
        raise HTTPException(status_code=404, detail="Percakapan tidak ditemukan.")
    return conv


@app.patch("/api/chats/{chat_id}")
def patch_chat(chat_id: str, payload: UpdateChatRequest) -> dict[str, Any]:
    conv = chat_service.update_conversation_meta(
        chat_id,
        title=payload.title,
        model=payload.model,
        system_prompt=payload.system_prompt,
        temperature=payload.temperature,
    )
    if not conv:
        raise HTTPException(status_code=404, detail="Percakapan tidak ditemukan.")
    return conv


@app.delete("/api/chats/{chat_id}")
def delete_chat(chat_id: str) -> dict[str, bool]:
    ok = chat_service.delete_conversation(chat_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Percakapan tidak ditemukan.")
    return {"deleted": True}


@app.post("/api/chats/{chat_id}/stream")
def stream_chat_endpoint(
    chat_id: str,
    payload: SendMessageRequest,
    x_gemini_api_key: str | None = Header(default=None),
) -> StreamingResponse:
    conv = chat_service.get_conversation(chat_id)
    if not conv:
        raise HTTPException(status_code=404, detail="Percakapan tidak ditemukan.")

    if not gemini_service.resolve_api_key(x_gemini_api_key):
        raise HTTPException(
            status_code=400,
            detail="API key Gemini belum diatur. Silakan masukkan GEMINI_API_KEY di menu Pengaturan.",
        )

    if payload.model is not None or payload.system_prompt is not None or payload.temperature is not None:
        conv = chat_service.update_conversation_meta(
            chat_id,
            model=payload.model,
            system_prompt=payload.system_prompt,
            temperature=payload.temperature,
        ) or conv

    attachments_dicts = [a.model_dump() for a in payload.attachments]
    conv = chat_service.append_message(
        chat_id, role="user", content=payload.content, attachments=attachments_dicts
    )

    def event_gen():
        full_reply: list[str] = []
        try:
            for chunk in gemini_service.stream_chat(
                messages=conv["messages"],
                model=conv.get("model"),
                system_prompt=conv.get("system_prompt"),
                temperature=conv.get("temperature"),
                api_key=x_gemini_api_key,
            ):
                full_reply.append(chunk)
                yield _sse({"type": "delta", "text": chunk})

            final_text = "".join(full_reply).strip()
            updated = chat_service.append_message(chat_id, role="assistant", content=final_text)
            yield _sse({"type": "done", "conversation": updated})
        except Exception as exc:
            yield _sse({"type": "error", "message": str(exc)})

    return StreamingResponse(event_gen(), media_type="text/event-stream")


# -------------------- RAG Document Engine --------------------


class RagQueryRequest(BaseModel):
    question: str
    top_k: int = Field(default=4, ge=1, le=12)
    doc_ids: list[str] | None = None
    model: str | None = None


@app.get("/api/rag/documents")
def list_rag_docs() -> list[dict[str, Any]]:
    return rag_service.list_documents()


@app.post("/api/rag/upload")
async def upload_rag_doc(
    file: UploadFile = File(...),
    x_gemini_api_key: str | None = Header(default=None),
) -> dict[str, Any]:
    raw = await file.read()
    try:
        return rag_service.ingest_document(
            filename=file.filename or "dokumen.txt",
            raw=raw,
            api_key=x_gemini_api_key,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.delete("/api/rag/documents/{doc_id}")
def delete_rag_doc(doc_id: str) -> dict[str, bool]:
    if not rag_service.delete_document(doc_id):
        raise HTTPException(status_code=404, detail="Dokumen tidak ditemukan.")
    return {"deleted": True}


@app.post("/api/rag/query")
def query_rag(
    payload: RagQueryRequest,
    x_gemini_api_key: str | None = Header(default=None),
) -> dict[str, Any]:
    return rag_service.answer_question(
        question=payload.question,
        top_k=payload.top_k,
        doc_ids=payload.doc_ids,
        model=payload.model,
        api_key=x_gemini_api_key,
    )


# -------------------- AutoML Engine --------------------


class TrainModelRequest(BaseModel):
    dataset_id: str
    target_column: str
    task_type: str = "auto"
    algorithm: str = "auto"
    test_size: float = Field(default=0.2, ge=0.1, le=0.5)
    model_name: str | None = None


class PredictRequest(BaseModel):
    features: dict[str, Any]


class SampleDatasetRequest(BaseModel):
    sample_name: str


@app.get("/api/ml/datasets")
def list_ml_datasets() -> list[dict[str, Any]]:
    return ml_service.list_datasets()


@app.post("/api/ml/datasets/upload")
async def upload_ml_dataset(file: UploadFile = File(...)) -> dict[str, Any]:
    raw = await file.read()
    try:
        return ml_service.save_uploaded_dataset(file.filename or "dataset.csv", raw)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/ml/datasets/sample")
def create_sample_ml_dataset(payload: SampleDatasetRequest) -> dict[str, Any]:
    try:
        return ml_service.create_sample_dataset(payload.sample_name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.delete("/api/ml/datasets/{dataset_id}")
def delete_ml_dataset(dataset_id: str) -> dict[str, bool]:
    if not ml_service.delete_dataset(dataset_id):
        raise HTTPException(status_code=404, detail="Dataset tidak ditemukan.")
    return {"deleted": True}


@app.get("/api/ml/models")
def list_ml_models() -> list[dict[str, Any]]:
    return ml_service.list_models()


@app.post("/api/ml/train")
def train_ml_model(payload: TrainModelRequest) -> dict[str, Any]:
    try:
        return ml_service.train_model(
            dataset_id=payload.dataset_id,
            target_column=payload.target_column,
            task_type=payload.task_type,
            algorithm=payload.algorithm,
            test_size=payload.test_size,
            model_name=payload.model_name,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.delete("/api/ml/models/{model_id}")
def delete_ml_model(model_id: str) -> dict[str, bool]:
    if not ml_service.delete_model(model_id):
        raise HTTPException(status_code=404, detail="Model tidak ditemukan.")
    return {"deleted": True}


@app.post("/api/ml/models/{model_id}/predict")
def predict_ml_model(model_id: str, payload: PredictRequest) -> dict[str, Any]:
    try:
        return ml_service.predict_single(model_id=model_id, features=payload.features)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/ml/models/{model_id}/explain")
def explain_ml_model(
    model_id: str,
    x_gemini_api_key: str | None = Header(default=None),
) -> dict[str, Any]:
    try:
        return ml_service.explain_model_with_ai(model_id=model_id, api_key=x_gemini_api_key)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


# -------------------- AI Agent Engine --------------------


class AgentRunRequest(BaseModel):
    goal: str
    model: str | None = None
    max_steps: int = Field(default=6, ge=1, le=12)


@app.get("/api/agent/tools")
def get_agent_tools() -> list[dict[str, str]]:
    return agent_service.AVAILABLE_TOOLS_INFO


@app.post("/api/agent/run")
def run_agent(
    payload: AgentRunRequest,
    x_gemini_api_key: str | None = Header(default=None),
) -> StreamingResponse:
    def event_gen():
        try:
            for ev in agent_service.run_agent_stream(
                goal=payload.goal,
                model=payload.model,
                max_steps=payload.max_steps,
                api_key=x_gemini_api_key,
            ):
                yield _sse(ev)
        except Exception as exc:
            yield _sse({"type": "error", "message": str(exc)})

    return StreamingResponse(event_gen(), media_type="text/event-stream")


# -------------------- Serve Frontend Build (if present) --------------------

FRONTEND_DIST = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str) -> Any:
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Endpoint tidak ditemukan.")
        candidate = (FRONTEND_DIST / full_path).resolve()
        dist_root = FRONTEND_DIST.resolve()
        if (
            full_path
            and candidate.is_relative_to(dist_root)
            and candidate.exists()
            and candidate.is_file()
        ):
            if full_path.endswith(".webmanifest"):
                return FileResponse(candidate, media_type="application/manifest+json")
            if full_path == "sw.js":
                return FileResponse(
                    candidate,
                    media_type="application/javascript",
                    headers={"Cache-Control": "no-cache"},
                )
            return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST / "index.html")
