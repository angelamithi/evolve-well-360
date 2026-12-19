import os

os.environ["DATABASE_URL"] = "sqlite:///:memory:"
import tempfile
os.environ["MEDIA_DIR"] = tempfile.mkdtemp()
os.environ.setdefault("FERNET_KEY", "x1tP0fTq9lYJ0dX7c4cK8c9yGQqCkqM0m7mS4fM3Qyk=")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import manage, models as m  # noqa: E402
from app.db import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.routers import ai  # noqa: E402
from app.security import login_limiter, reset_limiter  # noqa: E402


@pytest.fixture()
def c():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    login_limiter.hits.clear()
    reset_limiter.hits.clear()
    with TestClient(app) as client:
        yield client


def H(tok):
    return {"Authorization": "Bearer " + tok}


def member(c, email="wanjiru@example.com", **prof):
    r = c.post("/api/auth/signup", json={"email": email, "password": "s3cret-pass", "consent": True})
    assert r.status_code == 200, r.text
    tok, uid = r.json()["token"], r.json()["user"]["uid"]
    assert c.get("/api/me", headers=H(tok)).json()["role"] == "new"
    body = {"name": "Wanjiru K.", "age": 48, "sex": "F", "height": 163, "mods": ["weight", "glucose", "meno"], "weight": 96.4,
            "t": {"goal": 80}, "tasks": ["Walk 20 minutes"], "cyc": {"mode": "meno", "last": "2026-10-01", "len": 30, "per": 5}, **prof}
    assert c.post("/api/me/profile", json=body, headers=H(tok)).status_code == 200
    return tok, uid


def staff(c, email, role):
    manage.main(["create-staff", "--email", email, "--name", "Dr Test", "--role", role, "--password", "staff-pass-1"])
    r = c.post("/api/auth/login", json={"email": email, "password": "staff-pass-1"})
    assert r.status_code == 200
    return r.json()["token"]


def test_member_flow(c):
    tok, uid = member(c)
    assert c.get("/api/me", headers=H(tok)).json()["role"] == "member"
    lid = c.post(f"/api/members/{uid}/logs", json={"type": "food", "data": {"m": "Lunch", "n": "Ugali", "k": 360, "p": 8, "c": 78, "f": 1, "evil": "x"}}, headers=H(tok)).json()["id"]
    c.post(f"/api/members/{uid}/logs", json={"type": "glu", "data": {"c": "Fasting", "v": 6.2}}, headers=H(tok))
    mid = c.post(f"/api/members/{uid}/logs", json={"type": "mood", "data": {"v": 4, "sl": 7}}, headers=H(tok)).json()["id"]
    c.post(f"/api/members/{uid}/logs", json={"type": "mood", "data": {"v": 2, "sl": 5}, "id": mid}, headers=H(tok))
    c.put(f"/api/members/{uid}/journal/" + c.get(f"/api/members/{uid}", headers=H(tok)).json()["mood"][0]["d"], json={"text": "Tired"}, headers=H(tok))
    c.patch(f"/api/members/{uid}/day", json={"water": 3, "steps": 2000, "done": ["Walk 20 minutes"]}, headers=H(tok))
    p = c.get(f"/api/members/{uid}", headers=H(tok)).json()
    assert p["plan"] == "essential" and p["w"][0]["kg"] == 96.4
    assert p["food"][0]["n"] == "Ugali" and "evil" not in p["food"][0]
    assert len(p["mood"]) == 1 and p["mood"][0]["v"] == 2 and p["mood"][0]["n"] == "Tired"
    assert p["water"] == 3 and p["tasks"][0]["done"] is True
    assert c.delete(f"/api/members/{uid}/logs/{lid}", headers=H(tok)).status_code == 200
    assert c.get(f"/api/members/{uid}", headers=H(tok)).json()["food"] == []


def test_validation(c):
    tok, uid = member(c)
    assert c.post(f"/api/members/{uid}/logs", json={"type": "glu", "data": {"v": 999}}, headers=H(tok)).status_code == 422
    assert c.post(f"/api/members/{uid}/logs", json={"type": "w", "data": {"kg": 80}, "d": "2020-01-01"}, headers=H(tok)).status_code == 422
    assert c.post(f"/api/members/{uid}/logs", json={"type": "xx", "data": {}}, headers=H(tok)).status_code == 422


