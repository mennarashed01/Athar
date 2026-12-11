from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import block_demo_writes, get_current_user
from ..models import User
from ..security import create_token
from .. import config

router = APIRouter(prefix="/api/security", tags=["Security"])


def describe_device(user_agent: str) -> str:
    ua = user_agent or ""
    browser = next((n for k, n in (("Edg/", "Edge"), ("OPR/", "Opera"), ("Firefox/", "Firefox"), ("Chrome/", "Chrome"), ("Safari/", "Safari")) if k in ua), "Browser")
    system = next((n for k, n in (("Windows", "Windows"), ("Android", "Android"), ("iPhone", "iOS"), ("iPad", "iOS"), ("Mac OS", "macOS"), ("Linux", "Linux")) if k in ua), "unknown system")
    return f"{browser} on {system}"


@router.get("")
def security_overview(request: Request, user: User = Depends(get_current_user)):
    """Settings > Security. Sessions are not tracked individually: we only know the one you are using right now."""
    return {
        "password": {"title": "Change password", "description": "Use a strong, unique password for your account.", "min_length": config.STRONG_MIN_PASSWORD},
        "two_factor": {"enabled": False, "available": False,
                       "message": "Not available yet; two-factor authentication has not been enabled."},
        "sessions": {"current": {"device": describe_device(request.headers.get("user-agent", "")), "current": True},
                     "note": "Only your current session is listed. Use 'Sign out other devices' to end all others."},
        "tip": "Never share your password or verification codes with anyone.",
    }


@router.post("/sign-out-others")
def sign_out_others(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Ends every other login. The response contains a NEW token - the frontend must replace the old one with it."""
    block_demo_writes(user)
    user.token_version += 1
    db.commit()
    return {"message": "Other sessions were signed out. Your dataset has not changed.", "token_type": "bearer",
            "access_token": create_token(user.id, "access", config.ACCESS_TOKEN_MINUTES, user.token_version)}
