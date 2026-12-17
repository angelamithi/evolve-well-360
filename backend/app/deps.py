from fastapi import Depends, Header, HTTPException
from sqlalchemy.orm import Session as DB

from . import models as m
from .db import get_db
from .security import now, sha256

STAFF = ("doctor", "psychologist", "nutritionist", "fitness", "admin")
CARE_NOTES = ("doctor", "nutritionist", "fitness", "admin")   # who reads and writes shared care notes


def current_user(authorization: str = Header(default=""), db: DB = Depends(get_db)) -> m.User:
    if not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Not signed in")
    s = db.get(m.Session, sha256(authorization[7:].strip()))
    if not s or s.expires_at.replace(tzinfo=s.expires_at.tzinfo or now().tzinfo) < now():
        raise HTTPException(401, "Session expired. Please sign in again.")
    u = db.get(m.User, s.user_id)
    if not u or not u.active:
        raise HTTPException(401, "Account not active")
    return u


def access(db: DB, user: m.User, member_id: str) -> str:
    """Returns 'self' or the staff role allowed to see this member; raises otherwise."""
    if not db.get(m.Profile, member_id):
        raise HTTPException(404, "Member not found")
    if user.id == member_id and user.role == "member":
        return "self"
    if user.role in STAFF:
        return user.role
    raise HTTPException(403, "Not allowed")


def audit(db: DB, user: m.User, member_id: str, action: str):
    if user.role in STAFF:
        db.add(m.Audit(actor_id=user.id, member_id=member_id, action=action, at=now()))
