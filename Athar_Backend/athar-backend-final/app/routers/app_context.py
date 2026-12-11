from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from .. import config
from ..database import get_db
from ..deps import get_current_user
from ..models import AnalysisRun, Notification, User
from ..services.results import latest_result
from .analysis import run_to_dict
from .dashboard import period_info

router = APIRouter(prefix="/api/app", tags=["App shell"])


@router.get("/context")
def app_context(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """One call for everything in the sidebar / top bar: who is logged in, the reporting period chip, the unread badge,
    whether search is available, and the 'Analysis running in the background' banner."""
    got = latest_result(db, user.workspace)
    running = db.scalar(select(AnalysisRun).where(AnalysisRun.workspace == user.workspace, AnalysisRun.status == "running")
                        .order_by(AnalysisRun.id.desc()))
    unread = db.scalar(select(func.count()).select_from(Notification).where(Notification.user_id == user.id, Notification.is_read.is_(False)))
    banner = None
    if running:
        r = run_to_dict(running)
        banner = {"run_id": r["id"], "file_name": r["file_name"], "progress": r["progress"], "label": r["banner_label"],
                  "showing_last_results": got is not None}
    return {
        "user": {"id": user.id, "full_name": user.full_name, "initial": user.full_name.strip()[:1].upper(), "role": user.role,
                 "job_title": user.job_title, "workspace": user.workspace},
        "has_data": got is not None,
        "period_label": period_info(got[1]["overview"])["short_label"] if got else None,   # null -> "No reporting period yet"
        "search_available": got is not None,                                                # false -> "Segment search unavailable until analysis"
        "unread_notifications": unread,
        "analysis_banner": banner,
        "is_sample_workspace": user.workspace == config.DEMO_WORKSPACE,
    }
