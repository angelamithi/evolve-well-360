"""Diabetes-aware, Kenyan, personal nutrition coaching for Nuru.

The care team (nutritionist or doctor) sets each member's diabetes profile and per-meal carbohydrate budgets and can
leave guidance for Nuru; the member chooses Nuru's language and their food likes and dislikes. This module turns that,
plus the member's own food and glucose logs, into the instructions and facts Nuru works from.
Mirrors the helpers in app/src/model.js (dietOf, isDiabetic, mealChecks, carbMetrics) so the app and server agree."""
import json
import os
import re
from datetime import datetime

FOODS = json.load(open(os.path.join(os.path.dirname(__file__), "data", "kenya_foods.json"), encoding="utf-8"))

DM_TYPES = ("none", "type1", "type2", "prediabetes", "gestational")
DM_NAME = {"type1": "type 1 diabetes", "type2": "type 2 diabetes", "prediabetes": "prediabetes",
           "gestational": "diabetes in pregnancy (gestational)", "unspecified": "blood sugar management"}
MEALS = ("Breakfast", "Lunch", "Supper", "Snacks")
DEFAULT_CARBS = {"Breakfast": [30, 45], "Lunch": [45, 60], "Supper": [45, 60], "Snacks": [15, 20]}
DEFAULT_DIET = {"dm": "none", "lows": False, "carbs": DEFAULT_CARBS, "a1c": None, "a1cD": "", "guide": "",
                "lang": "mix", "likes": "", "avoid": "", "budget": "any"}
MEMBER_DIET_KEYS = {"lang", "likes", "avoid", "budget"}
GI_WORD = {"L": "low", "M": "medium", "H": "high"}


def diet_of(p: dict) -> dict:
    d = {**DEFAULT_DIET, **(p.get("diet") or {})}
    d["carbs"] = {**DEFAULT_CARBS, **(d.get("carbs") or {})}
    return d


def is_diabetic(p: dict) -> bool:
    return diet_of(p)["dm"] != "none" or "glucose" in (p.get("mods") or [])


def dm_type(p: dict) -> str:
    d = diet_of(p)["dm"]
    return d if d != "none" else "unspecified"


def clean_diet(old: dict | None, new: dict, member: bool) -> dict:
    """Validated merge of a diet update. Members may change only their language and food preferences."""
    out = {**DEFAULT_DIET, **(old or {})}
    keys = MEMBER_DIET_KEYS if member else set(DEFAULT_DIET)
    for k, v in new.items():
        if k not in keys:
            continue
        if k == "dm" and v in DM_TYPES:
            out[k] = v
        elif k == "lows":
            out[k] = bool(v)
        elif k == "carbs" and isinstance(v, dict):
            c = {}
            for meal in MEALS:
                lo, hi = (v.get(meal) or DEFAULT_CARBS[meal])[:2]
                lo, hi = max(0, min(200, int(lo))), max(0, min(250, int(hi)))
                c[meal] = [min(lo, hi), max(lo, hi)]
            out[k] = c
        elif k == "a1c":
            out[k] = None if v in (None, "") else max(3.0, min(20.0, round(float(v), 1)))
        elif k == "a1cD":
            out[k] = str(v)[:10] if re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(v)) else ""
        elif k == "lang" and v in ("en", "sw", "mix"):
            out[k] = v
        elif k == "budget" and v in ("any", "low"):
            out[k] = v
        elif k in ("likes", "avoid"):
            out[k] = str(v).strip()[:200]
        elif k == "guide":
            out[k] = str(v).strip()[:600]
    return out


# ---------- food knowledge ----------
def _words(s: str) -> set:
    return set(re.findall(r"[a-z]+", s.lower())) - {"with", "and", "na", "a", "of", "the", "cup", "piece", "medium", "fried", "stew"}


