"""Small helper every dashboard-type endpoint uses: the latest successful analysis of the user's workspace."""
import json
from sqlalchemy import select
from sqlalchemy.orm import Session
from ..models import AnalysisRun


def latest_result(db: Session, workspace: str) -> tuple[AnalysisRun, dict] | None:
    run = db.scalar(select(AnalysisRun).where(AnalysisRun.workspace == workspace, AnalysisRun.status == "completed")
                    .order_by(AnalysisRun.id.desc()))
    return (run, json.loads(run.result_json)) if run else None


def analysis_running(db: Session, workspace: str) -> bool:
    return db.scalar(select(AnalysisRun.id).where(AnalysisRun.workspace == workspace, AnalysisRun.status == "running")) is not None
