from datetime import datetime, timedelta, timezone
from typing import Literal
from zoneinfo import ZoneInfo
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import get_current_user
from ..models import Notification, User
from ..services.notifications import KIND_META
from ..services.preferences import get_prefs
from ..timeutil import as_utc, iso

router = APIRouter(prefix="/api/notifications", tags=["Notifications"])


def _item(n: Notification, tz: ZoneInfo) -> dict:
    local = as_utc(n.created_at).astimezone(tz)
    today = datetime.now(tz).date()
    if local.date() == today:
        group, label = "today", local.strftime("%I:%M %p").lstrip("0")        # "10:30 AM"
    elif local.date() == today - timedelta(days=1):
        group, label = "earlier", "Yesterday"
    else:
        group, label = "earlier", f"{local.day} {local:%b}"
    return {"id": n.id, "kind": n.kind, "title": n.title, "body": n.body, "link": n.link,
            "cta_label": KIND_META.get(n.kind, {}).get("cta", "Open"), "is_read": n.is_read,
            "created_at": iso(n.created_at), "group": group, "time_label": label}


def _mine(db: Session, user: User, notif_id: int) -> Notification:
    n = db.get(Notification, notif_id)
    if not n or n.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Notification not found.")
    return n


@router.get("")
def list_notifications(filter: Literal["all", "unread"] = Query("all"), user: User = Depends(get_current_user),
                       db: Session = Depends(get_db)):
    """Notifications page: tabs All / Unread, 'Latest first', grouped Today / Earlier."""
    tz = ZoneInfo(get_prefs(user)["appearance"]["time_zone"])
    q = select(Notification).where(Notification.user_id == user.id)
    total = db.scalar(select(func.count()).select_from(q.subquery()))
    unread = db.scalar(select(func.count()).select_from(q.where(Notification.is_read.is_(False)).subquery()))
    if filter == "unread":
        q = q.where(Notification.is_read.is_(False))
    rows = db.scalars(q.order_by(Notification.created_at.desc(), Notification.id.desc())).all()
    return {"total": total, "unread": unread, "subtitle": f"{unread} unread · Updates from your workspace",
            "items": [_item(n, tz) for n in rows]}


@router.get("/unread-count")
def unread_count(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The red badge on the bell icon."""
    return {"unread": db.scalar(select(func.count()).select_from(Notification)
                                .where(Notification.user_id == user.id, Notification.is_read.is_(False)))}


@router.post("/read-all")
def mark_all_read(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    for n in db.scalars(select(Notification).where(Notification.user_id == user.id, Notification.is_read.is_(False))):
        n.is_read = True
    db.commit()
    return {"unread": 0}


@router.post("/{notif_id}/read")
def mark_read(notif_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    n = _mine(db, user, notif_id)
    n.is_read = True
    db.commit()
    return _item(n, ZoneInfo(get_prefs(user)["appearance"]["time_zone"]))
