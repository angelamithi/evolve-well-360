from datetime import date, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session as DB

from .. import media, models as m
from ..db import get_db
from ..deps import CARE_NOTES, STAFF, access, audit, current_user
from ..diabetes import clean_diet
from ..logic import DEFAULT_T, assemble, urgency
from ..security import TZ, enc, now, today

router = APIRouter(prefix="/api", tags=["members"])
PLANS = ("essential", "plus", "premier")
MODS = ("weight", "glucose", "meno", "mind")

# Allowed fields per log type: name -> (kind, min, max)
NUM, STR, BOOL, LIST = "n", "s", "b", "l"
LOG_FIELDS = {
    "w": {"kg": (NUM, 0, 400), "fat": (NUM, 0, 80), "mus": (NUM, 0, 200), "waist": (NUM, 0, 300)},
    "glu": {"c": (STR, 0, 20), "v": (NUM, 0.5, 50)},
    "a1c": {"v": (NUM, 3, 20)},  # HbA1c, %, usually a lab result
    "sym": {"hot": (NUM, 0, 10), "sleep": (NUM, 0, 5), "mood": (NUM, 0, 5)},
    "food": {"m": (STR, 0, 20), "n": (STR, 0, 160), "k": (NUM, 0, 5000), "p": (NUM, 0, 500), "c": (NUM, 0, 1000), "f": (NUM, 0, 500), "ai": (BOOL, 0, 0),
             "photo": (STR, 0, 32), "items": (LIST, 0, 15), "gi": (STR, 0, 1)},
    "work": {"t": (STR, 0, 60), "m": (NUM, 0, 600)},
    "mood": {"v": (NUM, 1, 5), "sl": (NUM, 0, 24)},
    "scr": {"phq": (NUM, 0, 6), "gad": (NUM, 0, 6)},
    "tri": {"lvl": (STR, 0, 40), "s": (STR, 0, 1000)},
}


def clean(type_: str, data: dict) -> dict:
    out = {}
    for k, v in data.items():
        spec = LOG_FIELDS[type_].get(k)
        if not spec:
            continue
        kind, lo, hi = spec
        if kind == NUM:
            if not isinstance(v, (int, float)) or isinstance(v, bool) or not (lo <= v <= hi):
                raise HTTPException(422, f"{k} out of range")
        elif kind == STR:
            if not isinstance(v, str) or len(v) > hi:
                raise HTTPException(422, f"{k} invalid")
        elif kind == BOOL:
            v = bool(v)
        elif kind == LIST:
            if not isinstance(v, list) or len(v) > hi or not all(isinstance(x, str) and len(x) <= 120 for x in v):
                raise HTTPException(422, f"{k} invalid")
        out[k] = v
    if "gi" in out and out["gi"] not in ("L", "M", "H"):
        out.pop("gi")
    if type_ == "glu" and out.get("c") not in GLU_KINDS:
        out["c"] = "Random (RBS)"
    return out


GLU_KINDS = ("Fasting", "After meal", "Random (RBS)", "Bedtime")
READINGS = ("w", "glu", "a1c")  # measurements a clinician may also record for a member
STAFF_READINGS = {"w": ("doctor", "nutritionist", "fitness", "admin"), "glu": ("doctor", "nutritionist", "admin"),
                  "a1c": ("doctor", "nutritionist", "admin")}
ROLE_NAMES = {"doctor": "Doctor", "nutritionist": "Nutritionist", "fitness": "Fitness coach", "admin": "Clinic"}


def day_of(d: date | None, back: int = 2) -> date:
    """Accept the phone's date if close to the server's (time zones, midnight). Readings such as a lab HbA1c
    may be dated up to a year back."""
    t = today()
    if d is None:
        return t
    if not (t - timedelta(days=back) <= d <= t + timedelta(days=1)):
        raise HTTPException(422, "Date out of range")
    return d


def label() -> str:
    return datetime.now(TZ).strftime("%a %d %b, %H:%M")


# ---------- who am I ----------
@router.get("/me")
def me(db: DB = Depends(get_db), user: m.User = Depends(current_user)):
    has_profile = db.get(m.Profile, user.id) is not None
    role = user.role if user.role in STAFF else ("member" if has_profile else "new")
    return {"uid": user.id, "email": user.email, "role": role, "name": user.name}


