from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import get_current_user
from ..models import Recommendation, User
from ..services.insights import SEGMENT_ACTIONS, SEGMENT_INFO, rounded_shares, segment_card, slug_to_name
from ..services.results import latest_result

router = APIRouter(prefix="/api/segments", tags=["Segments"])
NOTE = "Customer counts and shares reflect the current dataset."


def _cards(db: Session, user: User):
    got = latest_result(db, user.workspace)
    if not got:
        return None, None, None
    run, r = got
    segs = r["segments"]
    recs = {x.segment: x for x in db.scalars(select(Recommendation).where(Recommendation.run_id == run.id))}
    cust = rounded_shares({s["segment"]: s["customers"] for s in segs})
    rev = rounded_shares({s["segment"]: s["revenue"] for s in segs})
    cards = [segment_card(s, cust, rev) for s in segs]
    for c in cards:      # "Review VIP action" / "View all recommendations" need to know where to go
        rec = recs.get(c["segment"])
        c["action"]["recommendation_id"] = rec.id if rec else None
        c["action"]["status"] = rec.status if rec else None
    return cards, r, cust


@router.get("")
def list_segments(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """'Segment profiles' screen: the four cards, the performance table and the donut all come from this list."""
    cards, r, _ = _cards(db, user)
    if cards is None:
        return {"has_data": False}
    return {"has_data": True, "total_customers": r["summary"]["customers"], "segment_count": len(cards), "note": NOTE,
            "segments": cards, "model_comparison": r["model_comparison"]}


@router.get("/search")
def search_segments(q: str = Query("", max_length=100), user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Header search box. Returns segment summaries only - never individual customer records."""
    cards, _, _ = _cards(db, user)
    if cards is None:
        return {"has_data": False, "message": "Segment search is unavailable until your first analysis."}
    query = q.strip()
    words = query.lower().split()

    def matches(c: dict) -> bool:
        hay = " ".join([c["segment"], c["description"], c["short_action"], c["action"]["title"]]).lower()
        return all(w in hay for w in words)

    found = [c for c in cards if matches(c)]
    results = [{"segment": c["segment"], "slug": c["slug"], "customers": c["customers"],
                "customer_share_label": c["customer_share_label"], "revenue_share_label": c["revenue_share_label"],
                "summary": f"{c['segment']} · {c['customer_share_label']}% of customers · {c['revenue_share_label']}% of revenue"}
               for c in found]
    out = {"has_data": True, "query": query, "mode": "search" if query else "browse", "total": len(results), "results": results,
           "note": "Search returns segment summaries, not individual customer records."}
    if query and not results:
        out["empty_message"] = f"No matches for “{query}”."
        out["hint"] = "Try " + ", ".join(SEGMENT_INFO) + "."
    return out


@router.get("/{slug}")
def segment_detail(slug: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The dialog that opens when you click a segment (Champions / Loyal / At Risk / Lost)."""
    cards, _, _ = _cards(db, user)
    if cards is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No analysis yet. Upload your first sales CSV.")
    name = slug_to_name(slug)
    card = next((c for c in cards if c["segment"] == name), None)
    if not card:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Segment not found.")
    return card
