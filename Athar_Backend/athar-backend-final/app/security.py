from datetime import datetime, timedelta, timezone
import bcrypt
import jwt
from . import config


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode()[:72], bcrypt.gensalt()).decode()


def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode()[:72], hashed.encode())
    except ValueError:
        return False


def create_token(subject: int, purpose: str, minutes: int, tv: int = 0) -> str:
    now = datetime.now(timezone.utc)
    payload = {"sub": str(subject), "purpose": purpose, "tv": tv, "iat": now, "exp": now + timedelta(minutes=minutes)}
    return jwt.encode(payload, config.SECRET_KEY, algorithm=config.ALGORITHM)


def decode_claims(token: str, purpose: str) -> dict | None:
    try:
        data = jwt.decode(token, config.SECRET_KEY, algorithms=[config.ALGORITHM])
    except jwt.PyJWTError:
        return None
    return data if data.get("purpose") == purpose else None


def decode_token(token: str, purpose: str) -> int | None:
    """Returns the user id, or None if the token is invalid/expired/wrong purpose."""
    data = decode_claims(token, purpose)
    try:
        return int(data["sub"]) if data else None
    except (KeyError, ValueError):
        return None
