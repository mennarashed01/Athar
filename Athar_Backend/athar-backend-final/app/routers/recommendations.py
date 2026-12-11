from datetime import datetime, timezone
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import get_current_user
from ..models import Recommendation, User
from ..services.recommendations import CATALOG, PLAN_REVIEWED_MESSAGE, sort_key, to_item
from ..services.results import latest_result
from ..timeutil import iso

router = APIRouter(prefix="/api/recommendations", tags=["Recommendations"])


class StatusIn(BaseModel):
    status: Literal["new", "accepted", "dismissed"]      # "new" = undo


def _queue(db: Session, user: User) -> list[Recommendation]:
    got = latest_result(db, user.workspace)
    if not got:
        return []
    recs = db.scalars(select(Recommendation).where(Recommendation.workspace == user.workspace,
                                                   Recommendation.run_id == got[0].id)).all()
    return sorted(recs, key=sort_key)


def _get(db: Session, user: User, rec_id: int) -> Recommendation:
    rec = db.get(Recommendation, rec_id)
    if not rec or rec.workspace != user.workspace:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Recommendation not found.")
    return rec


@router.get("")
def list_recommendations(status_filter: Literal["new", "accepted", "dismissed"] | None = Query(None, alias="status"),
                         user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """'Business recommendations' screen - the action queue."""
    recs = _queue(db, user)
    if not recs:
        return {"has_data": False}
    counts = {k: sum(r.status == k for r in recs) for k in ("new", "accepted", "dismissed")}
    shown = [r for r in recs if status_filter in (None, r.status)]
    return {"has_data": True, "subtitle": "Review suggested actions for your customer segments.",
            "note": "Accept or dismiss suggestions in this preview. No campaigns are sent.",
            "counts": counts, "total": len(recs), "items": [to_item(r) for r in shown]}


@router.get("/{rec_id}")
def recommendation_plan(rec_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The plan dialog (e.g. 'VIP early access - Champions · 1,600 customers · High priority')."""
    rec = _get(db, user, rec_id)
    c = CATALOG[rec.segment]
    return {**to_item(rec), "plan_title": c["plan_title"],
            "plan_subtitle": f"{rec.segment} · {rec.customers:,} customers · {c['priority']} priority",
            "steps": c["steps"], "measure": c["measure"], "updated_at": iso(rec.updated_at)}


@router.patch("/{rec_id}")
def set_status(rec_id: int, body: StatusIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Accept / Dismiss buttons (send status = 'new' to undo)."""
    rec = _get(db, user, rec_id)
    rec.status, rec.decided_by, rec.updated_at = body.status, user.id, datetime.now(timezone.utc)
    db.commit()
    return to_item(rec)


@router.post("/{rec_id}/plan-reviewed")
def mark_plan_reviewed(rec_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """'Mark plan reviewed' button. Nothing is ever sent to customers."""
    rec = _get(db, user, rec_id)
    rec.plan_reviewed, rec.decided_by, rec.updated_at = True, user.id, datetime.now(timezone.utc)
    db.commit()
    return {"title": "Plan reviewed", "message": PLAN_REVIEWED_MESSAGE, "recommendation": to_item(rec)}
