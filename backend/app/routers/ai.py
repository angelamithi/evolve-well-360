"""AI features, all through Google Gemini from this server (the key never leaves it):
- meal scan: photo → foods, portions, calories, protein, carbs, fat. The photo is kept with the meal.
- nutrition coach: a chat that knows the member's targets and recent eating.
- nutrition insights: a short weekly review with wins, focus points and food swaps.
Nuru is personal: the member's language and food preferences, their nutritionist's guidance, and for members with diabetes
or prediabetes the care team's carb budgets, Kenyan low-GI foods and their own glucose readings (see ../diabetes.py)."""
import base64
import binascii
import json
import time
import logging
import os
import re
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session as DB

from .. import media, models as m
from ..config import settings
from ..db import get_db
from ..deps import current_user
from ..diabetes import glucose_context, gi_of, is_diabetic, nuru_rules
from ..logic import assemble
from ..security import dec, enc, now, photo_ok, photo_url, today

router = APIRouter(prefix="/api", tags=["ai"])
log = logging.getLogger("evolve")

SCAN_PROMPT = (
    "You are the meal-scan assistant of a Kenyan lifestyle-medicine clinic. Look at the attached photo. List each separate food "
    "or drink you can see, with a realistic portion for what is on the plate, and estimate nutrition for that portion. Know Kenyan "
    "and East African dishes (ugali, sukuma wiki, githeri, chapati, pilau, nyama choma, omena, matoke, mukimo, mandazi, chai, "
    "kachumbari, beans, ndengu, tilapia). Return only JSON in exactly this shape: "
    '{"title":"short name for the whole meal, e.g. Ugali with sukuma wiki and beef stew",'
    '"items":[{"name":"string","portion":"string","kcal":0,"protein":0,"carbs":0,"fat":0}],"confidence":"low|medium|high",'
    '"tip":"one short sentence of practical advice for someone managing weight and blood sugar"}. Numbers are whole numbers, '
    "protein carbs fat in grams. Also give each item a glycaemic index band \"gi\": \"low\", \"medium\" or \"high\" (refined sembe ugali, "
    "white rice, pilau, white bread, mandazi, chips, soda and sugary tea are high; dona or wimbi ugali, chapati, nduma, ngwaci, matoke "
    "and ripe banana are medium; beans, ndengu, githeri, vegetables, eggs, fish and meat are low). If there is no food in the photo, return "
    '{"title":"","items":[],"confidence":"low","tip":"No food found. Try a clearer photo from above."}.'
)

COACH_RULES = (
    "Your name is Nuru. Talk like a warm, experienced Kenyan nutrition coach who knows this member well: use their first name now and then, refer to what they actually ate and to their progress, remember what they told you earlier in this chat, and notice their wins. Write natural, conversational sentences in the language set below. Never open with stock phrases such as 'As an AI' or 'Great question', and do not repeat disclaimers they have already seen. If they ask whether you are a person, say honestly that you are Nuru, Evolve Well's AI nutrition coach, and that their Evolve Well nutritionist reviews their food log and these chats. For a detailed meal plan, or anything beyond everyday food advice, suggest they message their nutritionist. "
    "You are the AI nutrition coach in the Evolve Well app, for members of Evolve Well Healthcare, a lifestyle-medicine clinic in "
    "Kenya. Help with food choices, meal ideas, portions, label reading, eating out, cravings and building habits. Use foods people "
    "in Kenya actually eat and can buy, with local names. Keep answers short and warm: under 120 words unless asked for more, plain "
    "sentences or a few short lines, no tables. Use the member's data below to make advice specific, and stay inside the targets "
    "their care team set; never suggest eating less than their calorie target or skipping meals. You are not their doctor: do not "
    "diagnose, and never start, stop or change medicines or doses; send those questions to their care team in Messages. If they "
    "mention chest pain, trouble breathing, fainting, very high or very low blood sugar with symptoms, or anything urgent, tell "
    "them to use Check my symptoms or call 999 or 112. If they talk about harming themselves, tell them kindly to call Kenya Red "
    "Cross on 1199 or 999 / 112 now and to message their care team. If they show signs of disordered eating (fear of food, "
    "purging, very low intake, guilt about eating), do not give numbers or restriction tips: respond gently and encourage them to "
    "talk to their care team. Do not answer topics unrelated to health and wellbeing."
)

