from typing import Literal
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import get_current_user
from ..models import Feedback, User
from ..services.insights import SEGMENT_INFO

router = APIRouter(prefix="/api/help", tags=["Help & Support"])


class FeedbackIn(BaseModel):
    kind: Literal["support", "feedback"]
    message: str = Field(min_length=5, max_length=2000)


@router.get("")
def help_content():
    """Settings > Help & Support: the four cards, the FAQ, the 'Using Athar' guide and the RFM explainer."""
    return {
        "subtitle": "Find an answer or get in touch with the Athar team.",
        "cards": [
            {"key": "help_center", "title": "Help center", "description": "Learn how to use your dashboard.", "cta": "Browse guides"},
            {"key": "rfm", "title": "Understand RFM", "description": "Explore the meaning of your metrics.", "cta": "Explore RFM"},
            {"key": "support", "title": "Contact support", "description": "Get help with a workspace issue.", "cta": "Contact team"},
            {"key": "feedback", "title": "Send feedback", "description": "Share an idea to improve Athar.", "cta": "Share feedback"},
        ],
        "guide": {"title": "Using Athar", "items": [
            "Business overview: review revenue and customer patterns.",
            "Customer analysis: compare recency, frequency and spend.",
            "Segment profiles: compare Champions, Loyal, At Risk and Lost.",
            "Recommendations: review suggested actions and how to measure them."]},
        "rfm": {"title": "Understand RFM", "items": [
            {"name": "Recency", "meaning": "Days since the customer's last order. Lower is better."},
            {"name": "Frequency", "meaning": "Number of orders in the period. Higher is better."},
            {"name": "Monetary", "meaning": "Total spend in the period. Higher is better."}]},
        "faq": [
            {"question": "What does each customer segment mean?", "answer": " ".join(v["description"] for v in SEGMENT_INFO.values())},
            {"question": "Can I upload my own dataset?",
             "answer": "Yes. Data upload accepts a CSV with one row per invoice line (InvoiceNo, InvoiceDate, Quantity, UnitPrice, CustomerID), "
                       "up to 50 MB. Open Settings > Data Settings to review your current dataset."},
        ],
        "privacy_note": "Do not include passwords or customer records.",
    }


@router.post("/feedback", status_code=201)
def send_feedback(body: FeedbackIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """'Contact support' and 'Send feedback' - stored in the database so the team can read them."""
    db.add(Feedback(user_id=user.id, workspace=user.workspace, kind=body.kind, message=body.message.strip()))
    db.commit()
    return {"title": "Thanks for reaching out" if body.kind == "support" else "Thanks for your feedback",
            "message": "Your message was sent to the Athar team."}
