from __future__ import annotations

import io
import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.datasets import load_iris
from sklearn.ensemble import (
    GradientBoostingClassifier,
    GradientBoostingRegressor,
    RandomForestClassifier,
    RandomForestRegressor,
)
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    mean_absolute_error,
    precision_score,
    r2_score,
    recall_score,
    root_mean_squared_error,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor

from app.config import DATASETS_DIR, MODELS_DIR
from app.services import gemini_service


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _safe_id(raw_id: str) -> str:
    return "".join(c for c in raw_id if c.isalnum() or c in "-_")


def _dataset_csv_path(dataset_id: str) -> Path:
    return DATASETS_DIR / f"{_safe_id(dataset_id)}.csv"


def _dataset_meta_path(dataset_id: str) -> Path:
    return DATASETS_DIR / f"{_safe_id(dataset_id)}.json"


def _model_bin_path(model_id: str) -> Path:
    return MODELS_DIR / f"{_safe_id(model_id)}.joblib"


def _model_meta_path(model_id: str) -> Path:
    return MODELS_DIR / f"{_safe_id(model_id)}.json"


def _inspect_dataframe(df: pd.DataFrame) -> dict[str, Any]:
    columns_info: list[dict[str, Any]] = []
    for col in df.columns:
        series = df[col]
        is_numeric = bool(pd.api.types.is_numeric_dtype(series))
        nunique = int(series.nunique(dropna=True))
        missing = int(series.isna().sum())
        samples = [
            (None if pd.isna(v) else (float(v) if isinstance(v, (np.floating,)) else int(v) if isinstance(v, (np.integer,)) else str(v)))
            for v in series.dropna().head(4).tolist()
        ]
        col_info: dict[str, Any] = {
            "name": str(col),
            "dtype": str(series.dtype),
            "kind": "numeric" if is_numeric else "categorical",
            "unique_count": nunique,
            "missing_count": missing,
            "sample_values": samples,
        }
        if is_numeric and nunique > 0:
            col_info["min"] = round(float(series.min()), 4)
            col_info["max"] = round(float(series.max()), 4)
            col_info["mean"] = round(float(series.mean()), 4)
        columns_info.append(col_info)

    preview_df = df.head(12).copy()
    preview_rows = json.loads(preview_df.to_json(orient="records"))
    return {
        "row_count": int(len(df)),
        "col_count": int(len(df.columns)),
        "columns": columns_info,
        "preview": preview_rows,
    }


