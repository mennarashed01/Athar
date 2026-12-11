import os
import secrets
import uuid
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session
from .. import config, schemas
from ..database import get_db
from ..demo import make_sample_df
from ..models import AnalysisRun, Upload, User
from ..security import create_token, hash_password
from ..services.notifications import notify
from ..services.runner import execute_run, initial_steps

router = APIRouter(prefix="/api/demo", tags=["Sample workspace"])
MESSAGE = "This workspace uses fictional Egyptian retail data. No account was created."


@router.post("/start")
def start_sample_workspace(db: Session = Depends(get_db)):
    """'Explore sample workspace' on the landing page. The first call builds the sample analysis (a few seconds)."""
    if not config.DEMO_ENABLED:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "The sample workspace is turned off.")
    user = db.scalar(select(User).where(User.email == config.DEMO_EMAIL))
    if not user:
        user = User(full_name="Sample workspace", email=config.DEMO_EMAIL, password_hash=hash_password(secrets.token_urlsafe(32)),
                    role="business_owner", workspace=config.DEMO_WORKSPACE, job_title="Exploring the sample workspace")
        db.add(user)
        db.commit()
        db.refresh(user)
        notify(db, user.id, "welcome", "Welcome to Athar",
               "Start with your business overview, then explore customer segments and insights.", "/business-overview")
        db.commit()

    seeded = db.scalar(select(AnalysisRun.id).where(AnalysisRun.workspace == config.DEMO_WORKSPACE,
                                                    AnalysisRun.status.in_(["completed", "running"])))
    if not seeded:
        os.makedirs(config.UPLOAD_DIR, exist_ok=True)
        upload_id = str(uuid.uuid4())
        path = os.path.join(config.UPLOAD_DIR, f"{upload_id}.csv")
        df = make_sample_df(config.DEMO_CUSTOMERS)
        df.to_csv(path, index=False)
        db.add(Upload(id=upload_id, workspace=config.DEMO_WORKSPACE, user_id=user.id, file_name="nile_retail_2025.csv",
                      file_size=os.path.getsize(path), rows=len(df), path=path, status="validated"))
        run = AnalysisRun(workspace=config.DEMO_WORKSPACE, upload_id=upload_id, user_id=user.id, file_name="nile_retail_2025.csv",
                          status="running", steps_json=__import__("json").dumps(initial_steps()))
        db.add(run)
        db.commit()
        execute_run(run.id)          # synchronous: the sample workspace is ready when this call returns
        db.refresh(user)

    token = create_token(user.id, "access", config.ACCESS_TOKEN_MINUTES, user.token_version)
    return {"access_token": token, "token_type": "bearer", "user": schemas.UserOut.model_validate(user), "message": MESSAGE}
