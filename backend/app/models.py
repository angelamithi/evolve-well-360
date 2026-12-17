"""Database tables. Health free-text (journal, messages, notes) is stored encrypted."""
import uuid
from datetime import date, datetime

from sqlalchemy import JSON, BigInteger, Boolean, Date, DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base


def new_id() -> str:
    return uuid.uuid4().hex


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(20), default="member")  # member | doctor | psychologist | nutritionist | fitness | admin
    name: Mapped[str] = mapped_column(String(120), default="")
    consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class Profile(Base):
    __tablename__ = "profiles"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    age: Mapped[int] = mapped_column(Integer)
    sex: Mapped[str] = mapped_column(String(1))
    height: Mapped[int] = mapped_column(Integer)
    plan: Mapped[str] = mapped_column(String(20), default="essential")
    programme: Mapped[str] = mapped_column(String(300), default="")
    since: Mapped[date] = mapped_column(Date)
    mods: Mapped[list] = mapped_column(JSON, default=list)
    t: Mapped[dict] = mapped_column(JSON, default=dict)
    tasks: Mapped[list] = mapped_column(JSON, default=list)
    meds: Mapped[list] = mapped_column(JSON, default=list)
    cyc: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    wplan: Mapped[list] = mapped_column(JSON, default=list)
    diet: Mapped[dict] = mapped_column(JSON, default=dict)  # diabetes profile, carb budgets, Nuru language and food preferences (see diabetes.py)  # weekly workout plan from the fitness coach: [{day 0-6, title, min, note}]
    next: Mapped[str] = mapped_column(String(200), default="Not booked")
    psy_next: Mapped[str] = mapped_column(String(200), default="Not booked")


class Session(Base):
    __tablename__ = "sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class ResetCode(Base):
    __tablename__ = "reset_codes"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    code_hash: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used: Mapped[bool] = mapped_column(Boolean, default=False)


class Log(Base):
    """One tracking entry: type w|glu|sym|food|work|mood|scr|tri, values in data."""
    __tablename__ = "logs"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    type: Mapped[str] = mapped_column(String(8))
    d: Mapped[date] = mapped_column(Date)
    ts: Mapped[int] = mapped_column(BigInteger)
    data: Mapped[dict] = mapped_column(JSON, default=dict)
    __table_args__ = (Index("ix_logs_user_type", "user_id", "type"), Index("ix_logs_user_d", "user_id", "d"))


class Day(Base):
    __tablename__ = "days"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    d: Mapped[date] = mapped_column(Date, primary_key=True)
    water: Mapped[int] = mapped_column(Integer, default=0)
    steps: Mapped[int] = mapped_column(Integer, default=0)
    active: Mapped[int] = mapped_column(Integer, default=0)       # active minutes from the phone's health app
    src: Mapped[str] = mapped_column(String(10), default="manual")  # manual | apple | android
    done: Mapped[list] = mapped_column(JSON, default=list)


class Journal(Base):
    __tablename__ = "journal"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    d: Mapped[date] = mapped_column(Date, primary_key=True)
    text_enc: Mapped[str] = mapped_column(Text)


class Message(Base):
    __tablename__ = "messages"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    member_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    sender: Mapped[str] = mapped_column(String(2))  # me = member, dr = care team
    author_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    text_enc: Mapped[str] = mapped_column(Text)
    ts: Mapped[int] = mapped_column(BigInteger)
    label: Mapped[str] = mapped_column(String(40))


class Note(Base):
    """Clinical (kind=notes, doctors) or therapy (kind=therapy, psychologists) notes.
    Not deleted with the member's account: kept as medical records."""
    __tablename__ = "notes"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    member_id: Mapped[str] = mapped_column(String(32), index=True)
    kind: Mapped[str] = mapped_column(String(10))
    author_id: Mapped[str] = mapped_column(String(32))
    d: Mapped[date] = mapped_column(Date)
    ts: Mapped[int] = mapped_column(BigInteger)
    text_enc: Mapped[str] = mapped_column(Text)


class Audit(Base):
    """Who opened or changed which member record, for data protection accountability."""
    __tablename__ = "audit"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    actor_id: Mapped[str] = mapped_column(String(32), index=True)
    member_id: Mapped[str] = mapped_column(String(32), index=True)
    action: Mapped[str] = mapped_column(String(40))
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class ScanUsage(Base):
    __tablename__ = "scan_usage"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    d: Mapped[date] = mapped_column(Date, primary_key=True)
    count: Mapped[int] = mapped_column(Integer, default=0)


class Photo(Base):
    """A meal photo from the AI scan. Re-saved without location data; served only through signed links."""
    __tablename__ = "photos"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class CoachMessage(Base):
    """The member's chat with the AI nutrition coach. Visible to the member only."""
    __tablename__ = "coach_messages"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    role: Mapped[str] = mapped_column(String(5))  # user | model
    text_enc: Mapped[str] = mapped_column(Text)
    ts: Mapped[int] = mapped_column(BigInteger)


class CoachUsage(Base):
    __tablename__ = "coach_usage"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    d: Mapped[date] = mapped_column(Date, primary_key=True)
    count: Mapped[int] = mapped_column(Integer, default=0)
