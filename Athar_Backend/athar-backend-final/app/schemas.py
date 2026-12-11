from datetime import datetime
from pydantic import BaseModel, EmailStr, Field, ConfigDict, field_validator
from .models import Role
from . import config


class SignupIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=config.SIGNUP_MIN_PASSWORD, max_length=128)
    role: Role = Role.business_owner

    @field_validator("full_name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        return v.strip()

    @field_validator("email")
    @classmethod
    def lower_email(cls, v: str) -> str:
        return v.lower()


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    role: Role | None = None          # "Sign in as" in the UI; optional
    remember_me: bool = False

    @field_validator("email")
    @classmethod
    def lower_email(cls, v: str) -> str:
        return v.lower()


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    full_name: str
    email: EmailStr
    role: Role
    workspace: str
    about: str
    job_title: str | None = None
    created_at: datetime


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class ForgotPasswordIn(BaseModel):
    email: EmailStr


class ForgotPasswordOut(BaseModel):
    message: str
    dev_reset_token: str | None = None   # only when DEBUG=true (no real email in this project)


class ResetPasswordIn(BaseModel):
    token: str
    new_password: str = Field(min_length=config.STRONG_MIN_PASSWORD, max_length=128)
    confirm_password: str

    @field_validator("confirm_password")
    @classmethod
    def match(cls, v, info):
        if v != info.data.get("new_password"):
            raise ValueError("Passwords do not match")
        return v


class ChangePasswordIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=config.STRONG_MIN_PASSWORD, max_length=128)
    confirm_password: str

    @field_validator("confirm_password")
    @classmethod
    def match(cls, v, info):
        if v != info.data.get("new_password"):
            raise ValueError("Passwords do not match")
        return v


class ProfileUpdateIn(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    email: EmailStr | None = None
    about: str | None = Field(default=None, max_length=500)
    job_title: str | None = Field(default=None, min_length=1, max_length=120)
    # workspace is read-only: "Role and workspace depend on account permissions"

    @field_validator("email")
    @classmethod
    def lower_email(cls, v):
        return v.lower() if v else v


class MessageOut(BaseModel):
    message: str