def test_member_cannot_change_plan_or_see_others(c):
    tok, uid = member(c)
    tok2, uid2 = member(c, "other@example.com", name="Other")
    assert c.patch(f"/api/members/{uid}", json={"plan": "premier"}, headers=H(tok)).status_code == 403
    assert c.patch(f"/api/members/{uid}", json={"next": "Mon 22 Dec, 09:00 · Doctor"}, headers=H(tok)).status_code == 200
    assert c.get(f"/api/members/{uid2}", headers=H(tok)).status_code == 403
    assert c.get("/api/members", headers=H(tok)).status_code == 403
    assert c.post(f"/api/members/{uid2}/logs", json={"type": "w", "data": {"kg": 1}}, headers=H(tok)).status_code == 403
    assert c.get("/api/me").status_code == 401


def test_staff_roles_and_privacy(c):
    tok, uid = member(c)
    mood = c.post(f"/api/members/{uid}/logs", json={"type": "mood", "data": {"v": 2, "sl": 5}}, headers=H(tok))
    d = c.get(f"/api/members/{uid}", headers=H(tok)).json()["mood"][0]["d"]
    c.put(f"/api/members/{uid}/journal/{d}", json={"text": "private thoughts"}, headers=H(tok))
    doc, psy = staff(c, "dr@clinic.co.ke", "doctor"), staff(c, "psy@clinic.co.ke", "psychologist")
    assert c.get("/api/me", headers=H(doc)).json()["role"] == "doctor"
    lst = c.get("/api/members", headers=H(doc)).json()
    assert lst[0]["id"] == uid
    # doctor: no journal; psychologist: journal
    assert c.get(f"/api/members/{uid}", headers=H(doc)).json()["mood"][0]["n"] == ""
    assert c.get(f"/api/members/{uid}", headers=H(psy)).json()["mood"][0]["n"] == "private thoughts"
    # notes are separated by role
    assert c.post(f"/api/members/{uid}/notes", json={"kind": "notes", "text": "HbA1c 6.3"}, headers=H(doc)).status_code == 200
    assert c.post(f"/api/members/{uid}/notes", json={"kind": "therapy", "text": "CBT"}, headers=H(doc)).status_code == 403
    assert c.post(f"/api/members/{uid}/notes", json={"kind": "therapy", "text": "CBT"}, headers=H(psy)).status_code == 200
    assert c.post(f"/api/members/{uid}/notes", json={"kind": "notes", "text": "x"}, headers=H(tok)).status_code == 403
    pd, pp = c.get(f"/api/members/{uid}", headers=H(doc)).json(), c.get(f"/api/members/{uid}", headers=H(psy)).json()
    assert [n["text"] for n in pd["notes"]] == ["HbA1c 6.3"] and pd["therapy"] == []
    assert [n["text"] for n in pp["therapy"]] == ["CBT"] and pp["notes"] == []
    assert c.get(f"/api/members/{uid}", headers=H(tok)).json()["notes"] == []
    # staff set plan and targets; staff cannot write member logs
    assert c.patch(f"/api/members/{uid}", json={"plan": "premier", "t": {"kcal": 1500}, "meds": [{"n": "Metformin 500 mg", "f": "With supper"}]}, headers=H(doc)).status_code == 200
    p = c.get(f"/api/members/{uid}", headers=H(tok)).json()
    assert p["plan"] == "premier" and p["t"]["kcal"] == 1500 and p["t"]["goal"] == 80 and p["meds"][0]["n"] == "Metformin 500 mg"
    assert c.post(f"/api/members/{uid}/logs", json={"type": "mood", "data": {"v": 3}}, headers=H(doc)).status_code == 403
    # messages
    c.post(f"/api/members/{uid}/messages", json={"text": "Hello doctor"}, headers=H(tok))
    assert ["w", "Unanswered message"] in c.get(f"/api/members/{uid}", headers=H(doc)).json()["flags"]
    c.post(f"/api/members/{uid}/messages", json={"text": "Hello Wanjiru"}, headers=H(doc))
    msgs = c.get(f"/api/members/{uid}", headers=H(tok)).json()["msgs"]
    assert [x["from"] for x in msgs] == ["me", "dr"]
    # audit trail written, journal stored encrypted
    with SessionLocal() as db:
        assert db.query(m.Audit).filter(m.Audit.member_id == uid).count() > 0
        assert "private" not in db.query(m.Journal).first().text_enc


