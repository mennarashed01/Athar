from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import get_current_user
from ..models import User
from ..services import preferences as P

router = APIRouter(prefix="/api/settings", tags=["Settings"])


def _payload(prefs: dict) -> dict:
    return {"appearance": prefs["appearance"],
            "notifications": [{"key": k, "label": P.NOTIFICATION_LABELS[k][0], "description": P.NOTIFICATION_LABELS[k][1], **v}
                              for k, v in prefs["notifications"].items()],
            "options": P.OPTIONS, "summary": P.display_summary(prefs)}


@router.get("")
def get_settings(user: User = Depends(get_current_user)):
    """Settings > Appearance and Settings > Notifications (profile is /api/users/me)."""
    return _payload(P.get_prefs(user))


@router.patch("")
def update_settings(body: P.SettingsPatch, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """'Save changes'. Send only what changed, e.g. {"appearance": {"theme": "dark"}}."""
    prefs = P.apply_patch(user, body)
    db.commit()
    return _payload(prefs)


@router.post("/reset")
def reset_settings(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Data settings > 'Reset preferences'. Does not touch the dataset."""
    prefs = P.reset_prefs(user)
    db.commit()
    return _payload(prefs)
