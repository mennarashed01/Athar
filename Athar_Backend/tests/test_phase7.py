import csv
import io
import json
from sqlalchemy import create_engine, text
from app.database import Base
from app.migrate import add_missing_columns
from .test_auth import PW, auth, signup
from .test_dashboard import analysed


def new_user(client, email="menna@example.com"):
    return signup(client, email=email).json()["access_token"]


# ---------- notifications ----------
def test_welcome_then_analysis_notifications(client):
    t = analysed(client)
    r = client.get("/api/notifications", headers=auth(t)).json()
    assert r["total"] == 3 and r["unread"] == 3 and r["subtitle"] == "3 unread · Updates from your workspace"
    titles = [i["title"] for i in r["items"]]
    assert "Welcome to Athar" in titles and "Your customer analysis is ready" in titles
    ready = next(i for i in r["items"] if i["kind"] == "analysis_ready")
    assert ready["cta_label"] == "View analysis" and ready["group"] == "today" and ready["time_label"].endswith(("AM", "PM"))
    assert client.get("/api/notifications/unread-count", headers=auth(t)).json() == {"unread": 3}


def test_mark_read_all_and_filter(client):
    t = analysed(client)
    items = client.get("/api/notifications", headers=auth(t)).json()["items"]
    assert client.post(f"/api/notifications/{items[0]['id']}/read", headers=auth(t)).json()["is_read"] is True
    unread = client.get("/api/notifications?filter=unread", headers=auth(t)).json()
    assert unread["unread"] == 2 and len(unread["items"]) == 2
    assert client.post("/api/notifications/read-all", headers=auth(t)).json() == {"unread": 0}
    assert client.get("/api/notifications?filter=unread", headers=auth(t)).json()["items"] == []
    assert client.get("/api/notifications", headers=auth(t)).json()["total"] == 3


def test_notifications_are_private_and_need_login(client):
    t1 = new_user(client)
    t2 = new_user(client, "other@example.com")
    nid = client.get("/api/notifications", headers=auth(t1)).json()["items"][0]["id"]
    assert client.post(f"/api/notifications/{nid}/read", headers=auth(t2)).status_code == 404
    assert client.get("/api/notifications").status_code == 401


# ---------- settings ----------
def test_settings_defaults_patch_reset(client):
    t = new_user(client)
    s = client.get("/api/settings", headers=auth(t)).json()
    assert s["appearance"]["time_zone"] == "Africa/Cairo" and s["summary"]["language_and_zone"] == "English · Africa/Cairo"
    assert s["summary"]["format_and_theme"] == "DD / MM / YYYY · Light theme"
    assert [n["key"] for n in s["notifications"]] == ["analysis_results", "personalized_recommendations", "team_activity", "product_news"]
    r = client.patch("/api/settings", headers=auth(t), json={"appearance": {"theme": "dark", "show_tips": False},
                                                              "notifications": {"product_news": {"email": True}}}).json()
    assert r["appearance"]["theme"] == "dark" and r["appearance"]["show_tips"] is False and r["appearance"]["time_zone"] == "Africa/Cairo"
    assert next(n for n in r["notifications"] if n["key"] == "product_news")["email"] is True
    assert client.get("/api/settings", headers=auth(t)).json()["summary"]["format_and_theme"].endswith("Dark theme")
    assert client.post("/api/settings/reset", headers=auth(t)).json()["appearance"]["theme"] == "light"


def test_settings_validation(client):
    t = new_user(client)
    for bad in ({"appearance": {"theme": "neon"}}, {"appearance": {"time_zone": "Mars/Base"}}, {"appearance": {"language": "xx"}}):
        assert client.patch("/api/settings", headers=auth(t), json=bad).status_code == 422
    assert client.patch("/api/settings", headers=auth(t), json={"appearance": {"time_zone": "Europe/London"}}).status_code == 200


def test_turning_notification_off_stops_new_ones(client):
    t = new_user(client)
    client.patch("/api/settings", headers=auth(t), json={"notifications": {"analysis_results": {"in_app": False}}})
    from .helpers import make_csv
    from .test_analysis_api import upload
    up = upload(client, t, make_csv()).json()
    client.post("/api/analysis/run", headers=auth(t), json={"upload_id": up["upload_id"]})
    kinds = [i["kind"] for i in client.get("/api/notifications", headers=auth(t)).json()["items"]]
    assert "analysis_ready" not in kinds and "recommendations_ready" in kinds


# ---------- profile ----------
def test_profile_job_title_and_readonly_workspace(client):
    t = new_user(client)
    me = client.get("/api/users/me", headers=auth(t)).json()
    assert me["job_title"] == "Business owner" and me["workspace"] == f"Workspace #{me['id']}"
    r = client.patch("/api/users/me", headers=auth(t), json={"job_title": "UI/UX Designer", "workspace": "Hacked"}).json()
    assert r["job_title"] == "UI/UX Designer" and r["workspace"] == me["workspace"]