def test_delete_account_keeps_notes(c):
    tok, uid = member(c)
    doc = staff(c, "dr@clinic.co.ke", "doctor")
    c.post(f"/api/members/{uid}/notes", json={"kind": "notes", "text": "record"}, headers=H(doc))
    assert c.delete("/api/me", headers=H(tok)).status_code == 200
    assert c.get("/api/me", headers=H(tok)).status_code == 401
    assert c.get("/api/members", headers=H(doc)).json() == []
    with SessionLocal() as db:
        assert db.query(m.Log).count() == 0 and db.query(m.Note).count() == 1
    assert c.delete("/api/me", headers=H(doc)).status_code == 403


def test_login_reset_and_limits(c, monkeypatch):
    tok, uid = member(c)
    assert c.post("/api/auth/login", json={"email": "wanjiru@example.com", "password": "wrong-pass"}).status_code == 401
    sent = {}
    monkeypatch.setattr("app.mailer.send", lambda to, s, body: sent.update(body=body))
    assert c.post("/api/auth/forgot", json={"email": "nobody@example.com"}).status_code == 200
    c.post("/api/auth/forgot", json={"email": "wanjiru@example.com"})
    code = sent["body"].split("code is ")[1][:8]
    assert c.post("/api/auth/reset", json={"email": "wanjiru@example.com", "code": "00000000", "password": "new-pass-123"}).status_code == 400
    r = c.post("/api/auth/reset", json={"email": "wanjiru@example.com", "code": code, "password": "new-pass-123"})
    assert r.status_code == 200
    assert c.get("/api/me", headers=H(tok)).status_code == 401  # old sessions ended
    assert c.post("/api/auth/login", json={"email": "wanjiru@example.com", "password": "new-pass-123"}).status_code == 200
    for _ in range(12):
        last = c.post("/api/auth/login", json={"email": "wanjiru@example.com", "password": "bad-pass-00"})
    assert last.status_code == 429
    assert c.post("/api/auth/signup", json={"email": "x@example.com", "password": "s3cret-pass", "consent": False}).status_code == 400


def test_scan_meal(c, monkeypatch):
    tok, uid = member(c)
    monkeypatch.setattr(ai, "gemini_scan", lambda img, mime: {"items": [{"name": "Ugali", "portion": "1 cup", "kcal": "360", "protein": 8, "carbs": 78, "fat": 1}], "confidence": "high", "tip": "Add greens"})
    img = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="  # 1x1 PNG
    r = c.post("/api/ai/scan-meal", json={"image": img, "mimeType": "image/png"}, headers=H(tok))
    assert r.status_code == 200, r.text
    assert r.json()["items"][0]["kcal"] == 360 and r.json()["left"] == 4
    for _ in range(4):
        c.post("/api/ai/scan-meal", json={"image": img, "mimeType": "image/png"}, headers=H(tok))
    assert c.post("/api/ai/scan-meal", json={"image": img, "mimeType": "image/png"}, headers=H(tok)).status_code == 429
    assert c.post("/api/ai/scan-meal", json={"image": "not base64!", "mimeType": "image/png"}, headers=H(tok)).status_code == 422


def _jpeg():
    import base64, io
    from PIL import Image
    b = io.BytesIO(); Image.new("RGB", (40, 30), (200, 150, 50)).save(b, "JPEG"); return base64.b64encode(b.getvalue()).decode()


