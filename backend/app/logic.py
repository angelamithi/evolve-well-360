"""Builds the member record the app shows, and the attention flags clinicians see.
Mirrors app/src/model.js so both sides agree."""
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session as DB

from . import models as m
from .diabetes import diet_of
from .security import dec, photo_url, today

DEFAULT_T = {"kcal": 1800, "steps": 8000, "water": 8, "goal": 70, "gluMax": 7.0, "move": 150}
LOG_TYPES = ("w", "glu", "a1c", "sym", "food", "work", "mood", "scr", "tri")


def _iso(d: date) -> str:
    return d.isoformat()


def assemble(db: DB, member_id: str, viewer: str) -> dict:
    """viewer: 'member' (self), 'doctor' or 'psychologist'."""
    prof = db.get(m.Profile, member_id)
    t0 = today()
    since = t0 - timedelta(days=60)
    rows = db.scalars(select(m.Log).where(m.Log.user_id == member_id).where(
        (m.Log.type.in_(("w", "a1c"))) | (m.Log.d >= since)).order_by(m.Log.d, m.Log.ts)).all()
    by = {k: [] for k in LOG_TYPES}
    for r in rows:
        row = {"id": r.id, "type": r.type, "d": _iso(r.d), "ts": r.ts, **(r.data or {})}
        if row.get("photo"):
            row["img"] = photo_url(row["photo"])
        by.setdefault(r.type, []).append(row)

    journal = {}
    if viewer in ("member", "psychologist"):
        for j in db.scalars(select(m.Journal).where(m.Journal.user_id == member_id)).all():
            journal[_iso(j.d)] = dec(j.text_enc)
    for x in by["mood"]:
        x["n"] = journal.get(x["d"], "")

    day = db.get(m.Day, (member_id, t0))
    days = db.scalars(select(m.Day).where(m.Day.user_id == member_id, m.Day.d >= t0 - timedelta(days=29)).order_by(m.Day.d)).all()
    done = list(day.done) if day else []
    msgs = [{"id": x.id, "from": x.sender, "text": dec(x.text_enc), "label": x.label, "ts": x.ts}
            for x in db.scalars(select(m.Message).where(m.Message.member_id == member_id).order_by(m.Message.ts)).all()]

    roles = {"doctor": "Doctor", "psychologist": "Psychologist", "nutritionist": "Nutritionist", "fitness": "Fitness coach", "admin": "Clinic"}

    def notes(kind):
        def by(uid):
            u = db.get(m.User, uid)
            return (u.name or roles.get(u.role, "")) + (f" ({roles.get(u.role, '')})" if u and u.name else "") if u else ""
        return [{"id": n.id, "d": _iso(n.d), "ts": n.ts, "text": dec(n.text_enc), "by": by(n.author_id)}
                for n in db.scalars(select(m.Note).where(m.Note.member_id == member_id, m.Note.kind == kind).order_by(m.Note.d, m.Note.ts)).all()]

    p = {
        "id": member_id, "name": prof.name, "age": prof.age, "sex": prof.sex, "height": prof.height,
        "plan": prof.plan, "programme": prof.programme, "since": _iso(prof.since),
        "mods": prof.mods or ["weight"], "t": {**DEFAULT_T, **(prof.t or {})},
        "tasks": [{"text": t, "done": t in done} for t in (prof.tasks or [])],
        "meds": prof.meds or [], "cyc": prof.cyc, "wplan": prof.wplan or [], "diet": diet_of({"diet": prof.diet}),
        "activity": [{"d": _iso(x.d), "steps": x.steps or 0, "active": x.active or 0, "src": x.src or "manual"} for x in days],
        "stepsSrc": day.src if day else (days[-1].src if days else "manual"), "next": prof.next, "psyNext": prof.psy_next,
        **by, "steps": day.steps if day else 0, "water": day.water if day else 0, "done": done,
        "msgs": msgs,
        "notes": notes("notes") if viewer in ("doctor", "nutritionist", "fitness", "admin") else [],
        "therapy": notes("therapy") if viewer == "psychologist" else [],
    }
    p["flags"] = flags(p)
    return p


def _d(s: str) -> date:
    return date.fromisoformat(s)


def flags(p: dict) -> list[list[str]]:
    T, f = today(), []
    fasting = [x for x in p["glu"] if x.get("c") == "Fasting"][-5:]
    hi = sum(1 for x in fasting if x.get("v", 0) > p["t"]["gluMax"])
    t = p["tri"][-1] if p["tri"] else None
    s = p["scr"][-1] if p["scr"] else None
    lm = p["mood"][-3:]
    if t and (T - _d(t["d"])).days < 3 and t.get("lvl") != "Self-care":
        f.append(["r", "Triage: " + str(t.get("lvl"))])
    if s and (s.get("phq", 0) >= 3 or s.get("gad", 0) >= 3):
        f.append(["r", "Mood screen positive"])
    if len(lm) == 3 and all(x.get("v", 5) <= 2 for x in lm):
        f.append(["w", "Low mood 3 days running"])
    if "glucose" in p["mods"] and hi >= 3:
        f.append(["r", f"Fasting glucose high {hi} of last {len(fasting)}"])
    lasts = [p[k][-1]["d"] for k in ("w", "glu", "sym", "mood", "food") if p[k]]
    gap = (T - _d(max(lasts))).days if lasts else 99
    if gap >= 4:
        f.append(["r", "No logs yet" if gap > 60 else f"No logs for {gap} days"])
    if p["msgs"] and p["msgs"][-1]["from"] == "me":
        f.append(["w", "Unanswered message"])
    if (p.get("next") or "Not booked") == "Not booked" and p["plan"] != "essential":
        f.append(["w", "No follow-up booked"])
    synced = [a for a in p.get("activity", []) if a["src"] != "manual"]
    if len(synced) >= 3:
        last3 = [a["steps"] for a in synced[-3:]]
        if all(s < p["t"]["steps"] * 0.3 for s in last3):
            f.append(["w", "Low activity 3 days"])
    a1c = p.get("a1c") or []
    if a1c and a1c[-1]["v"] >= 8:
        f.append(["r", f"HbA1c {a1c[-1]['v']}%"])
    elif a1c and a1c[-1]["v"] >= 7:
        f.append(["w", f"HbA1c {a1c[-1]['v']}%"])
    rbs = [x for x in p["glu"] if x.get("c") == "Random (RBS)"]
    if rbs and rbs[-1]["v"] >= 11.1 and rbs[-1]["d"] >= (today() - timedelta(days=7)).isoformat():
        f.append(["w", f"Random sugar {rbs[-1]['v']}"])
    w4 = [x for x in p["w"] if x.get("kg")][-4:]
    if len(w4) > 1 and w4[0]["kg"] - w4[-1]["kg"] >= 1:
        f.append(["k", "Losing weight steadily"])
    return f


def urgency(fl: list) -> int:
    return sum(3 if x[0] == "r" else 1 if x[0] == "w" else 0 for x in fl)
