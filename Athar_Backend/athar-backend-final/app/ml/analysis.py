"""Orchestrates the whole pipeline. Phase 3 calls run_analysis() from a background job and reports each step."""
from typing import Callable
import pandas as pd
from . import cleaning, model, overview, validation
from .errors import AnalysisError

STEPS = [
    ("read_file", "Read file"),
    ("clean_data", "Clean data"),
    ("score_rfm", "Score RFM"),
    ("cluster", "Cluster customers · K-Means k=4"),
    ("build_results", "Name segments and build recommendations"),
]


def run_analysis(source, on_step: Callable[[str], None] | None = None) -> dict:
    step = on_step or (lambda key: None)

    step("read_file")
    raw, issues = validation.read_csv(source)
    if raw is not None:
        raw = validation.normalize_columns(raw)
        issues = validation.validate(raw)
    if issues:
        raise AnalysisError("VALIDATION_FAILED", f"{len(issues)} blocking issue(s) in the CSV.", [i["message"] for i in issues])
    rows_read = len(raw)
    keep_rows = rows_read

    step("clean_data")
    d = cleaning.clean(raw)
    del raw                      # free memory before the heavy steps
    if d.empty:
        raise AnalysisError("NO_VALID_ROWS", "No valid sales left after cleaning.",
                            ["Check that each sale has a valid CustomerID and positive Quantity and UnitPrice."])

    step("score_rfm")
    win = cleaning.reporting_window(d)
    d_period = d[d["InvoiceDate"] >= win["start"]]
    rfm = cleaning.build_rfm(d_period, win["reference_date"])

    step("cluster")
    cleaning.ensure_enough_customers(rfm)
    names, X, labels = model.predict_segments(rfm)
    comparison = model.compare_models(X, labels)

    step("build_results")
    rfm = rfm.assign(Segment=names)
    return {
        "summary": {"rows_read": rows_read, "rows_kept": len(d), "customers": len(rfm), "model_k": 4,
                    "reference_date": win["reference_date"].date().isoformat()},
        "segments": model.segment_profiles(rfm, names),
        "model_comparison": comparison,
        "overview": overview.build_overview(d, win),
        "rfm_medians": {"recency": float(rfm["Recency"].median()), "frequency": float(rfm["Frequency"].median()),
                        "monetary": round(float(rfm["Monetary"].median()), 2)},
        "customers_table": rfm.reset_index(),     # DataFrame - Phase 3 stores it in the database
    }
