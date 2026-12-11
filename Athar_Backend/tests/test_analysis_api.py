from datetime import datetime, timezone
from app.database import SessionLocal
from app.models import AnalysisRun
from .helpers import HEADER, make_csv
from .test_auth import auth, signup


def token(client):
    return signup(client).json()["access_token"]


def upload(client, t, content, name="nile_retail_2025.csv"):
    return client.post("/api/data/validate", headers=auth(t), files={"file": (name, content, "text/csv")})


def test_requires_login(client):
    assert client.post("/api/data/validate", files={"file": ("a.csv", b"x", "text/csv")}).status_code == 401
    assert client.get("/api/analysis/status").status_code == 401


def test_template(client):
    r = client.get("/api/data/template").json()
    assert r["required_columns"] == ["InvoiceNo", "InvoiceDate", "Quantity", "UnitPrice", "CustomerID"]


def test_empty_state_before_any_analysis(client):
    t = token(client)
    assert client.get("/api/data/current", headers=auth(t)).json() == {"has_dataset": False}
    s = client.get("/api/analysis/status", headers=auth(t)).json()
    assert s["run"] is None and s["has_results"] is False
    assert client.get("/api/analysis/result", headers=auth(t)).status_code == 404


def test_blocked_csv_shows_ui_messages(client):
    t = token(client)
    bad = b"InvoiceNo,InvoiceDate,Quantity,UnitPrice\n1,not-a-date,1,$2.55\n"
    r = upload(client, t, bad, "nile_retail_draft.csv").json()
    assert r["passed"] is False
    assert [i["message"] for i in r["issues"]] == ["Missing required column: CustomerID"]
    r2 = upload(client, t, (HEADER + "1,not-a-date,1,$2.55,100\n").encode()).json()
    assert {i["message"] for i in r2["issues"]} == {"Invalid dates in InvoiceDate", "Non-numeric values in UnitPrice"}
    # a blocked upload can't be analysed
    assert client.post("/api/analysis/run", headers=auth(t), json={"upload_id": r2["upload_id"]}).status_code == 400


def test_only_csv_files(client):
    t = token(client)
    assert upload(client, t, b"hello", "notes.txt").status_code == 400


def test_full_flow_upload_run_results(client):
    t = token(client)
    up = upload(client, t, make_csv()).json()
    assert up["passed"] and up["rows"] > 200
    r = client.post("/api/analysis/run", headers=auth(t), json={"upload_id": up["upload_id"]})
    assert r.status_code == 202
    s = client.get("/api/analysis/status", headers=auth(t)).json()      # background task has finished by now in tests
    run = s["run"]
    assert run["status"] == "completed" and run["progress"] == 100
    assert [x["status"] for x in run["steps"]] == ["complete"] * 5
    assert s["has_results"] and s["last_successful"]["file_name"] == "nile_retail_2025.csv"

    res = client.get("/api/analysis/result", headers=auth(t)).json()
    assert res["model_k"] == 4 and [x["segment"] for x in res["segments"]] == ["Champions", "Loyal", "At Risk", "Lost"]
    assert sum(x["customers"] for x in res["segments"]) == res["customers"]

    cur = client.get("/api/data/current", headers=auth(t)).json()
    assert cur["has_dataset"] and cur["file_name"] == "nile_retail_2025.csv" and cur["customers"] == res["customers"]
    assert cur["last_analysed"].endswith("+00:00")


def test_rerun_uses_same_file(client):
    t = token(client)
    up = upload(client, t, make_csv()).json()
    client.post("/api/analysis/run", headers=auth(t), json={"upload_id": up["upload_id"]})
    r = client.post("/api/analysis/rerun", headers=auth(t))
    assert r.status_code == 202
    assert client.get("/api/analysis/status", headers=auth(t)).json()["run"]["id"] == 2


def test_failed_analysis_keeps_error_and_previous_results(client):
    t = token(client)
    good = upload(client, t, make_csv()).json()
    client.post("/api/analysis/run", headers=auth(t), json={"upload_id": good["upload_id"]})
    tiny = (HEADER + "1,2025-01-01,1,10,A\n2,2025-01-02,1,10,B\n3,2025-01-03,1,10,C\n").encode()
    up = upload(client, t, tiny, "tiny.csv").json()
    assert up["passed"]
    client.post("/api/analysis/run", headers=auth(t), json={"upload_id": up["upload_id"]})
    s = client.get("/api/analysis/status", headers=auth(t)).json()
    assert s["run"]["status"] == "failed" and s["run"]["error"]["code"] == "KMEANS_INSUFFICIENT_SAMPLES"
    assert s["run"]["steps"][3]["status"] == "failed"
    assert s["has_results"] and s["last_successful"]["run_id"] == 1      # last good results are still there
    assert client.get("/api/data/current", headers=auth(t)).json()["file_name"] == "nile_retail_2025.csv"


def test_only_one_run_at_a_time(client):
    t = token(client)
    ws = client.get("/api/users/me", headers=auth(t)).json()["workspace"]
    up = upload(client, t, make_csv()).json()
    with SessionLocal() as db:
        db.add(AnalysisRun(workspace=ws, upload_id="x", user_id=1, file_name="x.csv", status="running",
                           started_at=datetime.now(timezone.utc)))
        db.commit()
    r = client.post("/api/analysis/run", headers=auth(t), json={"upload_id": up["upload_id"]})
    assert r.status_code == 409


def test_restart_marks_stale_runs_failed(client):
    from app.services.runner import fail_stale_runs
    with SessionLocal() as db:
        db.add(AnalysisRun(workspace="Athar team", upload_id="x", user_id=1, file_name="x.csv", status="running"))
        db.commit()
        fail_stale_runs(db)
        assert db.get(AnalysisRun, 1).status == "failed"
