from __future__ import annotations

from pathlib import Path
from fastapi.testclient import TestClient

from app.main import app


def run_smoke_tests() -> None:
    client = TestClient(app)

    # 1. Health & Settings
    r = client.get("/api/health")
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "ok"

    r = client.get("/api/settings")
    assert r.status_code == 200, r.text
    assert len(r.json()["available_models"]) >= 3

    # 2. Chat CRUD
    r = client.post("/api/chats", json={"title": "Tes Chat"})
    assert r.status_code == 200, r.text
    chat_id = r.json()["id"]
    r = client.get("/api/chats")
    assert any(c["id"] == chat_id for c in r.json())
    r = client.delete(f"/api/chats/{chat_id}")
    assert r.status_code == 200

    # 3. RAG upload & query (TF-IDF local fallback works even without API key)
    sample_doc = Path(__file__).resolve().parent.parent / "samples" / "panduan_aether_ai.md"
    with sample_doc.open("rb") as f:
        r = client.post("/api/rag/upload", files={"file": ("panduan_aether_ai.md", f, "text/markdown")})
    assert r.status_code == 200, r.text
    doc_id = r.json()["id"]

    r = client.post("/api/rag/query", json={"question": "Apa saja fitur AutoML Studio?", "top_k": 2})
    assert r.status_code == 200, r.text
    assert len(r.json()["sources"]) >= 1

    # Clean up test RAG doc
    client.delete(f"/api/rag/documents/{doc_id}")

    # 4. AutoML: sample dataset -> train -> predict -> cleanup
    r = client.post("/api/ml/datasets/sample", json={"sample_name": "iris"})
    assert r.status_code == 200, r.text
    ds_id = r.json()["id"]

    r = client.post(
        "/api/ml/train",
        json={
            "dataset_id": ds_id,
            "target_column": "species",
            "task_type": "auto",
            "algorithm": "auto",
            "test_size": 0.2,
        },
    )
    assert r.status_code == 200, r.text
    model_data = r.json()
    model_id = model_data["id"]
    assert model_data["task_type"] == "classification"
    assert model_data["metrics"]["accuracy"] >= 0.8

    r = client.post(
        f"/api/ml/models/{model_id}/predict",
        json={
            "features": {
                "sepal length (cm)": 5.1,
                "sepal width (cm)": 3.5,
                "petal length (cm)": 1.4,
                "petal width (cm)": 0.2,
            }
        },
    )
    assert r.status_code == 200, r.text
    assert "prediction" in r.json()

    # Clean up test ML model & dataset
    client.delete(f"/api/ml/models/{model_id}")
    client.delete(f"/api/ml/datasets/{ds_id}")

    # 5. Agent tools list
    r = client.get("/api/agent/tools")
    assert r.status_code == 200, r.text
    assert len(r.json()) >= 6

    print("ALL_SMOKE_TESTS_PASSED")


if __name__ == "__main__":
    run_smoke_tests()
