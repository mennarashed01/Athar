from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session
from .. import schemas
from ..database import get_db
from ..deps import block_demo_writes, get_current_user
from ..models import User

router = APIRouter(prefix="/api/users", tags=["Users"])


@router.get("/me", response_model=schemas.UserOut)
def me(user: User = Depends(get_current_user)):
    return user


@router.patch("/me", response_model=schemas.UserOut)
def update_me(body: schemas.ProfileUpdateIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    block_demo_writes(user)
    data = body.model_dump(exclude_unset=True)
    if "email" in data and data["email"] != user.email:
        if db.scalar(select(User).where(User.email == data["email"])):
            raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists.")
    for k, v in data.items():
        if v is not None:
            setattr(user, k, v)
    db.commit()
    db.refresh(user)
    return user
