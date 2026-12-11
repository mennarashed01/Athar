import pandas as pd
from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session
from .. import config
from ..database import get_db
from ..deps import get_current_user
from ..models import CustomerSegment, User
from ..services.insights import what_this_means
from ..services.results import latest_result

router = APIRouter(prefix="/api/customer-analysis", tags=["Customer analysis"])

BINS = {
    "recency": ([-1, 30, 60, 90, 180, 365, float("inf")], ["0–30", "31–60", "61–90", "91–180", "181–365", "365+"]),
    "frequency": ([0, 1, 2, 3, 4, 9, float("inf")], ["1", "2", "3", "4", "5–9", "10+"]),
    "monetary": ([0, 250, 500, 1000, 2500, 5000, float("inf")], ["≤ 250", "250–500", "500–1,000", "1,000–2,500", "2,500–5,000", "5,000+"]),
}


def _distributions(db: Session, run_id: int) -> dict:
    rows = db.execute(select(CustomerSegment.recency, CustomerSegment.frequency, CustomerSegment.monetary)
                      .where(CustomerSegment.run_id == run_id)).all()
    df = pd.DataFrame(rows, columns=["recency", "frequency", "monetary"])
    out = {}
    for col, (edges, labels) in BINS.items():
        counts = pd.cut(df[col], bins=edges, labels=labels).value_counts().reindex(labels, fill_value=0)
        out[col] = [{"label": lab, "customers": int(n), "share": round(n / len(df) * 100, 1) if len(df) else 0.0}
                    for lab, n in counts.items()]
    return out


@router.get("")
def customer_analysis(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """'Customer analysis' screen: RFM medians, what they mean, plus histograms for the charts."""
    got = latest_result(db, user.workspace)
    if not got:
        return {"has_data": False}
    run, r = got
    m = r["rfm_medians"]
    return {
        "has_data": True, "currency": config.CURRENCY,
        "subtitle": "Who bought recently, how often, and how much",
        "rfm": {"recency_days": m["recency"], "frequency_orders": m["frequency"], "monetary": m["monetary"]},
        "recency_note": f"Median time since the last order: {m['recency']:.0f} days. Use it to time win-back offers.",
        "recency_reference_date": r["summary"]["reference_date"],
        "what_this_means": what_this_means(r["segments"], config.CURRENCY),
        "segment_averages": [{"segment": s["segment"], "avg_recency": s["avg_recency"], "avg_frequency": s["avg_frequency"],
                              "avg_monetary": s["avg_monetary"]} for s in r["segments"]],
        "distributions": _distributions(db, run.id),
    }
