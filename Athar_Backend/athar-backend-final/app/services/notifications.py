from sqlalchemy.orm import Session
from ..models import Notification, User
from .preferences import get_prefs

# which notification setting controls each kind (None = always delivered) + the button text on the Notifications page
KIND_META = {
    "analysis_ready": {"pref": "analysis_results", "cta": "View analysis"},
    "recommendations_ready": {"pref": "personalized_recommendations", "cta": "View recommendations"},
    "welcome": {"pref": None, "cta": "Open overview"},
}


def notify(db: Session, user_id: int, kind: str, title: str, body: str, link: str) -> bool:
    """Adds an in-app notification unless the user switched that kind off in Settings > Notifications."""
    user = db.get(User, user_id)
    pref = KIND_META[kind]["pref"]
    if user is None or (pref and not get_prefs(user)["notifications"][pref]["in_app"]):
        return False
    db.add(Notification(user_id=user_id, kind=kind, title=title, body=body, link=link))
    return True