class NewProfile(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    age: int = Field(ge=16, le=110)
    sex: Literal["F", "M"]
    height: int = Field(ge=100, le=230)
    programme: str = Field(default="", max_length=300)
    mods: list[str] = []
    t: dict = {}
    cyc: dict | None = None
    tasks: list[str] = []
    weight: float | None = Field(default=None, ge=25, le=400)
    d: date | None = None


@router.post("/me/profile")
def create_profile(body: NewProfile, db: DB = Depends(get_db), user: m.User = Depends(current_user)):
    if user.role != "member":
        raise HTTPException(403, "Only members have a programme profile")
    if db.get(m.Profile, user.id):
        raise HTTPException(409, "Profile already exists")
    t = {**DEFAULT_T, **{k: v for k, v in body.t.items() if k in DEFAULT_T and isinstance(v, (int, float))}}
    db.add(m.Profile(user_id=user.id, name=body.name.strip(), age=body.age, sex=body.sex, height=body.height, plan="essential",
                     programme=body.programme, since=today(), mods=[x for x in body.mods if x in MODS] or ["weight"], t=t,
                     tasks=[s[:200] for s in body.tasks][:20], meds=[], cyc=body.cyc))
    user.name = body.name.strip()
    if body.weight:
        db.add(m.Log(user_id=user.id, type="w", d=day_of(body.d), ts=int(now().timestamp() * 1000), data={"kg": body.weight}))
    db.commit()
    return {"ok": True}


@router.delete("/me")
def delete_me(db: DB = Depends(get_db), user: m.User = Depends(current_user)):
    """Deletes the account and the member's own data. Clinical and therapy notes stay as medical records."""
    if user.role != "member":
        raise HTTPException(403, "Staff accounts are removed by the clinic")
    for model, col in ((m.Log, m.Log.user_id), (m.Day, m.Day.user_id), (m.Journal, m.Journal.user_id), (m.Message, m.Message.member_id),
                       (m.ScanUsage, m.ScanUsage.user_id), (m.Session, m.Session.user_id),
                       (m.Photo, m.Photo.user_id), (m.CoachMessage, m.CoachMessage.user_id), (m.CoachUsage, m.CoachUsage.user_id), (m.ResetCode, m.ResetCode.user_id),
                       (m.Profile, m.Profile.user_id)):
        db.execute(delete(model).where(col == user.id))
    db.delete(user)
    db.commit()
    media.delete_all(user.id)
    return {"ok": True}


# ---------- clinician list ----------
@router.get("/members")
def list_members(db: DB = Depends(get_db), user: m.User = Depends(current_user)):
    if user.role not in STAFF:
        raise HTTPException(403, "Staff only")
    out = []
    for prof in db.scalars(select(m.Profile)).all():
        p = assemble(db, prof.user_id, "list")
        out.append({"id": prof.user_id, "name": prof.name, "plan": prof.plan, "programme": prof.programme, "flags": p["flags"]})
    out.sort(key=lambda x: -urgency(x["flags"]))
    return out


# ---------- one member ----------
@router.get("/members/{mid}")
def get_member(mid: str, db: DB = Depends(get_db), user: m.User = Depends(current_user)):
    who = access(db, user, mid)
    audit(db, user, mid, "view")
    db.commit()
    return assemble(db, mid, "member" if who == "self" else who)


class Patch(BaseModel):
    plan: Literal["essential", "plus", "premier"] | None = None
    t: dict | None = None
    mods: list[str] | None = None
    tasks: list[str] | None = None
    meds: list[dict] | None = None
    programme: str | None = Field(default=None, max_length=300)
    next: str | None = Field(default=None, max_length=200)
    psyNext: str | None = Field(default=None, max_length=200)
    cyc: dict | None = None
    name: str | None = Field(default=None, max_length=120)
    wplan: list[dict] | None = None
    diet: dict | None = None


MEMBER_KEYS = {"next", "psyNext", "cyc", "diet"}


@router.patch("/members/{mid}")
def patch_member(mid: str, body: Patch, db: DB = Depends(get_db), user: m.User = Depends(current_user)):
    who = access(db, user, mid)
    data = body.model_dump(exclude_unset=True)
    if who == "self" and set(data) - MEMBER_KEYS:
        raise HTTPException(403, "Your care team sets your plan, targets and medication")
    prof = db.get(m.Profile, mid)
    if "t" in data:
        data["t"] = {**DEFAULT_T, **(prof.t or {}), **{k: v for k, v in data["t"].items() if k in DEFAULT_T and isinstance(v, (int, float))}}
    if "mods" in data:
        data["mods"] = [x for x in data["mods"] if x in MODS]
    if "tasks" in data:
        data["tasks"] = [s.strip()[:200] for s in data["tasks"] if s.strip()][:20]
    if "wplan" in data:
        data["wplan"] = [{"day": max(0, min(6, int(x.get("day", 0)))), "title": str(x.get("title", ""))[:60], "min": max(0, min(300, int(x.get("min", 0) or 0))),
                          "note": str(x.get("note", ""))[:120]} for x in data["wplan"] if str(x.get("title", "")).strip()][:21]
    if "diet" in data:
        data["diet"] = clean_diet(prof.diet, data["diet"] or {}, member=who == "self")
    if "meds" in data:
        data["meds"] = [{"n": str(x.get("n", ""))[:120], "f": str(x.get("f", ""))[:120]} for x in data["meds"] if x.get("n")][:30]
    if "cyc" in data and data["cyc"] is not None:
        c = data["cyc"]
        data["cyc"] = {"mode": c.get("mode") if c.get("mode") in ("cycle", "preg", "meno") else "cycle",
                       "last": str(date.fromisoformat(str(c.get("last", today().isoformat())))),
                       "len": max(18, min(60, int(c.get("len", 28)))), "per": max(1, min(10, int(c.get("per", 5))))}
    for k, v in data.items():
        setattr(prof, "psy_next" if k == "psyNext" else k, v)
    if "name" in data:
        db.get(m.User, mid).name = data["name"]
    audit(db, user, mid, "update:" + ",".join(sorted(data)))
    db.commit()
    return {"ok": True}


# ---------- member's own tracking ----------
def self_only(db, user, mid):
    if access(db, user, mid) != "self":
        raise HTTPException(403, "Only the member can change their own logs")


def reading_access(db, user, mid, type_: str) -> str:
    """The member changes any of their own logs; a clinician may record body measurements, blood sugar and
    HbA1c for a member (and change or remove only what clinicians recorded)."""
    who = access(db, user, mid)
    if who == "self" or (type_ in STAFF_READINGS and who in STAFF_READINGS[type_]):
        return who
    raise HTTPException(403, "Only the member can change these logs")


class LogIn(BaseModel):
    type: Literal["w", "glu", "a1c", "sym", "food", "work", "mood", "scr", "tri"]
    data: dict
    id: str | None = Field(default=None, max_length=32)
    d: date | None = None


@router.post("/members/{mid}/logs")
def save_log(mid: str, body: LogIn, db: DB = Depends(get_db), user: m.User = Depends(current_user)):
    who = reading_access(db, user, mid, body.type)
    data, ts = clean(body.type, body.data), int(now().timestamp() * 1000)
    if who != "self":
        data["by"] = f"{user.name or ROLE_NAMES[who]} ({ROLE_NAMES[who]})"
        audit(db, user, mid, f"recorded {body.type}")
    d = day_of(body.d, back=365 if body.type in READINGS else 2)
    if d != today():
        ts = int(datetime.combine(d, datetime.min.time(), tzinfo=TZ).timestamp() * 1000) + 12 * 3600_000  # a back-dated reading sits at midday
    if data.get("photo"):
        ph = db.get(m.Photo, data["photo"])
        if not ph or ph.user_id != mid:
            raise HTTPException(422, "Photo not found")
    if body.id:
        row = db.get(m.Log, body.id)
        if not row or row.user_id != mid or (who != "self" and not (row.data or {}).get("by")):
            raise HTTPException(404, "Entry not found")
        row.type, row.data, row.ts, row.d = body.type, data, ts, d
    else:
        row = m.Log(user_id=mid, type=body.type, d=d, ts=ts, data=data)
        db.add(row)
    db.commit()
    return {"id": row.id}


@router.delete("/members/{mid}/logs/{lid}")
def delete_log(mid: str, lid: str, db: DB = Depends(get_db), user: m.User = Depends(current_user)):
    row = db.get(m.Log, lid)
    who = reading_access(db, user, mid, row.type if row else "")
    if not row or row.user_id != mid or (who != "self" and not (row.data or {}).get("by")):
        raise HTTPException(404, "Entry not found")
    if (row.data or {}).get("photo"):
        media.delete(db, mid, row.data["photo"])
    db.delete(row)
    db.commit()
    return {"ok": True}


class JournalIn(BaseModel):
    text: str = Field(default="", max_length=5000)


@router.put("/members/{mid}/journal/{d}")
def put_journal(mid: str, d: date, body: JournalIn, db: DB = Depends(get_db), user: m.User = Depends(current_user)):
    self_only(db, user, mid)
    d = day_of(d)
    row = db.get(m.Journal, (mid, d))
    if not body.text.strip():
        if row:
            db.delete(row)
    elif row:
        row.text_enc = enc(body.text.strip())
    else:
        db.add(m.Journal(user_id=mid, d=d, text_enc=enc(body.text.strip())))
    db.commit()
    return {"ok": True}


class DayIn(BaseModel):
    water: int | None = Field(default=None, ge=0, le=40)
    steps: int | None = Field(default=None, ge=0, le=200000)
    done: list[str] | None = None
    d: date | None = None


@router.patch("/members/{mid}/day")
def patch_day(mid: str, body: DayIn, db: DB = Depends(get_db), user: m.User = Depends(current_user)):
    self_only(db, user, mid)
    d = day_of(body.d)
    row = db.get(m.Day, (mid, d)) or m.Day(user_id=mid, d=d, water=0, steps=0, done=[])
    if body.water is not None:
        row.water = body.water
    if body.steps is not None:
        row.steps = body.steps
    if body.done is not None:
        row.done = [s[:200] for s in body.done][:30]
    db.merge(row)
    db.commit()
    return {"ok": True}


# ---------- messages and notes ----------
class MsgIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


@router.post("/members/{mid}/messages")
def send_message(mid: str, body: MsgIn, db: DB = Depends(get_db), user: m.User = Depends(current_user)):
    who = access(db, user, mid)
    db.add(m.Message(member_id=mid, sender="me" if who == "self" else "dr", author_id=user.id, text_enc=enc(body.text.strip()),
                     ts=int(now().timestamp() * 1000), label=label()))
    audit(db, user, mid, "message")
    db.commit()
    return {"ok": True}


class NoteIn(BaseModel):
    kind: Literal["notes", "therapy"]
    text: str = Field(min_length=1, max_length=10000)


@router.post("/members/{mid}/notes")
def add_note(mid: str, body: NoteIn, db: DB = Depends(get_db), user: m.User = Depends(current_user)):
    who = access(db, user, mid)
    if not ((body.kind == "notes" and who in CARE_NOTES) or (body.kind == "therapy" and who == "psychologist")):
        raise HTTPException(403, "Care notes: doctor, nutritionist or fitness coach. Therapy notes: psychologist")
    db.add(m.Note(member_id=mid, kind=body.kind, author_id=user.id, d=today(), ts=int(now().timestamp() * 1000), text_enc=enc(body.text.strip())))
    audit(db, user, mid, "note:" + body.kind)
    db.commit()
    return {"ok": True}


@router.get("/members/{mid}/coach")
def member_coach(mid: str, db: DB = Depends(get_db), user: m.User = Depends(current_user)):
    """The member's chats with Nuru, for the nutritionist who oversees the AI coach."""
    who = access(db, user, mid)
    if who not in ("nutritionist", "admin"):
        raise HTTPException(403, "Nutritionists only")
    audit(db, user, mid, "view:coach")
    db.commit()
    from ..security import dec
    rows = db.scalars(select(m.CoachMessage).where(m.CoachMessage.user_id == mid).order_by(m.CoachMessage.ts)).all()
    return [{"role": r.role, "text": dec(r.text_enc), "ts": r.ts} for r in rows[-200:]]


class StepDay(BaseModel):
    d: date
    steps: int = Field(ge=0, le=150000)
    active: int = Field(default=0, ge=0, le=1440)


class StepsIn(BaseModel):
    src: Literal["apple", "android"]
    days: list[StepDay] = Field(max_length=31)


@router.post("/members/{mid}/steps-sync")
def steps_sync(mid: str, body: StepsIn, db: DB = Depends(get_db), user: m.User = Depends(current_user)):
    """Daily step totals and active minutes read from Apple Health or Health Connect on the phone (last 30 days)."""
    self_only(db, user, mid)
    t = today()
    n = 0
    for x in body.days:
        if not (t - timedelta(days=30) <= x.d <= t + timedelta(days=1)):
            continue
        row = db.get(m.Day, (mid, x.d)) or m.Day(user_id=mid, d=x.d, water=0, steps=0, done=[])
        row.steps, row.active, row.src = x.steps, x.active, body.src
        db.merge(row)
        n += 1
    db.commit()
    return {"ok": True, "days": n}
