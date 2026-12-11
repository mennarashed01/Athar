from datetime import date
from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session
from .. import config
from ..database import get_db
from ..deps import get_current_user
from ..models import Recommendation, User
from ..services.insights import DASHBOARD_ACTION_ORDER, SEGMENT_ACTIONS, build_key_insights, rounded_shares
from ..services.results import analysis_running, latest_result
from ..timeutil import iso

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])


def _d(iso_date: str | None) -> date | None:
    return date.fromisoformat(iso_date) if iso_date else None


def _range(a: date | None, b: date | None) -> str | None:
    return f"{a.day} {a:%b %Y}–{b.day} {b:%b %Y}" if a and b else None


def period_info(ov: dict) -> dict:
    s, e, ps, pe = _d(ov["period_start"]), _d(ov["period_end"]), _d(ov["prior_start"]), _d(ov["prior_end"])
    return {"start": ov["period_start"], "end": ov["period_end"], "label": _range(s, e), "short_label": f"{s:%b %Y}–{e:%b %Y}",
            "comparison_start": ov["prior_start"], "comparison_end": ov["prior_end"], "comparison_label": _range(ps, pe),
            "comparison_available": ps is not None, "date_selection_available": False}


@router.get("/overview")
def business_overview(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Everything the 'Business overview' screen shows, in one call. has_data=false -> show the 'No analysis yet' empty state."""
    got = latest_result(db, user.workspace)
    running = analysis_running(db, user.workspace)
    if not got:
        return {"has_data": False, "analysis_running": running}
    run, r = got
    segs, ov = r["segments"], r["overview"]
    cust_pct = rounded_shares({s["segment"]: s["customers"] for s in segs})
    rev_pct = rounded_shares({s["segment"]: s["revenue"] for s in segs})
    texts = build_key_insights(segs, ov["monthly_revenue"], cust_pct, rev_pct)
    recs = {x.segment: x for x in db.scalars(select(Recommendation).where(Recommendation.run_id == run.id))}

    return {
        "has_data": True,
        "analysis_running": running,
        "currency": config.CURRENCY,
        "dataset": {"file_name": run.file_name, "last_analysed": iso(run.finished_at), "customers": r["summary"]["customers"]},
        "period": period_info(ov),
        "headline": texts["headline"],
        "kpis": ov["kpis"],       # customers / orders / revenue / avg_order_value -> {value, change_pct (null = show "—")}
        "customer_share": {"segment_count": len(segs), "segments": [
            {"segment": s["segment"], "customers": s["customers"], "share": s["customer_share"], "share_label": cust_pct[s["segment"]]}
            for s in segs]},
        "revenue_share": [
            {"segment": s["segment"], "revenue": s["revenue"], "share": s["revenue_share"], "share_label": rev_pct[s["segment"]]}
            for s in segs],
        "rfm": {"recency_days": r["rfm_medians"]["recency"], "frequency_orders": r["rfm_medians"]["frequency"],
                "monetary": r["rfm_medians"]["monetary"], "recency_reference_date": r["summary"]["reference_date"]},
        "key_insights": texts["insights"],
        "monthly_revenue": ov["monthly_revenue"],      # [{month: "2025-11", label: "Nov", revenue}] - chart is in EGP millions
        "recommended_actions": [
            {"id": recs[n].id, "segment": n, "title": SEGMENT_ACTIONS[n]["title"], "priority": SEGMENT_ACTIONS[n]["priority"],
             "customers": recs[n].customers, "status": recs[n].status}
            for n in DASHBOARD_ACTION_ORDER if n in recs and recs[n].status != "dismissed"][:3],
    }


@router.get("/info")
def kpi_info(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The 'Revenue and KPI comparisons' dialog (Chart & KPI info)."""
    got = latest_result(db, user.workspace)
    period = period_info(got[1]["overview"]) if got else None
    return {
        "currency": config.CURRENCY,
        "revenue": f"Revenue is the sales value of the analysed dataset, in Egyptian pounds ({config.CURRENCY}). "
                   f"The monthly chart uses {config.CURRENCY} millions. Average order value is revenue divided by orders.",
        "kpi_change": "KPI badges show (current − prior) ÷ prior × 100. A positive value is an increase; a negative value is a decrease.",
        "unavailable": "An em dash (—) means unavailable or no valid comparison, including a zero baseline. A displayed 0 is a measured zero.",
        "current_period": period["label"] if period else None,
        "prior_period": period["comparison_label"] if period else None,
    }