INSIGHTS_PROMPT = (
    "Review this member's last 7 days of eating against their targets and write a short, encouraging review, speaking to them by "
    "first name in the summary as Nuru. Return only JSON: "
    '{"summary":"two sentences","wins":["up to 3 short points"],"focus":["up to 3 short, specific things to work on"],'
    '"swaps":[{"from":"a food they ate","to":"a better Kenyan option","why":"short reason"}]}. Up to 3 swaps, based on foods '
    "they actually logged. Stay inside their care team's targets; no medicine advice; no restriction below their calorie target. "
    "Write every text value in the member's language as set in the rules. If the member is in diabetes mode, judge carbohydrate "
    "quality and the carb budget per meal, connect their after-meal glucose readings to the meals before them, and make every swap a "
    "lower-GI Kenyan food."
)

MAX_BYTES = 4 * 1024 * 1024
BUSY_MSG = "The AI service is very busy right now. Please try again in a minute."
_client = None


def _gemini():
    global _client
    from google import genai
    if _client is None:
        _client = genai.Client(api_key=settings.gemini_api_key)
    return _client


BUSY_CODES = {429, 500, 503, 504}


class AIBusy(Exception):
    """Google's AI is overloaded or rate-limited right now (after retries and the backup model)."""


def _generate(**kw):
    """generate_content with retries when Gemini is overloaded (503) or rate-limited (429), then the backup
    model (GEMINI_FALLBACK_MODEL) if one is set. About 20 seconds at most before giving up."""
    from google.genai import errors
    models = [settings.gemini_model] + ([settings.gemini_fallback_model] if settings.gemini_fallback_model else [])
    last = None
    for mi, model in enumerate(models):
        for attempt, wait in enumerate((0, 2, 5) if mi == 0 else (0, 3)):
            if wait:
                time.sleep(wait)
            try:
                return _gemini().models.generate_content(model=model, **kw)
            except errors.APIError as e:
                if getattr(e, "code", None) not in BUSY_CODES:
                    raise
                last = e
                log.warning("Gemini %s busy (%s), attempt %d", model, e.code, attempt + 1)
    raise AIBusy() from last


def _json(txt: str) -> dict:
    return json.loads(re.sub(r"^```(json)?|```$", "", (txt or "").strip()).strip())


def gemini_scan(image: bytes, mime: str) -> dict:
    from google.genai import types
    res = _generate(
        contents=[types.Part.from_bytes(data=image, mime_type=mime), SCAN_PROMPT],
        config=types.GenerateContentConfig(response_mime_type="application/json", temperature=0.2))
    return _json(res.text)


def gemini_chat(system: str, history: list[dict]) -> str:
    """history: [{'role': 'user'|'model', 'text': str}], ending with the member's message."""
    from google.genai import types
    contents = [types.Content(role=h["role"], parts=[types.Part.from_text(text=h["text"])]) for h in history]
    res = _generate(
        contents=contents,
        config=types.GenerateContentConfig(system_instruction=system, temperature=0.6, max_output_tokens=700))
    return (res.text or "").strip()


def gemini_json(system: str, prompt: str) -> dict:
    from google.genai import types
    res = _generate(
        contents=[prompt],
        config=types.GenerateContentConfig(system_instruction=system, response_mime_type="application/json", temperature=0.4))
    return _json(res.text)


_REAL = (gemini_scan, gemini_chat, gemini_json)


def _ready(fn):
    if not settings.gemini_api_key and fn in _REAL:
        raise HTTPException(503, "AI is not set up on the server yet")


def _member(db, user):
    prof = db.get(m.Profile, user.id)
    if user.role != "member" or not prof:
        raise HTTPException(403, "Members only")
    return prof


def _num(x):
    try:
        return max(0, round(float(x)))
    except (TypeError, ValueError):
        return 0


def _gi(i: dict) -> str:
    g = str(i.get("gi") or "").lower()[:1]
    return {"l": "L", "m": "M", "h": "H"}.get(g) or gi_of(str(i.get("name") or "")) or ("L" if _num(i.get("carbs")) < 10 else "M")


# ---------- meal scan ----------
class ScanIn(BaseModel):
    image: str = Field(description="base64 JPEG/PNG/WebP, no data: prefix")
    mimeType: str = "image/jpeg"


