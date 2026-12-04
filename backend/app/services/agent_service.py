from __future__ import annotations

import ast
import json
import math
import operator
from datetime import datetime, timezone
from typing import Any, Generator

import pandas as pd
from google.genai import types

from app.config import DATASETS_DIR, load_config
from app.services import gemini_service, ml_service, rag_service

_SAFE_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
    ast.UAdd: operator.pos,
    ast.USub: operator.neg,
}

_SAFE_FUNCS = {
    "sqrt": math.sqrt,
    "sin": math.sin,
    "cos": math.cos,
    "tan": math.tan,
    "log": math.log,
    "log10": math.log10,
    "exp": math.exp,
    "abs": abs,
    "round": round,
    "floor": math.floor,
    "ceil": math.ceil,
}

_SAFE_CONSTS = {"pi": math.pi, "e": math.e}


def _eval_ast(node: ast.AST) -> float:
    if isinstance(node, ast.Expression):
        return _eval_ast(node.body)
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return float(node.value)
    if isinstance(node, ast.Name) and node.id in _SAFE_CONSTS:
        return float(_SAFE_CONSTS[node.id])
    if isinstance(node, ast.UnaryOp) and type(node.op) in _SAFE_OPS:
        return float(_SAFE_OPS[type(node.op)](_eval_ast(node.operand)))
    if isinstance(node, ast.BinOp) and type(node.op) in _SAFE_OPS:
        left = _eval_ast(node.left)
        right = _eval_ast(node.right)
        return float(_SAFE_OPS[type(node.op)](left, right))
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in _SAFE_FUNCS:
        args = [_eval_ast(a) for a in node.args]
        return float(_SAFE_FUNCS[node.func.id](*args))
    raise ValueError("Ekspresi matematika tidak diizinkan.")


def tool_calculate_math(expression: str) -> dict[str, Any]:
    tree = ast.parse(expression.strip(), mode="eval")
    result = _eval_ast(tree)
    return {"expression": expression, "result": result}


def tool_get_current_datetime() -> dict[str, Any]:
    now_local = datetime.now().astimezone()
    now_utc = datetime.now(timezone.utc)
    return {
        "local_iso": now_local.isoformat(),
        "local_readable": now_local.strftime("%A, %d %B %Y %H:%M:%S %Z"),
        "utc_iso": now_utc.isoformat(),
    }


def tool_search_knowledge_base(query: str, top_k: int = 4) -> dict[str, Any]:
    res = rag_service.search_chunks(query=query, top_k=int(top_k))
    return {
        "retrieval_mode": res["mode"],
        "matches": [
            {
                "filename": r["filename"],
                "score": r["score"],
                "excerpt": r["text"][:500],
            }
            for r in res["results"]
        ],
    }


def tool_list_ml_assets() -> dict[str, Any]:
    datasets = [
        {"id": d["id"], "name": d["name"], "rows": d["row_count"], "columns": [c["name"] for c in d["columns"]]}
        for d in ml_service.list_datasets()
    ]
    models = [
        {
            "id": m["id"],
            "name": m["name"],
            "task_type": m["task_type"],
            "target_column": m["target_column"],
            "best_algorithm": m["best_algorithm"],
            "primary_metric": m["metrics"].get("primary_metric"),
            "primary_score": m["metrics"].get("primary_score"),
            "required_features": [f["name"] for f in m.get("feature_schema", [])],
        }
        for m in ml_service.list_models()
    ]
    return {"datasets": datasets, "trained_models": models}


