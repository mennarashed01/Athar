from sqlalchemy import select
from app.database import SessionLocal
from app.models import Notification
from .helpers import make_csv
from .test_analysis_api import upload
from .test_auth import auth, signup
from .test_dashboard import analysed


def test_requires_login_and_empty_state(client):
    assert client.get("/api/recommendations").status_code == 401
    t = signup(client).json()["access_token"]
    assert client.get("/api/recommendations", headers=auth(t)).json() == {"has_data": False}
    assert client.get("/api/recommendations/1", headers=auth(t)).status_code == 404


def test_queue_after_analysis(client):
    t = analysed(client)
    r = client.get("/api/recommendations", headers=auth(t)).json()
    assert r["note"] == "Accept or dismiss suggestions in this preview. No campaigns are sent."
    assert [i["segment"] for i in r["items"]] == ["Champions", "Lost", "Loyal", "At Risk"]
    assert [i["priority"] for i in r["items"]] == ["High", "High", "Medium", "Medium"]
    assert all(i["status"] == "new" and not i["plan_reviewed"] for i in r["items"])
    assert r["counts"] == {"new": 4, "accepted": 0, "dismissed": 0}
    seg_customers = {s["segment"]: s["customers"] for s in client.get("/api/segments", headers=auth(t)).json()["segments"]}
    assert all(i["customers"] == seg_customers[i["segment"]] for i in r["items"])


def test_accept_dismiss_undo_and_filter(client):
    t = analysed(client)
    items = client.get("/api/recommendations", headers=auth(t)).json()["items"]
    a, b = items[0]["id"], items[1]["id"]
    assert client.patch(f"/api/recommendations/{a}", headers=auth(t), json={"status": "accepted"}).json()["status"] == "accepted"
    client.patch(f"/api/recommendations/{b}", headers=auth(t), json={"status": "dismissed"})
    r = client.get("/api/recommendations", headers=auth(t)).json()
    assert r["counts"] == {"new": 2, "accepted": 1, "dismissed": 1}
    assert [i["id"] for i in client.get("/api/recommendations?status=accepted", headers=auth(t)).json()["items"]] == [a]
    client.patch(f"/api/recommendations/{b}", headers=auth(t), json={"status": "new"})       # undo
    assert client.get("/api/recommendations", headers=auth(t)).json()["counts"]["new"] == 3
    assert client.patch(f"/api/recommendations/{a}", headers=auth(t), json={"status": "launched"}).status_code == 422
    assert client.patch("/api/recommendations/9999", headers=auth(t), json={"status": "accepted"}).status_code == 404


def test_plan_and_mark_reviewed(client):
    t = analysed(client)
    first = client.get("/api/recommendations", headers=auth(t)).json()["items"][0]
    p = client.get(f"/api/recommendations/{first['id']}", headers=auth(t)).json()
    assert p["plan_title"] == "VIP early access" and p["steps"][0] == "Check marketing consent."
    assert p["plan_subtitle"] == f"Champions · {first['customers']:,} customers · High priority"
    assert p["measure"] == "Measure repeat orders, retention and net revenue."
    r = client.post(f"/api/recommendations/{first['id']}/plan-reviewed", headers=auth(t)).json()
    assert r["title"] == "Plan reviewed" and r["message"].endswith("No campaign has been sent.")
    assert client.get(f"/api/recommendations/{first['id']}", headers=auth(t)).json()["plan_reviewed"] is True


def test_dashboard_and_segment_links(client):
    t = analysed(client)
    items = {i["segment"]: i for i in client.get("/api/recommendations", headers=auth(t)).json()["items"]}
    acts = client.get("/api/dashboard/overview", headers=auth(t)).json()["recommended_actions"]
    assert [a["segment"] for a in acts] == ["Champions", "Lost", "Loyal"] and acts[0]["id"] == items["Champions"]["id"]
    client.patch(f"/api/recommendations/{items['Lost']['id']}", headers=auth(t), json={"status": "dismissed"})
    acts = client.get("/api/dashboard/overview", headers=auth(t)).json()["recommended_actions"]
    assert [a["segment"] for a in acts] == ["Champions", "Loyal", "At Risk"]      # dismissed ones leave the dashboard
    seg = client.get("/api/segments/champions", headers=auth(t)).json()
    assert seg["action"]["recommendation_id"] == items["Champions"]["id"] and seg["action"]["status"] == "new"


def test_rerun_same_file_keeps_decisions_new_file_resets(client):
    t = analysed(client)
    champ = client.get("/api/recommendations", headers=auth(t)).json()["items"][0]["id"]
    client.patch(f"/api/recommendations/{champ}", headers=auth(t), json={"status": "accepted"})
    client.post(f"/api/recommendations/{champ}/plan-reviewed", headers=auth(t))
    client.post("/api/analysis/rerun", headers=auth(t))
    first = client.get("/api/recommendations", headers=auth(t)).json()["items"][0]
    assert first["status"] == "accepted" and first["plan_reviewed"] is True and first["id"] != champ
    up = upload(client, t, make_csv(seed=5), "other.csv").json()          # a different file starts fresh
    client.post("/api/analysis/run", headers=auth(t), json={"upload_id": up["upload_id"]})
    r = client.get("/api/recommendations", headers=auth(t)).json()
    assert r["counts"] == {"new": 4, "accepted": 0, "dismissed": 0}


def test_notifications_created_when_analysis_finishes(client):
    analysed(client)
    with SessionLocal() as db:
        notes = db.scalars(select(Notification).order_by(Notification.id)).all()
    assert [n.kind for n in notes] == ["welcome", "recommendations_ready", "analysis_ready"]
    assert notes[1].title == "Recommendations are ready to review"
    assert notes[1].body.startswith("See suggested actions for Champions, Loyal") and notes[1].body.endswith("and Lost.")
    assert notes[2].title == "Your customer analysis is ready" and notes[2].link == "/customer-analysis"
