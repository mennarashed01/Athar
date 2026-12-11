import json
import os
import uuid
from fastapi import APIRouter, Depends, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session
from .. import config
from ..database import get_db
from ..deps import block_demo_writes, get_current_user
from ..ml import validation
from ..models import AnalysisRun, Upload, User
from ..services.results import latest_result
from ..timeutil import iso

router = APIRouter(prefix="/api/data", tags=["Data"])


@router.get("/template")
def template():
    """'Preview CSV template' in the UI."""
    return {
        "required_columns": validation.REQUIRED,
        "optional_columns": validation.OPTIONAL,
        "example_row": {"InvoiceNo": "536365", "InvoiceDate": "2010-12-01 08:26", "Quantity": 6, "UnitPrice": 2.55,
                        "CustomerID": "17850", "StockCode": "85123A", "Description": "WHITE HANGING HEART T-LIGHT HOLDER",
                        "Country": "United Kingdom"},
        "rules": f"UTF-8 CSV, one row per invoice line, up to {config.MAX_UPLOAD_MB} MB.",
    }


@router.post("/validate")
def upload_and_validate(file: UploadFile, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Step 1+2 of Data upload: store the file, check it, and tell the UI if it can be analysed."""
    block_demo_writes(user)
    name = file.filename or "upload.csv"
    if not name.lower().endswith(".csv"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "CSV only. Please choose a .csv file.")

    upload_id = str(uuid.uuid4())
    os.makedirs(config.UPLOAD_DIR, exist_ok=True)
    path = os.path.join(config.UPLOAD_DIR, f"{upload_id}.csv")      # never use the client's file name on disk
    size, limit = 0, config.MAX_UPLOAD_MB * 1024 * 1024
    with open(path, "wb") as out:
        while chunk := file.file.read(1024 * 1024):
            size += len(chunk)
            if size > limit:
                out.close()
                os.remove(path)
                raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, f"File is larger than {config.MAX_UPLOAD_MB} MB.")
            out.write(chunk)

    df, issues = validation.read_csv(path)
    rows = 0
    if df is not None:
        rows = len(df)
        issues = validation.validate(validation.normalize_columns(df))
    blocked = bool(issues)
    if blocked:
        os.remove(path)

    db.add(Upload(id=upload_id, workspace=user.workspace, user_id=user.id, file_name=name, file_size=size, rows=rows,
                  path=None if blocked else path, status="blocked" if blocked else "validated", issues_json=json.dumps(issues)))
    db.commit()
    return {
        "upload_id": upload_id, "file_name": name, "file_size": size, "file_size_mb": round(size / 1024 / 1024, 1),
        "rows": rows, "passed": not blocked, "blocking_issues": len(issues), "issues": issues,
        "required_columns": validation.REQUIRED, "optional_columns": validation.OPTIONAL,
    }


@router.get("/current")
def current_dataset(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """'Current dataset' card (Settings > Data settings) and the data behind every dashboard page. null = empty state."""
    run = db.scalar(select(AnalysisRun).where(AnalysisRun.workspace == user.workspace, AnalysisRun.status == "completed")
                    .order_by(AnalysisRun.id.desc()))
    if not run:
        return {"has_dataset": False}
    result = json.loads(run.result_json)
    s = result["summary"]
    return {"has_dataset": True, "run_id": run.id, "file_name": run.file_name, "rows": s["rows_read"], "rows_kept": s["rows_kept"],
            "customers": s["customers"], "last_analysed": iso(run.finished_at),
            "rfm_reference_date": s["reference_date"],
            "reporting_period": {"start": result["overview"]["period_start"], "end": result["overview"]["period_end"]},
            "comparison_period": {"start": result["overview"]["prior_start"], "end": result["overview"]["prior_end"]}}


FIELD_NOTES = {
    "InvoiceNo": ("One number per order. Numbers starting with C are cancellations and are removed.", "536365"),
    "InvoiceDate": ("Date and time of the sale.", "2010-12-01 08:26"),
    "Quantity": ("Units sold on this line. Zero or negative values are removed.", "6"),
    "UnitPrice": ("Price per unit, as a plain number without a currency symbol.", "2.55"),
    "CustomerID": ("Identifies the customer. Rows without it are removed.", "17850"),
    "StockCode": ("Product code (optional, not used for segmentation).", "85123A"),
    "Description": ("Product name (optional, not used for segmentation).", "WHITE HANGING HEART T-LIGHT HOLDER"),
    "Country": ("Customer country (optional, not used for segmentation).", "Egypt"),
}


@router.get("/details")
def dataset_details(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Data settings > Dataset details: data fields, cleaning notes and what happened to the rows."""
    fields = [{"name": n, "required": n in validation.REQUIRED, "description": FIELD_NOTES[n][0], "example": FIELD_NOTES[n][1]}
              for n in validation.REQUIRED + validation.OPTIONAL]
    got = latest_result(db, user.workspace)
    notes = ["Cancelled invoices (InvoiceNo starting with C) are removed.",
             "Rows without a CustomerID are removed.",
             "Rows with a zero or negative Quantity or UnitPrice are removed.",
             "Exact duplicate rows are removed.",
             "Revenue is Quantity × UnitPrice.",
             "Customers are scored on Recency, Frequency (distinct invoices) and Monetary (total revenue), then grouped into 4 segments with K-Means."]
    out = {"has_dataset": got is not None, "fields": fields, "cleaning_notes": notes}
    if got:
        run, r = got
        s, ov = r["summary"], r["overview"]
        out.update({"file_name": run.file_name,
                    "counts": {"rows_read": s["rows_read"], "rows_kept": s["rows_kept"], "rows_removed": s["rows_read"] - s["rows_kept"],
                               "customers": s["customers"]},
                    "cleaning_notes": notes + [f"The analysis covers {ov['period_start']} to {ov['period_end']}; "
                                               f"recency is measured as of {s['reference_date']}."]})
    return out
