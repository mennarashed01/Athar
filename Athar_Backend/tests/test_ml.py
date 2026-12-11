import io
import numpy as np
import pandas as pd
import pytest
from app.ml import cleaning, validation
from app.ml.analysis import run_analysis
from app.ml.errors import AnalysisError

HEADER = "InvoiceNo,InvoiceDate,Quantity,UnitPrice,CustomerID\n"


def csv(text):
    return io.StringIO(text)


def test_missing_column_message():
    df, issues = validation.read_csv(csv("InvoiceNo,InvoiceDate,Quantity,UnitPrice\n1,2025-01-01,1,2.5\n"))
    issues = validation.validate(validation.normalize_columns(df))
    assert issues[0]["message"] == "Missing required column: CustomerID"
    assert "17850" in issues[0]["hint"]


def test_invalid_dates_and_prices_are_reported():
    text = HEADER + "1,not-a-date,1,2.5,100\n2,2025-01-01,1,$2.55,101\n"
    df, _ = validation.read_csv(csv(text))
    msgs = [i["message"] for i in validation.validate(df)]
    assert "Invalid dates in InvoiceDate" in msgs
    assert "Non-numeric values in UnitPrice" in msgs


def test_column_names_are_case_insensitive():
    df, _ = validation.read_csv(csv("invoiceno,INVOICEDATE,quantity,unitprice,customerid\n1,2025-01-01,1,2.5,100\n"))
    assert validation.validate(validation.normalize_columns(df)) == []


def test_cleaning_drops_bad_rows():
    text = HEADER + "1,2025-01-01,2,5,100\nC2,2025-01-01,2,5,100\n3,2025-01-01,-1,5,100\n4,2025-01-01,1,5,\n5,2025-01-01,1,0,100\n"
    df, _ = validation.read_csv(csv(text))
    d = cleaning.clean(df)
    assert list(d["InvoiceNo"]) == ["1"] and d["Revenue"].iloc[0] == 10


def test_rfm_values():
    text = HEADER + "1,2025-01-01,1,10,A\n2,2025-01-11,2,10,A\n3,2025-01-05,1,50,B\n4,2025-01-10,1,5,C\n5,2025-01-10,1,5,D\n"
    df, _ = validation.read_csv(csv(text))
    d = cleaning.clean(df)
    rfm = cleaning.build_rfm(d, d["InvoiceDate"].max().normalize())
    assert rfm.loc["A"].tolist() == [0, 2, 30]        # last order on the reference day, 2 orders, 10 + 20
    assert rfm.loc["B", "Recency"] == 6


def test_too_few_customers_gives_ui_error_code():
    text = HEADER + "1,2025-01-01,1,10,A\n2,2025-01-02,1,10,B\n3,2025-01-03,1,10,C\n"
    with pytest.raises(AnalysisError) as e:
        run_analysis(csv(text))
    assert e.value.code == "KMEANS_INSUFFICIENT_SAMPLES"
    assert "Only 3 eligible customers" in e.value.message and len(e.value.hints) == 3


def test_validation_failure_raises():
    with pytest.raises(AnalysisError) as e:
        run_analysis(csv("a,b\n1,2\n"))
    assert e.value.code == "VALIDATION_FAILED"


def test_small_fixture_runs_end_to_end():
    r = run_analysis("tests/fixtures/test_small.csv")
    assert r["summary"]["customers"] == 11
    assert sum(s["customers"] for s in r["segments"]) == 11
    assert abs(sum(s["revenue_share"] for s in r["segments"]) - 100) < 0.5


def test_full_analysis_on_synthetic_data():
    rng = np.random.default_rng(0)
    rows = []
    for c in range(200):
        for k in range(int(rng.integers(1, 8))):
            day = pd.Timestamp("2025-11-30") - pd.Timedelta(days=int(rng.integers(0, 400)))
            rows.append((f"{c}-{k}", day.strftime("%Y-%m-%d %H:%M"), int(rng.integers(1, 5)), round(float(rng.uniform(10, 200)), 2), c))
    steps = []
    r = run_analysis(csv(HEADER + "\n".join(",".join(map(str, row)) for row in rows) + "\n"), on_step=steps.append)
    assert steps == ["read_file", "clean_data", "score_rfm", "cluster", "build_results"]
    assert [s["segment"] for s in r["segments"]] == ["Champions", "Loyal", "At Risk", "Lost"]
    assert sum(s["customers"] for s in r["segments"]) == r["summary"]["customers"]
    assert len(r["overview"]["monthly_revenue"]) == 12
    assert r["overview"]["kpis"]["customers"]["change_pct"] is None      # no prior year in this data
    assert {"model", "silhouette", "selected"} <= set(r["model_comparison"][0])
