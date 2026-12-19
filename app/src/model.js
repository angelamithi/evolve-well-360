// Shared helpers: dates, escaping, and the member record the screens use.
import KFOODS from './kenya-foods.json';
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const pad = n => String(n).padStart(2, '0');
export const ds = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const today = () => ds(new Date());
export const ago = n => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - n); return ds(d); };
export const addD = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return ds(d); };
export const diff = (a, b) => Math.round((pd(a) - pd(b)) / 864e5);
export const fmt = s => pd(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
export const clock = () => new Date().toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
export const last = a => a[a.length - 1];
export const kes = n => 'KES ' + Number(n).toLocaleString('en-KE');

export const RANK = { essential: 0, plus: 1, premier: 2 };
export const has = (p, plan) => RANK[p.plan || 'essential'] >= RANK[plan];

const sortD = (a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : (a.ts || 0) - (b.ts || 0));

// Build the member record from stored pieces. Same shape for both stores.
export function assemble(id, prof, logs, day, msgs, journal = [], notes = [], therapy = [], daysMap = null) {
  const by = t => logs.filter(l => l.type === t).sort(sortD);
  const jm = Object.fromEntries(journal.map(j => [j.d, j.text]));
  const done = day?.done || [];
  return {
    id, ...prof,
    t: { kcal: 1800, steps: 8000, water: 8, goal: 70, gluMax: 7.0, move: 150, ...(prof.t || {}) },
    mods: prof.mods || ['weight'],
    tasks: (prof.tasks || []).map(text => ({ text, done: done.includes(text) })),
    meds: prof.meds || [], wplan: prof.wplan || [], diet: dietOf(prof),
    activity: daysMap ? Object.entries(daysMap).filter(([d]) => diff(today(), d) < 30).sort().map(([d, x]) => ({ d, steps: x.steps || 0, active: x.active || 0, src: x.src || 'manual' })) : [],
    stepsSrc: day?.src || 'manual',
    w: by('w'), glu: by('glu'), a1c: by('a1c'), sym: by('sym'), food: by('food'), work: by('work'),
    mood: by('mood').map(m => ({ ...m, n: jm[m.d] || '' })), scr: by('scr'), tri: by('tri'),
    steps: day?.steps || 0, water: day?.water || 0, done,
    msgs: (msgs || []).slice().sort((a, b) => (a.ts || 0) - (b.ts || 0)),
    notes: notes.slice().sort(sortD), therapy: therapy.slice().sort(sortD)
  };
}

export const tot = p => p.food.filter(f => f.d === today()).reduce((s, f) => ({ k: s.k + f.k, p: s.p + f.p, c: s.c + f.c, f: s.f + f.f }), { k: 0, p: 0, c: 0, f: 0 });
export const weekMin = p => p.work.filter(w => diff(today(), w.d) < 7).reduce((s, w) => s + w.m, 0);
export const lastMood = p => last(p.mood);
export const GLU_KINDS = ['Fasting', 'After meal', 'Random (RBS)', 'Bedtime'];
export const hiG = (p, x) => x.v > (x.c === 'Fasting' ? p.t.gluMax : x.c === 'Random (RBS)' ? 11.1 : 10);
// The newest HbA1c: from the HbA1c readings, else the value the care team typed into the diabetes profile.
export const latestA1c = p => { const l = last(p.a1c || []); return l ? { v: l.v, d: l.d, by: l.by || '' } : p.diet?.a1c ? { v: p.diet.a1c, d: p.diet.a1cD || '', by: '' } : null; };
export const bmi = p => p.w.length ? (last(p.w).kg / ((p.height / 100) ** 2)).toFixed(1) : '–';

export function score(p) {
  const k = tot(p).k, t = p.t.kcal, lm = lastMood(p), w0 = p.w[0], wl = last(p.w);
  const v = {
    Nutrition: k ? Math.max(0, 100 - Math.abs(k - t * .6) / t * 150) : 30,
    Movement: Math.min(100, weekMin(p) / p.t.move * 60 + p.steps / p.t.steps * 40),
    Mind: lm ? lm.v * 20 : 50,
    Sleep: lm ? Math.min(100, lm.sl / 7.5 * 100) : 50,
    Body: w0 ? Math.min(100, Math.max(10, (w0.kg - wl.kg) / Math.max(1, w0.kg - p.t.goal) * 100)) : 50
  };
  const o = Object.fromEntries(Object.entries(v).map(([a, b]) => [a, Math.round(b)]));
  const low = Object.entries(o).sort((a, b) => a[1] - b[1])[0][0];
  return { parts: o, all: Math.round(Object.values(o).reduce((a, b) => a + b, 0) / 5), low };
}

export function cycleInfo(c) {
  if (!c || !c.last) return null;
  const T = today(); let n = c.last;
  while (diff(T, n) >= c.len) n = addD(n, c.len);
  const next = addD(n, c.len), ov = addD(next, -14), day = diff(T, n) + 1;
  const ph = day <= (c.per || 5) ? 'Period' : diff(ov, T) > 5 ? 'Follicular phase' : Math.abs(diff(T, ov)) <= 1 ? 'Ovulation' : diff(T, ov) < 0 ? 'Fertile window' : 'Luteal phase';
  return { start: n, next, ov, day, ph, fw: [addD(ov, -5), addD(ov, 1)] };
}

export function screens(p) {
  const a = p.age, f = p.sex === 'F', r = [['Blood pressure', 'Every year']];
  if (a >= 35) r.push(['Blood sugar (HbA1c)', 'Every 1 to 3 years']);
  if (f && a >= 25 && a <= 65) r.push(['Cervical screening (HPV / Pap)', 'Every 3 to 5 years']);
  if (f) r.push(['Breast self-check', 'Monthly'], ['Clinical breast exam', 'Every year']);
  if (f && a >= 40) r.push(['Mammogram', 'Every 1 to 2 years']);
  if (f && a >= 45) r.push(['Bone health review', 'At menopause']);
  if (!f && a >= 45) r.push(['Prostate check', 'Discuss with doctor']);
  if (a >= 45) r.push(['Colorectal screening', 'Discuss with doctor']);
  return r;
}

// Flags shown to clinicians. The server computes the same flags (backend/app/logic.py).
export function flags(p) {
  const T = today(), f = [], g = p.glu.filter(x => x.c === 'Fasting').slice(-5), hi = g.filter(x => x.v > p.t.gluMax).length;
  const t = last(p.tri), s = last(p.scr), lm = p.mood.slice(-3);
  if (t && diff(T, t.d) < 3 && t.lvl !== 'Self-care') f.push(['r', 'Triage: ' + t.lvl]);
  if (s && (s.phq >= 3 || s.gad >= 3)) f.push(['r', 'Mood screen positive']);
  if (lm.length === 3 && lm.every(m => m.v <= 2)) f.push(['w', 'Low mood 3 days running']);
  if (p.mods.includes('glucose') && hi >= 3) f.push(['r', `Fasting glucose high ${hi} of last ${g.length}`]);
  const ll = [last(p.w)?.d, last(p.glu)?.d, last(p.sym)?.d, last(p.mood)?.d, last(p.food)?.d].filter(Boolean).sort().pop();
  const gap = ll ? diff(T, ll) : 99;
  if (gap >= 4) f.push(['r', gap > 60 ? 'No logs yet' : `No logs for ${gap} days`]);
  if (p.msgs.length && last(p.msgs).from === 'me') f.push(['w', 'Unanswered message']);
  if ((p.next || 'Not booked') === 'Not booked' && p.plan !== 'essential') f.push(['w', 'No follow-up booked']);
  const a1 = last(p.a1c || []);
  if (a1 && a1.v >= 8) f.push(['r', `HbA1c ${a1.v}%`]); else if (a1 && a1.v >= 7) f.push(['w', `HbA1c ${a1.v}%`]);
  const rbs = last(p.glu.filter(x => x.c === 'Random (RBS)'));
  if (rbs && rbs.v >= 11.1 && diff(today(), rbs.d) <= 7) f.push(['w', `Random sugar ${rbs.v}`]);
  const synced = (p.activity || []).filter(a => a.src !== 'manual');
  if (synced.length >= 3 && synced.slice(-3).every(a => a.steps < p.t.steps * .3)) f.push(['w', 'Low activity 3 days']);
  const w = p.w.slice(-4); if (w.length > 1 && w[0].kg - last(w).kg >= 1) f.push(['k', 'Losing weight steadily']);
  return f;
}
export const decFlags = f => (f || []).map(s => Array.isArray(s) ? s : String(s).split('|'));
export const urgency = fl => fl.reduce((s, f) => s + (f[0] === 'r' ? 3 : f[0] === 'w' ? 1 : 0), 0);

// Kenyan foods with carbs per usual portion and an approximate GI band (L <55, M 55-69, H 70+). Shared with the server
// (backend/app/data/kenya_foods.json). Each row: [label, kcal, protein, carbs, fat, gi, Swahili / local name].
export const FOODS = KFOODS.map(f => [f.n, f.k, f.p, f.c, f.f, f.gi, f.sw]);
export const MEALS = ['Breakfast', 'Lunch', 'Supper', 'Snacks'];
export const WORK = [['Brisk walk', 30, 'Low impact'], ['Home strength', 25, 'Squats, wall push-ups, bands'], ['Knee-friendly cardio', 20, 'Seated and standing'], ['Yoga for sleep', 15, 'Calm evening stretch'], ['Dance cardio', 30, 'Afrobeat, moderate'], ['Pelvic floor & core', 10, 'After birth and menopause']];
export const MOODS = [['Low', '#b8361f'], ['Down', '#d9803c'], ['Okay', '#c9a400'], ['Good', '#4fa97c'], ['Great', '#1f7a4d']];
export const TRI = [['Chest pain or pressure', 3], ['Severe trouble breathing', 3], ['Face drooping, arm weakness or slurred speech', 3], ['Fainting or confusion', 3], ['Heavy bleeding, or any bleeding in pregnancy', 3], ['Thoughts of harming myself', 4], ['Blood sugar above 15 more than once, or below 4', 2], ['Fever for more than 3 days', 2], ['Vomiting and cannot keep fluids down', 2], ['Burning when passing urine', 2], ['Severe new headache', 2], ['Cough, cold or sore throat', 1], ['Tiredness or low energy', 1], ['Bloating or constipation', 1], ['Mild joint or back pain', 1]];
export const foodEntry = (m, i) => { const f = FOODS[i]; return { m, n: f[0], k: f[1], p: f[2], c: f[3], f: f[4], gi: f[5] }; };

// Food totals for one day, and a week (Sunday to Saturday) offset back from this week.
export const dayTot = (p, d) => p.food.filter(f => f.d === d).reduce((s, f) => ({ k: s.k + (f.k || 0), p: s.p + (f.p || 0), c: s.c + (f.c || 0), f: s.f + (f.f || 0), n: s.n + 1 }), { k: 0, p: 0, c: 0, f: 0, n: 0 });
export function weekDays(off = 0) {
  const t = pd(today()); t.setDate(t.getDate() - t.getDay() - 7 * off);
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(t); d.setDate(t.getDate() + i); return ds(d); });
}
export const macroTargets = p => ({ k: p.t.kcal, p: Math.round(p.t.kcal * .3 / 4), c: Math.round(p.t.kcal * .4 / 4), f: Math.round(p.t.kcal * .3 / 9) });
export const timeOf = ts => ts > 1e12 ? new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';