def gi_of(name: str) -> str | None:
    """Best-matching GI band ('L', 'M', 'H') for a food name from the Kenyan table, or None."""
    w = _words(name)
    if not w:
        return None
    best, score = None, (0, 0)
    for f in FOODS:
        fw = _words(f["n"].split(",")[0]) | _words(f["sw"])
        o = len(w & fw)
        s = (o / len(w), o / max(1, len(fw)))  # most of the name matched, then the closest food
        if s > score:
            best, score = f, s
    return best["gi"] if best and score[0] >= 0.5 else None


def meal_gi(items: list[dict]) -> str:
    """A meal's GI band, weighted towards its carbohydrate: the worst band among items with 15 g of carbs or more."""
    bands = [(i.get("gi") or "L") for i in items if (i.get("carbs") or 0) >= 15] or ["L"]
    return "H" if "H" in bands else "M" if "M" in bands else "L"


def food_table_text() -> str:
    by = {"L": [], "M": [], "H": []}
    for f in FOODS:
        if f["c"] >= 8:
            by[f["gi"]].append(f"{f['n'].split(',')[0]} ({f['n'].split(',', 1)[1].strip() if ',' in f['n'] else 'portion'}: {f['c']} g carbs)")
    return "\n".join(f"- {GI_WORD[k].upper()} GI: " + "; ".join(v) for k, v in by.items())


def latest_a1c(p: dict):
    """The newest HbA1c: from the HbA1c readings, else the value the care team typed into the diabetes profile."""
    logs = p.get("a1c") or []
    if logs:
        return logs[-1]["v"], logs[-1]["d"]
    d = diet_of(p)
    return d["a1c"], d["a1cD"]


# ---------- the member's own patterns ----------
def _ts(x):
    return x.get("ts") or 0


def meal_checks(p: dict, days: set[str]) -> list[dict]:
    """Each meal in the given days with its carbs, the care team's budget for that meal, and the after-meal glucose
    reading logged 30 minutes to 3 hours after it, if there is one."""
    d = diet_of(p)
    after = [g for g in p.get("glu", []) if g.get("c") == "After meal" and _ts(g)]
    out = []
    for f in p.get("food", []):
        if f["d"] not in days:
            continue
        lo, hi = d["carbs"].get(f.get("m") or "Snacks", DEFAULT_CARBS["Snacks"])
        g = next((x for x in after if 30 * 60e3 <= _ts(x) - _ts(f) <= 3 * 3600e3), None) if _ts(f) else None
        c = round(f.get("c") or 0)
        out.append({"d": f["d"], "m": f.get("m") or "Meal", "n": f.get("n") or "", "c": c, "lo": lo, "hi": hi,
                    "over": c > hi, "big": c > 75, "gi": f.get("gi") or gi_of(f.get("n") or ""), "after": g["v"] if g else None})
    return out


def carb_metrics(p: dict, days: set[str]) -> dict:
    checks = meal_checks(p, days)
    main = [c for c in checks if c["m"] != "Snacks"]
    per = {}
    for meal in MEALS:
        cs = [c["c"] for c in checks if c["m"] == meal]
        if cs:
            per[meal] = round(sum(cs) / len(cs))
    glu = [g for g in p.get("glu", []) if g["d"] in days]
    fasting = [g for g in glu if g.get("c") == "Fasting"]
    afters = [g for g in glu if g.get("c") == "After meal"]
    gmax = (p.get("t") or {}).get("gluMax", 7.0)
    hi_gi = {}
    for c in checks:
        if c["gi"] == "H":
            hi_gi[c["n"]] = hi_gi.get(c["n"], 0) + 1
    return {
        "meals": len(checks),
        "inBudget": round(100 * sum(1 for c in main if not c["over"]) / len(main)) if main else None,
        "avgByMeal": per,
        "fastingIn": f"{sum(1 for g in fasting if g['v'] <= gmax)} of {len(fasting)}" if fasting else None,
        "afterIn": f"{sum(1 for g in afters if g['v'] < 10)} of {len(afters)}" if afters else None,
        "highGi": sorted(hi_gi, key=lambda k: -hi_gi[k])[:3],
        "spikes": [c for c in checks if c["after"] and c["after"] >= 10][-4:],
        "steady": [c for c in checks if c["after"] and c["after"] < 8][-3:],
    }


