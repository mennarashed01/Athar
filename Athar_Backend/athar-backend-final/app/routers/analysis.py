import json
import os
from datetime import datetime, timezone
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import block_demo_writes, get_current_user
from ..models import AnalysisRun, Upload, User
from ..services.runner import execute_run, initial_steps
from ..timeutil import as_utc, iso

router = APIRouter(prefix="/api/analysis", tags=["Analysis"])

BANNER = {"read_file": "Reading file", "clean_data": "Cleaning data", "score_rfm": "Scoring RFM",
          "cluster": "Clustering customers", "build_results": "Building results"}
STEP_NOUN = {"read_file": "file reading", "clean_data": "cleaning", "score_rfm": "RFM scoring", "cluster": "clustering",
             "build_results": "results"}


class RunIn(BaseModel):
    upload_id: str


def _latest(db: Session, workspace: str, status_: str | None = None) -> AnalysisRun | None:
    q = select(AnalysisRun).where(AnalysisRun.workspace == workspace)
    if status_:
        q = q.where(AnalysisRun.status == status_)
    return db.scalar(q.order_by(AnalysisRun.id.desc()))


def run_to_dict(run: AnalysisRun) -> dict:
    steps = json.loads(run.steps_json)
    now = datetime.now(timezone.utc)
    for s in steps:
        s["elapsed_s"] = None
        if s["status"] == "running" and s["started_at"]:
            s["elapsed_s"] = round((now - datetime.fromisoformat(s["started_at"])).total_seconds(), 1)
        s.pop("started_at", None)
    running = next((s for s in steps if s["status"] == "running"), None)
    failed = next((s for s in steps if s["status"] == "failed"), None)
    error = json.loads(run.error_json) if run.error_json else None
    started = as_utc(run.started_at)
    end = as_utc(run.finished_at) or now
    return {"id": run.id, "status": run.status, "progress": run.progress, "file_name": run.file_name, "steps": steps,
            "current_step": next((s["label"] for s in steps if s["status"] == "running"), None),
            "started_at": iso(run.started_at), "finished_at": iso(run.finished_at),
            "elapsed_s": round((end - started).total_seconds(), 1),
            "banner_label": BANNER[running["key"]] if running else None,
            "failed_step": failed["label"] if failed else None,
            "failure_title": f"Analysis failed at the {STEP_NOUN[failed['key']]} step" if failed else None,
            "failure_summary": ("The file passed validation, but the model could not create four segments."
                                if error and error["code"] == "KMEANS_INSUFFICIENT_SAMPLES" else error["message"] if error else None),
            "error": error}


def _require_file(upload: Upload | None) -> Upload:
    if not upload or not upload.path:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No dataset to re-run. Upload a CSV first.")
    if not os.path.exists(upload.path):       # free hosting wipes local files when the server restarts; results stay in the database
        raise HTTPException(status.HTTP_410_GONE, "The original file is no longer on the server. Upload the CSV again to re-run the analysis.")
    return upload


def _start(db: Session, user: User, upload: Upload, tasks: BackgroundTasks) -> dict:
    if _latest(db, user.workspace, "running"):
        raise HTTPException(status.HTTP_409_CONFLICT, "An analysis is already running. Wait for it to finish.")
    run = AnalysisRun(workspace=user.workspace, upload_id=upload.id, user_id=user.id, file_name=upload.file_name,
                      status="running", steps_json=json.dumps(initial_steps()))
    db.add(run)
    db.commit()
    db.refresh(run)
    tasks.add_task(execute_run, run.id)
    return run_to_dict(run)


@router.post("/run", status_code=202)
def run_analysis_endpoint(body: RunIn, tasks: BackgroundTasks, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    block_demo_writes(user)
    upload = db.get(Upload, body.upload_id)
    if not upload or upload.workspace != user.workspace:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Upload not found.")
    if upload.status != "validated" or not upload.path:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Fix the CSV before running analysis.")
    return _start(db, user, _require_file(upload), tasks)


@router.post("/rerun", status_code=202)
def rerun(tasks: BackgroundTasks, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """'Re-run analysis' button: same file as the last successful run."""
    block_demo_writes(user)
    last = _latest(db, user.workspace, "completed")
    upload = _require_file(db.get(Upload, last.upload_id) if last else None)
    return _start(db, user, upload, tasks)


@router.get("/status")
def latest_status(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Polled by the progress page and by the 'Analysis running in the background' banner on the dashboard."""
    run = _latest(db, user.workspace)
    ok = _latest(db, user.workspace, "completed")
    return {"run": run_to_dict(run) if run else None, "has_results": ok is not None,
            "last_successful": {"run_id": ok.id, "file_name": ok.file_name, "finished_at": iso(ok.finished_at)} if ok else None}


@router.get("/runs/{run_id}")
def get_run(run_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    run = db.get(AnalysisRun, run_id)
    if not run or run.workspace != user.workspace:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Analysis not found.")
    return run_to_dict(run)


@router.get("/result")
def completion_summary(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """'Analysis complete' screen: rows read/kept, customers, model k, customers per segment."""
    run = _latest(db, user.workspace, "completed")
    if not run:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No analysis yet. Upload your first sales CSV.")
    r = json.loads(run.result_json)
    return {"run_id": run.id, "file_name": run.file_name, "last_analysed": iso(run.finished_at), **r["summary"],
            "segments": [{"segment": s["segment"], "customers": s["customers"]} for s in r["segments"]]}