def tool_analyze_dataset_stats(dataset_id: str, column: str = "") -> dict[str, Any]:
    csv_path = DATASETS_DIR / f"{''.join(c for c in dataset_id if c.isalnum() or c in '-_')}.csv"
    if not csv_path.exists():
        return {"error": f"Dataset '{dataset_id}' tidak ditemukan."}
    df = pd.read_csv(csv_path)
    if column and column in df.columns:
        s = df[column]
        if pd.api.types.is_numeric_dtype(s):
            return {
                "dataset_id": dataset_id,
                "column": column,
                "count": int(s.count()),
                "missing": int(s.isna().sum()),
                "mean": round(float(s.mean()), 4),
                "median": round(float(s.median()), 4),
                "std": round(float(s.std()), 4),
                "min": round(float(s.min()), 4),
                "max": round(float(s.max()), 4),
            }
        return {
            "dataset_id": dataset_id,
            "column": column,
            "count": int(s.count()),
            "missing": int(s.isna().sum()),
            "unique": int(s.nunique()),
            "top_values": {str(k): int(v) for k, v in s.value_counts().head(8).items()},
        }
    return {
        "dataset_id": dataset_id,
        "rows": int(len(df)),
        "columns": list(df.columns),
        "numeric_summary": json.loads(df.describe().round(3).to_json()),
    }


def tool_run_ml_prediction(model_id: str, features_json: str) -> dict[str, Any]:
    features = json.loads(features_json) if isinstance(features_json, str) else features_json
    if not isinstance(features, dict):
        return {"error": "features_json harus berupa objek JSON key-value."}
    return ml_service.predict_single(model_id=model_id, features=features)


TOOL_REGISTRY = {
    "calculate_math": tool_calculate_math,
    "get_current_datetime": tool_get_current_datetime,
    "search_knowledge_base": tool_search_knowledge_base,
    "list_ml_assets": tool_list_ml_assets,
    "analyze_dataset_stats": tool_analyze_dataset_stats,
    "run_ml_prediction": tool_run_ml_prediction,
}

AVAILABLE_TOOLS_INFO = [
    {"name": "calculate_math", "description": "Menghitung ekspresi matematika kompleks secara presisi (sqrt, log, trigonometri, dll)."},
    {"name": "get_current_datetime", "description": "Mengambil tanggal dan waktu lokal/UTC terkini."},
    {"name": "search_knowledge_base", "description": "Mencari informasi dari dokumen RAG yang sudah diunggah."},
    {"name": "list_ml_assets", "description": "Melihat daftar dataset CSV dan model Machine Learning yang tersimpan."},
    {"name": "analyze_dataset_stats", "description": "Menganalisis statistik kolom atau ringkasan dataset CSV."},
    {"name": "run_ml_prediction", "description": "Menjalankan prediksi nyata menggunakan model ML yang telah dilatih."},
]


def _gemini_tool_declarations() -> types.Tool:
    return types.Tool(
        function_declarations=[
            types.FunctionDeclaration(
                name="calculate_math",
                description="Evaluate a mathematical expression safely, supporting +, -, *, /, **, sqrt, sin, cos, log, abs, round.",
                parameters=types.Schema(
                    type=types.Type.OBJECT,
                    properties={"expression": types.Schema(type=types.Type.STRING, description="Math expression e.g. 'sqrt(144) * 3.5'")},
                    required=["expression"],
                ),
            ),
            types.FunctionDeclaration(
                name="get_current_datetime",
                description="Get current local and UTC date and time.",
                parameters=types.Schema(type=types.Type.OBJECT, properties={}),
            ),
            types.FunctionDeclaration(
                name="search_knowledge_base",
                description="Search the uploaded RAG knowledge base documents for relevant excerpts.",
                parameters=types.Schema(
                    type=types.Type.OBJECT,
                    properties={
                        "query": types.Schema(type=types.Type.STRING, description="Search query"),
                        "top_k": types.Schema(type=types.Type.INTEGER, description="Number of chunks to return (default 4)"),
                    },
                    required=["query"],
                ),
            ),
            types.FunctionDeclaration(
                name="list_ml_assets",
                description="List all uploaded CSV datasets and trained scikit-learn ML models with their IDs and required features.",
                parameters=types.Schema(type=types.Type.OBJECT, properties={}),
            ),
            types.FunctionDeclaration(
                name="analyze_dataset_stats",
                description="Compute descriptive statistics for a dataset or specific column.",
                parameters=types.Schema(
                    type=types.Type.OBJECT,
                    properties={
                        "dataset_id": types.Schema(type=types.Type.STRING, description="Dataset ID"),
                        "column": types.Schema(type=types.Type.STRING, description="Optional column name"),
                    },
                    required=["dataset_id"],
                ),
            ),
            types.FunctionDeclaration(
                name="run_ml_prediction",
                description="Run inference on a trained ML model using JSON string of feature key-values.",
                parameters=types.Schema(
                    type=types.Type.OBJECT,
                    properties={
                        "model_id": types.Schema(type=types.Type.STRING, description="Trained model ID"),
                        "features_json": types.Schema(type=types.Type.STRING, description="JSON object string of feature values"),
                    },
                    required=["model_id", "features_json"],
                ),
            ),
        ]
    )