@router.post("/ai/scan-meal")
def scan_meal(body: ScanIn, db: DB = Depends(get_db), user: m.User = Depends(current_user)):
    prof = _member(db, user)
    if body.mimeType not in ("image/jpeg", "image/png", "image/webp"):
        raise HTTPException(415, "Use a JPEG, PNG or WebP photo")
    try:
        raw = base64.b64decode(body.image, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(422, "Photo could not be read")
    if len(raw) > MAX_BYTES:
        raise HTTPException(413, "Photo too large")
    try:
        jpeg = media.clean_image(raw)
    except Exception:
        raise HTTPException(422, "Photo could not be read")
    _ready(gemini_scan)
    t = today()
    use = db.get(m.ScanUsage, (user.id, t)) or m.ScanUsage(user_id=user.id, d=t, count=0)
    limit = settings.scan_limits.get(prof.plan, 5)
    if use.count >= limit:
        raise HTTPException(429, f"You have used today's {limit} meal scans")
    try:
        r = gemini_scan(jpeg, "image/jpeg")
    except AIBusy:
        raise HTTPException(503, BUSY_MSG)
    except Exception:
        log.exception("Gemini scan failed")
        raise HTTPException(502, "The meal scan service did not answer. Try again.")
    items = r.get("items") if isinstance(r, dict) else None
    if not isinstance(items, list):
        raise HTTPException(502, "Unexpected answer from the meal scan service")
    use.count += 1
    db.merge(use)
    pid = media.save(db, user.id, jpeg) if items else None  # kept with the meal when the member adds it
    db.commit()
    return {
        "title": str(r.get("title") or "")[:120],
        "items": [{"name": str(i.get("name") or "Food")[:80], "portion": str(i.get("portion") or "")[:60], "kcal": _num(i.get("kcal")),
                   "protein": _num(i.get("protein")), "carbs": _num(i.get("carbs")), "fat": _num(i.get("fat")),
                   "gi": _gi(i)} for i in items[:15] if isinstance(i, dict)],
        "confidence": r.get("confidence") if r.get("confidence") in ("low", "medium", "high") else "low",
        "tip": str(r.get("tip") or "")[:200],
        "left": limit - use.count,
        "photo": {"id": pid, "url": photo_url(pid)} if pid else None,
    }


@router.get("/photos/{pid}")
def get_photo(pid: str, exp: int, sig: str, db: DB = Depends(get_db)):
    """Served by signed link only (made for the member and their care team when they load the record)."""
    if not re.fullmatch(r"[0-9a-f]{32}", pid) or not photo_ok(pid, exp, sig):
        raise HTTPException(404, "Not found")
    row = db.get(m.Photo, pid)
    if not row or not os.path.exists(media.path(row.user_id, pid)):
        raise HTTPException(404, "Not found")
    return FileResponse(media.path(row.user_id, pid), media_type="image/jpeg", headers={"Cache-Control": "private, max-age=3600"})


# ---------- nutrition coach ----------
def _context(db, uid) -> str:
    """What the coach knows: targets, programme, today's food and the last 7 days. No journal, notes or medicines."""
    p = assemble(db, uid, "list")
    T = today()
    days = [(T - timedelta(days=i)).isoformat() for i in range(7)]
    food = [f for f in p["food"] if f["d"] in days]

    def tot(rows):
        return {k: round(sum(f.get(k, 0) for f in rows)) for k in ("k", "p", "c", "f")}
    td = tot([f for f in food if f["d"] == T.isoformat()])
    wk = tot(food)
    logged_days = len({f["d"] for f in food}) or 1
    w = [x for x in p["w"] if x.get("kg")]
    from datetime import datetime
    from ..security import TZ
    hour = datetime.now(TZ).hour
    lines = [
        f"It is {'morning' if hour < 12 else 'afternoon' if hour < 17 else 'evening'} in Kenya ({datetime.now(TZ).strftime('%A %H:%M')}).",
        f"Member: {p['name'].split(' ')[0]}, {p['age']} years, {'female' if p['sex'] == 'F' else 'male'}, height {p['height']} cm.",
        f"Programme: {p['programme'] or 'general wellness'}. Tracking: {', '.join(p['mods'])}.",
        f"Care team targets: {p['t']['kcal']} kcal a day (protein about {round(p['t']['kcal'] * .3 / 4)} g, carbs {round(p['t']['kcal'] * .4 / 4)} g, "
        f"fat {round(p['t']['kcal'] * .3 / 9)} g), {p['t']['steps']} steps, {p['t']['water']} glasses of water, goal weight {p['t']['goal']} kg.",
        f"Weight now: {w[-1]['kg']} kg (started {w[0]['kg']} kg)." if w else "No weight logged yet.",
        f"Today so far: {td['k']} kcal, protein {td['p']} g, carbs {td['c']} g, fat {td['f']} g; {p['water']} glasses of water; {p['steps']} steps.",
        "Today's food: " + ("; ".join(f"{f.get('m')}: {f.get('n')} ({f.get('k')} kcal)" for f in food if f['d'] == T.isoformat()) or "nothing logged yet") + ".",
        f"Last 7 days: food logged on {len({f['d'] for f in food})} days, average {round(wk['k'] / logged_days)} kcal and {round(wk['p'] / logged_days)} g protein on logged days.",
    ]
    if p["glu"] and is_diabetic(p):
        g = p["glu"][-5:]
        lines.append("Recent glucose (mmol/L): " + ", ".join(f"{x['c']} {x['v']}" for x in g) + f". Fasting target up to {p['t']['gluMax']}.")
    lines += glucose_context(p, set(days))
    return "\n".join(lines)


def _system(db, uid) -> str:
    """Nuru's full instructions: base rules, this member's personal rules, then what Nuru knows about them."""
    p = assemble(db, uid, "list")
    return COACH_RULES + "\n\n" + nuru_rules(p) + "\n\nWhat you know about this member:\n" + _context(db, uid)


def _spend(db, user, prof):
    t = today()
    use = db.get(m.CoachUsage, (user.id, t)) or m.CoachUsage(user_id=user.id, d=t, count=0)
    limit = settings.coach_limits.get(prof.plan, 10)
    if use.count >= limit:
        raise HTTPException(429, f"You have used today's {limit} coach messages. They reset tomorrow.")
    use.count += 1
    db.merge(use)
    return limit - use.count


@router.get("/ai/coach")
def coach_history(db: DB = Depends(get_db), user: m.User = Depends(current_user)):
    _member(db, user)
    rows = db.scalars(select(m.CoachMessage).where(m.CoachMessage.user_id == user.id).order_by(m.CoachMessage.ts)).all()
    return [{"role": r.role, "text": dec(r.text_enc), "ts": r.ts} for r in rows[-100:]]


class CoachIn(BaseModel):
    text: str = Field(min_length=1, max_length=1500)


@router.post("/ai/coach")
def coach(body: CoachIn, db: DB = Depends(get_db), user: m.User = Depends(current_user)):
    prof = _member(db, user)
    _ready(gemini_chat)
    rows = db.scalars(select(m.CoachMessage).where(m.CoachMessage.user_id == user.id).order_by(m.CoachMessage.ts)).all()[-16:]
    history = [{"role": r.role, "text": dec(r.text_enc)} for r in rows] + [{"role": "user", "text": body.text.strip()}]
    left = _spend(db, user, prof)
    try:
        reply = gemini_chat(_system(db, user.id), history)
    except AIBusy:
        raise HTTPException(503, BUSY_MSG)
    except Exception:
        log.exception("Gemini coach failed")
        raise HTTPException(502, "The coach did not answer. Try again.")
    if not reply:
        raise HTTPException(502, "The coach did not answer. Try again.")
    ts = int(now().timestamp() * 1000)
    db.add(m.CoachMessage(user_id=user.id, role="user", text_enc=enc(body.text.strip()), ts=ts))
    db.add(m.CoachMessage(user_id=user.id, role="model", text_enc=enc(reply[:4000]), ts=ts + 1))
    db.commit()
    return {"reply": reply[:4000], "left": left}


@router.delete("/ai/coach")
def coach_clear(db: DB = Depends(get_db), user: m.User = Depends(current_user)):
    _member(db, user)
    db.execute(delete(m.CoachMessage).where(m.CoachMessage.user_id == user.id))
    db.commit()
    return {"ok": True}


@router.post("/ai/insights")
def insights(db: DB = Depends(get_db), user: m.User = Depends(current_user)):
    prof = _member(db, user)
    _ready(gemini_json)
    T = today()
    days = {(T - timedelta(days=i)).isoformat() for i in range(7)}
    p = assemble(db, user.id, "list")
    food = [f for f in p["food"] if f["d"] in days]
    if not food:
        raise HTTPException(422, "Log a few meals first, then your coach can review your week.")
    left = _spend(db, user, prof)
    log_lines = "\n".join(f"{f['d']} {f.get('m')}: {f.get('n')} — {f.get('k')} kcal, P{f.get('p')} C{f.get('c')} F{f.get('f')}"
                          + (f", GI {f['gi']}" if f.get("gi") else "") for f in food)
    try:
        r = gemini_json(COACH_RULES + "\n\n" + nuru_rules(p), INSIGHTS_PROMPT + "\n\n" + _context(db, user.id) + "\n\nFood log:\n" + log_lines)
    except AIBusy:
        raise HTTPException(503, BUSY_MSG)
    except Exception:
        log.exception("Gemini insights failed")
        raise HTTPException(502, "The coach did not answer. Try again.")
    db.commit()
    lst = lambda k: [str(x)[:200] for x in (r.get(k) or []) if isinstance(x, str)][:3]
    swaps = [{"from": str(s.get("from", ""))[:80], "to": str(s.get("to", ""))[:80], "why": str(s.get("why", ""))[:160]}
             for s in (r.get("swaps") or []) if isinstance(s, dict)][:3]
    return {"summary": str(r.get("summary") or "")[:500], "wins": lst("wins"), "focus": lst("focus"), "swaps": swaps, "left": left}