def save_uploaded_dataset(filename: str, raw_bytes: bytes) -> dict[str, Any]:
    df = pd.read_csv(io.BytesIO(raw_bytes))
    if df.empty or len(df.columns) < 2:
        raise ValueError("Dataset CSV minimal harus memiliki 2 kolom dan minimal 5 baris data.")
    if len(df) < 10:
        raise ValueError("Dataset minimal memiliki 10 baris agar bisa dilatih dengan valid.")

    dataset_id = str(uuid.uuid4())[:8]
    df.to_csv(_dataset_csv_path(dataset_id), index=False)

    summary = _inspect_dataframe(df)
    meta = {
        "id": dataset_id,
        "name": filename,
        "created_at": _now_iso(),
        **summary,
    }
    _dataset_meta_path(dataset_id).write_text(
        json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    return meta


def create_sample_dataset(sample_name: str) -> dict[str, Any]:
    rng = np.random.default_rng(42)
    if sample_name == "iris":
        iris = load_iris(as_frame=True)
        df = iris.frame.copy()
        target_names = {i: name for i, name in enumerate(iris.target_names)}
        df["species"] = df["target"].map(target_names)
        df = df.drop(columns=["target"])
        filename = "sample_iris_classification.csv"
    elif sample_name == "customer_churn":
        n = 240
        tenure = rng.integers(1, 72, size=n)
        monthly_charge = np.round(rng.uniform(20, 120, size=n), 2)
        support_tickets = rng.integers(0, 8, size=n)
        contract = rng.choice(["Month-to-month", "One year", "Two year"], size=n, p=[0.55, 0.25, 0.20])
        internet_type = rng.choice(["Fiber", "DSL", "Mobile"], size=n, p=[0.5, 0.3, 0.2])
        logit = (
            0.03 * monthly_charge
            - 0.045 * tenure
            + 0.45 * support_tickets
            + np.where(contract == "Month-to-month", 1.2, -0.8)
            - 1.8
        )
        prob = 1 / (1 + np.exp(-logit))
        churn = np.where(rng.uniform(0, 1, size=n) < prob, "Yes", "No")
        df = pd.DataFrame(
            {
                "tenure_months": tenure,
                "monthly_charge_usd": monthly_charge,
                "support_tickets": support_tickets,
                "contract_type": contract,
                "internet_service": internet_type,
                "churn": churn,
            }
        )
        filename = "sample_customer_churn.csv"
    elif sample_name == "house_prices":
        n = 220
        area_sqm = rng.integers(36, 320, size=n)
        bedrooms = np.clip(np.round(area_sqm / 45 + rng.normal(0, 0.6, size=n)), 1, 7).astype(int)
        distance_km = np.round(rng.uniform(0.5, 25.0, size=n), 1)
        location = rng.choice(["Pusat Kota", "Pinggiran", "Suburban"], size=n, p=[0.35, 0.4, 0.25])
        loc_bonus = np.where(location == "Pusat Kota", 450, np.where(location == "Pinggiran", 180, 0))
        price_juta = np.round(
            180 + area_sqm * 11.5 + bedrooms * 75 - distance_km * 14 + loc_bonus + rng.normal(0, 95, size=n),
            1,
        )
        df = pd.DataFrame(
            {
                "luas_bangunan_m2": area_sqm,
                "kamar_tidur": bedrooms,
                "jarak_pusat_km": distance_km,
                "zona_lokasi": location,
                "harga_juta_idr": np.maximum(price_juta, 150.0),
            }
        )
        filename = "sample_harga_properti.csv"
    else:
        raise ValueError(f"Sample dataset '{sample_name}' tidak dikenal.")

    csv_bytes = df.to_csv(index=False).encode("utf-8")
    return save_uploaded_dataset(filename, csv_bytes)


def list_datasets() -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    for p in DATASETS_DIR.glob("*.json"):
        try:
            items.append(json.loads(p.read_text(encoding="utf-8")))
        except Exception:
            continue
    items.sort(key=lambda x: x.get("created_at") or "", reverse=True)
    return items


def get_dataset(dataset_id: str) -> dict[str, Any] | None:
    p = _dataset_meta_path(dataset_id)
    if not p.exists():
        return None
    return json.loads(p.read_text(encoding="utf-8"))


def delete_dataset(dataset_id: str) -> bool:
    deleted = False
    for p in (_dataset_csv_path(dataset_id), _dataset_meta_path(dataset_id)):
        if p.exists():
            p.unlink()
            deleted = True
    return deleted


def _detect_task_type(series: pd.Series) -> str:
    if pd.api.types.is_bool_dtype(series) or pd.api.types.is_object_dtype(series) or isinstance(series.dtype, pd.CategoricalDtype):
        return "classification"
    nunique = int(series.nunique(dropna=True))
    if nunique <= 12 and pd.api.types.is_integer_dtype(series):
        return "classification"
    return "regression"


def _build_preprocessor(X: pd.DataFrame) -> tuple[ColumnTransformer, list[str], list[str]]:
    num_cols = [c for c in X.columns if pd.api.types.is_numeric_dtype(X[c])]
    cat_cols = [c for c in X.columns if c not in num_cols]

    transformers = []
    if num_cols:
        num_pipe = Pipeline(
            steps=[
                ("imputer", SimpleImputer(strategy="median")),
                ("scaler", StandardScaler()),
            ]
        )
        transformers.append(("num", num_pipe, num_cols))
    if cat_cols:
        cat_pipe = Pipeline(
            steps=[
                ("imputer", SimpleImputer(strategy="most_frequent")),
                ("encoder", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
            ]
        )
        transformers.append(("cat", cat_pipe, cat_cols))

    preprocessor = ColumnTransformer(transformers=transformers, remainder="drop")
    return preprocessor, num_cols, cat_cols


def _extract_feature_importances(pipe: Pipeline, original_features: list[str]) -> list[dict[str, Any]]:
    try:
        preprocessor: ColumnTransformer = pipe.named_steps["preprocessor"]
        model = pipe.named_steps["model"]
        feat_names = list(preprocessor.get_feature_names_out())
        if hasattr(model, "feature_importances_"):
            raw_imp = np.asarray(model.feature_importances_, dtype=float)
        elif hasattr(model, "coef_"):
            coef = np.asarray(model.coef_, dtype=float)
            raw_imp = np.mean(np.abs(coef), axis=0) if coef.ndim > 1 else np.abs(coef)
        else:
            return []

        # Group back by original column name cleanly
        grouped: dict[str, float] = {col: 0.0 for col in original_features}
        for name, val in zip(feat_names, raw_imp):
            clean = name.split("__", 1)[-1]
            matched = None
            for col in sorted(original_features, key=len, reverse=True):
                if clean == col or clean.startswith(f"{col}_"):
                    matched = col
                    break
            if matched:
                grouped[matched] += float(val)
            else:
                grouped[clean] = grouped.get(clean, 0.0) + float(val)

        total = sum(grouped.values()) or 1.0
        result = [
            {"feature": k, "importance": round(v / total, 4)}
            for k, v in sorted(grouped.items(), key=lambda x: x[1], reverse=True)
        ]
        return result[:12]
    except Exception:
        return []


def train_model(
    dataset_id: str,
    target_column: str,
    task_type: str = "auto",
    algorithm: str = "auto",
    test_size: float = 0.2,
    model_name: str | None = None,
) -> dict[str, Any]:
    csv_path = _dataset_csv_path(dataset_id)
    meta = get_dataset(dataset_id)
    if not csv_path.exists() or not meta:
        raise ValueError("Dataset tidak ditemukan.")

    df = pd.read_csv(csv_path)
    if target_column not in df.columns:
        raise ValueError(f"Kolom target '{target_column}' tidak ada pada dataset.")

    df = df.dropna(subset=[target_column]).copy()
    if len(df) < 10:
        raise ValueError("Baris valid setelah menghapus target kosong terlalu sedikit (< 10).")

    y = df[target_column]
    X = df.drop(columns=[target_column])
    feature_cols = list(X.columns)

    resolved_task = _detect_task_type(y) if task_type == "auto" else task_type
    if resolved_task not in ("classification", "regression"):
        raise ValueError("task_type harus 'auto', 'classification', atau 'regression'.")

    if resolved_task == "regression":
        y = pd.to_numeric(y, errors="coerce")
        valid_mask = y.notna()
        X = X.loc[valid_mask]
        y = y.loc[valid_mask]
        if len(y) < 10:
            raise ValueError("Target regresi harus berisi nilai numerik yang valid.")
    else:
        y = y.astype(str)

    stratify = y if (resolved_task == "classification" and y.value_counts().min() >= 2) else None
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=float(test_size), random_state=42, stratify=stratify
    )

    if resolved_task == "classification":
        candidates = {
            "RandomForest": RandomForestClassifier(n_estimators=160, random_state=42),
            "GradientBoosting": GradientBoostingClassifier(random_state=42),
            "LogisticRegression": LogisticRegression(max_iter=1000, random_state=42),
            "DecisionTree": DecisionTreeClassifier(random_state=42),
        }
    else:
        candidates = {
            "RandomForest": RandomForestRegressor(n_estimators=160, random_state=42),
            "GradientBoosting": GradientBoostingRegressor(random_state=42),
            "RidgeRegression": Ridge(alpha=1.0),
            "DecisionTree": DecisionTreeRegressor(random_state=42),
        }

    if algorithm != "auto":
        if algorithm not in candidates:
            raise ValueError(f"Algoritma '{algorithm}' tidak tersedia untuk {resolved_task}.")
        candidates = {algorithm: candidates[algorithm]}

    leaderboard: list[dict[str, Any]] = []
    best_score = -float("inf")
    best_algo = ""
    best_pipe: Pipeline | None = None
    best_metrics: dict[str, Any] = {}

    for algo_name, estimator in candidates.items():
        preprocessor, _, _ = _build_preprocessor(X_train)
        pipe = Pipeline(steps=[("preprocessor", preprocessor), ("model", estimator)])
        pipe.fit(X_train, y_train)
        preds = pipe.predict(X_test)

        if resolved_task == "classification":
            acc = float(accuracy_score(y_test, preds))
            f1 = float(f1_score(y_test, preds, average="weighted", zero_division=0))
            prec = float(precision_score(y_test, preds, average="weighted", zero_division=0))
            rec = float(recall_score(y_test, preds, average="weighted", zero_division=0))
            labels = sorted(list(set(y_test.tolist()) | set(preds.tolist())))
            cm = confusion_matrix(y_test, preds, labels=labels).tolist()
            metrics = {
                "primary_metric": "accuracy",
                "primary_score": round(acc, 4),
                "accuracy": round(acc, 4),
                "f1_weighted": round(f1, 4),
                "precision_weighted": round(prec, 4),
                "recall_weighted": round(rec, 4),
                "labels": labels,
                "confusion_matrix": cm,
            }
            rank_score = f1 * 0.5 + acc * 0.5
        else:
            r2 = float(r2_score(y_test, preds))
            rmse = float(root_mean_squared_error(y_test, preds))
            mae = float(mean_absolute_error(y_test, preds))
            sample_pairs = [
                {"actual": round(float(a), 3), "predicted": round(float(p), 3)}
                for a, p in list(zip(y_test.tolist(), preds.tolist()))[:12]
            ]
            metrics = {
                "primary_metric": "r2",
                "primary_score": round(r2, 4),
                "r2": round(r2, 4),
                "rmse": round(rmse, 4),
                "mae": round(mae, 4),
                "sample_predictions": sample_pairs,
            }
            rank_score = r2

        leaderboard.append(
            {
                "algorithm": algo_name,
                "primary_metric": metrics["primary_metric"],
                "primary_score": metrics["primary_score"],
                "secondary": (
                    {"f1": metrics["f1_weighted"]}
                    if resolved_task == "classification"
                    else {"rmse": metrics["rmse"], "mae": metrics["mae"]}
                ),
            }
        )

        if rank_score > best_score or best_pipe is None:
            best_score = rank_score
            best_algo = algo_name
            best_pipe = pipe
            best_metrics = metrics

    leaderboard.sort(key=lambda x: x["primary_score"], reverse=True)
    feature_importances = _extract_feature_importances(best_pipe, feature_cols)

    # Build feature schema for prediction form
    feature_schema: list[dict[str, Any]] = []
    for col in feature_cols:
        series = X[col]
        if pd.api.types.is_numeric_dtype(series):
            feature_schema.append(
                {
                    "name": col,
                    "kind": "numeric",
                    "default": round(float(series.median()), 3) if series.notna().any() else 0.0,
                    "min": round(float(series.min()), 3) if series.notna().any() else 0.0,
                    "max": round(float(series.max()), 3) if series.notna().any() else 100.0,
                }
            )
        else:
            options = [str(v) for v in series.dropna().unique().tolist()[:25]]
            feature_schema.append(
                {
                    "name": col,
                    "kind": "categorical",
                    "options": options,
                    "default": options[0] if options else "",
                }
            )

    model_id = str(uuid.uuid4())[:8]
    bundle = {
        "pipeline": best_pipe,
        "feature_columns": feature_cols,
        "target_column": target_column,
        "task_type": resolved_task,
    }
    joblib.dump(bundle, _model_bin_path(model_id))

    model_meta = {
        "id": model_id,
        "name": model_name or f"{meta['name']} • {best_algo}",
        "dataset_id": dataset_id,
        "dataset_name": meta["name"],
        "target_column": target_column,
        "task_type": resolved_task,
        "best_algorithm": best_algo,
        "train_rows": int(len(X_train)),
        "test_rows": int(len(X_test)),
        "metrics": best_metrics,
        "leaderboard": leaderboard,
        "feature_importances": feature_importances,
        "feature_schema": feature_schema,
        "created_at": _now_iso(),
    }
    _model_meta_path(model_id).write_text(
        json.dumps(model_meta, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    return model_meta


def list_models() -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    for p in MODELS_DIR.glob("*.json"):
        try:
            items.append(json.loads(p.read_text(encoding="utf-8")))
        except Exception:
            continue
    items.sort(key=lambda x: x.get("created_at") or "", reverse=True)
    return items


def get_model_meta(model_id: str) -> dict[str, Any] | None:
    p = _model_meta_path(model_id)
    if not p.exists():
        return None
    return json.loads(p.read_text(encoding="utf-8"))


def delete_model(model_id: str) -> bool:
    deleted = False
    for p in (_model_bin_path(model_id), _model_meta_path(model_id)):
        if p.exists():
            p.unlink()
            deleted = True
    return deleted


def predict_single(model_id: str, features: dict[str, Any]) -> dict[str, Any]:
    bin_path = _model_bin_path(model_id)
    meta = get_model_meta(model_id)
    if not bin_path.exists() or not meta:
        raise ValueError("Model tidak ditemukan.")

    bundle = joblib.load(bin_path)
    pipe: Pipeline = bundle["pipeline"]
    feature_cols: list[str] = bundle["feature_columns"]

    row: dict[str, Any] = {}
    schema_map = {s["name"]: s for s in meta.get("feature_schema", [])}
    for col in feature_cols:
        val = features.get(col)
        spec = schema_map.get(col, {})
        if val is None or val == "":
            val = spec.get("default")
        if spec.get("kind") == "numeric" and val is not None:
            val = float(val)
        row[col] = val

    df_in = pd.DataFrame([row])
    pred = pipe.predict(df_in)[0]
    if hasattr(pred, "item"):
        pred = pred.item()

    probabilities: dict[str, float] | None = None
    model_step = pipe.named_steps.get("model")
    if meta["task_type"] == "classification" and hasattr(model_step, "predict_proba"):
        try:
            probs = pipe.predict_proba(df_in)[0]
            classes = [str(c) for c in pipe.classes_]
            probabilities = {cls: round(float(pr), 4) for cls, pr in zip(classes, probs)}
        except Exception:
            probabilities = None

    return {
        "model_id": model_id,
        "target_column": meta["target_column"],
        "task_type": meta["task_type"],
        "prediction": round(float(pred), 4) if isinstance(pred, float) else pred,
        "probabilities": probabilities,
        "input_used": row,
    }


def explain_model_with_ai(model_id: str, model: str | None = None, api_key: str | None = None) -> dict[str, Any]:
    meta = get_model_meta(model_id)
    if not meta:
        raise ValueError("Model tidak ditemukan.")

    prompt = (
        "Analisis hasil pelatihan model Machine Learning berikut dan berikan ringkasan eksekutif dalam bahasa Indonesia:\n"
        "1. Evaluasi performa model (apakah akurasi / R² sudah baik, ada potensi overfitting atau perlu perbaikan).\n"
        "2. Interpretasi 3-5 fitur paling berpengaruh (Feature Importance).\n"
        "3. Rekomendasi praktis langkah selanjutnya.\n\n"
        f"Metadata Model:\n{json.dumps(meta, indent=2, ensure_ascii=False)}"
    )
    explanation = gemini_service.generate_text(
        prompt=prompt,
        model=model,
        system_prompt="Anda adalah Senior Data Scientist yang menjelaskan hasil AutoML secara ringkas, jelas, dan actionable.",
        temperature=0.3,
        api_key=api_key,
    )
    return {"model_id": model_id, "explanation": explanation}
