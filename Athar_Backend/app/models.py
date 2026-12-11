import enum
from datetime import datetime, timezone
from sqlalchemy import String, DateTime, Text, Integer, Float, Boolean, Index
from sqlalchemy.orm import Mapped, mapped_column
from .database import Base


class Role(str, enum.Enum):
    data_analyst = "data_analyst"
    business_owner = "business_owner"
    marketing = "marketing"


ROLE_LABELS = {"data_analyst": "Data analyst", "business_owner": "Business owner", "marketing": "Marketing"}


def utcnow():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    full_name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(30), default=Role.business_owner.value)
    workspace: Mapped[str] = mapped_column(String(120), default="My workspace")
    about: Mapped[str] = mapped_column(Text, default="")
    job_title: Mapped[str | None] = mapped_column(String(120), nullable=True)               # "UI/UX Designer" on the profile page
    preferences_json: Mapped[str] = mapped_column(Text, default="{}", server_default="{}")   # appearance + notification settings
    token_version: Mapped[int] = mapped_column(Integer, default=0, server_default="0")       # bump = every older login token stops working
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


# ---- Data & analysis (everyone in the same workspace shares one dataset: "one source of truth") ----

class Upload(Base):
    __tablename__ = "uploads"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)       # uuid
    workspace: Mapped[str] = mapped_column(String(120), index=True)
    user_id: Mapped[int] = mapped_column(Integer)
    file_name: Mapped[str] = mapped_column(String(255))
    file_size: Mapped[int] = mapped_column(Integer)
    rows: Mapped[int] = mapped_column(Integer, default=0)
    path: Mapped[str | None] = mapped_column(String(500), nullable=True)    # None when the file was blocked
    status: Mapped[str] = mapped_column(String(20))                         # validated | blocked
    issues_json: Mapped[str] = mapped_column(Text, default="[]")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class AnalysisRun(Base):
    __tablename__ = "analysis_runs"

    id: Mapped[int] = mapped_column(primary_key=True)
    workspace: Mapped[str] = mapped_column(String(120), index=True)
    upload_id: Mapped[str] = mapped_column(String(36))
    user_id: Mapped[int] = mapped_column(Integer)
    file_name: Mapped[str] = mapped_column(String(255))
    status: Mapped[str] = mapped_column(String(20), default="running")      # running | completed | failed
    progress: Mapped[int] = mapped_column(Integer, default=0)
    steps_json: Mapped[str] = mapped_column(Text, default="[]")
    error_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    result_json: Mapped[str | None] = mapped_column(Text, nullable=True)    # summary, segments, overview, ... (Phase 4/5 read it)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class CustomerSegment(Base):
    """One row per customer per run: its RFM values and the segment the model gave it."""
    __tablename__ = "customer_segments"
    __table_args__ = (Index("ix_cs_run_segment", "run_id", "segment"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    run_id: Mapped[int] = mapped_column(Integer, index=True)
    customer_id: Mapped[str] = mapped_column(String(64))
    recency: Mapped[int] = mapped_column(Integer)
    frequency: Mapped[int] = mapped_column(Integer)
    monetary: Mapped[float] = mapped_column(Float)
    segment: Mapped[str] = mapped_column(String(20))


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(Integer, index=True)
    kind: Mapped[str] = mapped_column(String(40))
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(Text)
    link: Mapped[str] = mapped_column(String(120), default="")               # frontend route to open, e.g. /customer-analysis
    is_read: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Recommendation(Base):
    """One suggested action per segment, created when an analysis finishes. The whole workspace shares the queue."""
    __tablename__ = "recommendations"

    id: Mapped[int] = mapped_column(primary_key=True)
    workspace: Mapped[str] = mapped_column(String(120), index=True)
    run_id: Mapped[int] = mapped_column(Integer, index=True)
    upload_id: Mapped[str] = mapped_column(String(36))
    segment: Mapped[str] = mapped_column(String(20))
    customers: Mapped[int] = mapped_column(Integer)                       # snapshot at generation time
    status: Mapped[str] = mapped_column(String(12), default="new")        # new | accepted | dismissed
    plan_reviewed: Mapped[bool] = mapped_column(Boolean, default=False)
    decided_by: Mapped[int | None] = mapped_column(Integer, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Feedback(Base):
    """'Contact support' / 'Send feedback' messages."""
    __tablename__ = "feedback"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(Integer, index=True)
    workspace: Mapped[str] = mapped_column(String(120))
    kind: Mapped[str] = mapped_column(String(20))                # support | feedback
    message: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