def test_meal_photo_saved_and_served(c, monkeypatch):
    tok, uid = member(c)
    monkeypatch.setattr(ai, "gemini_scan", lambda img, mime: {"title": "Ugali and sukuma", "items": [{"name": "Ugali", "portion": "1 cup", "kcal": 360, "protein": 8, "carbs": 78, "fat": 1}], "confidence": "high", "tip": "ok"})
    r = c.post("/api/ai/scan-meal", json={"image": _jpeg(), "mimeType": "image/jpeg"}, headers=H(tok)).json()
    assert r["title"] == "Ugali and sukuma" and r["photo"]["id"]
    pid = r["photo"]["id"]
    assert c.get(r["photo"]["url"]).status_code == 200                      # signed link works without a token
    assert c.get(f"/api/photos/{pid}?exp=9999999999&sig=bad").status_code == 404
    lid = c.post(f"/api/members/{uid}/logs", json={"type": "food", "data": {"m": "Lunch", "n": "Ugali and sukuma", "k": 360, "p": 8, "c": 78, "f": 1, "ai": True, "photo": pid, "items": ["Ugali, 1 cup"]}}, headers=H(tok)).json()["id"]
    food = c.get(f"/api/members/{uid}", headers=H(tok)).json()["food"][0]
    assert food["photo"] == pid and food["img"].startswith("/api/photos/") and food["items"] == ["Ugali, 1 cup"]
    doc = staff(c, "dr@clinic.co.ke", "doctor")
    assert c.get(c.get(f"/api/members/{uid}", headers=H(doc)).json()["food"][0]["img"]).status_code == 200
    # another member cannot attach this photo
    tok2, uid2 = member(c, "other@example.com", name="Other")
    assert c.post(f"/api/members/{uid2}/logs", json={"type": "food", "data": {"n": "x", "k": 1, "photo": pid}}, headers=H(tok2)).status_code == 422
    # deleting the meal deletes the photo
    c.delete(f"/api/members/{uid}/logs/{lid}", headers=H(tok))
    assert c.get(r["photo"]["url"]).status_code == 404


def test_coach_and_insights(c, monkeypatch):
    tok, uid = member(c)
    seen = {}
    def fake_chat(system, history):
        seen["system"], seen["history"] = system, history
        return "Try githeri with avocado for supper."
    monkeypatch.setattr(ai, "gemini_chat", fake_chat)
    monkeypatch.setattr(ai, "gemini_json", lambda system, prompt: {"summary": "Good week.", "wins": ["Logged daily"], "focus": ["More protein"], "swaps": [{"from": "Mandazi", "to": "Boiled egg", "why": "Less sugar"}]})
    assert c.post("/api/ai/insights", headers=H(tok)).status_code == 422       # nothing logged yet
    c.post(f"/api/members/{uid}/logs", json={"type": "food", "data": {"m": "Breakfast", "n": "Mandazi", "k": 200, "p": 3, "c": 25, "f": 10}}, headers=H(tok))
    r = c.post("/api/ai/coach", json={"text": "What should I eat for supper?"}, headers=H(tok))
    assert r.status_code == 200 and "githeri" in r.json()["reply"]
    assert "1800 kcal" in seen["system"] and "Mandazi" in seen["system"] and seen["history"][-1]["text"].startswith("What should")
    h = c.get("/api/ai/coach", headers=H(tok)).json()
    assert [x["role"] for x in h] == ["user", "model"]
    ins = c.post("/api/ai/insights", headers=H(tok)).json()
    assert ins["swaps"][0]["to"] == "Boiled egg"
    for _ in range(10):
        last = c.post("/api/ai/coach", json={"text": "hi"}, headers=H(tok))
    assert last.status_code == 429                                              # Essential: 10 a day
    doc = staff(c, "dr@clinic.co.ke", "doctor")
    assert c.get("/api/ai/coach", headers=H(doc)).status_code == 403           # coach chat is the member's own
    assert c.delete("/api/ai/coach", headers=H(tok)).status_code == 200
    assert c.get("/api/ai/coach", headers=H(tok)).json() == []