// Weeks for the workout plan run Monday to Sunday; plan days are 0 (Mon) to 6 (Sun).
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export function monWeek(off = 0) {
  const t = pd(today()); t.setDate(t.getDate() - ((t.getDay() + 6) % 7) - 7 * off);
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(t); d.setDate(t.getDate() + i); return ds(d); });
}
export const stepsOn = (p, d) => (p.activity || []).find(a => a.d === d)?.steps ?? (d === today() ? p.steps : 0);
// Plan items for this week with whether a workout was logged that day.
export function planWeek(p) {
  const wk = monWeek();
  return (p.wplan || []).slice().sort((a, b) => a.day - b.day).map(x => ({ ...x, d: wk[x.day], done: p.work.some(w => w.d === wk[x.day]) }));
}

/* ---------- diabetes-aware, personal nutrition (mirrors backend/app/diabetes.py) ---------- */
export const DM = { none: 'No diabetes', type1: 'Type 1 diabetes', type2: 'Type 2 diabetes', prediabetes: 'Prediabetes', gestational: 'Diabetes in pregnancy', unspecified: 'Blood sugar care' };
export const LANGS = { en: 'English', sw: 'Kiswahili', mix: 'English & Kiswahili mix' };
export const DEFAULT_CARBS = { Breakfast: [30, 45], Lunch: [45, 60], Supper: [45, 60], Snacks: [15, 20] };
export const GI = { L: ['Low GI', 'k'], M: ['Medium GI', 'w'], H: ['High GI', 'r'] };
export function dietOf(prof) {
  const d = { dm: 'none', lows: false, a1c: null, a1cD: '', guide: '', lang: 'mix', likes: '', avoid: '', budget: 'any', ...(prof.diet || {}) };
  d.carbs = { ...DEFAULT_CARBS, ...(d.carbs || {}) };
  return d;
}
export const isDiabetic = p => p.diet.dm !== 'none' || p.mods.includes('glucose');
export const dmType = p => p.diet.dm !== 'none' ? p.diet.dm : 'unspecified';
export const budgetOf = (p, m) => p.diet.carbs[m] || DEFAULT_CARBS.Snacks;
const words = s => new Set((String(s).toLowerCase().match(/[a-z]+/g) || []).filter(w => !['with', 'and', 'na', 'a', 'of', 'the', 'cup', 'piece', 'medium', 'fried', 'stew'].includes(w)));
export function giOf(name) {
  const w = words(name); if (!w.size) return null;
  let best = null, sc = [0, 0];
  for (const f of KFOODS) {
    const fw = new Set([...words(f.n.split(',')[0]), ...words(f.sw)]), o = [...w].filter(x => fw.has(x)).length, s = [o / w.size, o / Math.max(1, fw.size)];
    if (s[0] > sc[0] || (s[0] === sc[0] && s[1] > sc[1])) { best = f; sc = s; }
  }
  return best && sc[0] >= .5 ? best.gi : null;
}
// A meal's GI band, weighted towards its carbohydrate: the worst band among items with 15 g of carbs or more.
export const mealGi = items => { const b = items.filter(i => (i.carbs || 0) >= 15).map(i => i.gi || 'L'); return b.includes('H') ? 'H' : b.includes('M') ? 'M' : 'L'; };
// Each meal with its carbs, the care team's budget and the after-meal reading logged 30 min to 3 h later.
export function mealChecks(p, days) {
  const after = p.glu.filter(g => g.c === 'After meal' && g.ts > 1e12);
  return p.food.filter(f => days.includes(f.d)).map(f => {
    const [lo, hi] = budgetOf(p, f.m || 'Snacks'), c = Math.round(f.c || 0);
    const g = f.ts > 1e12 ? after.find(x => x.ts - f.ts >= 30 * 60e3 && x.ts - f.ts <= 3 * 36e5) : null;
    return { id: f.id, d: f.d, m: f.m || 'Meal', n: f.n || '', c, lo, hi, over: c > hi, big: c > 75, gi: f.gi || giOf(f.n), after: g ? g.v : null };
  });
}
export function carbMetrics(p, days) {
  const ch = mealChecks(p, days), main = ch.filter(c => c.m !== 'Snacks'), glu = p.glu.filter(g => days.includes(g.d));
  const fa = glu.filter(g => g.c === 'Fasting'), af = glu.filter(g => g.c === 'After meal'), per = {}, hg = {};
  for (const m of MEALS) { const cs = ch.filter(c => c.m === m).map(c => c.c); if (cs.length) per[m] = Math.round(cs.reduce((a, b) => a + b, 0) / cs.length); }
  ch.filter(c => c.gi === 'H').forEach(c => { hg[c.n] = (hg[c.n] || 0) + 1; });
  return {
    meals: ch.length, inBudget: main.length ? Math.round(100 * main.filter(c => !c.over).length / main.length) : null, avgByMeal: per,
    fasting: fa.length ? [fa.filter(g => g.v <= p.t.gluMax).length, fa.length] : null, afterIn: af.length ? [af.filter(g => g.v < 10).length, af.length] : null,
    highGi: Object.keys(hg).sort((a, b) => hg[b] - hg[a]).slice(0, 3), spikes: ch.filter(c => c.after >= 10).slice(-4), steady: ch.filter(c => c.after && c.after < 8).slice(-3), checks: ch
  };
}
