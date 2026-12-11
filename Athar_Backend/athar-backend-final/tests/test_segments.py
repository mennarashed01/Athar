from app.services.insights import fmt_num, slug_to_name
from .test_dashboard import analysed
from .test_auth import auth, signup


def test_helpers():
    assert fmt_num(9.0) == "9" and fmt_num(4.4) == "4.4" and fmt_num(24.04) == "24"
    assert slug_to_name("At-Risk") == "At Risk" and slug_to_name("at_risk") == "At Risk" and slug_to_name("x") is None


def test_all_empty_before_analysis(client):
    t = signup(client).json()["access_token"]
    for url in ("/api/segments", "/api/customer-analysis", "/api/segments/search?q=lost"):
        assert client.get(url, headers=auth(t)).json()["has_data"] is False
    assert client.get("/api/segments/lost", headers=auth(t)).status_code == 404


def test_requires_login(client):
    assert client.get("/api/segments").status_code == 401
    assert client.get("/api/customer-analysis").status_code == 401


def test_segment_list_cards(client):
    t = analysed(client)
    r = client.get("/api/segments", headers=auth(t)).json()
    assert r["segment_count"] == 4 and [s["segment"] for s in r["segments"]] == ["Champions", "Loyal", "At Risk", "Lost"]
    assert sum(s["customers"] for s in r["segments"]) == r["total_customers"]
    assert sum(s["customer_share_label"] for s in r["segments"]) == 100
    c = r["segments"][0]
    assert c["short_action"] == "Reward with VIP early access." and c["action"]["cta_label"] == "Review VIP action"
    assert {"avg_recency", "avg_frequency", "avg_monetary", "revenue_share", "description"} <= set(c)
    assert r["model_comparison"][0]["model"] == "K-Means"


def test_segment_detail(client):
    t = analysed(client)
    d = client.get("/api/segments/at-risk", headers=auth(t)).json()
    assert d["segment"] == "At Risk" and d["action"]["cta_label"] == "View all recommendations"
    assert client.get("/api/segments/LOST", headers=auth(t)).json()["segment"] == "Lost"
    assert client.get("/api/segments/wholesale", headers=auth(t)).status_code == 404


def test_search(client):
    t = analysed(client)
    all_ = client.get("/api/segments/search", headers=auth(t)).json()
    assert all_["mode"] == "browse" and all_["total"] == 4
    hit = client.get("/api/segments/search?q=champ", headers=auth(t)).json()
    assert hit["total"] == 1 and hit["results"][0]["summary"].startswith("Champions · ")
    assert client.get("/api/segments/search?q=win-back", headers=auth(t)).json()["results"][0]["segment"] == "Lost"
    miss = client.get("/api/segments/search?q=Wholesale", headers=auth(t)).json()
    assert miss["total"] == 0 and miss["empty_message"] == "No matches for “Wholesale”."
    assert "Champions" in miss["hint"]
    assert "individual customer records" in miss["note"]


def test_customer_analysis(client):
    t = analysed(client)
    r = client.get("/api/customer-analysis", headers=auth(t)).json()
    assert r["has_data"] and r["recency_note"].startswith("Median time since the last order: ")
    assert r["recency_note"].endswith("days. Use it to time win-back offers.")
    assert 2 <= len(r["what_this_means"]) <= 4 and r["what_this_means"][0].startswith("Retain Champions")
    total = client.get("/api/segments", headers=auth(t)).json()["total_customers"]
    for col in ("recency", "frequency", "monetary"):
        assert sum(b["customers"] for b in r["distributions"][col]) == total
    assert len(r["segment_averages"]) == 4