def test_nutritionist_and_fitness_roles(c, monkeypatch):
    tok, uid = member(c)
    monkeypatch.setattr(ai, "gemini_chat", lambda system, history: "Try githeri.")
    c.post("/api/ai/coach", json={"text": "Supper ideas?"}, headers=H(tok))
    nut, fit, doc = staff(c, "nut@clinic.co.ke", "nutritionist"), staff(c, "fit@clinic.co.ke", "fitness"), staff(c, "dr@clinic.co.ke", "doctor")
    assert [x["role"] for x in c.get(f"/api/members/{uid}/coach", headers=H(nut)).json()] == ["user", "model"]
    for t in (doc, fit, tok):
        assert c.get(f"/api/members/{uid}/coach", headers=H(t)).status_code == 403
    assert c.post(f"/api/members/{uid}/notes", json={"kind": "notes", "text": "Reviewed Nuru chats: fine."}, headers=H(nut)).status_code == 200
    assert c.post(f"/api/members/{uid}/notes", json={"kind": "notes", "text": "3x weekly walks."}, headers=H(fit)).status_code == 200
    assert c.post(f"/api/members/{uid}/notes", json={"kind": "therapy", "text": "x"}, headers=H(nut)).status_code == 403
    notes = c.get(f"/api/members/{uid}", headers=H(doc)).json()["notes"]
    assert len(notes) == 2 and "Nutritionist" in notes[0]["by"]
    assert c.get(f"/api/members/{uid}", headers=H(fit)).json()["journal" if False else "notes"]
    assert c.patch(f"/api/members/{uid}", json={"tasks": ["Walk 30 minutes"]}, headers=H(fit)).status_code == 200


def test_steps_sync_and_workout_plan(c):
    from datetime import date, timedelta
    tok, uid = member(c)
    t = date.today()
    days = [{"d": (t - timedelta(days=i)).isoformat(), "steps": 1000, "active": 5} for i in range(3)]
    assert c.post(f"/api/members/{uid}/steps-sync", json={"src": "apple", "days": days}, headers=H(tok)).json()["days"] == 3
    p = c.get(f"/api/members/{uid}", headers=H(tok)).json()
    assert p["steps"] == 1000 and p["stepsSrc"] == "apple" and len(p["activity"]) == 3
    fit = staff(c, "fit@clinic.co.ke", "fitness")
    assert ["w", "Low activity 3 days"] in c.get(f"/api/members/{uid}", headers=H(fit)).json()["flags"]
    plan = [{"day": 1, "title": "Brisk walk", "min": 30, "note": "After supper"}, {"day": 3, "title": "Home strength", "min": 25}, {"day": 9, "title": " "}]
    assert c.patch(f"/api/members/{uid}", json={"wplan": plan}, headers=H(fit)).status_code == 200
    wp = c.get(f"/api/members/{uid}", headers=H(tok)).json()["wplan"]
    assert [x["title"] for x in wp] == ["Brisk walk", "Home strength"]
    assert c.patch(f"/api/members/{uid}", json={"wplan": []}, headers=H(tok)).status_code == 403   # members cannot change the coach's plan
    assert c.post(f"/api/members/{uid}/steps-sync", json={"src": "apple", "days": days}, headers=H(fit)).status_code == 403


