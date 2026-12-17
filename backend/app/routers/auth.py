import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session as DB

from .. import mailer, models as m
from ..config import settings
from ..db import get_db
from ..deps import current_user
from ..security import (hash_password, login_limiter, new_token, now, reset_limiter, session_expiry, sha256,
                        verify_password)

router = APIRouter(prefix="/api/auth", tags=["auth"])


class SignUp(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)
    consent: bool


class Login(BaseModel):
    email: EmailStr
    password: str = Field(max_length=200)


class Forgot(BaseModel):
    email: EmailStr


class Reset(BaseModel):
    email: EmailStr
    code: str = Field(min_length=6, max_length=12)
    password: str = Field(min_length=8, max_length=200)


def _session(db: DB, u: m.User) -> dict:
    tok, h = new_token()
    db.add(m.Session(token_hash=h, user_id=u.id, created_at=now(), expires_at=session_expiry()))
    db.commit()
    return {"token": tok, "user": {"uid": u.id, "email": u.email, "role": u.role}}


@router.post("/signup")
def signup(body: SignUp, db: DB = Depends(get_db)):
    if not body.consent:
        raise HTTPException(400, "Consent is required to create an account")
    email = body.email.lower()
    if db.scalar(select(m.User).where(m.User.email == email)):
        raise HTTPException(409, "An account with this email already exists")
    u = m.User(email=email, password_hash=hash_password(body.password), role="member", consent_at=now(), created_at=now())
    db.add(u)
    db.flush()
    return _session(db, u)


@router.post("/login")
def login(body: Login, request: Request, db: DB = Depends(get_db)):
    email = body.email.lower()
    ip = request.client.host if request.client else "?"
    if not login_limiter.hit(email) or not login_limiter.hit("ip:" + ip):
        raise HTTPException(429, "Too many attempts. Wait 15 minutes and try again.")
    u = db.scalar(select(m.User).where(m.User.email == email))
    if not u or not u.active or not verify_password(u.password_hash, body.password):
        raise HTTPException(401, "Wrong email or password")
    return _session(db, u)


@router.post("/logout")
def logout(request: Request, db: DB = Depends(get_db), user: m.User = Depends(current_user)):
    tok = request.headers.get("authorization", "")[7:].strip()
    db.execute(delete(m.Session).where(m.Session.token_hash == sha256(tok)))
    db.commit()
    return {"ok": True}


@router.post("/forgot")
def forgot(body: Forgot, db: DB = Depends(get_db)):
    """Always answers the same way, so it cannot be used to find out who has an account."""
    email = body.email.lower()
    if reset_limiter.hit(email):
        u = db.scalar(select(m.User).where(m.User.email == email))
        if u and u.active:
            code = f"{secrets.randbelow(10**8):08d}"
            db.add(m.ResetCode(user_id=u.id, code_hash=sha256(code), expires_at=now() + timedelta(minutes=30)))
            db.commit()
            mailer.send(u.email, f"{settings.clinic_name}: your password reset code",
                        f"Your Evolve Well password reset code is {code}.\n\nIt expires in 30 minutes. "
                        f"If you did not ask for this, you can ignore this email.")
    return {"ok": True}


@router.post("/reset")
def reset(body: Reset, db: DB = Depends(get_db)):
    email = body.email.lower()
    if not reset_limiter.hit("reset:" + email):
        raise HTTPException(429, "Too many attempts. Try again later.")
    u = db.scalar(select(m.User).where(m.User.email == email))
    rc = u and db.scalar(select(m.ResetCode).where(m.ResetCode.user_id == u.id, m.ResetCode.code_hash == sha256(body.code.strip()),
                                                    m.ResetCode.used.is_(False)))
    if not rc or rc.expires_at.replace(tzinfo=rc.expires_at.tzinfo or now().tzinfo) < now():
        raise HTTPException(400, "That code is wrong or has expired")
    rc.used = True
    u.password_hash = hash_password(body.password)
    db.execute(delete(m.Session).where(m.Session.user_id == u.id))  # sign out everywhere
    db.flush()
    return _session(db, u)
