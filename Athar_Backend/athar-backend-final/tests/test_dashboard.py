from app.services.insights import rounded_shares, seg_label
from .helpers import make_csv
from .test_analysis_api import upload
from .test_auth import auth, signup


def analysed(client, **kw):
    t = signup(client).json()["access_token"]
    up = upload(client, t, make_csv(days=730, **kw)).json()
    client.post("/api/analysis/run", headers=auth(t), json={"upload_id": up["upload_id"]})
    return t


def test_rounded_shares_always_sum_to_100():
    assert sum(rounded_shares({"a": 1, "b": 1, "c": 1}).values()) == 100
    assert rounded_shares({"a": 16.4, "b": 27.4, "c": 20.6, "d": 35.6}) == {"a": 16, "b": 27, "c": 21, "d": 36}
    assert rounded_shares({"a": 0, "b": 0}) == {"a": 0, "b": 0}
    assert seg_label("Champions") == "Champions" and seg_label("Lost") == "Lost customers"


def test_empty_state(client):
    t = signup(client).json()["access_token"]
    assert client.get("/api/dashboard/overview", headers=auth(t)).json() == {"has_data": False, "analysis_running": False}
    assert client.get("/api/dashboard/overview").status_code == 401


def test_overview_has_everything_the_screen_needs(client):
    t = analysed(client, with_prior=True)
    o = client.get("/api/dashboard/overview", headers=auth(t)).json()
    assert o["has_data"] and o["currency"] == "EGP" and o["analysis_running"] is False
    assert set(o["kpis"]) == {"customers", "orders", "revenue", "avg_order_value"}
    assert o["kpis"]["revenue"]["change_pct"] is not None            # prior year exists in this file
    assert len(o["monthly_revenue"]) == 12
    assert sum(s["share_label"] for s in o["customer_share"]["segments"]) == 100
    assert sum(s["share_label"] for s in o["revenue_share"]) == 100
    assert o["customer_share"]["segment_count"] == 4
    assert o["period"]["comparison_available"] and o["period"]["short_label"].count("–") == 1
    assert o["rfm"]["recency_reference_date"]
    assert len(o["recommended_actions"]) == 3 and o["recommended_actions"][0]["segment"] == "Champions"


def test_texts_are_computed_from_data(client):
    t = analysed(client)
    o = client.get("/api/dashboard/overview", headers=auth(t)).json()
    top = max(o["revenue_share"], key=lambda s: s["share"])
    assert str(top["share_label"]) + "% of revenue" in o["headline"]
    assert o["headline"].startswith(top["segment"])
    kinds = [i["kind"] for i in o["key_insights"]]
    assert kinds == ["revenue_concentration", "best_month", "action"]
    assert "highest in" in o["key_insights"][1]["text"]


def test_no_prior_year_gives_null_change(client):
    t = analysed(client)                       # make_csv(days=730) without the baseline row
    o = client.get("/api/dashboard/overview", headers=auth(t)).json()
    if not o["period"]["comparison_available"]:
        assert all(k["change_pct"] is None for k in o["kpis"].values())
        assert o["period"]["comparison_label"] is None


def test_info_dialog(client):
    t = analysed(client, with_prior=True)
    i = client.get("/api/dashboard/info", headers=auth(t)).json()
    assert "÷ prior" in i["kpi_change"] and i["current_period"] and i["prior_period"]