def test_nuru_personal_and_diabetes(c, monkeypatch):
    from app.routers import ai
    from app import diabetes
    tok, uid = member(c)
    nutri = staff(c, "nutri2@clinic.co.ke", "nutritionist")
    # the nutritionist sets the diabetes profile; the member sets language and preferences only
    assert c.patch(f"/api/members/{uid}", json={"mods": ["weight", "glucose"], "diet": {"dm": "type2", "lows": True, "carbs": {"Lunch": [40, 55]},
                   "guide": "Works night shifts; keep ugali to one fist.", "a1c": 7.9, "a1cD": "2026-11-30"}}, headers=H(nutri)).status_code == 200
    assert c.patch(f"/api/members/{uid}", json={"diet": {"lang": "sw", "likes": "ugali, omena", "avoid": "pork", "dm": "none"}}, headers=H(tok)).status_code == 200
    p = c.get(f"/api/members/{uid}", headers=H(tok)).json()
    d = p["diet"]
    assert d["dm"] == "type2" and d["lang"] == "sw" and d["likes"] == "ugali, omena" and d["carbs"]["Lunch"] == [40, 55] and d["carbs"]["Breakfast"] == [30, 45]
    assert c.patch(f"/api/members/{uid}", json={"diet": {"lang": "klingon"}}, headers=H(tok)).status_code == 200
    assert c.get(f"/api/members/{uid}", headers=H(tok)).json()["diet"]["lang"] == "sw"
    # a lunch, then an after-meal reading 2 hours later
    from datetime import timedelta
    from app.routers import members as mr
    from app.security import now as real_now
    t_lunch = real_now() - timedelta(hours=3)
    monkeypatch.setattr(mr, "now", lambda: t_lunch)
    c.post(f"/api/members/{uid}/logs", json={"type": "food", "data": {"m": "Lunch", "n": "Pilau with kachumbari", "k": 520, "p": 14, "c": 82, "f": 15, "gi": "H"}}, headers=H(tok))
    monkeypatch.setattr(mr, "now", lambda: t_lunch + timedelta(hours=2))
    c.post(f"/api/members/{uid}/logs", json={"type": "glu", "data": {"c": "After meal", "v": 11.4}}, headers=H(tok))
    monkeypatch.setattr(mr, "now", real_now)
    seen = {}

    def fake_chat(system, history):
        seen["s"] = system
        return "Sawa! Leo jaribu ugali wa dona na omena. Carbs takriban 45 g · GI ya wastani · ndani ya bajeti yako ya mchana (40-55 g)"
    monkeypatch.setattr(ai, "gemini_chat", fake_chat)
    assert c.post("/api/ai/coach", json={"text": "Nile nini mchana?"}, headers=H(tok)).status_code == 200
    s = seen["s"]
    assert "Kiswahili" in s and "DIABETES MODE" in s and "type 2 diabetes" in s and "Lunch 40-55 g" in s
    assert "night shifts" in s and "pork" in s and "ugali, omena" in s and "LOW SUGAR RISK" in s and "HbA1c 7.9%" in s
    assert "Pilau with kachumbari (82 g carbs) -> 11.4 mmol/L" in s and "never give an insulin dose" in s
    # a member without diabetes gets no diabetes mode
    tok2, uid2 = member(c, "plain@clinic.co.ke", mods=["weight"])
    c.post("/api/ai/coach", json={"text": "Hi"}, headers=H(tok2))
    assert "DIABETES MODE" not in seen["s"] and "mix of English and Kiswahili" in seen["s"]
    assert diabetes.gi_of("Ugali (sembe)") == "H" and diabetes.gi_of("githeri") == "L" and diabetes.gi_of("nduma") == "M"


def test_food_table_shared_with_app():
    import json, os
    here = os.path.dirname(__file__)
    a = json.load(open(os.path.join(here, "..", "app", "data", "kenya_foods.json")))
    b = json.load(open(os.path.join(here, "..", "..", "app", "src", "kenya-foods.json")))
    assert a == b and all(f["gi"] in "LMH" for f in a)


def test_gemini_busy_retries_then_backup_model(monkeypatch):
    from google.genai import errors
    from app.routers import ai
    calls = []

    class Models:
        def generate_content(self, model, **kw):
            calls.append(model)
            if model == "main":
                raise errors.APIError(503, {"error": {"code": 503, "message": "high demand", "status": "UNAVAILABLE"}})
            return type("R", (), {"text": '{"title":"Githeri","items":[]}'})()

    monkeypatch.setattr(ai, "_gemini", lambda: type("C", (), {"models": Models()})())
    monkeypatch.setattr(ai.time, "sleep", lambda s: None)
    import dataclasses
    monkeypatch.setattr(ai, "settings", dataclasses.replace(ai.settings, gemini_model="main", gemini_fallback_model="backup"))
    assert ai.gemini_json("sys", "hi")["title"] == "Githeri"
    assert calls == ["main", "main", "main", "backup"]
    # no backup model: a clear "busy" error, which the endpoints turn into a 503 with a friendly message
    monkeypatch.setattr(ai, "settings", dataclasses.replace(ai.settings, gemini_fallback_model=""))
    try:
        ai.gemini_json("sys", "hi")
        assert False
    except ai.AIBusy:
        pass


