"""Step 4 - run the trained pipeline (log1p -> StandardScaler -> KMeans k=4) and score it."""
from functools import lru_cache
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
from sklearn.cluster import AgglomerativeClustering
from sklearn.metrics import silhouette_score
from .errors import AnalysisError

MODEL_PATH = Path(__file__).parent / "customer_clustering_pipeline.pkl"
FEATURES = ["Recency", "Frequency", "Monetary"]       # order matters: the pipeline was trained in this order
SEGMENT_ORDER = ["Champions", "Loyal", "At Risk", "Lost"]
SAMPLE_CAP = 2000                                     # silhouette / agglomerative need an n x n distance matrix: keep it small (memory)


@lru_cache(maxsize=1)
def load_model() -> dict:
    bundle = joblib.load(MODEL_PATH)
    return {"pipeline": bundle["pipeline"], "names": {int(k): v for k, v in bundle["cluster_names"].items()}}


def predict_segments(rfm: pd.DataFrame) -> tuple[pd.Series, np.ndarray]:
    """Returns (segment name per customer, scaled feature matrix)."""
    m = load_model()
    X = rfm[FEATURES]
    labels = m["pipeline"].predict(X)
    scaled = m["pipeline"][:-1].transform(X)
    names = pd.Series(labels, index=rfm.index).map(m["names"])
    return names, scaled, labels


def _silhouette(X: np.ndarray, labels: np.ndarray) -> float | None:
    if len(set(labels)) < 2 or len(set(labels)) >= len(labels):
        return None       # silhouette needs 2..n-1 clusters
    size = min(len(labels), SAMPLE_CAP)
    return round(float(silhouette_score(X, labels, sample_size=size if size < len(labels) else None, random_state=42)), 2)


def compare_models(X: np.ndarray, kmeans_labels: np.ndarray) -> list[dict]:
    """K-Means (the saved model) vs Agglomerative (re-fitted on this data) - shown in 'Model choice'."""
    rows = [{"model": "K-Means", "silhouette": _silhouette(X, kmeans_labels), "selected": True}]
    try:
        n = len(X)
        idx = np.random.RandomState(42).choice(n, min(n, SAMPLE_CAP), replace=False)
        agg = AgglomerativeClustering(n_clusters=4).fit_predict(X[idx])
        rows.append({"model": "Agglomerative", "silhouette": _silhouette(X[idx], agg), "selected": False})
    except Exception:
        rows.append({"model": "Agglomerative", "silhouette": None, "selected": False})
    return rows


def segment_profiles(rfm: pd.DataFrame, names: pd.Series) -> list[dict]:
    """One row per segment: counts, shares, average R/F/M. Revenue share uses total Monetary."""
    df = rfm.assign(Segment=names)
    total_c, total_rev = len(df), float(df["Monetary"].sum())
    out = []
    for name in SEGMENT_ORDER:
        s = df[df["Segment"] == name]
        n = len(s)
        out.append({
            "segment": name,
            "customers": n,
            "customer_share": round(n / total_c * 100, 1),
            "revenue": round(float(s["Monetary"].sum()), 2),
            "revenue_share": round(float(s["Monetary"].sum()) / total_rev * 100, 1) if total_rev else 0.0,
            "avg_recency": round(float(s["Recency"].mean()), 1) if n else None,
            "avg_frequency": round(float(s["Frequency"].mean()), 1) if n else None,
            "avg_monetary": round(float(s["Monetary"].mean()), 2) if n else None,
        })
    return out