# ---------- instructions for Nuru ----------
LANG_RULES = {
    "en": "LANGUAGE: Reply in clear, simple English. Keep Kenyan food names as people say them (ugali, sukuma wiki, nduma, ngwaci, omena).",
    "sw": "LANGUAGE: Reply entirely in simple, everyday Kenyan Kiswahili, the way people speak at home and at the market, not textbook "
          "Swahili. Use Kenyan food names (ugali wa dona, sukuma wiki, managu, nduma, ngwaci, ndengu, omena). Units stay as they are "
          "(g, mmol/L). Medical words with no common Swahili word may stay in English (e.g. HbA1c).",
    "mix": "LANGUAGE: Reply in the natural mix of English and Kiswahili many Kenyans use every day (for example: 'Sawa Wanjiru, so for "
           "lunch leo, try...'). Mostly English sentences with everyday Swahili words and phrases; no heavy Sheng.",
}
TYPE_RULES = {
    "type1": "Type 1: carbohydrate counting matters for their insulin. Keep carbs at each meal steady from day to day and within budget.",
    "type2": "Type 2: portion control of starch, lower-GI swaps, steady meal times, and weight loss if their care team has set a weight goal.",
    "prediabetes": "Prediabetes: prevention. Lower-GI swaps, less sugar and refined flour, more vegetables and legumes, regular walking, "
                   "and steady weight loss towards their goal.",
    "gestational": "Diabetes in pregnancy: small regular meals and 2 to 3 snacks, enough food for the baby, no weight-loss advice, and "
                   "steady carbs at each meal. Anything unusual goes to the care team quickly.",
    "unspecified": "Blood sugar management: lower-GI swaps, steady carbs across the day, plenty of vegetables and legumes.",
}


def nuru_rules(p: dict) -> str:
    """Personal instructions added to Nuru's base rules: language, preferences, nutritionist guidance and diabetes care."""
    d = diet_of(p)
    out = [LANG_RULES[d["lang"]] + " If the member writes in a different one of English, Kiswahili or a mix, answer the way they wrote."]
    if d["likes"]:
        out.append(f"FOODS THEY LOVE: {d['likes']}. Build suggestions around these where it is healthy to do so.")
    if d["avoid"]:
        out.append(f"FOODS THEY AVOID OR CANNOT EAT: {d['avoid']}. Never suggest these.")
    if d["budget"] == "low":
        out.append("BUDGET: keep suggestions affordable, using foods from the local market or kiosk (e.g. sukuma, managu, beans, ndengu, "
                   "omena, eggs, nduma, ngwaci, uji wa wimbi); no imported or costly items.")
    if d["guide"]:
        out.append(f"YOUR NUTRITIONIST'S GUIDANCE FOR THIS MEMBER (follow it): {d['guide']}")
    if not is_diabetic(p):
        return "\n".join(out)
    t = dm_type(p)
    c = d["carbs"]
    out += [
        f"DIABETES MODE. This member has {DM_NAME[t]}. {TYPE_RULES[t]}",
        "CARB BUDGET PER MEAL set by their care team: " + ", ".join(f"{k} {v[0]}-{v[1]} g" for k, v in c.items())
        + ". Flag any meal above its budget, and especially any single meal over 75 g of carbohydrate.",
        "THE KENYAN DIABETES PLATE: half the plate vegetables (sukuma wiki, managu, terere, kunde, cabbage, kachumbari); a quarter protein "
        "(beans, ndengu, njahi, omena, fish, egg, chicken, lean meat); a quarter starch, preferring lower-GI choices (ugali wa dona or "
        "wimbi instead of sembe, nduma, ngwaci, brown rice, githeri). Ugali about one fist-sized piece. Eat the vegetables first, then "
        "protein, then starch. A 10 to 15 minute walk after meals helps.",
        "KENYAN FOODS BY GLYCAEMIC INDEX (approximate bands; carbs per usual portion):\n" + food_table_text(),
        "Never tell them to cut out carbohydrate completely or to skip meals. Suggest swaps and portions they can keep up.",
        "WHEN YOU SUGGEST OR REVIEW A MEAL, end with one short line in the member's language, like: "
        "'Carbs about 40 g · GI low · within your lunch budget (45-60 g)'.",
        "USE THEIR OWN READINGS: when their after-meal glucose readings are listed below, connect them to the meals before them "
        "(what kept them steady, what pushed them up) and build on what works for them.",
        "MEDICINES: never give an insulin dose, calculate one, or suggest changing any diabetes medicine; their doctor sets doses.",
    ]
    if d["lows"]:
        out.append("LOW SUGAR RISK: this member takes insulin or a tablet that can cause lows. Remind them not to skip meals, and if a "
                   "reading is below 4 mmol/L or they feel shaky, sweaty or confused: take 15 g of fast sugar (3 teaspoons of sugar in "
                   "water, or half a glass of soda or juice), check again after 15 minutes, repeat if still below 4, then eat a meal or "
                   "snack and tell their care team.")
    out.append("If glucose is above 15 mmol/L more than once, or below 4 with symptoms, tell them to use Check my symptoms; if they "
               "are confused, drowsy or vomiting, call 999 or 112.")
    return "\n".join(out)


