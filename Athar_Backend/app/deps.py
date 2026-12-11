from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from .database import get_db
from .models import User
from .security import decode_claims

bearer = HTTPBearer(auto_error=False)


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> User:
    unauthorized = HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated", headers={"WWW-Authenticate": "Bearer"})
    if creds is None:
        raise unauthorized
    claims = decode_claims(creds.credentials, "access")
    if claims is None:
        raise unauthorized
    user = db.get(User, int(claims["sub"]))
    if user is None or claims.get("tv", 0) != user.token_version:     # "Sign out other devices" bumps token_version
        raise unauthorized
    return user


def block_demo_writes(user: User) -> None:
    """The sample workspace is shared by every visitor, so it is read-only."""
    from . import config
    if user.workspace == config.DEMO_WORKSPACE:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "The sample workspace is read-only. Create an account to use your own data.")