def run_agent_stream(
    goal: str,
    model: str | None = None,
    max_steps: int = 6,
    api_key: str | None = None,
) -> Generator[dict[str, Any], None, None]:
    cfg = load_config()
    use_model = model or cfg.get("default_model") or "gemini-3.5-flash-lite"
    client = gemini_service.get_client(api_key)

    system_instruction = (
        "Anda adalah AetherAI Agent, agen otonom berbahasa Indonesia yang dapat menggunakan tools nyata.\n"
        "Gunakan tools bila dibutuhkan (misalnya mengecek dataset/model ML, mencari dokumen RAG, menghitung angka, atau cek waktu).\n"
        "Setelah mendapat hasil tool yang cukup, berikan jawaban akhir yang jelas, terstruktur, dan ringkas."
    )

    contents: list[types.Content] = [
        types.Content(role="user", parts=[types.Part.from_text(text=goal)])
    ]

    yield {"type": "status", "message": f"Memulai Agent ({use_model})..."}

    for step in range(1, max_steps + 1):
        resp = client.models.generate_content(
            model=use_model,
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                tools=[_gemini_tool_declarations()],
                temperature=0.2,
            ),
        )

        candidate = resp.candidates[0] if resp.candidates else None
        if not candidate or not candidate.content:
            yield {"type": "error", "message": "Model tidak mengembalikan respons."}
            return

        contents.append(candidate.content)
        parts = candidate.content.parts or []

        fn_calls = [p.function_call for p in parts if getattr(p, "function_call", None)]
        text_parts = [p.text for p in parts if getattr(p, "text", None)]

        if text_parts and fn_calls:
            yield {"type": "thought", "step": step, "text": "\n".join(text_parts)}

        if not fn_calls:
            final_text = "\n".join(text_parts).strip() or "Tugas selesai."
            yield {"type": "final_answer", "step": step, "text": final_text}
            return

        tool_response_parts: list[types.Part] = []
        for fc in fn_calls:
            fn_name = fc.name
            fn_args = dict(fc.args or {})
            yield {
                "type": "tool_call",
                "step": step,
                "tool": fn_name,
                "args": fn_args,
            }

            fn = TOOL_REGISTRY.get(fn_name)
            if not fn:
                result_payload = {"error": f"Tool '{fn_name}' tidak dikenal."}
            else:
                try:
                    result_payload = fn(**fn_args)
                except Exception as exc:
                    result_payload = {"error": str(exc)}

            yield {
                "type": "tool_result",
                "step": step,
                "tool": fn_name,
                "result": result_payload,
            }

            tool_response_parts.append(
                types.Part.from_function_response(
                    name=fn_name,
                    response=result_payload if isinstance(result_payload, dict) else {"result": result_payload},
                )
            )

        contents.append(types.Content(role="user", parts=tool_response_parts))

    yield {
        "type": "final_answer",
        "step": max_steps,
        "text": "Agent mencapai batas langkah maksimum. Silakan perjelas instruksi atau naikkan batas langkah.",
    }
