"""Runs an analysis in the background and keeps the AnalysisRun row up to date so the UI can poll progress."""
import json
import logging
import time
from datetime import datetime, timezone
from ..database import SessionLocal
from ..ml.analysis import STEPS, run_analysis
from ..ml.errors import AnalysisError
from ..models import AnalysisRun, CustomerSegment, Upload, User
from . import recommendations
from .notifications import notify
from sqlalchemy import select

log = logging.getLogger("athar.runner")
# how much of the progress bar each step is worth (sums to 100)
WEIGHTS = {"read_file": 10, "clean_data": 25, "score_rfm": 15, "cluster": 40, "build_results": 10}


def initial_steps() -> list[dict]:
    return [{"key": k, "label": label, "status": "queued", "duration_s": None, "started_at": None} for k, label in STEPS]


def _progress(steps: list[dict]) -> int:
    done = sum(WEIGHTS[s["key"]] for s in steps if s["status"] == "complete")
    running = sum(WEIGHTS[s["key"]] * 0.5 for s in steps if s["status"] == "running")
    return int(done + running)


def execute_run(run_id: int) -> None:
    db = SessionLocal()
    try:
        run = db.get(AnalysisRun, run_id)
        upload = db.get(Upload, run.upload_id)
        steps = json.loads(run.steps_json)
        clock = {"t": time.monotonic()}

        def close_running(status="complete"):
            for s in steps:
                if s["status"] == "running":
                    s["status"] = status
                    s["duration_s"] = round(time.monotonic() - clock["t"], 1)

        def on_step(key: str):
            close_running()
            clock["t"] = time.monotonic()
            for s in steps:
                if s["key"] == key:
                    s["status"], s["started_at"] = "running", datetime.now(timezone.utc).isoformat()
            run.steps_json, run.progress = json.dumps(steps), _progress(steps)
            db.commit()

        try:
            result = run_analysis(upload.path, on_step)
        except AnalysisError as e:
            close_running("failed")
            _fail(db, run, steps, e.to_dict())
            return
        except Exception:
            log.exception("analysis crashed")
            close_running("failed")
            _fail(db, run, steps, {"code": "INTERNAL_ERROR", "message": "Something went wrong while analysing the file.",
                                   "hints": ["Try again. If it keeps happening, contact the Athar team."]})
            return

        close_running()
        table = result.pop("customers_table")
        db.bulk_insert_mappings(CustomerSegment, [
            {"run_id": run.id, "customer_id": str(r.CustomerID), "recency": int(r.Recency), "frequency": int(r.Frequency),
             "monetary": float(r.Monetary), "segment": r.Segment} for r in table.itertuples(index=False)])
        run.result_json = json.dumps(result)
        run.steps_json, run.progress, run.status = json.dumps(steps), 100, "completed"
        run.finished_at = datetime.now(timezone.utc)
        recs_text = recommendations.generate(db, run, result["segments"])
        _notify_workspace(db, run, "recommendations_ready", "Recommendations are ready to review", recs_text, "/recommendations")
        _notify_workspace(db, run, "analysis_ready", "Your customer analysis is ready",
                          f"Explore the behavior of {result['summary']['customers']:,} customers in the current dataset.",
                          "/customer-analysis")
        db.commit()
    finally:
        db.close()


def _fail(db, run: AnalysisRun, steps: list[dict], error: dict) -> None:
    run.status, run.error_json = "failed", json.dumps(error)
    run.steps_json, run.finished_at = json.dumps(steps), datetime.now(timezone.utc)
    db.commit()


def _notify_workspace(db, run: AnalysisRun, kind: str, title: str, body: str, link: str) -> None:
    for uid in db.scalars(select(User.id).where(User.workspace == run.workspace)):
        notify(db, uid, kind, title, body, link)


def fail_stale_runs(db) -> None:
    """After a server restart no thread is running any more: don't leave runs 'running' forever."""
    for run in db.scalars(select(AnalysisRun).where(AnalysisRun.status == "running")):
        run.status, run.finished_at = "failed", datetime.now(timezone.utc)
        run.error_json = json.dumps({"code": "SERVER_RESTARTED", "message": "The server restarted during the analysis.",
                                     "hints": ["Run the analysis again."]})
    db.commit()
