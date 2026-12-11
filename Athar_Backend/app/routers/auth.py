from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session
from .. import config, schemas
from ..database import get_db
from ..deps import get_current_user
from ..models import ROLE_LABELS, User
from ..services.notifications import notify
from ..security import create_token, decode_token, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["Auth"])

BAD_LOGIN = "We could not log you in. Check your email and password, then try again."  # same text as the UI error


def _token_response(user: User, remember: bool = False) -> schemas.TokenOut:
    minutes = config.ACCESS_TOKEN_MINUTES * (7 if remember else 1)
    return schemas.TokenOut(access_token=create_token(user.id, "access", minutes, user.token_version), user=user)


@router.post("/signup", response_model=schemas.TokenOut, status_code=201)
def signup(body: schemas.SignupIn, db: Session = Depends(get_db)):
    if db.scalar(select(User).where(User.email == body.email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists.")
    user = User(full_name=body.full_name, email=body.email, password_hash=hash_password(body.password),
                role=body.role.value, workspace="My workspace", job_title=ROLE_LABELS[body.role.value])
    db.add(user)
    db.flush()
    user.workspace = f"Workspace #{user.id}"
    db.commit()
    db.refresh(user)
    notify(db, user.id, "welcome", "Welcome to Athar",
           "Start with your business overview, then explore customer segments and insights.", "/business-overview")
    db.commit()
    return _token_response(user)


@router.post("/login", response_model=schemas.TokenOut)
def login(body: schemas.LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email))
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, BAD_LOGIN)
    if body.role and body.role.value != user.role:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, BAD_LOGIN)
    return _token_response(user, body.remember_me)


@router.post("/forgot-password", response_model=schemas.ForgotPasswordOut)
def forgot_password(body: schemas.ForgotPasswordIn, db: Session = Depends(get_db)):
    # Same answer whether the account exists or not (no account enumeration).
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    token = create_token(user.id, "reset", config.RESET_TOKEN_MINUTES) if user and user.email != config.DEMO_EMAIL else None
    return schemas.ForgotPasswordOut(
        message=f"If an account exists for {body.email}, a reset link would arrive.",
        dev_reset_token=token if config.DEBUG else None,
    )


@router.post("/reset-password", response_model=schemas.MessageOut)
def reset_password(body: schemas.ResetPasswordIn, db: Session = Depends(get_db)):
    user_id = decode_token(body.token, "reset")
    user = db.get(User, user_id) if user_id else None
    if not user:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This reset link is invalid or has expired.")
    user.password_hash = hash_password(body.new_password)
    user.token_version += 1          # a reset signs out every old session
    db.commit()
    return schemas.MessageOut(message="Password updated. You can log in now.")


@router.post("/change-password", response_model=schemas.MessageOut)
def change_password(body: schemas.ChangePasswordIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Current password is incorrect.")
    user.password_hash = hash_password(body.new_password)
    db.commit()
    return schemas.MessageOut(message="Password updated.")
