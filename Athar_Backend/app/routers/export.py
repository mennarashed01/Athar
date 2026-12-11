import csv
import io
import json
from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session
from .. import config
from ..database import get_db
from ..deps import get_current_user
from ..models import User
from ..services.preferences import get_prefs
from ..services.results import latest_result
from ..timeutil import iso
from datetime import datetime, timezone

router = APIRouter(prefix="/api/export", tags=["Export"])
COLUMNS = ["Segment", "Customers", "Customer share (%)", f"Revenue ({config.CURRENCY})", "Revenue share (%)",
           "Avg recency (days)", "Avg frequency (orders)", f"Avg monetary ({config.CURRENCY})"]


def _rows(db: Session, user: User) -> tuple[list[list], str]:
    got = latest_result(db, user.workspace)
    if not got:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Nothing to export yet. Upload your first sales CSV.")
    _, r = got
    rows = [[s["segment"], s["customers"], s["customer_share"], s["revenue"], s["revenue_share"], s["avg_recency"],
             s["avg_frequency"], s["avg_monetary"]] for s in r["segments"]]
    return rows, r["summary"]["reference_date"]


@router.get("/segments/preview")
def segments_preview(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Settings > Data settings > Export > 'Preview CSV'."""
    rows, _ = _rows(db, user)
    return {"columns": COLUMNS, "rows": rows}


@router.get("/segments.csv")
def segments_csv(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows, ref = _rows(db, user)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(COLUMNS)
    w.writerows(rows)
    return Response(buf.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="athar_segment_summary_{ref}.csv"'})


def _preferences_doc(user: User) -> dict:
    prefs = get_prefs(user)
    return {"exported_at": iso(datetime.now(timezone.utc)), "workspace": user.workspace,
            "appearance": prefs["appearance"], "notifications": prefs["notifications"]}


@router.get("/preferences/preview")
def preferences_preview(user: User = Depends(get_current_user)):
    """'Preview JSON'."""
    return _preferences_doc(user)


@router.get("/preferences.json")
def preferences_json(user: User = Depends(get_current_user)):
    return Response(json.dumps(_preferences_doc(user), indent=2), media_type="application/json",
                    headers={"Content-Disposition": 'attachment; filename="athar_workspace_preferences.json"'})