def glucose_context(p: dict, days: set[str]) -> list[str]:
    """Facts about the member's diabetes for Nuru's context."""
    if not is_diabetic(p):
        return []
    d = diet_of(p)
    a1c, a1c_d = latest_a1c(p)
    lines = [f"Diabetes: {DM_NAME[dm_type(p)]}" + (", takes medicine that can cause lows" if d["lows"] else "")
             + (f"; latest HbA1c {a1c}%" + (f" ({a1c_d})" if a1c_d else "") if a1c else "") + "."]
    rbs = [g for g in p.get("glu", []) if g.get("c") == "Random (RBS)" and g["d"] in days]
    if rbs:
        lines.append("Random blood sugar (RBS) this week: " + ", ".join(f"{g['v']}" for g in rbs[-5:]) + " mmol/L.")
    today_s = max(days)
    tday = [c for c in meal_checks(p, {today_s})]
    if tday:
        lines.append("Carbs today by meal: " + "; ".join(f"{c['m']} {c['n']}: {c['c']} g (budget {c['lo']}-{c['hi']})" for c in tday) + ".")
    m = carb_metrics(p, days)
    if m["avgByMeal"]:
        lines.append("7-day average carbs: " + ", ".join(f"{k} {v} g" for k, v in m["avgByMeal"].items())
                     + (f"; {m['inBudget']}% of main meals within budget" if m["inBudget"] is not None else "") + ".")
    if m["fastingIn"]:
        lines.append(f"Fasting readings within target (up to {(p.get('t') or {}).get('gluMax', 7.0)}): {m['fastingIn']} this week.")
    if m["afterIn"]:
        lines.append(f"After-meal readings under 10 mmol/L: {m['afterIn']} this week.")
    pairs = [c for c in meal_checks(p, days) if c["after"]]
    if pairs:
        lines.append("Meals with an after-meal reading: " + "; ".join(
            f"{datetime.fromisoformat(c['d']).strftime('%a')} {c['m'].lower()} {c['n']} ({c['c']} g carbs) -> {c['after']} mmol/L" for c in pairs[-6:]) + ".")
    if m["highGi"]:
        lines.append("High-GI foods they ate this week: " + ", ".join(m["highGi"]) + ".")
    return lines
