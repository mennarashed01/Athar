import json
import subprocess
import sys
import tempfile
from pathlib import Path
from sqlalchemy import select
from app import config
from app.database import SessionLocal
from app.models import AnalysisRun
from app.services.runner import initial_steps
from .helpers import HEADER
from .test_auth import PW, auth, signup
from .test_dashboard import analysed
from .test_analysis_api import upload


def start_demo(client, monkeypatch):
    monkeypatch.setattr(config, "DEMO_CUSTOMERS", 400)
    return client.post("/api/demo/start")


# ---------- sample workspace ----------
def test_sample_workspace(client, monkeypatch):
    r = start_demo(client, monkeypatch)
    assert r.status_code == 200 and r.json()["message"] == "This workspace uses fictional Egyptian retail data. No account was created."
    t = r.json()["access_token"]
    assert client.get("/api/dashboard/overview", headers=auth(t)).json()["has_data"] is True
    ctx = client.get("/api/app/context", headers=auth(t)).json()
    assert ctx["is_sample_workspace"] is True and ctx["has_data"] is True
    again = client.post("/api/demo/start")
    assert again.status_code == 200
    with SessionLocal() as db:
        assert len(db.scalars(select(AnalysisRun)).all()) == 1        # the sample is built only once


def test_sample_workspace_is_read_only_and_protected(client, monkeypatch):
    t = start_demo(client, monkeypatch).json()["access_token"]
    h = auth(t)
    assert client.post("/api/data/validate", headers=h, files={"file": ("a.csv", HEADER.encode(), "text/csv")}).status_code == 403
    assert client.post("/api/analysis/rerun", headers=h).status_code == 403
    assert client.post("/api/security/sign-out-others", headers=h).status_code == 403
    assert client.patch("/api/users/me", headers=h, json={"full_name": "Hacker"}).status_code == 403
    assert client.post("/api/auth/forgot-password", json={"email": config.DEMO_EMAIL}).json()["dev_reset_token"] is None


def test_sample_workspace_can_be_turned_off(client, monkeypatch):
    monkeypatch.setattr(config, "DEMO_ENABLED", False)
    assert client.post("/api/demo/start").status_code == 404


# ---------- top bar / app context ----------
def test_context_before_and_after_analysis(client):
    t = signup(client).json()["access_token"]
    c = client.get("/api/app/context", headers=auth(t)).json()
    assert c["has_data"] is False and c["period_label"] is None and c["search_available"] is False
    assert c["unread_notifications"] == 1 and c["analysis_banner"] is None and c["user"]["initial"] == "M"
    t = analysed(client) if False else t
    from .helpers import make_csv
    up = upload(client, t, make_csv(days=730)).json()
    client.post("/api/analysis/run", headers=auth(t), json={"upload_id": up["upload_id"]})
    c = client.get("/api/app/context", headers=auth(t)).json()
    assert c["has_data"] and c["search_available"] and c["period_label"] == "Dec 2024–Nov 2025" and c["unread_notifications"] == 3


def test_running_banner_and_failure_texts(client):
    t = signup(client).json()["access_token"]
    ws = client.get("/api/users/me", headers=auth(t)).json()["workspace"]
    steps = initial_steps()
    for s in steps[:3]:
        s["status"] = "complete"
    steps[3]["status"] = "running"
    with SessionLocal() as db:
        db.add(AnalysisRun(workspace=ws, upload_id="x", user_id=1, file_name="nile_retail_2025.csv", status="running",
                           progress=65, steps_json=json.dumps(steps)))
        db.commit()
    b = client.get("/api/app/context", headers=auth(t)).json()["analysis_banner"]
    assert b["label"] == "Clustering customers" and b["progress"] == 65 and b["showing_last_results"] is False
    # failed run
    tiny = (HEADER + "1,2025-01-01,1,10,A\n2,2025-01-02,1,10,B\n3,2025-01-03,1,10,C\n").encode()
    with SessionLocal() as db:
        db.get(AnalysisRun, 1).status = "failed"
        db.commit()
    up = upload(client, t, tiny, "tiny.csv").json()
    client.post("/api/analysis/run", headers=auth(t), json={"upload_id": up["upload_id"]})
    run = client.get("/api/analysis/status", headers=auth(t)).json()["run"]
    assert run["failure_title"] == "Analysis failed at the clustering step"
    assert run["failure_summary"] == "The file passed validation, but the model could not create four segments."


# ---------- friendly validation errors ----------
def test_friendly_422_messages(client):
    r = client.post("/api/auth/login", json={"email": "menna.example.com", "password": "x"})
    assert r.status_code == 422 and r.json()["detail"] == "Enter a valid email address, like name@example.com."
    assert r.json()["errors"][0]["field"] == "email"
    r = client.post("/api/auth/login", json={"email": "menna@example.com", "password": ""}).json()
    assert r["detail"] == "Enter your password."
    r = client.post("/api/auth/signup", json={"full_name": "Menna", "email": "m@example.com", "password": "short"}).json()
    assert r["detail"] == "Use at least 8 characters."
    t = signup(client).json()["access_token"]
    r = client.post("/api/auth/change-password", headers=auth(t),
                    json={"current_password": PW, "new_password": "A-very-strong-pass-1", "confirm_password": "other-password-123"}).json()
    assert r["detail"] == "Passwords do not match" and r["errors"][0]["field"] == "confirm_password"


# ---------- postman collection covers every route ----------
def test_postman_collection_matches_routes(client):
    from app.main import app
    with tempfile.TemporaryDirectory() as d:
        subprocess.run([sys.executable, "scripts/make_postman.py", "--out", d], check=True, capture_output=True)
        col = json.loads((Path(d) / "athar.postman_collection.json").read_text(encoding="utf-8"))
    in_postman = {i["name"] for f in col["item"] for i in f["item"]}
    expected = {f"{m.upper()} {p}" for p, ops in app.openapi()["paths"].items() for m in ops}
    assert in_postman == expected and len(expected) >= 40


# ---------- deployment helpers ----------
def test_database_url_normalisation():
    from app.config import normalize_db_url
    assert normalize_db_url("postgres://u:p@host/db?sslmode=require") == "postgresql+psycopg://u:p@host/db?sslmode=require"
    assert normalize_db_url("postgresql://u:p@host/db") == "postgresql+psycopg://u:p@host/db"
    assert normalize_db_url("sqlite:///./data/athar.db") == "sqlite:///./data/athar.db"


def test_lost_upload_file_gives_clear_message(client):
    import os
    from .helpers import make_csv
    t = signup(client).json()["access_token"]
    up = upload(client, t, make_csv()).json()
    client.post("/api/analysis/run", headers=auth(t), json={"upload_id": up["upload_id"]})
    from app.database import SessionLocal as S
    from app.models import Upload
    with S() as db:
        os.remove(db.get(Upload, up["upload_id"]).path)          # what a free host does on restart
    r = client.post("/api/analysis/rerun", headers=auth(t))
    assert r.status_code == 410 and "Upload the CSV again" in r.json()["detail"]
    assert client.get("/api/dashboard/overview", headers=auth(t)).json()["has_data"] is True      # results are still there


def test_refuses_default_secret_in_production(monkeypatch):
    import pytest
    from app import config
    monkeypatch.setattr(config, "DEBUG", False)
    with pytest.raises(RuntimeError):
        config.check_production_config()
    monkeypatch.setattr(config, "SECRET_KEY", "x" * 40)
    config.check_production_config()