# ---------- security ----------
def test_security_overview(client):
    t = new_user(client)
    s = client.get("/api/security", headers={**auth(t), "User-Agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537"}).json()
    assert s["sessions"]["current"]["device"] == "Chrome on Windows"
    assert s["two_factor"]["enabled"] is False and s["password"]["min_length"] == 12


def test_sign_out_other_devices(client):
    t_a = new_user(client)
    t_b = client.post("/api/auth/login", json={"email": "menna@example.com", "password": PW}).json()["access_token"]
    new = client.post("/api/security/sign-out-others", headers=auth(t_a)).json()["access_token"]
    assert client.get("/api/users/me", headers=auth(t_b)).status_code == 401       # the other device is out
    assert client.get("/api/users/me", headers=auth(t_a)).status_code == 401       # old token replaced...
    assert client.get("/api/users/me", headers=auth(new)).status_code == 200       # ...by the new one


def test_password_reset_signs_out_old_sessions(client):
    t = new_user(client)
    tok = client.post("/api/auth/forgot-password", json={"email": "menna@example.com"}).json()["dev_reset_token"]
    client.post("/api/auth/reset-password", json={"token": tok, "new_password": "A-very-strong-pass-1", "confirm_password": "A-very-strong-pass-1"})
    assert client.get("/api/users/me", headers=auth(t)).status_code == 401


# ---------- data settings: details + export ----------
def test_dataset_details(client):
    t = analysed(client)
    d = client.get("/api/data/details", headers=auth(t)).json()
    assert d["has_dataset"] and [f["name"] for f in d["fields"][:5]] == ["InvoiceNo", "InvoiceDate", "Quantity", "UnitPrice", "CustomerID"]
    assert d["counts"]["rows_removed"] == d["counts"]["rows_read"] - d["counts"]["rows_kept"]
    assert any("Cancelled invoices" in n for n in d["cleaning_notes"])
    t2 = new_user(client, "empty@example.com")       # separate workspace -> starts empty
    assert client.get("/api/data/details", headers=auth(t2)).json()["has_dataset"] is False


def test_export_csv_and_json(client):
    t = analysed(client)
    prev = client.get("/api/export/segments/preview", headers=auth(t)).json()
    assert prev["columns"][0] == "Segment" and [r[0] for r in prev["rows"]] == ["Champions", "Loyal", "At Risk", "Lost"]
    r = client.get("/api/export/segments.csv", headers=auth(t))
    assert r.headers["content-disposition"].startswith('attachment; filename="athar_segment_summary_')
    rows = list(csv.reader(io.StringIO(r.text)))
    assert rows[0] == prev["columns"] and len(rows) == 5 and rows[1][0] == "Champions"
    j = client.get("/api/export/preferences.json", headers=auth(t))
    assert json.loads(j.text)["appearance"]["theme"] == "light" and "attachment" in j.headers["content-disposition"]
    me = client.get("/api/users/me", headers=auth(t)).json()
    assert client.get("/api/export/preferences/preview", headers=auth(t)).json()["workspace"] == me["workspace"]


def test_export_without_data(client):
    t = new_user(client)
    assert client.get("/api/export/segments.csv", headers=auth(t)).status_code == 404
    assert client.get("/api/export/preferences.json", headers=auth(t)).status_code == 200    # preferences always exist


# ---------- help ----------
def test_help_and_feedback(client):
    t = new_user(client)
    h = client.get("/api/help").json()
    assert [c["title"] for c in h["cards"]] == ["Help center", "Understand RFM", "Contact support", "Send feedback"]
    assert h["faq"][0]["question"] == "What does each customer segment mean?" and "Champions" in h["faq"][0]["answer"]
    r = client.post("/api/help/feedback", headers=auth(t), json={"kind": "feedback", "message": "Add a dark chart theme"})
    assert r.status_code == 201 and r.json()["title"] == "Thanks for your feedback"
    assert client.post("/api/help/feedback", headers=auth(t), json={"kind": "support", "message": "hi"}).status_code == 422
    assert client.post("/api/help/feedback", json={"kind": "support", "message": "need help please"}).status_code == 401


# ---------- migration of an old database ----------
def test_old_database_gets_new_columns():
    eng = create_engine("sqlite://")
    with eng.begin() as c:
        c.execute(text("CREATE TABLE users (id INTEGER PRIMARY KEY, full_name VARCHAR(120), email VARCHAR(255), password_hash VARCHAR(255),"
                       " role VARCHAR(30), workspace VARCHAR(120), about TEXT, created_at DATETIME)"))
        c.execute(text("INSERT INTO users (id, full_name, email, password_hash, role, workspace, about) VALUES (1,'A','a@b.co','x','marketing','Athar team','')"))
    added = add_missing_columns(eng, Base)
    assert set(added) == {"users.job_title", "users.preferences_json", "users.token_version"}
    with eng.connect() as c:
        row = c.execute(text("SELECT preferences_json, token_version, job_title FROM users")).one()
    assert row[0] == "{}" and row[1] == 0 and row[2] is None
    assert add_missing_columns(eng, Base) == []          # running it again changes nothing