def test_scan_busy_gives_friendly_503(c, monkeypatch):
    from app.routers import ai
    tok, uid = member(c)
    import dataclasses
    monkeypatch.setattr(ai, "settings", dataclasses.replace(ai.settings, gemini_api_key="x"))

    def busy(*a):
        raise ai.AIBusy()
    monkeypatch.setattr(ai, "gemini_scan", busy)
    import base64, io
    from PIL import Image
    buf = io.BytesIO(); Image.new("RGB", (64, 64), (200, 120, 40)).save(buf, "JPEG")
    r = c.post("/api/ai/scan-meal", json={"image": base64.b64encode(buf.getvalue()).decode(), "mime": "image/jpeg"}, headers=H(tok))
    assert r.status_code == 503 and "busy" in r.json()["detail"]


def test_clinicians_record_readings_and_hba1c(c):
    from datetime import date, timedelta
    tok, uid = member(c, "readings@clinic.co.ke")
    doc = staff(c, "doc9@clinic.co.ke", "doctor")
    fit = staff(c, "fit9@clinic.co.ke", "fitness")
    psy = staff(c, "psy9@clinic.co.ke", "psychologist")
    # the fitness coach records body measurements; the doctor an HbA1c lab result from last month and an RBS
    assert c.post(f"/api/members/{uid}/logs", json={"type": "w", "data": {"kg": 88.4, "fat": 37.5, "mus": 29.9, "waist": 93}}, headers=H(fit)).status_code == 200
    lab = (date.today() - timedelta(days=30)).isoformat()
    r = c.post(f"/api/members/{uid}/logs", json={"type": "a1c", "data": {"v": 8.2}, "d": lab}, headers=H(doc))
    assert r.status_code == 200
    a1c_id = r.json()["id"]
    assert c.post(f"/api/members/{uid}/logs", json={"type": "glu", "data": {"c": "Random (RBS)", "v": 12.4}}, headers=H(doc)).status_code == 200
    # the fitness coach may not record blood sugar; the psychologist records nothing; nobody records food for the member
    assert c.post(f"/api/members/{uid}/logs", json={"type": "glu", "data": {"c": "Fasting", "v": 6.1}}, headers=H(fit)).status_code == 403
    assert c.post(f"/api/members/{uid}/logs", json={"type": "w", "data": {"kg": 80}}, headers=H(psy)).status_code == 403
    assert c.post(f"/api/members/{uid}/logs", json={"type": "food", "data": {"m": "Lunch", "n": "x", "k": 1}}, headers=H(doc)).status_code == 403
    p = c.get(f"/api/members/{uid}", headers=H(tok)).json()
    assert p["w"][-1]["by"].endswith("(Fitness coach)") and p["a1c"][-1] == {**p["a1c"][-1], "v": 8.2, "d": lab}
    assert p["a1c"][-1]["by"].endswith("(Doctor)") and p["glu"][-1]["c"] == "Random (RBS)"
    flags = [f[1] for f in c.get(f"/api/members/{uid}", headers=H(doc)).json()["flags"]]
    assert "HbA1c 8.2%" in flags and "Random sugar 12.4" in flags
    # the member logs their own HbA1c too; an unknown glucose label becomes RBS; a date too far back is refused
    assert c.post(f"/api/members/{uid}/logs", json={"type": "a1c", "data": {"v": 7.6}}, headers=H(tok)).status_code == 200
    assert c.post(f"/api/members/{uid}/logs", json={"type": "glu", "data": {"c": "whenever", "v": 7.0}}, headers=H(tok)).status_code == 200
    assert c.get(f"/api/members/{uid}", headers=H(tok)).json()["glu"][-1]["c"] == "Random (RBS)"
    old = (date.today() - timedelta(days=400)).isoformat()
    assert c.post(f"/api/members/{uid}/logs", json={"type": "a1c", "data": {"v": 7}, "d": old}, headers=H(tok)).status_code == 422
    # a clinician may remove what a clinician recorded, but not the member's own entries
    mine = c.get(f"/api/members/{uid}", headers=H(tok)).json()["a1c"][-1]["id"]
    assert c.delete(f"/api/members/{uid}/logs/{mine}", headers=H(doc)).status_code == 404
    assert c.delete(f"/api/members/{uid}/logs/{a1c_id}", headers=H(doc)).status_code == 200
