import './styles.css';
import { Capacitor } from '@capacitor/core';
import { PLANS, CLINIC } from './config.js';
import { createStore } from './store.js';
import { scanMeal, coachReply, weeklyInsights } from './ai.js';
import { getPhoto, thumb } from './camera.js';
import * as health from './health.js';
import { ruler, initRulers } from './ruler.js';
import {
  esc, pad, pd, today, ago, addD, diff, fmt, last, kes, has, tot, weekMin, lastMood, hiG, GLU_KINDS, latestA1c, bmi, score, cycleInfo, screens,
  flags, urgency, decFlags, dayTot, weekDays, macroTargets, timeOf, DAYS, monWeek, stepsOn, planWeek, FOODS,
  DM, LANGS, GI, isDiabetic, dmType, budgetOf, mealGi, mealChecks, carbMetrics, MEALS, WORK, MOODS, TRI, foodEntry
} from './model.js';

const $ = id => document.getElementById(id);
// Same code, two front doors: index.html is the members' phone app, dashboard.html is the clinicians' web dashboard.
const DASH = document.documentElement.dataset.app === 'dashboard';
const DASH_URL = 'the Evolve Well clinician dashboard on your computer';
const root = $('app');
let store, user, role, p, members = [], sel = null, curSheet = null, bTimer, scanItems = [], lastScan = null;
const S = { tab: 'home', sub: 'food', metric: 'kg', meal: 'Lunch', dtab: 'over', openMeal: null, allTasks: false, foodView: 'day', weekOff: 0, coach: 'home', coachMsgs: null, coachBusy: false, ins: null, insBusy: false };

/* ---------- small helpers ---------- */
const I = d => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const IC = { move: '<circle cx="14" cy="4" r="2"/><path d="M10 21l2-6 3 3v3M6 12l3-4 4 1 3 4M9 8l-1 5"/>', home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>', track: '<path d="M3 12h4l3-8 4 16 3-8h4"/>', mind: '<path d="M12 20s-7-4.4-7-9.6A4 4 0 0 1 12 8a4 4 0 0 1 7 2.4C19 15.6 12 20 12 20z"/>', her: '<circle cx="12" cy="9" r="5"/><path d="M12 14v7M9 18h6"/>', care: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>', tri: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>', cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', chat: '<path d="M21 12a8 8 0 0 1-11.5 7.2L4 21l1.8-5.5A8 8 0 1 1 21 12z"/>', pill: '<rect x="3" y="9" width="18" height="6" rx="3" transform="rotate(-45 12 12)"/><path d="M9.5 9.5l5 5"/>', star: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>', wind: '<path d="M3 8h11a3 3 0 1 0-3-3M3 16h15a3 3 0 1 1-3 3M3 12h18"/>', list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.5M4 12h.5M4 18h.5"/>', scale: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 10a4 4 0 0 1 6 0l-2 2"/>', drop: '<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/>', sh: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>', gt: '<path d="M9 6l6 6-6 6"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>', cam: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="4"/>', plus: '<path d="M12 5v14M5 12h14"/>', coach: '<path d="M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4z"/><path d="M18.5 14.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>', chart: '<path d="M4 19V5M4 19h16M8 15l4-5 3 3 5-6"/>', fire: '<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-3 2-4 2-7 1 1 2 2 3 2 0-2 0-3 0-5z"/>', back: '<path d="M15 6l-6 6 6 6"/>', send: '<path d="M4 12l16-8-6 16-2-7z"/>', food: '<path d="M7 3v8M4 3v5a3 3 0 0 0 6 0V3M7 11v10M17 3c-2 2-3 5-3 8h3v10"/>', run: '<circle cx="14" cy="4" r="2"/><path d="M10 21l2-6 3 3v3M6 12l3-4 4 1 3 4M9 8l-1 5"/>', glass: '<path d="M6 3h12l-2 18H8z"/><path d="M7 9h10"/>', steps: '<path d="M8 14c-2 0-3-2-3-5s1-5 3-5 3 2 3 5-1 5-3 5zM16 20c-2 0-3-2-3-5s1-5 3-5 3 2 3 5-1 5-3 5z"/>' };
const li = (ic, title, sub, attrs) => `<button class="li" ${attrs}><span class="ic">${I(IC[ic])}</span><span>${title}${sub ? `<small>${sub}</small>` : ''}</span><span class="gt">${I(IC.gt)}</span></button>`;
function toast(t) { document.querySelectorAll('.toast').forEach(x => x.remove()); const n = document.createElement('div'); n.className = 'toast'; n.textContent = t; document.body.appendChild(n); setTimeout(() => n.remove(), 3500); }
let authEmail = '';
const errText = e => (e && e.message) || 'Something went wrong';
const HELP = `<p class="help">In danger or thinking of harming yourself? Call <b>999 / 112</b>, or Kenya Red Cross <b>1199</b> (free, 24/7). Befrienders Kenya: 0722 178 177.</p>`;
// [name, colour, initials, plan needed, what they do for the member]
const TEAM = [['Doctor', '#023330', 'DR', 'plus', 'Treats and prescribes'], ['Nutritionist', '#8a6512', 'NU', 'plus', 'Reviews your food and Nuru'], ['Psychologist', '#b0386c', 'PS', 'premier', 'Talk therapy'], ['Fitness coach', '#2f6fb5', 'FC', 'essential', 'Your exercise plan']];
const ROLE_NAME = { doctor: 'Doctor', psychologist: 'Psychologist', nutritionist: 'Nutritionist', fitness: 'Fitness coach', admin: 'Clinic' };

// Upcoming bookable times: next working days. Replace with the clinic's real calendar (see README).
function slots(times, n = 4) {
  const out = []; const d = new Date(); d.setHours(12);
  while (out.length < n) { d.setDate(d.getDate() + 1); if (d.getDay() === 0) continue; for (const t of times) if (out.length < n) out.push(d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + ', ' + t); }
  return out;
}

function chart(svg, pts, col, band) {
  if (!svg) return;
  const draw = () => {
    const W = svg.clientWidth || 300, H = svg.clientHeight || 160, L = 34, B = 22, T = 10, R = 10;
    if (!pts.length) { svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="var(--mute)" font-size="13">No entries yet</text>`; return; }
    const ys = pts.map(q => q.y).concat(band || []), mn = Math.min(...ys), mx = Math.max(...ys), r = (mx - mn) || 1, lo = mn - r * .15, hi = mx + r * .15;
    const X = i => L + (pts.length < 2 ? (W - L - R) / 2 : i * (W - L - R) / (pts.length - 1)), Y = v => T + (hi - v) * (H - T - B) / (hi - lo);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = (band ? `<rect x="${L}" width="${W - L - R}" y="${Y(band[1])}" height="${Y(band[0]) - Y(band[1])}" fill="var(--ok)" opacity=".1"/>` : '')
      + [hi - (hi - lo) * .15, lo + (hi - lo) * .15].map(v => `<text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="var(--mute)">${v.toFixed(1)}</text>`).join('')
      + `<path d="${pts.map((q, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(q.y).toFixed(1)).join('')}" fill="none" stroke="${col}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${X(pts.length - 1)}" cy="${Y(last(pts).y)}" r="5" fill="${col}"/>`
      + `<text x="${L}" y="${H - 4}" font-size="11" fill="var(--mute)">${esc(pts[0].l)}</text><text x="${W - R}" y="${H - 4}" font-size="11" text-anchor="end" fill="var(--mute)">${esc(last(pts).l)}</text>`;
  };
  const ro = new ResizeObserver(draw); ro.observe(svg); draw();
}
const ring = (v, max, col, label, bg) => { const pc = Math.max(0, Math.min(1, v / max)), C = 2 * Math.PI * 38; return `<div class="ring"><svg viewBox="0 0 88 88"><circle cx="44" cy="44" r="38" fill="none" stroke="${bg}" stroke-width="7"/><circle cx="44" cy="44" r="38" fill="none" stroke="${col}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${C * pc} ${C}"/></svg><b>${label}</b></div>`; };
const lockRow = (need, what) => `<div class="card" style="text-align:center"><p style="margin:0">${what} comes with the <b>${PLANS[need].n}</b> plan. Your membership is managed by ${esc(CLINIC.name)}.</p></div>`;

/* ---------- sign in ---------- */
function showAuth(mode = 'in', err = '', info = '') {
  closeS();
  const demo = store.demo;
  root.innerHTML = `<div class="auth"><div>
  <img class="logo" src="./logo.png" alt="Evolve Well Healthcare">
  <h1>${mode === 'up' ? 'Create your account' : mode === 'reset' || mode === 'code' ? 'Reset password' : DASH ? 'Clinician dashboard' : 'Welcome'}</h1>
  <p>${DASH ? 'Sign in with the account the clinic gave you.' : "Body, food, mind and women's health, with your care team."}</p>
  ${demo ? `<div class="info">Demo mode: not connected to the Evolve Well server yet. Sign-in uses sample data on this device.</div>
   ${DASH ? `<button class="btn" data-demo="demo-doctor">Try as a doctor</button>
   <button class="btn o" style="margin-top:10px" data-demo="demo-psych">Try as a psychologist</button>
   <button class="btn o" style="margin-top:10px" data-demo="demo-nutri">Try as a nutritionist</button>
   <button class="btn o" style="margin-top:10px" data-demo="demo-fit">Try as a fitness coach</button>` : `<button class="btn g" data-demo="demo-member">Try the app</button>`}
   <button class="link" style="width:100%;margin-top:10px" data-resetdemo="1">Reset sample data</button>
   <p class="fine" style="margin-top:6px">${DASH ? '<a href="./index.html">Open the members\' app demo</a>' : '<a href="./dashboard.html">Clinicians: open the web dashboard demo</a>'}</p>` : `
  <form id="fauth" class="box">
   <label for="ae">Email</label><input id="ae" type="email" autocomplete="email" required value="${esc(authEmail)}">
   ${mode === 'code' ? `<label for="acd">Code from the email</label><input id="acd" inputmode="numeric" autocomplete="one-time-code" minlength="6" maxlength="12" required>` : ''}
   ${mode !== 'reset' ? `<label for="ap">${mode === 'code' ? 'New password' : 'Password'}</label><input id="ap" type="password" autocomplete="${mode === 'in' ? 'current-password' : 'new-password'}" minlength="8" required>` : ''}
   ${mode === 'up' ? `<label class="opt"><input type="checkbox" id="ac" required> <span>I agree to the <a href="${CLINIC.termsUrl}" target="_blank" rel="noopener">terms</a> and <a href="${CLINIC.privacyUrl}" target="_blank" rel="noopener">privacy policy</a>, and consent to ${esc(CLINIC.name)} clinicians processing my health information to provide my care.</span></label>` : ''}
   <button class="btn g" style="margin-top:18px">${mode === 'up' ? 'Create account' : mode === 'reset' ? 'Email me a code' : mode === 'code' ? 'Set new password' : 'Sign in'}</button>
  </form>
  ${err ? `<div class="err" role="alert">${esc(err)}</div>` : ''}${info ? `<div class="info" role="status" style="margin-top:12px">${esc(info)}</div>` : ''}
  <div class="row sp" style="margin-top:10px">
   ${mode === 'in' ? (DASH ? '<span></span>' : '<button class="link" data-mode="up">Create account</button>') + '<button class="link" data-mode="reset">Forgot password?</button>' : '<button class="link" data-mode="in">Back to sign in</button>'}
  </div>`}
  <p class="fine">Not for emergencies. In an emergency call 999 or 112.</p>
  </div></div>`;
  root.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.demo) store.signInAs(b.dataset.demo);
    if (b.dataset.resetdemo) { store.resetDemo(); toast('Sample data reset'); }
    if (b.dataset.mode) showAuth(b.dataset.mode);
  };
  const f = $('fauth');
  if (f) f.onsubmit = async e => {
    e.preventDefault(); const em = $('ae').value.trim(), pw = $('ap')?.value; authEmail = em;
    const btn = f.querySelector('button'); btn.disabled = true;
    try {
      if (mode === 'in') await store.signIn(em, pw);
      else if (mode === 'up') await store.signUp(em, pw);
      else if (mode === 'code') await store.resetWithCode(em, $('acd').value.trim(), pw);
      else { await store.reset(em); authEmail = em; showAuth('code', '', 'If that email has an account, a code is on its way. It expires in 30 minutes.'); }
    } catch (x) { showAuth(mode, errText(x)); }
  };
}

/* ---------- first-time profile ---------- */
function showOnboard() {
  root.innerHTML = `<div class="auth"><div>
  <img class="logo" src="./logo.png" alt="" style="width:100px">
  <h1>About you</h1><p>This sets up your programme. Your care team can adjust it.</p>
  <form id="fon" class="box">
   <label for="on">Your name</label><input id="on" required autocomplete="name">
   <div class="tg"><div><label for="oa">Age</label><input id="oa" type="number" min="16" max="100" required></div>
   <div><label for="os">Sex</label><select id="os"><option value="F">Female</option><option value="M">Male</option></select></div>
   <div><label for="oh">Height (cm)</label><input id="oh" type="number" min="120" max="220" required></div>
   <div><label for="ow">Weight (kg)</label><input id="ow" type="number" step="0.1" min="30" max="300" required></div>
   <div><label for="og">Goal weight (kg)</label><input id="og" type="number" step="0.1" min="30" max="300"></div></div>
   <label>What would you like help with?</label>
   ${[['weight', 'Weight and nutrition'], ['glucose', 'Diabetes or blood sugar'], ['women', "Women's health (cycle, pregnancy, menopause)"], ['mind', 'Stress, mood or sleep']].map(([k, n], i) => `<label class="opt"><input type="checkbox" data-focus="${k}" ${i === 0 ? 'checked' : ''}> ${n}</label>`).join('')}
   <button class="btn g" style="margin-top:18px">Start</button>
  </form>
  <button class="link" style="width:100%;margin-top:10px" id="out">Sign out</button></div></div>`;
  $('out').onclick = () => store.signOut();
  $('fon').onsubmit = async e => {
    e.preventDefault();
    const fx = [...root.querySelectorAll('[data-focus]:checked')].map(c => c.dataset.focus);
    const sex = $('os').value, kg = +$('ow').value;
    const mods = ['weight']; if (fx.includes('glucose')) mods.push('glucose'); if (fx.includes('mind')) mods.push('mind'); if (fx.includes('women') && sex === 'F') mods.push('meno');
    const names = { weight: 'Weight and nutrition', glucose: 'Blood sugar', women: "Women's health", mind: 'Mental wellbeing' };
    const prof = {
      name: $('on').value.trim(), age: +$('oa').value, sex, height: +$('oh').value,
      programme: fx.map(k => names[k]).join(', ') || 'General wellness',
      mods, t: { kcal: 1800, steps: 7000, water: 8, goal: +$('og').value || kg, gluMax: 7.0, move: 150 },
      cyc: sex === 'F' && fx.includes('women') ? { mode: 'cycle', last: today(), len: 28, per: 5 } : null,
      tasks: ['Drink 8 glasses of water', 'Walk 20 minutes', 'Log what you eat']
    };
    try { await store.createProfile(user.uid, prof, { kg, fat: 0, mus: 0, waist: 0 }); await enter(); } catch (x) { toast(errText(x)); }
  };
}

/* ---------- member app ---------- */
const mealNow = () => { const h = new Date().getHours(); return h < 11 ? 'Breakfast' : h < 16 ? 'Lunch' : h < 21 ? 'Supper' : 'Snacks'; };
const TITLES = { home: '', food: 'Nutrition', move: 'Fitness', coach: 'Nutrition coach', mind: 'Mind', her: 'Her health', care: 'Consult' };
const TABS = [['home', 'Home'], ['food', 'Nutrition'], ['move', 'Fitness'], ['mind', 'Mind'], ['her', 'Her health'], ['care', 'Consult']];
const V = {
  home() {
    const sc = score(p), k = tot(p);
    const stat = (v, sub, pc, col, act, lab) => `<div class="stat"><div class="row sp"><span class="num">${v}</span>${act ? `<button class="plus" data-act="${act}" aria-label="${lab}">+</button>` : ''}</div><small>${sub}</small><div class="mini"><i style="width:${Math.min(100, pc)}%;background:${col}"></i></div></div>`;
    return `<div class="hero"><span class="hello">Habari ${esc((p.name || '').split(' ')[0])}</span>
    <button class="score" data-open="score">${ring(sc.all, 100, '#c8902a', sc.all, '#eadfbf')}<span><span class="t">Your 360 score</span><span class="mute">Focus today: ${sc.low.toLowerCase()}</span><span class="more">See breakdown</span></span></button>
    <div class="stats">${stat(Math.round(k.k), 'of ' + p.t.kcal + ' kcal', k.k / p.t.kcal * 100, 'var(--gold)')}${stat((p.steps / 1000).toFixed(1) + 'k', 'of ' + p.t.steps / 1000 + 'k steps' + (p.stepsSrc !== 'manual' ? ' · synced' : ''), p.steps / p.t.steps * 100, 'var(--teal2)', p.stepsSrc === 'manual' ? 'steps' : '', 'Add 1,000 steps')}${stat(p.water, 'of ' + p.t.water + ' glasses', p.water / p.t.water * 100, '#2f6fb5', 'water', 'Add a glass of water')}</div></div>
    <div class="h"><h3>Your body</h3></div>
    ${T.body()}`;
  },
  food() { return T.food(); },
  move() { return T.move(); },
  mind() {
    const lm = lastMood(p), done = lm && lm.d === today();
    return `
    <div class="card"><h3>${done ? "Today's check-in" : 'How are you feeling?'}</h3>
    <div class="mood" style="margin-top:12px">${MOODS.map((m, i) => `<button data-mood="${i + 1}" aria-pressed="${!!(done && lm.v === i + 1)}" style="color:${m[1]}"><i style="background:${m[1]}"></i><span style="color:var(--ink)">${m[0]}</span></button>`).join('')}</div>
    <p class="mute sm" style="margin:12px 0 0">${done ? `Slept ${lm.sl} h${lm.n ? ' · note saved' : ''}. Tap a face to edit.` : 'Tap a face to add sleep and a note.'}</p></div>
    <div class="h"><h3>Last two weeks</h3><span class="mute">1 low · 5 great</span></div>
    <div class="card"><svg class="chart" id="c4" style="height:130px"></svg></div>
    <div class="h"><h3>Support</h3></div>
    <div class="card list">${li('list', 'Quick mood screen', '1 minute, 4 questions', 'data-open="screen"')}${li('wind', 'Box breathing', '2 minutes to calm down', 'data-open="breath"')}${li('mind', 'Psychologist', has(p, 'premier') ? esc(!p.psyNext || p.psyNext === 'Not booked' ? 'Book a video session' : p.psyNext) : 'Premier plan', 'data-open="psy"')}</div>${HELP}`;
  },
  her() {
    if (p.sex !== 'F') return `<div class="card list">${screens(p).map(s => `<div class="res"><span>${s[0]}</span><span class="mute sm">${s[1]}</span></div>`).join('')}</div>`;
    if (!has(p, 'plus')) return `` + lockRow('plus', "The women's health programme") + `<div class="card list" style="margin-top:16px">${li('sh', 'Screenings for you', screens(p).length + ' checks for age ' + p.age, 'data-open="screens"')}</div>`;
    const c = p.cyc || { mode: 'cycle', last: today(), len: 28, per: 5 }, mode = c.mode;
    let h = `<div class="seg2">${[['cycle', 'Cycle'], ['preg', 'Pregnancy'], ['meno', 'Menopause']].map(([k, n]) => `<button data-mode="${k}" aria-pressed="${mode === k}">${n}</button>`).join('')}</div>`;
    if (mode === 'cycle') {
      const ci = cycleInfo(c), start = addD(today(), -pd(today()).getDay());
      h += `<div class="card"><div class="row sp" style="align-items:flex-start"><div><span class="mute sm">Cycle day</span><span class="num" style="font-size:42px;display:block;color:var(--rose)">${ci.day}</span></div><div style="text-align:right"><span class="pill p">${ci.ph}</span><p class="mute sm" style="margin:8px 0 0">Next period ${fmt(ci.next)}</p></div></div>
      <div class="cal" style="margin-top:14px">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(d => `<span class="mute sm" style="aspect-ratio:auto">${d}</span>`).join('')}${Array.from({ length: 28 }, (_, i) => { const d = addD(start, i); const inP = x => diff(d, x) >= 0 && diff(d, x) < (c.per || 5); const isF = diff(d, ci.fw[0]) >= 0 && diff(d, ci.fw[1]) <= 0; return `<span class="${inP(ci.start) || inP(ci.next) ? 'pd' : isF ? 'fw' : ''} ${d === ci.ov ? 'ov' : ''} ${d === today() ? 'td' : ''}">${pd(d).getDate()}</span>`; }).join('')}</div>
      <p class="mute sm" style="margin:12px 0 0">Dark pink: period · light pink: fertile window · ring: likely ovulation. Not a method of contraception.</p></div>`;
    }
    if (mode === 'preg') {
      const wk = Math.floor(diff(today(), c.last) / 7);
      h += `<div class="card" style="text-align:center"><span class="mute sm">You are</span><span class="num" style="font-size:40px;display:block;color:var(--rose)">${wk} weeks</span><span class="mute">Due about ${fmt(addD(c.last, 280))} · trimester ${wk < 14 ? 1 : wk < 28 ? 2 : 3}</span></div>
      <div class="h"><h3>This trimester</h3></div><div class="card list">${['Antenatal visits on schedule', 'Folic acid and iron daily', 'Gentle walking and pelvic floor exercises', 'Glucose screening at 24 to 28 weeks'].map(x => `<div class="res"><span>${x}</span></div>`).join('')}</div>
      <p class="help">Heavy bleeding, severe headache, blurred vision or less baby movement: go to hospital or call <b>999 / 112</b>.</p>`;
    }
    if (mode === 'meno') { const s = last(p.sym); h += `<div class="card"><div class="row sp"><h3>Hot flashes</h3><span class="mute sm">${s && s.d === today() ? 'today ' + s.hot + '/10' : 'not logged today'}</span></div><svg class="chart" id="c5" style="height:130px;margin-top:8px"></svg></div>`; }
    h += `<div class="card list" style="margin-top:16px">${mode === 'meno' ? li('drop', 'Daily check-in', 'Hot flashes, sleep, mood', 'data-open="meno"') : li('cal', mode === 'preg' ? 'Last period date' : 'Log period', 'Keeps predictions accurate', 'data-open="cycle"')}${li('sh', 'Screenings for you', screens(p).length + ' checks for age ' + p.age, 'data-open="screens"')}</div>`;
    return h;
  },
  care() {
    if (S.coach === 'chat') return coachChat();
    if (S.coach === 'insights') return coachInsights();
    const lm = last(p.msgs);
    return `
    <div class="card"><h3>Your care team</h3><div class="team" style="margin-top:12px">${TEAM.map(t => `<div class="${has(p, t[3]) ? '' : 'lock'}"><div class="av" style="background:${t[1]}">${t[2]}</div><b>${t[0]}</b><small>${has(p, t[3]) ? t[4] : PLANS[t[3]].n + ' plan'}</small></div>`).join('')}</div></div>
    <div class="h"><h3>Nutrition</h3><span class="aip">${I(IC.coach)} AI-powered</span></div>
    <div class="card list">
    ${li('coach', 'Nuru, your nutrition coach', 'Ask what to eat, meal ideas, eating out', 'data-coach="chat"')}
    ${li('chart', 'Nutrition insights', 'Your week reviewed, with simple food swaps', 'data-coach="insights"')}</div>
    <div class="h"><h3>Your care</h3></div>
    <div class="card list">
    ${li('tri', 'Check my symptoms', 'Find out how soon you need care', 'data-open="triage"')}
    ${li('chat', 'Message care team', has(p, 'plus') ? (lm ? esc(lm.text.slice(0, 40)) + (lm.text.length > 40 ? '…' : '') : 'Replies within a working day') : 'Plus plan', 'data-open="chat"')}
    ${li('cal', 'Book a doctor', has(p, 'plus') ? esc(p.next || 'Not booked') : 'Plus plan', 'data-open="book"')}
    ${li('pill', 'Medication', p.meds.length ? p.meds.length + ' prescribed' : 'None', 'data-open="meds"')}
    ${li('star', 'Membership', PLANS[p.plan || 'essential'].n, 'data-open="plans"')}
    ${li('user', 'Account and privacy', esc(user.email || ''), 'data-open="account"')}</div>${HELP}`;
  }
};

// A logged meal: a card with its photo when it came from the AI scan, otherwise a simple line.
const mealCard = f => f.img
  ? `<button class="mcard" data-mealx="${esc(f.id)}"><img src="${esc(f.img)}" alt="" loading="lazy"><span class="mi"><b>${esc(f.n)}</b><span class="kc">${I(IC.fire)}${f.k} kcal</span><span class="mac">P ${f.p} g · C ${f.c} g · F ${f.f} g</span>${timeOf(f.ts) ? `<span class="tm">${timeOf(f.ts)}</span>` : ''}</span></button>`
  : `<div class="food"><span>${esc(f.n)}${f.ai ? ' <span class="pill w" style="font-size:11px">AI</span>' : ''}</span><span class="row" style="gap:2px"><span class="mute sm">${f.k}</span><button class="x" data-del="${esc(f.id)}" aria-label="Remove ${esc(f.n)}">×</button></span></div>`;
// Diabetes mode: a meal's carbs against the care team's budget for that meal, its GI band and any after-meal reading.
const giPill = g => g && GI[g] ? `<span class="pill ${GI[g][1]} gi">${GI[g][0]}</span>` : '';
function carbCheck(m, c, gi, after) {
  const [lo, hi] = budgetOf(p, m), over = c > hi, big = c > 75;
  return `<div class="cchk ${big ? 'big' : over ? 'over' : 'ok'}"><div class="row sp"><b>Carbs ${Math.round(c)} g</b>${giPill(gi)}</div>
  <span>${big ? 'A big carb load for one meal. ' : ''}${over ? `Above your ${esc(m.toLowerCase())} budget of ${lo}–${hi} g.` : `Within your ${esc(m.toLowerCase())} budget of ${lo}–${hi} g.`}</span>
  ${over || gi === 'H' ? `<span class="tipl">${gi === 'H' ? 'Swap to a lower-GI starch (ugali wa dona or wimbi, nduma, ngwaci, githeri), ' : ''}${over ? 'have a smaller portion of the starch and fill half the plate with sukuma, managu or cabbage. ' : ''}Eat the vegetables first, then a 10-minute walk.</span>` : ''}
  ${after != null ? `<span class="aft ${after >= 10 ? 'hi' : ''}">${I(IC.drop)} After this meal: ${after} mmol/L${after >= 10 ? ', above 10' : after < 8 ? ', nice and steady' : ''}</span>` : ''}</div>`;
}
const RING = { k: ['Calories', '#c8902a'], p: ['Protein', '#b8361f'], c: ['Carbs', '#1f7a4d'], f: ['Fat', '#7b4fa8'] };
const T = {
  food() {
    const view = `<div class="seg2 small">${[['day', 'Today'], ['week', 'This week']].map(([k, n]) => `<button data-fview="${k}" aria-pressed="${S.foodView === k}">${n}</button>`).join('')}</div>`;
    if (S.foodView === 'week') return view + T.week();
    const k = tot(p), left = p.t.kcal - Math.round(k.k), dia = isDiabetic(p);
    return view + `<div class="card"><div class="row sp"><div><span class="num" style="font-size:36px;color:${left < 0 ? 'var(--red)' : 'var(--teal2)'}">${left}</span><div class="mute sm">kcal left of ${p.t.kcal}</div></div>
    <div class="bars" style="width:52%">${[['Protein', k.p, Math.round(p.t.kcal * .3 / 4)], ['Carbs', k.c, Math.round(p.t.kcal * .4 / 4)], ['Fat', k.f, Math.round(p.t.kcal * .3 / 9)]].map(([n, v, g]) => `<div><div class="row sp" style="font-size:13px"><span>${n}</span><span class="mute">${Math.round(v)}/${g} g</span></div><div class="bar"><i style="width:${Math.min(100, v / g * 100)}%"></i></div></div>`).join('')}</div></div></div>
    <div class="card" style="padding:0 18px;margin-top:14px">${MEALS.map(m => {
      const it = p.food.filter(f => f.m === m && f.d === today()), t = it.reduce((s, f) => s + f.k, 0), op = (S.openMeal ?? mealNow()) === m;
      return `<div class="meal ${op ? 'open' : ''}"><div class="mealh"><button data-meal-toggle="${m}" aria-expanded="${op}"><span><b>${m}</b><span class="mute sm" style="display:block">${it.length ? it.length + (it.length > 1 ? ' items · ' : ' item · ') + t + ' kcal' + (dia ? (() => { const c = Math.round(it.reduce((s, f) => s + (f.c || 0), 0)), hi = budgetOf(p, m)[1]; return ` · <b style="color:${c > hi ? 'var(--red)' : 'var(--ok)'}">${c} g carbs</b>`; })() : '') : 'Nothing yet'}</span></span><span class="gt">${I(IC.gt)}</span></button><button class="plus" data-open="food" data-meal="${m}" aria-label="Add food to ${m}">+</button></div>
      ${op ? `<div class="meali">${it.map(mealCard).join('') || '<p class="mute sm" style="margin:0 0 6px">Tap + to add food, or scan your plate with the gold button.</p>'}</div>` : ''}</div>`;
    }).join('')}</div>`;
  },
  week() {
    const days = weekDays(S.weekOff), mt = macroTargets(p), tots = days.map(d => dayTot(p, d)), logged = tots.filter(t => t.n), n = logged.length || 1;
    const avg = { k: logged.reduce((s, t) => s + t.k, 0) / n, p: logged.reduce((s, t) => s + t.p, 0) / n, c: logged.reduce((s, t) => s + t.c, 0) / n, f: logged.reduce((s, t) => s + t.f, 0) / n };
    const rng = `${fmt(days[0])} – ${fmt(days[6])}`, canBack = S.weekOff < 8;
    return `<div class="weekh"><button class="nav" data-week="1" ${canBack ? '' : 'disabled'} aria-label="Previous week">${I(IC.back)}</button><div><b>Weekly summary</b><span class="mute sm">${rng}</span></div><button class="nav fwd" data-week="-1" ${S.weekOff ? '' : 'disabled'} aria-label="Next week">${I(IC.gt)}</button></div>
    <div class="card"><div class="wrings">${Object.entries(RING).map(([key, [lab, col]]) => `<div class="wr"><span class="lab">${lab}</span>${ring(avg[key], mt[key], col, logged.length ? Math.round(avg[key] / mt[key] * 100) + '%' : '–', 'var(--track)')}<b>${Math.round(avg[key])}${key === 'k' ? ' kcal' : ' g'}</b><small>avg a day</small></div>`).join('')}</div>
    <p class="mute sm" style="margin:12px 0 0;text-align:center">${logged.length ? `Food logged on ${logged.length} of 7 days. % is of your daily target.` : 'No food logged this week.'}</p></div>
    <div class="h"><h3>Daily breakdown</h3></div>
    ${days.slice().reverse().filter((d, i) => tots[6 - i].n).map(d => { const t = dayTot(p, d), it = p.food.filter(f => f.d === d), ph = it.filter(f => f.img), rest = it.filter(f => !f.img); const dt = pd(d);
      return `<div class="card dayc"><div class="dayh"><span class="dcirc"><small>${dt.toLocaleDateString('en-GB', { weekday: 'short' })}</small>${dt.getDate()}</span><span class="dtot"><span>${I(IC.fire)}${Math.round(t.k)} kcal</span><span>P ${Math.round(t.p)} g</span><span>C ${Math.round(t.c)} g</span><span>F ${Math.round(t.f)} g</span></span></div>
      ${ph.map(mealCard).join('')}${rest.length ? `<p class="mute sm" style="margin:8px 0 0">${rest.map(f => esc(f.n)).join(', ')}</p>` : ''}</div>`; }).join('') || '<div class="card empty">Meals you log or scan will show here, with their photos.</div>'}`;
  },
  move() {
    const synced = p.stepsSrc !== 'manual', days = Array.from({ length: 7 }, (_, i) => ago(6 - i)), st = days.map(d => stepsOn(p, d)), mx = Math.max(p.t.steps * 1.15, ...st);
    const wm = weekMin(p) + (synced ? days.reduce((s, d) => s + ((p.activity || []).find(a => a.d === d)?.active || 0), 0) : 0), plan = planWeek(p), wk = monWeek();
    const src = p.stepsSrc === 'android' ? 'Health Connect' : p.stepsSrc === 'demo' ? 'sample data (demo)' : 'Apple Health';
    return `<div class="card"><div class="row sp" style="align-items:flex-start"><div><span class="num" style="font-size:36px;color:var(--teal2)">${p.steps.toLocaleString()}</span><div class="mute sm">steps today · goal ${p.t.steps.toLocaleString()}</div></div>
    ${synced ? `<button class="lnk2" data-health="sync" style="font-size:13px">Sync now</button>` : ''}</div>
    <div class="sbars" aria-label="Steps, last 7 days">${days.map((d, i) => `<div><i style="height:${Math.max(3, st[i] / mx * 86)}px;background:${st[i] >= p.t.steps ? 'var(--ok)' : 'var(--teal2)'}" title="${st[i]} steps"></i><span>${pd(d).toLocaleDateString('en-GB', { weekday: 'narrow' })}</span></div>`).join('')}<b class="goal" style="bottom:${p.t.steps / mx * 86 + 18}px"></b></div>
    ${synced ? `<p class="mute sm" style="margin:8px 0 0">Counted automatically from ${src}. Green days reached your goal.</p>`
      : `<button class="btn g" data-health="connect" style="margin-top:12px">Count my steps automatically</button><p class="mute sm" style="margin:8px 0 0;text-align:center">Connect ${health.isNative() ? health.storeName() : 'Apple Health or Health Connect'} once and your steps fill in by themselves.</p>`}</div>
    <div class="h"><h3>Your plan this week</h3><span class="mute">${plan.length ? plan.filter(x => x.done).length + ' of ' + plan.length + ' done' : ''}</span></div>
    <div class="card" style="padding:2px 18px">${plan.map((x, i) => { const isT = x.d === today(), past = x.d < today(); return `<div class="res wrow ${isT ? 'today' : ''}"><span class="pday">${DAYS[x.day]}</span><div style="flex:1">${esc(x.title)} · ${x.min} min${x.note ? `<div class="mute sm">${esc(x.note)}</div>` : ''}</div>${x.done ? `<span class="pill k">Done</span>` : isT ? `<button class="btn" data-plandone="${i}" style="width:auto;min-height:38px;padding:0 14px">Done</button>` : past ? '<span class="pill">Missed</span>' : ''}</div>`; }).join('') || '<p class="mute">Your fitness coach will set your weekly workout plan here.</p>'}</div>
    <div class="card" style="margin-top:14px"><div class="row sp"><div><span class="num" style="font-size:26px;color:var(--teal2)">${wm}</span><span class="mute sm"> active minutes this week</span></div><span class="mute sm">goal ${p.t.move}</span></div><div class="bar" style="margin-top:8px"><i style="width:${Math.min(100, wm / p.t.move * 100)}%"></i></div></div>
    <div class="h"><h3>More workouts</h3></div><div class="card" style="padding:2px 18px">${WORK.map((w, i) => { const d = p.work.some(x => x.d === today() && x.t === w[0]); return `<div class="res"><div>${w[0]}<div class="mute sm">${w[1]} min · ${w[2]}</div></div><button data-work="${i}" style="color:${d ? 'var(--ok)' : 'var(--teal2)'};padding:0 6px" ${d ? 'disabled' : ''}>${d ? 'Done' : 'Log'}</button></div>`; }).join('')}</div>`;
  },
  body() {
    const ws = p.w.filter(x => x.kg), l = last(ws) || { kg: 0, fat: 0, mus: 0, waist: 0 }, f = ws[0] || l;
    const M = { kg: ['Weight', 'kg', 'var(--teal2)'], fat: ['Body fat', '%', '#c8902a'], mus: ['Muscle', 'kg', '#2f6fb5'], waist: ['Waist', 'cm', '#b8361f'] };
    let h = `<div class="grid2">${Object.entries(M).map(([k, [n, u]]) => { const hk = ws.filter(x => x[k]), lv = last(hk)?.[k], fv = hk[0]?.[k], ch = +((lv || 0) - (fv || 0)).toFixed(1), good = k === 'mus' ? ch >= 0 : ch <= 0; return `<div class="card"><span class="mute sm">${n}</span><span class="num">${lv || '–'} <small class="mute" style="font-size:13px">${u}</small></span><span class="ch ${good ? 'k' : 'r'}">${lv ? (ch > 0 ? '+' : '') + ch + ' since start' : 'Add a reading'}</span></div>`; }).join('')}</div>
    <div class="card" style="margin-top:12px"><div class="chips">${Object.entries(M).map(([k, [n]]) => `<button data-metric="${k}" aria-pressed="${S.metric === k}">${n}</button>`).join('')}</div><svg class="chart" id="c2"></svg><p class="mute sm" style="margin:6px 0 0">BMI ${bmi(p)} · goal ${p.t.goal} kg${ws.length ? ` · last measured ${fmt(l.d)}${l.by ? ' by ' + esc(l.by) : ''}` : ''}</p></div>`;
    if (p.mods.includes('glucose')) {
      const a = latestA1c(p), prev = (p.a1c || []).slice(-2, -1)[0];
      h += `<div class="h"><h3>Blood sugar</h3></div>
      ${a ? `<div class="card a1c"><div><span class="mute sm">HbA1c</span><span class="num">${a.v}<small class="mute" style="font-size:13px"> %</small></span>${prev ? `<span class="ch ${a.v <= prev.v ? 'k' : 'r'}">${a.v - prev.v > 0 ? '+' : ''}${+(a.v - prev.v).toFixed(1)} since ${fmt(prev.d)}</span>` : ''}</div><span class="mute sm" style="text-align:right">${a.d ? fmt(a.d) : ''}${a.by ? `<br>by ${esc(a.by)}` : ''}<br>average of the last 3 months</span></div>` : ''}
      <div class="card" style="margin-top:12px"><svg class="chart" id="c3" style="height:130px"></svg><p class="mute sm" style="margin:6px 0 0">All readings in mmol/L. Green band: your fasting target.</p>
      ${p.glu.slice(-3).reverse().map(x => `<div class="res"><span>${fmt(x.d)} · ${esc(x.c)}${x.by ? `<small class="mute" style="display:block">by ${esc(x.by)}</small>` : ''}</span><span class="pill ${hiG(p, x) ? 'r' : 'k'}">${x.v}</span></div>`).join('')}</div>`;
    }
    h += `<div class="card list" style="margin-top:16px">${li('scale', 'Add measurement', 'Weight, body fat, muscle, waist', 'data-open="measure"')}${p.mods.includes('glucose') ? li('drop', 'Log blood sugar', 'Fasting, after meal, RBS, bedtime or HbA1c', 'data-open="glucose"') : ''}</div>`;
    return h;
  }
};

const SH = {
  quick() {
    const tile = (ic, label, attrs) => `<button ${attrs}><span class="ic">${I(IC[ic])}</span>${label}</button>`;
    const her = p.sex === 'F' && has(p, 'plus') && p.cyc;
    return ['Log something', `<button class="bigscan" data-open="scan">${I(IC.cam)}<span><b>Scan a meal</b><span>Photo your plate for calories and nutrients</span></span></button>
    <div class="quick">
    ${tile('food', 'Add food', 'data-open="food" data-meal="' + mealNow() + '"')}
    ${tile('glass', 'Glass of water', 'data-act="water" data-quick="1"')}
    ${tile('run', 'Workout', 'data-open="workouts"')}
    ${tile('scale', 'Weight', 'data-open="measure"')}
    ${p.mods.includes('glucose') ? tile('drop', 'Glucose', 'data-open="glucose"') : p.stepsSrc === 'manual' ? tile('steps', '1,000 steps', 'data-act="steps" data-quick="1"') : tile('steps', 'Sync steps', 'data-health="sync"')}
    ${tile('mind', 'Mood', 'data-open="checkin"')}
    ${her ? tile('her', p.cyc.mode === 'meno' ? 'Hot flashes' : p.cyc.mode === 'preg' ? 'Pregnancy' : 'Period', 'data-open="' + (p.cyc.mode === 'meno' ? 'meno' : 'cycle') + '"') : ''}
    ${tile('tri', 'Symptoms', 'data-open="triage"')}
    ${tile('chat', 'Message', 'data-open="chat"')}
    </div>`];
  },
  mealx(id) {
    const f = p.food.find(x => x.id === id); if (!f) return ['Meal', '<p class="mute">This meal was removed.</p>'];
    return [esc(f.m || 'Meal'), `${f.img ? `<img class="prev big" src="${esc(f.img)}" alt="Photo of ${esc(f.n)}">` : ''}
    <h3 style="margin:14px 0 2px;font-size:19px;color:var(--teal)">${esc(f.n)}</h3><p class="mute sm" style="margin:0">${fmt(f.d)}${timeOf(f.ts) ? ', ' + timeOf(f.ts) : ''}${f.ai ? ' · AI scan' : ''}</p>
    <div class="mtiles">${[['Calories', f.k, 'kcal', '#c8902a'], ['Protein', f.p, 'g', '#b8361f'], ['Carbs', f.c, 'g', '#1f7a4d'], ['Fat', f.f, 'g', '#7b4fa8']].map(([n, v, u, c]) => `<div><small>${n}</small><b style="color:${c}">${v}</b><small>${u}</small></div>`).join('')}</div>
    ${isDiabetic(p) ? (() => { const ck = mealChecks(p, [f.d]).find(c => c.id === f.id) || {}; return carbCheck(f.m || 'Snacks', f.c || 0, ck.gi, ck.after); })() : ''}
    ${f.items?.length ? `<div class="card" style="padding:4px 18px">${f.items.map(x => `<div class="res"><span>${esc(x)}</span></div>`).join('')}</div>` : ''}
    <button class="btn r" style="margin-top:16px" data-del="${esc(f.id)}" data-close-after="1">Remove this meal</button>`];
  },
  health() {
    const name = health.isNative() ? health.storeName() : 'Apple Health or Health Connect';
    return ['Count steps automatically', `<p style="margin-top:0">Your phone already counts your steps, and your watch too if you wear one. Connect ${name} and Evolve Well reads your daily steps and active minutes from it, so you never type them in.</p>
    <div class="card" style="padding:4px 18px"><div class="res"><span>Reads</span><span class="mute sm">Steps and active minutes only</span></div><div class="res"><span>Shared with</span><span class="mute sm">Your fitness coach and doctor</span></div><div class="res"><span>Turn off</span><span class="mute sm">Any time in ${health.isNative() ? name : 'your phone'} settings</span></div></div>
    ${health.isNative() ? '' : '<p class="pill w" style="margin-top:12px">Demo: a web page cannot reach your phone\'s step counter, so this fills in sample steps. The installed app reads real ones.</p>'}
    <button class="btn g" data-health="go" style="margin-top:14px">Connect ${health.isNative() ? name : '(sample steps)'}</button>`];
  },
  nurup() {
    const d = p.diet, dia = isDiabetic(p);
    return ['Personalise Nuru', `<form id="fnuru"><p class="mute" style="margin-top:0">Nuru uses this, your food log and your care team's plan to make advice yours.</p>
    <label style="margin-top:0">Nuru speaks</label><div class="seg2" role="radiogroup">${Object.entries(LANGS).map(([k, n]) => `<button type="button" role="radio" data-lang="${k}" aria-pressed="${d.lang === k}">${k === 'mix' ? 'Mix' : n}</button>`).join('')}</div><input type="hidden" id="nlang" value="${d.lang}">
    <p class="mute sm" style="margin:6px 0 0">Mix is how many of us talk: English with everyday Kiswahili.</p>
    <label for="nlike">Foods you love</label><input id="nlike" maxlength="200" placeholder="e.g. ugali, chapati, omena, mursik" value="${esc(d.likes)}">
    <label for="navoid">Foods you avoid or can't eat</label><input id="navoid" maxlength="200" placeholder="e.g. pork, fish, milk" value="${esc(d.avoid)}">
    <label for="nbud">Food budget</label><select id="nbud"><option value="any" ${d.budget === 'any' ? 'selected' : ''}>Any</option><option value="low" ${d.budget === 'low' ? 'selected' : ''}>Keep it affordable (market and kiosk foods)</option></select>
    <button class="btn" style="margin-top:16px">Save</button></form>
    ${dia || d.guide ? `<div class="card" style="margin-top:16px"><h3 style="margin:0 0 6px">Set by your care team</h3>${dia ? `<div class="res"><span>Focus</span><span class="mute sm">${DM[dmType(p)]}</span></div><div class="res"><span>Carbs per meal</span><span class="mute sm" style="text-align:right">${Object.entries(d.carbs).map(([m, v]) => `${m} ${v[0]}–${v[1]} g`).join('<br>')}</span></div>` : ''}
    ${d.guide ? `<p class="sm" style="margin:10px 0 0"><b>Your nutritionist's note for Nuru:</b> ${esc(d.guide)}</p>` : ''}<p class="mute sm" style="margin:10px 0 0">Ask your nutritionist in Messages to change these.</p></div>` : ''}`];
  },
  workouts() { return ['Log a workout', `<div class="card" style="padding:2px 18px">${WORK.map((w, i) => { const d = p.work.some(x => x.d === today() && x.t === w[0]); return `<div class="res"><div>${w[0]}<div class="mute sm">${w[1]} min · ${w[2]}</div></div><button data-work="${i}" style="color:${d ? 'var(--ok)' : 'var(--teal2)'};padding:0 6px" ${d ? 'disabled' : ''}>${d ? 'Done' : 'Log'}</button></div>`; }).join('')}</div>`]; },
  score() { const sc = score(p); return ['Your 360 score', `<div class="card">${Object.entries(sc.parts).map(([a, b]) => `<div style="margin:10px 0"><div class="row sp"><span>${a}</span><b>${b}</b></div><div class="bar"><i style="width:${b}%;background:${a === sc.low ? 'var(--gold)' : 'var(--teal2)'}"></i></div></div>`).join('')}</div><p class="mute sm">Built each day from your food, activity, mood, sleep and progress to your goal weight.</p>`]; },
  food(m) { return ['Add to ' + m, `<input id="fq" placeholder="Search, e.g. ugali" autocomplete="off"><div id="fr" style="margin-top:6px"></div>`]; },
  scan() {
    return ['Scan a meal', `<label for="sm2" style="margin-top:0">Add to</label><select id="sm2">${MEALS.map(m => `<option ${m === S.meal ? 'selected' : ''}>${m}</option>`).join('')}</select>
    <button class="btn g" data-photo="1" style="margin-top:14px;display:flex;align-items:center;justify-content:center;gap:8px">${I(IC.cam)} Take or choose a photo</button>
    <div id="sout" style="margin-top:14px"></div><p class="mute sm">Estimates by Google Gemini. Check portions before adding. Not medical advice.</p>`];
  },
  plans() { const cur = p.plan || 'essential'; return ['Membership', `${Object.entries(PLANS).map(([k, v]) => `<div class="tier" ${cur === k ? 'aria-current="true"' : ''}><div class="row sp"><h3 style="font-size:18px">${v.n}</h3><span><b>${kes(v.p)}</b><span class="mute sm"> /month</span></span></div><ul>${v.f.map(x => `<li>${x}</li>`).join('')}</ul>${cur === k ? '<span class="pill k">Your plan</span>' : ''}</div>`).join('')}<p class="mute sm">Your membership is managed by ${esc(CLINIC.name)}.</p>`]; },
  checkin(v) {
    const lm = lastMood(p), d = lm && lm.d === today(); v = v || (d ? lm.v : 3);
    return ['Check-in', `<form id="fmood"><input type="hidden" id="mv" value="${v}"><p style="margin:0">Feeling <b style="color:${MOODS[v - 1][1]}">${MOODS[v - 1][0].toLowerCase()}</b> today.</p>
    <label for="msl">Hours slept last night</label><input id="msl" type="number" step="0.5" min="0" max="16" value="${d ? lm.sl : 7}">
    <label for="mn">Note (only you and your psychologist see this)</label><textarea id="mn" rows="3" placeholder="Optional">${d ? esc(lm.n) : ''}</textarea>
    <button class="btn" style="margin-top:16px">Save</button></form>`];
  },
  screen() {
    return ['Quick mood screen', `<form id="fscr"><p class="mute" style="margin-top:0">Over the last 2 weeks, how often have you been bothered by:</p>
    ${[['q1', 'Little interest or pleasure in doing things'], ['q2', 'Feeling down, depressed or hopeless'], ['q3', 'Feeling nervous, anxious or on edge'], ['q4', 'Not being able to stop or control worrying']].map(([id, q]) => `<label for="${id}">${q}</label><select id="${id}"><option value="0">Not at all</option><option value="1">Several days</option><option value="2">More than half the days</option><option value="3">Nearly every day</option></select>`).join('')}
    <button class="btn" style="margin-top:16px">See result</button><div id="scrOut"></div><p class="mute sm">PHQ-2 and GAD-2 screening questions. A screen is not a diagnosis.</p></form>`];
  },
  breath() { return ['Box breathing', `<div class="breath" id="bb">Breathe in</div><p class="mute" style="text-align:center" id="bc">2:00</p>`]; },
  psy() { if (!has(p, 'premier')) return ['Psychologist', lockRow('premier', 'Psychologist sessions')]; return ['Psychologist', `<p class="mute" style="margin-top:0">Video sessions, 50 minutes.</p><div class="slots">${slots(['12:30', '18:00']).map(s => `<button data-psy="${s}" aria-pressed="${(p.psyNext || '').startsWith(s)}">${s}</button>`).join('')}</div><p class="mute sm">Your psychologist confirms the time in Messages.</p>`]; },
  measure() {
    const lv = k => last(p.w.filter(x => x[k]))?.[k], M = [['wfat', 'fat', 'Body fat', '%', 3, 60, 0.1, 30], ['wmus', 'mus', 'Muscle', 'kg', 10, 90, 0.1, 30], ['wwa', 'waist', 'Waist', 'cm', 40, 180, 0.5, 90]];
    return ['New measurement', `<form id="fw"><p class="mute sm" style="margin-top:0">Slide the scale, or tap − and +.</p>
    ${ruler('wkg', { label: 'Weight', unit: 'kg', min: 30, max: 200, step: 0.1, value: lv('kg') || 70 })}
    ${M.map(([id, k, n, u, a, b, st, def]) => `<div class="mopt" data-mopt="${id}" ${lv(k) ? 'data-on="1"' : 'hidden'}>${ruler(id, { label: n, unit: u, min: a, max: b, step: st, value: lv(k) || def })}</div>`).join('')}
    <div class="addm">${M.map(([id, k, n]) => lv(k) ? '' : `<button type="button" data-addm="${id}">+ ${n}</button>`).join('')}</div>
    <button class="btn" style="margin-top:8px">Save</button></form>`];
  },
  glucose() {
    const lastOf = c => last(p.glu.filter(x => x.c === c))?.v, a1 = latestA1c(p);
    return ['Log blood sugar', `<form id="fg"><input type="hidden" id="gc" value="Fasting">
    <div class="chipsel" role="radiogroup" aria-label="Type">${[...GLU_KINDS, 'HbA1c'].map((k, i) => `<button type="button" role="radio" data-gkind="${k}" aria-pressed="${i === 0}">${k}</button>`).join('')}</div>
    <div data-gpane="mmol">${ruler('gv', { label: 'Reading', unit: 'mmol/L', min: 1, max: 33, step: 0.1, value: lastOf('Fasting') || last(p.glu)?.v || 6 })}</div>
    <div data-gpane="a1c" hidden>${ruler('ga', { label: 'HbA1c (lab result)', unit: '%', min: 3, max: 20, step: 0.1, value: a1?.v || 6.5 })}</div>
    <label for="gd">Date</label><input id="gd" type="date" max="${today()}" min="${ago(365)}" value="${today()}">
    <button class="btn" style="margin-top:16px">Save</button></form>
    <div style="margin-top:14px">${p.glu.slice(-4).reverse().map(x => `<div class="res"><span>${fmt(x.d)} · ${esc(x.c)}</span><span class="pill ${hiG(p, x) ? 'r' : 'k'}">${x.v}</span></div>`).join('')}</div>`];
  },
  cycle() { const c = p.cyc || { last: today(), len: 28, mode: 'cycle' }; return [c.mode === 'preg' ? 'Last period' : 'Log period', `<form id="fcyc"><label for="cl" style="margin-top:0">${c.mode === 'preg' ? 'First day of last period' : 'Period started'}</label><input id="cl" type="date" max="${today()}" value="${c.last}"><label for="cn">Usual cycle length (days)</label><input id="cn" type="number" min="18" max="60" value="${c.len}"><button class="btn" style="margin-top:16px">Save</button></form><p class="mute sm">Predictions are less reliable with PCOS or irregular cycles.</p>`]; },
  meno() { const s = last(p.sym) || { hot: 3, sleep: 3, mood: 3 }; return ['Menopause check-in', `<form id="fm"><label for="mh" style="margin-top:0">Hot flashes today: <b id="mhv">${s.hot}</b> of 10</label><input type="range" id="mh" min="0" max="10" value="${s.hot}"><label for="ms">Sleep quality: <b id="msv">${s.sleep}</b> of 5</label><input type="range" id="ms" min="1" max="5" value="${s.sleep}"><label for="mm">Mood: <b id="mmv">${s.mood}</b> of 5</label><input type="range" id="mm" min="1" max="5" value="${s.mood}"><button class="btn" style="margin-top:16px">Save</button></form>`]; },
  screens() { return ['Screenings for age ' + p.age, `<div class="card" style="padding:4px 18px">${screens(p).map(s => `<div class="res"><span>${s[0]}</span><span class="mute sm" style="text-align:right">${s[1]}</span></div>`).join('')}</div><p class="mute sm">Your doctor confirms timing for you.</p>`]; },
  triage() { return ['Check my symptoms', `<form id="ftri"><p class="mute" style="margin-top:0">Tick what you have now. This shows how soon to get care. It is not a diagnosis.</p>${TRI.map((t, i) => `<label style="color:var(--ink);display:flex;gap:12px;align-items:center;margin:0;padding:10px 0;border-bottom:1px solid var(--line)"><input type="checkbox" data-tri="${i}" style="width:22px;min-height:22px;flex:none;accent-color:var(--teal2)">${t[0]}</label>`).join('')}<button class="btn" style="margin-top:16px">Check</button><div id="triOut"></div></form>`]; },
  chat() { if (!has(p, 'plus')) return ['Messages', lockRow('plus', 'Chat with your care team')]; return ['Care team', `<div id="thread">${p.msgs.map(m => `<div class="msg ${m.from === 'me' ? 'me' : 'dr'}">${esc(m.text)}<div>${esc(m.label || '')}</div></div>`).join('') || '<p class="mute">Ask your care team anything. Not for emergencies.</p>'}</div><form id="fc" class="row" style="margin-top:12px"><input id="ci" placeholder="Message" autocomplete="off" maxlength="2000"><button class="btn" style="width:auto">Send</button></form>`]; },
  book() { if (!has(p, 'plus')) return ['Book a doctor', lockRow('plus', 'Doctor consults')]; return ['Book a doctor', `<p class="mute" style="margin-top:0">Booked: ${esc(p.next || 'Not booked')}</p><div class="slots">${slots(['09:00', '15:30']).map(s => `<button data-slot="${s}" aria-pressed="${(p.next || '').startsWith(s)}">${s}</button>`).join('')}</div><p class="mute sm">Video consults, 20 minutes. The clinic confirms in Messages.</p>`]; },
  meds() { return ['Medication', `<div class="card" style="padding:4px 18px">${p.meds.map(m => `<div class="res"><div><b>${esc(m.n)}</b><div class="mute sm">${esc(m.f)}</div></div></div>`).join('') || '<p class="mute">None prescribed</p>'}</div><p class="mute sm">Prescribed by your ${esc(CLINIC.name)} doctor. Ask in Messages about refills.</p>`]; },
  account(step) {
    if (step === 'del') return ['Delete account', `<p style="margin-top:0">This permanently deletes your account, logs, journal and messages. Clinical notes written by your doctors are kept as medical records, as the law requires.</p><label for="dc">Type DELETE to confirm</label><input id="dc" autocomplete="off"><button class="btn r" style="margin-top:16px" data-delacct="1">Delete my account</button>`];
    return ['Account and privacy', `<div class="card" style="padding:4px 18px"><div class="res"><span>Signed in as</span><span class="mute sm">${esc(user.email || '')}</span></div><div class="res"><a href="${CLINIC.privacyUrl}" target="_blank" rel="noopener">Privacy policy</a></div><div class="res"><a href="${CLINIC.termsUrl}" target="_blank" rel="noopener">Terms of use</a></div><div class="res"><span>Support</span><span class="mute sm">${esc(CLINIC.supportEmail)}</span></div></div>
    <button class="btn o" style="margin-top:16px" data-signout="1">Sign out</button><button class="btn r" style="margin-top:10px" data-open="account" data-arg="del">Delete account</button>
    <p class="mute sm">This app supports your care. It does not replace seeing a doctor. In an emergency call 999 or 112.</p>`];
  }
};

/* ---------- automatic steps ---------- */
async function syncSteps(quiet) {
  if (!user || role !== 'member') return;
  let days, src;
  if (!health.isConnected() && quiet) return;
  if (health.isNative()) { days = await health.readDays(14); src = health.platform(); }
  else if (store.demo) { days = health.sampleDays(14); src = 'demo'; }
  else return;
  await store.syncSteps(user.uid, src, days);
  await reloadMe(); if ($('scr')) renderM(true);
  if (!quiet) toast('Steps updated: ' + p.steps.toLocaleString() + ' today');
}
async function connectSteps(first) {
  try {
    if (first) { if (health.isNative()) await health.connect(); else health.markConnected(); }
    closeS(); await syncSteps(false);
  } catch (e) { toast(errText(e)); }
}

/* ---------- coach ---------- */
const firstName = () => esc((p.name || '').split(' ')[0]);
const hello = () => { const h = new Date().getHours(); return h < 12 ? 'Habari ya asubuhi' : h < 17 ? 'Habari ya mchana' : 'Habari ya jioni'; };
// Nuru's opening line and suggested questions, in the member's chosen language and built from their own day.
const NX = {
  en: { none: 'Nothing logged yet today. Snap your first meal and I\'ll help you plan the rest.', had: (k, l) => `You've had ${k} kcal so far today, with ${l} left`, last: (m, n) => `. Your ${m} of ${n} is logged`, full: k => `You've reached your ${k} kcal for today. If you're still hungry, I can suggest something light.`, streak: n => ` And ${n} days logged this week. Great consistency!`, ask: 'What would you like help with?',
    steady: (m, n, v) => ` Your ${m} of ${n} kept you steady at ${v} mmol/L.`, spike: (m, n, v) => ` After ${n} your sugar went to ${v}. Let's find a swap you'll enjoy.`,
    meal: { breakfast: 'breakfast', lunch: 'lunch', supper: 'supper' }, q: { next: (m, l) => `What should I have for ${m} with ${l} kcal left?`, light: m => `A light ${m} idea for today`, nextD: (m, lo, hi) => `${m[0].toUpperCase() + m.slice(1)} ideas within ${lo}–${hi} g carbs`, protein: 'How can I get more protein in?', ugali: 'Can I still eat ugali?', spike: (n, v) => `Why did ${n} push me to ${v}?`, steady: 'Foods that keep my sugar steady', hot: 'Foods that help with hot flashes', preg: 'What should I eat in pregnancy?', snack: d => d ? 'Snacks that won\'t spike my sugar' : 'Snacks under 200 kcal', week: 'How am I doing this week?', out: 'Eating out tips' } },
  sw: { none: 'Bado hujaandika chakula leo. Piga picha ya mlo wako wa kwanza nami nitakusaidia kupanga vingine.', had: (k, l) => `Umekula kcal ${k} leo, zimebaki ${l}`, last: (m, n) => `. ${n} (${m}) imeandikwa`, full: k => `Umefikia kcal ${k} za leo. Kama bado una njaa, nitakupendekezea kitu chepesi.`, streak: n => ` Na umeandika siku ${n} wiki hii. Hongera!`, ask: 'Nikusaidie na nini leo?',
    steady: (m, n, v) => ` ${n[0].toUpperCase() + n.slice(1)} ilikuweka sawa, sukari ${v} mmol/L baada ya kula.`, spike: (m, n, v) => ` Baada ya ${n} sukari ilipanda hadi ${v}. Tutafute mbadala utakaopenda.`,
    meal: { breakfast: 'kiamsha kinywa', lunch: 'chakula cha mchana', supper: 'chakula cha jioni' }, q: { next: (m, l) => `Nile nini kwa ${m}? Zimebaki kcal ${l}`, light: m => `Wazo la ${m} chepesi leo`, nextD: (m, lo, hi) => `Mawazo ya ${m} ya carbs ${lo}–${hi} g`, protein: 'Nitapataje protini zaidi?', ugali: 'Bado naweza kula ugali?', spike: (n, v) => `Kwa nini ${n} ilipandisha sukari hadi ${v}?`, steady: 'Vyakula vinavyoweka sukari sawa', hot: 'Vyakula vya kusaidia joto la ghafla (hot flashes)', preg: 'Nile nini nikiwa mjamzito?', snack: d => d ? 'Vitafunio visivyopandisha sukari' : 'Vitafunio chini ya kcal 200', week: 'Wiki hii nimefanyaje?', out: 'Ushauri nikila hotelini' } },
  mix: { none: 'Bado hujalog food leo. Snap your first meal na nitakusaidia kupanga the rest.', had: (k, l) => `So far leo umekula ${k} kcal, ${l} zimebaki`, last: (m, n) => `. Your ${m} of ${n} is logged`, full: k => `Umefika ${k} kcal za leo. Kama bado una njaa, I can suggest something light.`, streak: n => ` Na ${n} days logged this week. Hongera, great consistency!`, ask: 'Nikusaidie na nini?',
    steady: (m, n, v) => ` Your ${m} of ${n} ilikuweka steady at ${v} mmol/L. Poa sana!`, spike: (m, n, v) => ` After ${n} sukari ilifika ${v}. Let's find a swap utapenda.`,
    meal: { breakfast: 'breakfast', lunch: 'lunch', supper: 'supper' }, q: { next: (m, l) => `Nikule nini for ${m}? ${l} kcal zimebaki`, light: m => `A light ${m} idea for leo`, nextD: (m, lo, hi) => `${m[0].toUpperCase() + m.slice(1)} ideas, ${lo}–${hi} g carbs`, protein: 'How can I get more protein?', ugali: 'Bado naweza kula ugali?', spike: (n, v) => `Why did ${n} push my sugar to ${v}?`, steady: 'Foods za kuweka sugar steady', hot: 'Foods that help with hot flashes', preg: 'What should I eat in pregnancy?', snack: d => d ? 'Snacks that won\'t spike my sugar' : 'Snacks under 200 kcal', week: 'Nimefanya aje this week?', out: 'Eating out tips' } }
};
const nx = () => NX[p.diet.lang] || NX.mix;
function coachGreeting() {
  const L = nx(), k = tot(p), left = Math.round(p.t.kcal - k.k), meals = p.food.filter(f => f.d === today()), lastMeal = last(meals), wk = Array.from({ length: 7 }, (_, i) => ago(i)).filter(d => dayTot(p, d).n).length;
  const short = f => esc(f.n.split(',')[0].toLowerCase());
  const m7 = isDiabetic(p) ? carbMetrics(p, Array.from({ length: 7 }, (_, i) => ago(i))) : null, sp = m7 && last(m7.spikes), st = m7 && last(m7.steady);
  let line = !meals.length ? L.none : left > 0 ? L.had(Math.round(k.k), left) + (lastMeal && !st && !sp && lastMeal.m !== 'Snacks' ? L.last(esc(lastMeal.m.toLowerCase()), short(lastMeal)) : '') + '.' : L.full(p.t.kcal);
  if (st) line += L.steady(esc(st.m.toLowerCase()), short(st), st.after);
  else if (sp) line += L.spike(esc(sp.m.toLowerCase()), short(sp), sp.after);
  else if (wk >= 5) line += L.streak(wk);
  return `${hello()}, ${firstName()}! ${line} ${L.ask}`;
}
function coachSuggestions() {
  const L = nx(), Q = L.q, k = tot(p), left = Math.round(p.t.kcal - k.k), mt = macroTargets(p), h = new Date().getHours(), out = [], dia = isDiabetic(p);
  const key = h < 11 ? 'breakfast' : h < 16 ? 'lunch' : 'supper', next = L.meal[key], [lo, hi] = budgetOf(p, key === 'supper' ? 'Supper' : key[0].toUpperCase() + key.slice(1));
  if (dia) {
    out.push(Q.nextD(next, lo, hi));
    const sp = last(carbMetrics(p, Array.from({ length: 7 }, (_, i) => ago(i))).spikes);
    if (sp) out.push(Q.spike(sp.n.toLowerCase(), sp.after));
    out.push(Q.ugali, Q.steady);
  } else out.push(left > 150 ? Q.next(next, left) : Q.light(next));
  if (k.p < mt.p * .6) out.push(Q.protein);
  if (p.mods.includes('meno') || p.cyc?.mode === 'meno') out.push(Q.hot);
  if (p.cyc?.mode === 'preg') out.push(Q.preg);
  out.push(Q.snack(dia), Q.week, Q.out);
  return out.slice(0, 5);
}
const fmtCoach = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
function coachChat() {
  const msgs = S.coachMsgs || [];
  return `<div class="cbar"><button class="lnk2" data-coach="home">${I(IC.back)} Consult</button><span class="row" style="gap:14px"><button class="lnk2" data-open="nurup">${{ en: 'English', sw: 'Kiswahili', mix: 'Mix' }[p.diet.lang]} · Personalise</button>${msgs.length ? '<button class="lnk2" data-coachclear="1">Clear</button>' : ''}</span></div>
  <div class="cmsgs" id="cmsgs">${S.coachMsgs === null ? '<p class="mute">Loading…</p>' : ''}
  <div class="nuru"><span class="nav2">N</span><span><b>Nuru</b><small>Your nutrition coach · AI · reviewed by your nutritionist${isDiabetic(p) ? ' · diabetes mode' : ''}</small></span></div>
  <div class="bub">${coachGreeting()}</div>
  ${msgs.map(m => `<div class="bub ${m.role === 'user' ? 'me' : ''}">${fmtCoach(m.text)}</div>`).join('')}
  ${S.coachBusy ? '<div class="bub typing"><i></i><i></i><i></i></div>' : ''}
  ${!msgs.length && S.coachMsgs !== null ? `<div class="sugg">${coachSuggestions().map(q => `<button data-ask="${esc(q)}">${esc(q)}</button>`).join('')}</div>` : ''}</div>
  <form id="fcoach" class="cin"><input id="cq" placeholder="Message Nuru" autocomplete="off" maxlength="1500" ${S.coachBusy ? 'disabled' : ''}><button class="btn" aria-label="Send" ${S.coachBusy ? 'disabled' : ''}>${I(IC.send)}</button></form>`;
}
function coachInsights() {
  const days = Array.from({ length: 7 }, (_, i) => ago(i)), tots = days.map(d => dayTot(p, d)), lg = tots.filter(t => t.n), n = lg.length || 1, mt = macroTargets(p);
  const r = S.ins;
  return `<div class="cbar"><button class="lnk2" data-coach="home">${I(IC.back)} Consult</button></div>
  <div class="card"><h3>Your last 7 days</h3><div class="stats" style="border:0;margin-top:6px;padding-top:0">
  <div class="stat"><span class="num">${Math.round(lg.reduce((s, t) => s + t.k, 0) / n)}</span><small>avg kcal (goal ${mt.k})</small></div>
  <div class="stat"><span class="num">${Math.round(lg.reduce((s, t) => s + t.p, 0) / n)} g</span><small>avg protein (goal ${mt.p})</small></div>
  <div class="stat"><span class="num">${lg.length}/7</span><small>days logged</small></div></div></div>
  ${isDiabetic(p) ? carbCard(days) : ''}
  ${r ? `<div class="card" style="margin-top:14px"><h3>${I(IC.coach)} Nuru's review for you, ${firstName()}</h3><p style="margin:8px 0 0">${esc(r.summary)}</p></div>
  ${r.wins?.length ? `<div class="card ins" style="margin-top:12px"><h3>Going well</h3>${r.wins.map(x => `<p><span class="dot" style="background:var(--ok)"></span>${esc(x)}</p>`).join('')}</div>` : ''}
  ${r.focus?.length ? `<div class="card ins" style="margin-top:12px"><h3>Focus this week</h3>${r.focus.map(x => `<p><span class="dot" style="background:var(--gold)"></span>${esc(x)}</p>`).join('')}</div>` : ''}
  ${r.swaps?.length ? `<div class="card" style="margin-top:12px"><h3>Simple swaps</h3>${r.swaps.map(x => `<div class="swap"><span>${esc(x.from)}</span>${I(IC.gt)}<b>${esc(x.to)}</b><small class="mute">${esc(x.why || '')}</small></div>`).join('')}</div>` : ''}
  ${r.sample ? '<p class="pill w" style="margin-top:12px">Demo mode: sample review</p>' : ''}
  <button class="btn o" style="margin-top:14px" data-insights="1" ${S.insBusy ? 'disabled' : ''}>${S.insBusy ? 'Reviewing your week…' : 'Refresh review'}</button>`
  : `<button class="btn g" style="margin-top:14px" data-insights="1" ${S.insBusy ? 'disabled' : ''}>${S.insBusy ? 'Reviewing your week…' : 'Get my weekly review'}</button><p class="mute sm" style="text-align:center">Uses your food log, targets and progress.</p>`}`;
}
// Diabetes mode in the weekly review: worked out from the member's own logs, not by the AI.
function carbCard(days) {
  const m = carbMetrics(p, days);
  if (!m.meals) return '';
  return `<div class="card" style="margin-top:14px"><h3>Carbs & blood sugar</h3><div class="stats" style="border:0;margin-top:6px;padding-top:0">
  <div class="stat"><span class="num">${m.inBudget ?? '–'}${m.inBudget != null ? '%' : ''}</span><small>main meals within carb budget</small></div>
  <div class="stat"><span class="num">${m.afterIn ? m.afterIn[0] + '/' + m.afterIn[1] : '–'}</span><small>after-meal readings under 10</small></div>
  <div class="stat"><span class="num">${m.fasting ? m.fasting[0] + '/' + m.fasting[1] : '–'}</span><small>fasting in target</small></div></div>
  ${m.steady.length ? `<p class="sm" style="margin:10px 0 0"><span class="dot" style="background:var(--ok)"></span>Kept you steady: ${m.steady.map(c => `${esc(c.n)} (${c.after})`).join(', ')}</p>` : ''}
  ${m.spikes.length ? `<p class="sm" style="margin:6px 0 0"><span class="dot" style="background:var(--red)"></span>Pushed you up: ${m.spikes.map(c => `${esc(c.n)} (${c.after})`).join(', ')}</p>` : ''}
  ${!m.afterIn ? '<p class="mute sm" style="margin:10px 0 0">Log a reading about 2 hours after a meal and Nuru will show you which meals keep you steady.</p>' : ''}</div>`;
}
async function openCoachChat() {
  S.coach = 'chat';
  if (S.coachMsgs === null) { renderM(); try { S.coachMsgs = await store.coachHistory(user.uid); } catch (e) { S.coachMsgs = []; } }
  renderM(); scrollChat();
}
const scrollChat = () => { const scr = $('scr'); if (scr) scr.scrollTop = scr.scrollHeight; };
async function askCoach(text) {
  text = text.trim(); if (!text || S.coachBusy) return;
  S.coachMsgs = [...(S.coachMsgs || []), { role: 'user', text, ts: Date.now() }]; S.coachBusy = true; renderM(); scrollChat();
  try {
    const reply = await coachReply(store, p, S.coachMsgs);
    S.coachMsgs = [...S.coachMsgs, { role: 'model', text: reply, ts: Date.now() }];
    if (store.demo) store.coachSave(user.uid, S.coachMsgs);
  } catch (e) { S.coachMsgs = S.coachMsgs.slice(0, -1); toast(errText(e)); setTimeout(() => { const q = $('cq'); if (q) q.value = text; }, 0); }
  S.coachBusy = false; if (S.tab === 'care' && S.coach === 'chat') { renderM(); scrollChat(); $('cq')?.focus(); }
}
async function runInsights() {
  if (S.insBusy) return; S.insBusy = true; renderM(true);
  try { S.ins = await weeklyInsights(store, p); } catch (e) { toast(errText(e)); }
  S.insBusy = false; if (S.tab === 'care' && S.coach === 'insights') renderM(true);
}

/* ---------- sheet ---------- */
function openS(name, arg) {
  curSheet = name;
  const [t, h] = SH[name](arg);
  const sh = $('sheet') || (() => { const d = document.createElement('div'); d.className = 'sheet'; d.id = 'sheet'; d.innerHTML = '<div id="sheetIn" role="dialog" aria-modal="true"></div>'; document.body.appendChild(d); d.addEventListener('click', e => { if (e.target === d) closeS(); }); bindSheet(d); return d; })();
  $('sheetIn').innerHTML = `<div class="grab"></div><div class="sh"><h3>${t}</h3><button class="close" data-close="1">Close</button></div>${h}`;
  sh.classList.add('on');
  initRulers($('sheetIn'));
  if (name === 'food') { S.meal = arg; listFood(''); }
  if (name === 'breath') runBreath();
  if (name === 'chat') $('thread')?.lastElementChild?.scrollIntoView({ block: 'end' });
}
function closeS() { $('sheet')?.classList.remove('on'); curSheet = null; clearInterval(bTimer); }
function listFood(q) { const dia = isDiabetic(p); q = q.toLowerCase(); $('fr').innerHTML = FOODS.map((f, i) => ({ f, i })).filter(x => (x.f[0] + ' ' + x.f[6]).toLowerCase().includes(q)).map(({ f, i }) => `<div class="res"><div>${esc(f[0])}<div class="mute sm">${f[1]} kcal${dia ? ` · ${f[3]} g carbs ${giPill(f[5])}` : ''}${f[6] && !f[0].toLowerCase().includes(f[6].split(' ')[0]) ? ` · <i>${esc(f[6])}</i>` : ''}</div></div><button data-pick="${i}" style="color:var(--teal2)">Add</button></div>`).join(''); }
function runBreath() {
  let t = 120, ph = 0, s = 0; const Lb = ['Breathe in', 'Hold', 'Breathe out', 'Hold'];
  const step = () => { const bb = $('bb'); if (!bb) return; bb.textContent = Lb[ph % 4]; bb.classList.toggle('in', ph % 4 < 2); ph++; }; step();
  clearInterval(bTimer); bTimer = setInterval(() => { t--; s++; const bc = $('bc'); if (!bc) { clearInterval(bTimer); return; } bc.textContent = Math.floor(t / 60) + ':' + pad(t % 60); if (s % 4 === 0) step(); if (t <= 0) { clearInterval(bTimer); $('bb').textContent = 'Well done'; $('bb').classList.remove('in'); } }, 1000);
}

/* ---------- member data actions ---------- */
async function reloadMe() {
  p = await store.loadMember(user.uid, 'member');
}
async function act(fn, { close = true, keep = true } = {}) {
  try { await fn(); await reloadMe(); if (close) closeS(); renderM(keep); }
  catch (e) { console.error(e); toast('Could not save: ' + errText(e)); }
}
const todayId = arr => { const l = last(arr); return l && l.d === today() ? l.id : undefined; };

function scanCheck() {
  const el = $('scheck'); if (!el || !isDiabetic(p) || !scanItems.length) return;
  const rows = [...$('sheet').querySelectorAll('[data-si]')].filter(c => c.checked).map(c => scanItems[c.dataset.si]);
  el.innerHTML = rows.length ? carbCheck($('sm2').value, rows.reduce((s, x) => s + (x.carbs || 0), 0), mealGi(rows)) : '';
}
async function runScan() {
  let ph; try { ph = await getPhoto(); } catch (e) { if (!/cancel/i.test(String(e?.message || e))) toast('Could not open the camera'); return; }
  const out = $('sout'); if (!out) return;
  out.innerHTML = `<img class="prev" src="${ph.url}" alt="Your meal"><p class="mute" id="sst">Reading your plate…</p>`;
  let r;
  try { r = await scanMeal(store, ph.base64, ph.mimeType); }
  catch (e) { console.error(e); $('sst').textContent = errText(e) + ' You can still add food by hand.'; return; }
  scanItems = r.items; lastScan = { r, url: ph.url };
  out.innerHTML = `<img class="prev" src="${ph.url}" alt="Your meal">${r.sample ? '<p class="pill w" style="margin-top:10px">Demo mode: sample result</p>' : ''}${r.title ? `<h3 style="margin:12px 0 0;color:var(--teal)">${esc(r.title)}</h3>` : ''}
  <div class="card" style="margin-top:12px"><div class="row sp"><span class="num" style="font-size:28px">${scanItems.reduce((s, x) => s + x.kcal, 0)} kcal</span><span class="mute sm">${esc(r.confidence || '')} confidence</span></div>
  ${scanItems.map((x, i) => `<label class="res" style="color:var(--ink);margin:0"><span class="row" style="gap:12px"><input type="checkbox" data-si="${i}" checked style="width:22px;min-height:22px;flex:none;accent-color:var(--teal2)"><span>${esc(x.name)}<span class="mute sm" style="display:block">${esc(x.portion)}${isDiabetic(p) ? ` · ${x.carbs} g carbs ${giPill(x.gi)}` : ''}</span></span></span><span>${x.kcal}</span></label>`).join('') || '<p class="mute">No food found.</p>'}
  ${r.tip ? `<p class="sm" style="margin-bottom:0;color:var(--goldi)">${esc(r.tip)}</p>` : ''}</div><div id="scheck"></div>${scanItems.length ? '<button class="btn" data-savescan="1" style="margin-top:12px">Add to diary with photo</button>' : ''}`;
  scanCheck();
}

function bindSheet(sh) {
  sh.addEventListener('click', e => onMemberClick(e));
  sh.addEventListener('submit', e => onMemberSubmit(e));
  sh.addEventListener('input', e => { const t = e.target; if (t.id === 'fq') listFood(t.value); if (['mh', 'ms', 'mm'].includes(t.id)) $(t.id + 'v').textContent = t.value; });
  sh.addEventListener('change', e => { if (e.target.id === 'sm2') S.meal = e.target.value; if (e.target.id === 'sm2' || e.target.dataset.si != null) scanCheck(); });
}

function onMemberClick(e) {
  const b = e.target.closest('button'); if (!b || role !== 'member') { if (b?.dataset.close) closeS(); return; }
  const D = b.dataset, uid = user.uid;
  if (D.tab) { S.coach = 'home'; S.tab = D.tab; renderM(); return; }
  if (D.close) { closeS(); return; }
  if (D.open) { openS(D.open, D.meal || D.arg); return; }
  if (D.mood) { openS('checkin', +D.mood); return; }
  if (D.photo) { runScan(); return; }
  if (D.sub) { S.sub = D.sub; renderM(); return; }
  if (D.fview) { S.foodView = D.fview; renderM(true); return; }
  if (D.week) { S.weekOff = Math.max(0, Math.min(8, S.weekOff + +D.week)); renderM(true); return; }
  if (D.mealx) { openS('mealx', D.mealx); return; }
  if (D.coach) { if (D.coach === 'chat') { openCoachChat(); return; } S.coach = D.coach; renderM(); return; }
  if (D.ask) { askCoach(D.ask); return; }
  if (D.addm) { const o = document.querySelector(`[data-mopt="${D.addm}"]`); o.hidden = false; o.dataset.on = '1'; b.remove(); initRulers(o); return; }
  if (D.gkind) {
    const a1 = D.gkind === 'HbA1c'; $('gc').value = a1 ? 'a1c' : D.gkind;
    b.parentElement.querySelectorAll('[data-gkind]').forEach(x => x.setAttribute('aria-pressed', x === b));
    document.querySelector('[data-gpane="mmol"]').hidden = a1; document.querySelector('[data-gpane="a1c"]').hidden = !a1;
    const r = document.querySelector(a1 ? '[data-ruler="ga"]' : '[data-ruler="gv"]'); initRulers(r.parentElement);
    const lv = a1 ? null : last(p.glu.filter(x => x.c === D.gkind))?.v;
    r.rulerSet(lv || +r.querySelector('input').value); return;
  }
  if (D.lang) { $('nlang').value = D.lang; b.parentElement.querySelectorAll('[data-lang]').forEach(x => x.setAttribute('aria-pressed', x === b)); return; }
  if (D.coachclear) { S.coachMsgs = []; store.coachClear(user.uid).catch(() => { }); renderM(); return; }
  if (D.insights) { runInsights(); return; }
  if (D.health === 'connect') { openS('health'); return; }
  if (D.health === 'go' || D.health === 'sync') { connectSteps(D.health === 'go'); return; }
  if (D.plandone) { const x = planWeek(p)[+D.plandone]; return act(() => store.saveLog(uid, 'work', { t: x.title, m: x.min }), { close: false }).then(() => toast(x.title + ' done. Well done!')); }
  if (D.mealToggle) { S.openMeal = (S.openMeal ?? mealNow()) === D.mealToggle ? '' : D.mealToggle; renderM(true); return; }
  if (D.alltasks) { S.allTasks = !S.allTasks; renderM(true); return; }
  if (D.metric) { S.metric = D.metric; renderM(true); return; }
  if (D.signout) { closeS(); try { if (store.demo) sessionStorage.setItem('ew-demo-out', '1'); } catch (e) { } store.signOut(); return; }
  if (D.delacct) {
    if ($('dc').value.trim().toUpperCase() !== 'DELETE') { toast('Type DELETE to confirm'); return; }
    b.disabled = true; store.deleteAccount(uid).then(() => { closeS(); toast('Your account was deleted'); }).catch(x => { b.disabled = false; toast(errText(x)); });
    return;
  }
  if (D.pick) return act(() => store.saveLog(uid, 'food', foodEntry(S.meal, +D.pick)));
  if (D.savescan) {
    const m = $('sm2').value, rows = [...$('sheet').querySelectorAll('[data-si]')].filter(c => c.checked).map(c => scanItems[c.dataset.si]);
    if (!rows.length) { toast('Tick at least one food'); return; }
    S.tab = 'food'; S.openMeal = m; S.foodView = 'day';
    const sum = k => rows.reduce((s, x) => s + (x[k] || 0), 0), r = lastScan?.r || {};
    const entry = { m, n: (rows.length === scanItems.length && r.title) ? r.title : rows.map(x => x.name).join(', '), k: sum('kcal'), p: sum('protein'), c: sum('carbs'), f: sum('fat'), ai: true, gi: mealGi(rows), items: rows.map(x => x.name + (x.portion ? ', ' + x.portion : '')) };
    return act(async () => {
      if (r.photo?.id) entry.photo = r.photo.id;                       // live app: photo kept on the server
      else if (store.demo && lastScan?.url) entry.img = await thumb(lastScan.url);   // demo: small copy on this device
      await store.saveLog(uid, 'food', entry);
    }, { keep: false }).then(() => toast('Meal added: ' + entry.k + ' kcal'));
  }
  if (D.slot) return act(async () => { await store.updateProfile(uid, { next: D.slot + ' · Doctor video consult (requested)' }); await store.sendMsg(uid, 'me', 'I would like a doctor consult on ' + D.slot + '.'); });
  if (D.psy) return act(async () => { await store.updateProfile(uid, { psyNext: D.psy + ' · Psychologist video (requested)' }); await store.sendMsg(uid, 'me', 'I would like a psychologist session on ' + D.psy + '.'); });
  if (D.act === 'water') return act(() => store.setDay(uid, { water: p.water + 1 }), { close: !!D.quick }).then(() => D.quick && toast('Water logged: ' + p.water + ' of ' + p.t.water + ' glasses'));
  if (D.act === 'steps') return act(() => store.setDay(uid, { steps: p.steps + 1000 }), { close: !!D.quick }).then(() => D.quick && toast('Steps today: ' + p.steps.toLocaleString()));
  if (D.task) { const t = p.tasks[+D.task]; const done = t.done ? p.done.filter(x => x !== t.text) : [...p.done, t.text]; return act(() => store.setDay(uid, { done }), { close: false }); }
  if (D.del) return act(() => store.delLog(uid, D.del), { close: !!D.closeAfter });
  if (D.work) { const w = WORK[+D.work]; return act(async () => { await store.saveLog(uid, 'work', { t: w[0], m: w[1] }); }, { close: curSheet === 'workouts' }).then(() => toast(w[0] + ' logged: ' + w[1] + ' min')); }
  if (D.mode) return act(() => store.updateProfile(uid, { cyc: { last: today(), len: 28, per: 5, ...(p.cyc || {}), mode: D.mode } }), { close: false });
}

async function onMemberSubmit(e) {
  e.preventDefault(); if (role !== 'member') return;
  const f = e.target, g = id => $(id).value, v = id => +g(id), uid = user.uid;
  if (f.id === 'fcoach') { const q = $('cq'); const t = q.value; q.value = ''; askCoach(t); return; }
  if (f.id === 'fw') { const on = id => document.querySelector(`[data-mopt="${id}"]`)?.dataset.on ? v(id) : 0, mine = last(p.w); return act(() => store.saveLog(uid, 'w', { kg: v('wkg'), fat: on('wfat'), mus: on('wmus'), waist: on('wwa') }, mine && mine.d === today() && !mine.by ? mine.id : undefined)); }
  if (f.id === 'fnuru') return act(() => store.updateProfile(uid, { diet: { ...p.diet, lang: g('nlang'), likes: g('nlike').trim(), avoid: g('navoid').trim(), budget: g('nbud') } })).then(() => toast('Nuru will use this from now on'));
  if (f.id === 'fg') return act(() => g('gc') === 'a1c' ? store.saveLog(uid, 'a1c', { v: v('ga') }, null, g('gd')) : store.saveLog(uid, 'glu', { c: g('gc'), v: v('gv') }, null, g('gd')));
  if (f.id === 'fm') return act(() => store.saveLog(uid, 'sym', { hot: v('mh'), sleep: v('ms'), mood: v('mm') }, todayId(p.sym)));
  if (f.id === 'fmood') return act(async () => { await store.saveLog(uid, 'mood', { v: v('mv'), sl: v('msl') }, todayId(p.mood)); await store.saveJournal(uid, today(), g('mn').trim()); });
  if (f.id === 'fcyc') return act(() => store.updateProfile(uid, { cyc: { per: 5, ...(p.cyc || { mode: 'cycle' }), last: g('cl'), len: v('cn') || 28 } }));
  if (f.id === 'fc') { const t = g('ci').trim(); if (!t) return; try { await store.sendMsg(uid, 'me', t); await reloadMe(); openS('chat'); renderM(true); } catch (x) { toast(errText(x)); } return; }
  if (f.id === 'fscr') {
    const phq = v('q1') + v('q2'), gad = v('q3') + v('q4'), pos = phq >= 3 || gad >= 3;
    try { await store.saveLog(uid, 'scr', { phq, gad }); await reloadMe(); } catch (x) { toast(errText(x)); return; }
    $('scrOut').innerHTML = `<div class="result"><b>Low mood ${phq}/6 · Worry ${gad}/6</b><p style="margin:6px 0 0">${pos ? 'It would help to talk to someone. Your care team can see this result. You can book a psychologist from the Mind tab.' : 'Your answers are in the usual range. Keep checking in.'}</p></div>`;
    $('scrOut').scrollIntoView({ block: 'nearest' }); renderM(true); return;
  }
  if (f.id === 'ftri') {
    const selT = [...f.querySelectorAll('[data-tri]:checked')].map(c => TRI[c.dataset.tri]), lv = Math.max(0, ...selT.map(s => s[1])), out = $('triOut');
    if (!selT.length) { out.innerHTML = '<p class="mute">Tick at least one.</p>'; return; }
    const R = { 4: ['var(--red)', 'Get help now', 'Call 999 or 112, or Kenya Red Cross on 1199 (free, 24/7), or go to the nearest hospital. You do not have to go through this alone. Your care team has been told.', 'Crisis'], 3: ['var(--red)', 'Emergency', 'Call 999 or 112, or go to the nearest emergency department now. Do not wait for an appointment.', 'Emergency'], 2: ['var(--gold)', 'See a doctor today', 'Book the first doctor slot or message your care team. Your care team has been told.', 'Same-day doctor'], 1: ['var(--ok)', 'Self-care is likely enough', 'Rest, fluids and over-the-counter care. Message your care team if it lasts more than 3 days or gets worse.', 'Self-care'] }[lv];
    out.innerHTML = `<div class="result" style="border-left:5px solid ${R[0]}"><b style="font-family:Poppins;font-size:19px">${R[1]}</b><p style="margin:6px 0 0">${R[2]}</p></div>`; out.scrollIntoView({ block: 'nearest' });
    try { await store.saveLog(uid, 'tri', { lvl: R[3], s: selT.map(s => s[0]).join('; ') }); if (lv >= 2) await store.sendMsg(uid, 'me', 'Symptom check: ' + R[3] + '. ' + selT.map(s => s[0]).join(', ') + '.'); await reloadMe(); renderM(true); } catch (x) { toast(errText(x)); }
  }
}

function showMember() {
  root.innerHTML = `<div class="m"><div class="mtop"><img src="./logo.png" alt=""><b id="mtitle">Evolve Well</b><button class="plan" data-open="plans" id="mplan"></button></div><main class="scr" id="scr"></main>
  <button class="fab" data-open="quick" aria-label="Log something: scan a meal, food, water, weight, mood and more">${I(IC.plus)}</button><nav class="tabs" role="tablist" id="tabs"></nav></div>`;
  root.onclick = onMemberClick; root.onsubmit = onMemberSubmit;
  renderM();
}
function renderM(keep) {
  const scr = $('scr'); if (!scr) return;
  const inCoach = S.tab === 'care' && S.coach !== 'home';
  $('mtitle').textContent = inCoach ? (S.coach === 'chat' ? 'Nutrition coach' : 'Nutrition insights') : TITLES[S.tab] || 'Evolve Well'; document.querySelector('.fab').hidden = S.tab === 'care' && S.coach === 'chat'; $('mplan').textContent = PLANS[p.plan || 'essential'].n;
  const her = p.sex === 'F' ? 'Her health' : 'Checks'; TITLES.her = p.sex === 'F' ? 'Her health' : 'Health checks';
  $('tabs').innerHTML = TABS.map(([k, l]) => `<button role="tab" data-tab="${k}" aria-selected="${S.tab === k}">${I(IC[k])}${k === 'her' ? her : l}</button>`).join('');
  scr.classList.toggle('chat', S.tab === 'care' && S.coach === 'chat');
  const y = scr.scrollTop; scr.innerHTML = V[S.tab](); scr.scrollTop = keep ? y : 0;
  if (S.tab === 'home') {
    chart($('c2'), p.w.filter(x => x[S.metric]).map(x => ({ y: x[S.metric], l: fmt(x.d) })), { kg: 'var(--teal2)', fat: '#c8902a', mus: '#2f6fb5', waist: '#b8361f' }[S.metric]);
    if (p.mods.includes('glucose')) chart($('c3'), p.glu.slice(-10).map(x => ({ y: x.v, l: fmt(x.d) })), '#b8361f', [4, p.t.gluMax]);
  }
  if (S.tab === 'mind') chart($('c4'), p.mood.slice(-14).map(x => ({ y: x.v, l: fmt(x.d) })), 'var(--rose)');
  if (S.tab === 'her') chart($('c5'), p.sym.slice(-10).map(x => ({ y: x.hot, l: fmt(x.d) })), 'var(--rose)');
}

/* ---------- clinician portal ---------- */
// Readings a clinician records for a member (body measurements; blood sugar and HbA1c for doctors and nutritionists).
function readingForms(sugarOnly) {
  const canBody = ['doctor', 'admin', 'nutritionist', 'fitness'].includes(role) && !sugarOnly, canSugar = ['doctor', 'admin', 'nutritionist'].includes(role);
  if (!canBody && !canSugar) return '';
  const date = id => `<div><label for="${id}">Date</label><input id="${id}" type="date" max="${today()}" min="${ago(365)}" value="${today()}"></div>`;
  return `<div class="dg" style="margin-bottom:14px">${canBody ? `<form class="card" id="frw"><h3>Record body measurements</h3><div class="grid2">
    <div><label for="rkg">Weight (kg)</label><input id="rkg" type="number" step="0.1" min="30" max="300" required></div><div><label for="rfat">Body fat (%)</label><input id="rfat" type="number" step="0.1" min="0" max="70"></div>
    <div><label for="rmus">Muscle (kg)</label><input id="rmus" type="number" step="0.1" min="0" max="150"></div><div><label for="rwa">Waist (cm)</label><input id="rwa" type="number" step="0.5" min="40" max="250"></div>
    ${date('rwd')}</div><button class="btn" style="margin-top:12px">Save to the member's record</button></form>` : ''}
    ${canSugar ? `<form class="card" id="frg"><h3>Record blood sugar</h3><div class="grid2">
    <div><label for="rgc">Type</label><select id="rgc">${GLU_KINDS.map(k => `<option>${k}</option>`).join('')}<option value="a1c">HbA1c (%)</option></select></div>
    <div><label for="rgv">Value (mmol/L, or % for HbA1c)</label><input id="rgv" type="number" step="0.1" min="1" max="40" required></div>${date('rgd')}</div>
    <button class="btn" style="margin-top:12px">Save to the member's record</button></form>` : ''}</div>`;
}

/* ---------- clinician portal (screens) ---------- */
const COL = { r: 'var(--red)', w: 'var(--gold)', k: 'var(--ok)' };
const kpi = (l, v, s, c) => `<div class="card"><span class="mute sm">${l}</span><span class="num" style="${c ? 'color:' + c : ''}">${v}</span><span class="mute sm">${s}</span></div>`;
async function showPortal() {
  const nm = await store.staffName(user.uid).catch(() => '');
  root.innerHTML = `<div class="pt"><div class="ptop"><img src="./logo.png" alt=""><span><b>Evolve Well</b><small>Clinician dashboard</small></span><span class="who">${esc(nm || user.email || '')}<br>${ROLE_NAME[role] || 'Staff'}</span><button data-signout="1">Sign out</button></div>
  <div class="pbody"><aside><p class="clin" id="clin"></p><div class="plist" id="plist"><p class="mute">Loading members…</p></div></aside><section id="det"></section></div></div>`;
  root.onclick = onPortalClick; root.onsubmit = onPortalSubmit;
  S.dtab = role === 'psychologist' ? 'mind' : role === 'fitness' ? 'act' : role === 'nutritionist' ? 'diab' : 'over';
  S.dcoach = null;
  await loadMembers();
}
async function loadMembers() {
  try { members = (await store.listMembers()).map(m => ({ ...m, flags: decFlags(m.flags) })); } catch (e) { toast(errText(e)); members = []; }
  members.sort((a, b) => urgency(b.flags) - urgency(a.flags));
  if (!sel && members.length) sel = members[0].id;
  renderList();
  if (sel) await openMember(sel);
  else $('det').innerHTML = '<div class="card empty">No members yet. Members appear here after they create an account in the app.</div>';
}
function renderList() {
  const mrr = members.reduce((s, m) => s + (PLANS[m.plan || 'essential']?.p || 0), 0);
  $('clin').innerHTML = `<b>${members.length}</b> members · <b>${kes(mrr)}</b> a month<br>Sorted by who needs attention`;
  $('plist').innerHTML = members.map(m => { const f = m.flags || []; const top = f.find(x => x[0] !== 'k'); return `<button data-sel="${esc(m.id)}" ${sel === m.id ? 'aria-current="true"' : ''}><b>${esc(m.name || 'New member')}</b> <span class="mute sm">${PLANS[m.plan || 'essential'].n}</span>${top ? `<div><span class="pill ${top[0]}">${esc(top[1])}</span>${f.length > 1 ? ` <span class="mute sm">+${f.length - 1}</span>` : ''}</div>` : '<div class="mute sm">On track</div>'}</button>`; }).join('');
}
let pm = null;
async function openMember(id) {
  sel = id; renderList();
  try { pm = await store.loadMember(id, role); } catch (e) { toast(errText(e)); return; }
  const f = flags(pm), m = members.find(x => x.id === id); if (m && JSON.stringify(m.flags) !== JSON.stringify(f)) { m.flags = f; renderList(); }
  renderDetail();
}
function renderDetail() {
  const p = pm, psy = role === 'psychologist', doc = role === 'doctor' || role === 'admin', nut = role === 'nutritionist', fit = role === 'fitness';
  const tabsD = psy ? [['mind', 'Mind'], ['notes', 'Notes & messages'], ['plan', 'Wellbeing plan']]
    : nut ? [['diab', isDiabetic(p) ? 'Diabetes & Nuru' : 'Personalise Nuru'], ['over', 'Overview'], ['body', 'Body & food'], ['coach', 'Nuru chats'], ['notes', 'Notes & messages'], ['plan', 'Programme']]
    : fit ? [['act', 'Activity & plan'], ['over', 'Overview'], ['body', 'Body'], ['notes', 'Notes & messages'], ['plan', 'Programme']]
    : [['over', 'Overview'], ['body', 'Body & food'], ...(isDiabetic(p) ? [['diab', 'Diabetes']] : []), ['act', 'Activity'], ['mind', 'Mind'], ['her', "Women's health"], ['notes', 'Notes & messages'], ['plan', 'Programme']];
  if (!tabsD.some(t => t[0] === S.dtab)) S.dtab = tabsD[0][0];
  const ws = p.w.filter(x => x.kg), l = last(ws) || {}, w0 = ws[0] || {}, k = tot(p), sc = last(p.scr), lm = lastMood(p);
  const lastM = m => last(p.w.filter(x => x[m]))?.[m], firstM = m => p.w.find(x => x[m])?.[m];
  const fg = p.glu.filter(x => x.c === 'Fasting').slice(-7), avg = fg.length ? (fg.reduce((s, x) => s + x.v, 0) / fg.length).toFixed(1) : '–';
  const pct = w0.kg ? ((w0.kg - l.kg) / w0.kg * 100).toFixed(1) : '0', avgSl = p.mood.length ? (p.mood.slice(-7).reduce((s, m) => s + m.sl, 0) / Math.min(7, p.mood.length)).toFixed(1) : '–';
  const nextOpts = slots(psy ? ['12:30', '18:00'] : ['09:00', '15:30'], 6);
  const days14 = Array.from({ length: 14 }, (_, i) => ago(13 - i)), st14 = days14.map(d => stepsOn(p, d)), mx14 = Math.max(p.t.steps * 1.15, ...st14);
  const avg7 = Math.round(st14.slice(-7).reduce((a, b) => a + b, 0) / 7), prev7 = Math.round(st14.slice(0, 7).reduce((a, b) => a + b, 0) / 7);
  const pw = planWeek(p), lastSync = (p.activity || []).filter(a => a.src !== 'manual').slice(-1)[0];
  const srcName = { apple: 'Apple Health', android: 'Health Connect', demo: 'sample data' }[lastSync?.src] || 'typed in by the member';
  const prow = (x, i) => `<div class="wp"><select data-wp="day" aria-label="Day">${DAYS.map((n, j) => `<option value="${j}" ${x.day === j ? 'selected' : ''}>${n}</option>`).join('')}</select><input data-wp="title" value="${esc(x.title || '')}" placeholder="Workout, e.g. Brisk walk" maxlength="60"><input data-wp="min" type="number" min="0" max="300" value="${x.min || ''}" placeholder="min"><input data-wp="note" value="${esc(x.note || '')}" placeholder="Note for the member (optional)" maxlength="120" style="grid-column:2/4"></div>`;
  const B = {
    act: () => `<div class="kpis">${kpi('Steps, 7-day average', avg7.toLocaleString(), (avg7 >= prev7 ? '▲ ' : '▼ ') + Math.abs(avg7 - prev7).toLocaleString() + ' vs week before · goal ' + p.t.steps.toLocaleString(), avg7 < p.t.steps * .3 ? 'var(--red)' : '')}${kpi('Active minutes', weekMin(p) + (p.activity || []).filter(a => diff(today(), a.d) < 7).reduce((s, a) => s + (a.active || 0), 0) + ' min', 'last 7 days · goal ' + p.t.move)}${kpi('Plan this week', pw.length ? pw.filter(x => x.done).length + ' of ' + pw.length : '–', pw.length ? 'workouts done' : 'no plan yet')}</div>
     <div class="card" style="margin-top:14px"><div class="row sp"><h3 style="margin:0">Steps, last 14 days</h3><span class="mute sm">${lastSync ? 'Synced from ' + srcName : 'Not connected: ' + srcName}</span></div>
     <div class="dbar">${days14.map((d, i) => `<div><i style="height:${Math.max(3, st14[i] / mx14 * 118)}px;background:${!st14[i] ? 'var(--line)' : st14[i] >= p.t.steps ? 'var(--ok)' : st14[i] < p.t.steps * .3 ? '#d98b7a' : 'var(--teal2)'}" title="${fmt(d)}: ${st14[i].toLocaleString()} steps"></i><span>${pd(d).getDate()}</span></div>`).join('')}<b class="goal" style="bottom:${p.t.steps / mx14 * 118 + 17}px"></b></div>
     <p class="mute sm" style="margin:8px 0 0">Dashed line: daily goal. Green reached it; red is under 30% of it. Three red days in a row raise a "Low activity" flag.</p></div>
     <div class="dg" style="margin-top:14px">${fit || doc ? `<form class="card" id="fwp"><h3>Weekly workout plan</h3><p class="mute sm" style="margin-top:0">The member sees this on their Fitness screen and ticks off each workout. It repeats every week until you change it.</p><div id="wprows">${(p.wplan.length ? p.wplan : [{ day: 0 }]).map(prow).join('')}</div>
       <button type="button" class="lnk2" data-wpadd="1" style="margin:4px 0 10px">+ Add a workout</button><button class="btn">Save plan</button></form>` : ''}
     <div class="card"><h3>This week</h3>${pw.map(x => `<div class="res"><span><b>${DAYS[x.day]}</b> · ${esc(x.title)} · ${x.min} min</span>${x.done ? '<span class="pill k">Done</span>' : x.d < today() ? '<span class="pill r">Missed</span>' : '<span class="mute sm">Coming up</span>'}</div>`).join('') || '<p class="mute">No plan set yet.</p>'}
       <h3 style="margin-top:18px">Workouts logged</h3>${p.work.slice().reverse().slice(0, 6).map(w => `<div class="res"><span>${fmt(w.d)} · ${esc(w.t)}</span><span class="mute">${w.m} min</span></div>`).join('') || '<p class="mute">None logged</p>'}</div></div>`,
    over: () => `<div class="kpis">${kpi('Weight', (l.kg || '–') + ' kg', '−' + pct + '% since joining')}${p.mods.includes('glucose') ? kpi('Fasting glucose', avg, '7-day avg, target ≤ ' + p.t.gluMax, avg > p.t.gluMax ? 'var(--red)' : '') : kpi('Body fat', (l.fat || '–') + '%', 'from ' + (w0.fat || '–') + '%')}${kpi('Mood · sleep', (lm ? MOODS[lm.v - 1][0] : '–') + ' · ' + avgSl + ' h', 'latest check-in')}${kpi('Steps', avg7.toLocaleString(), '7-day average, goal ' + p.t.steps.toLocaleString(), avg7 < p.t.steps * .3 ? 'var(--red)' : '')}</div>
     <div class="dg"><div class="card"><h3>Needs attention</h3>${flags(p).map(f => `<div class="flag"><span class="dot" style="background:${COL[f[0]]}"></span>${esc(f[1])}</div>`).join('') || '<p class="mute">Nothing flagged</p>'}${p.tri.length ? `<p class="mute sm" style="margin-bottom:0">Last symptom check ${fmt(last(p.tri).d)}: ${esc(last(p.tri).s)}</p>` : ''}</div>
     <div class="card"><h3>Weight</h3><svg class="chart" id="d1"></svg></div></div>`,
    body: () => `${readingForms()}<div class="kpis">${kpi('Body fat · muscle', (lastM('fat') || '–') + '% · ' + (lastM('mus') || '–') + ' kg', 'from ' + (firstM('fat') || '–') + '% · ' + (firstM('mus') || '–') + ' kg')}${kpi('BMI · waist', bmi(p) + ' · ' + (lastM('waist') || '–') + ' cm', 'goal ' + p.t.goal + ' kg')}${kpi('Today', Math.round(k.k) + ' kcal', 'of ' + p.t.kcal + ' · ' + p.steps.toLocaleString() + ' steps')}</div>
     <div class="dg"><div class="card"><h3>Weight</h3><svg class="chart" id="d1"></svg></div>
     <div class="card"><h3>Today's food</h3>${p.food.filter(f => f.d === today()).map(f => `<div class="res"><span class="row">${f.img ? `<img class="dthumb" src="${esc(f.img)}" alt="">` : ''}<span>${esc(f.m)}: ${esc(f.n)}${f.ai ? ' <span class="pill w" style="font-size:11px">AI scan</span>' : ''}${f.items?.length ? `<small class="mute" style="display:block">${f.items.map(esc).join(' · ')}</small>` : ''}</span></span><span class="mute">${f.k}</span></div>`).join('') || '<p class="mute">Nothing logged today</p>'}<p class="mute sm" style="margin-bottom:0">Protein ${Math.round(k.p)} g · carbs ${Math.round(k.c)} g · fat ${Math.round(k.f)} g</p></div>
     ${p.mods.includes('glucose') || (p.a1c || []).length ? `<div class="card"><h3>Blood sugar</h3><div class="tl"><table><thead><tr><th>Date</th><th>Type</th><th>Value</th><th>By</th></tr></thead><tbody>${[...p.glu.map(x => ({ ...x, u: 'mmol/L' })), ...(p.a1c || []).map(x => ({ ...x, c: 'HbA1c', u: '%' }))].sort((a, b) => b.ts - a.ts).map(x => `<tr><td>${fmt(x.d)}</td><td>${esc(x.c)}</td><td style="color:${(x.u === '%' ? x.v >= 7 : hiG(p, x)) ? 'var(--red)' : 'inherit'};font-weight:600;white-space:nowrap">${x.v} ${x.u}</td><td class="mute sm">${esc(x.by || 'Member')}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
     <div class="card"><h3>Body measurements</h3><div class="tl"><table><thead><tr><th>Date</th><th>kg</th><th>Fat %</th><th>Muscle</th><th>Waist</th><th>By</th></tr></thead><tbody>${p.w.slice().reverse().slice(0, 12).map(x => `<tr><td>${fmt(x.d)}</td><td><b>${x.kg || '–'}</b></td><td>${x.fat || '–'}</td><td>${x.mus || '–'}</td><td>${x.waist || '–'}</td><td class="mute sm">${esc(x.by || 'Member')}</td></tr>`).join('') || '<tr><td colspan="6" class="mute">None yet</td></tr>'}</tbody></table></div></div>
     <div class="card"><h3>Workouts</h3>${p.work.slice().reverse().slice(0, 6).map(w => `<div class="res"><span>${fmt(w.d)} · ${esc(w.t)}</span><span class="mute">${w.m} min</span></div>`).join('') || '<p class="mute">None logged</p>'}</div></div>`,
    mind: () => `<div class="kpis">${kpi('Latest mood', lm ? MOODS[lm.v - 1][0] : '–', lm ? fmt(lm.d) : 'no check-in')}${kpi('PHQ-2 · GAD-2', sc ? sc.phq + ' · ' + sc.gad : '–', '3 or more is positive', sc && (sc.phq >= 3 || sc.gad >= 3) ? 'var(--red)' : '')}${kpi('Average sleep', avgSl + ' h', 'last 7 check-ins')}</div>
     <div class="dg"><div class="card"><h3>Mood, last two weeks</h3><svg class="chart" id="d2"></svg></div>
     <div class="card"><h3>Journal</h3>${psy ? `<div class="tl">${p.mood.filter(m => m.n).slice().reverse().map(m => `<div class="res" style="display:block"><span class="mute sm">${fmt(m.d)}</span><div>${esc(m.n)}</div></div>`).join('') || '<p class="mute">No entries</p>'}</div>` : '<p class="mute">Visible to psychologists only.</p>'}</div></div>`,
    her: () => {
      const c = p.cyc; if (p.sex !== 'F' || !c) return '<p class="mute">No women\'s health programme for this member.</p>'; const ci = c.mode === 'cycle' ? cycleInfo(c) : null;
      return `<div class="kpis">${ci ? kpi('Cycle day', ci.day, ci.ph) + kpi('Cycle length', c.len + ' days', 'next period ' + fmt(ci.next)) : c.mode === 'preg' ? kpi('Pregnancy', Math.floor(diff(today(), c.last) / 7) + ' weeks', 'due ' + fmt(addD(c.last, 280))) : kpi('Menopause', 'Programme', 'last period ' + fmt(c.last))}</div>
      ${p.sym.length ? `<div class="card"><h3>Symptom log</h3><div class="tl"><table><thead><tr><th>Date</th><th>Hot flashes</th><th>Sleep</th><th>Mood</th></tr></thead><tbody>${p.sym.slice().reverse().map(x => `<tr><td>${fmt(x.d)}</td><td>${x.hot}/10</td><td>${x.sleep}/5</td><td>${x.mood}/5</td></tr>`).join('')}</tbody></table></div></div>` : ''}`;
    },
    diab: () => {
      const d = p.diet, dia = isDiabetic(p), days7 = Array.from({ length: 7 }, (_, i) => ago(i)), m = carbMetrics(p, days7), ch = m.checks.slice().reverse();
      return `${readingForms(true)}${dia ? `<div class="kpis">${kpi('Main meals within carb budget', m.inBudget != null ? m.inBudget + '%' : '–', 'last 7 days')}${kpi('After-meal under 10', m.afterIn ? m.afterIn[0] + ' of ' + m.afterIn[1] : '–', 'readings 30 min to 3 h after a meal', m.afterIn && m.afterIn[0] / m.afterIn[1] < .5 ? 'var(--red)' : '')}${kpi('Fasting in target', m.fasting ? m.fasting[0] + ' of ' + m.fasting[1] : '–', 'up to ' + p.t.gluMax + ' mmol/L')}${(() => { const a = latestA1c(p); return kpi('HbA1c', a ? a.v + '%' : '–', a ? (a.d ? fmt(a.d) : '') + (a.by ? ' · ' + a.by : '') : 'not recorded', a && a.v >= 8 ? 'var(--red)' : ''); })()}</div>
      <div class="card" style="margin-top:14px"><div class="row sp"><h3 style="margin:0;white-space:nowrap">Meals, carbs &amp; sugar</h3><span class="mute sm">last 7 days · ${m.highGi.length ? 'often high GI: ' + m.highGi.map(esc).join(', ') : 'no repeated high-GI foods'}</span></div>
      <div class="tl" style="max-height:420px"><table><thead><tr><th>Day</th><th>Meal</th><th>Food</th><th>Carbs</th><th>GI</th><th>After meal</th></tr></thead><tbody>${ch.map(c => `<tr><td>${fmt(c.d)}</td><td>${esc(c.m)}</td><td>${esc(c.n)}</td><td style="color:${c.over ? 'var(--red)' : 'var(--ok)'};white-space:nowrap"><b>${c.c} g</b> <span class="mute sm">/ ${c.lo}–${c.hi}</span></td><td>${giPill(c.gi)}</td><td style="color:${c.after >= 10 ? 'var(--red)' : ''}">${c.after != null ? c.after + ' mmol/L' : '<span class="mute">–</span>'}</td></tr>`).join('') || '<tr><td colspan="6" class="mute">No meals logged this week</td></tr>'}</tbody></table></div></div>` : ''}
      <div class="dg" style="margin-top:14px"><form class="card" id="fdiet"><h3>Personalise Nuru for ${esc((p.name || '').split(' ')[0])}</h3><p class="mute sm" style="margin-top:0">Nuru follows these in every chat and weekly review. The member sees them in Personalise Nuru.</p>
        <label for="ddm">Diabetes</label><select id="ddm">${Object.entries(DM).filter(([k]) => k !== 'unspecified').map(([k, n]) => `<option value="${k}" ${d.dm === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
        ${!dia ? '' : `<label class="chkrow"><input type="checkbox" id="dlows" ${d.lows ? 'checked' : ''}> Takes insulin or a tablet that can cause lows (Nuru adds hypo safety advice)</label>`}
        <label>Carb budget per meal (g)</label>${MEALS.map(mm => `<div class="wp" style="grid-template-columns:84px 1fr 1fr"><b style="align-self:center">${mm}</b><input type="number" min="0" max="200" data-cb="${mm}" data-i="0" value="${d.carbs[mm][0]}" aria-label="${mm} lowest"><input type="number" min="0" max="250" data-cb="${mm}" data-i="1" value="${d.carbs[mm][1]}" aria-label="${mm} highest"></div>`).join('')}
        <label for="dguide">Your guidance for Nuru</label><textarea id="dguide" rows="4" maxlength="600" placeholder="e.g. Works night shifts, supper at 2 am. Keep ugali to one fist of dona. Push protein at breakfast.">${esc(d.guide)}</textarea>
        <button class="btn" style="margin-top:14px">Save</button></form>
      <div class="card"><h3>What the member chose</h3><div class="res"><span>Nuru speaks</span><span class="mute">${LANGS[d.lang]}</span></div><div class="res"><span>Loves</span><span class="mute">${esc(d.likes) || '–'}</span></div><div class="res"><span>Avoids</span><span class="mute">${esc(d.avoid) || '–'}</span></div><div class="res"><span>Budget</span><span class="mute">${d.budget === 'low' ? 'Keep it affordable' : 'Any'}</span></div>
        <h3 style="margin-top:18px">How Nuru uses this</h3><p class="sm" style="margin-top:0">${dia ? 'Diabetes mode: Nuru plans meals on the Kenyan diabetes plate, prefers lower-GI local foods, checks each meal against these carb budgets, links meals to the member\'s after-meal readings, and never gives or changes medicine doses.' : 'Nuru speaks the member\'s language and builds on the foods they love. Set a diabetes type, or switch on glucose tracking in Programme, to turn on diabetes mode.'}</p></div></div>`;
    },
    coach: () => `<div class="dg"><div class="card"><h3>Conversations with Nuru</h3><div class="tl" id="dcoach" style="max-height:560px">${S.dcoach === null ? '<p class="mute">Loading…</p>' : S.dcoach.map(m => `<div class="msg ${m.role === 'user' ? 'dr' : 'me'}">${esc(m.text).replace(/\n/g, '<br>')}<div>${m.role === 'user' ? esc((p.name || '').split(' ')[0]) : 'Nuru (AI)'} · ${new Date(m.ts).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div></div>`).join('') || '<p class="mute">No chats with Nuru yet.</p>'}</div></div>
     <div class="card"><h3>Your oversight</h3><p style="margin-top:0">Check that Nuru's advice fits this member. To correct or add to it:</p><p>· give Nuru guidance and carb budgets for this member (${isDiabetic(p) ? 'Diabetes & Nuru' : 'Personalise Nuru'})<br>· message the member (Notes & messages)<br>· change their calorie and weight targets, which Nuru follows (Programme)<br>· write a care note for the doctor and fitness coach</p></div></div>`,
    notes: () => `<div class="dg"><div class="card"><h3>Messages</h3><div class="tl">${p.msgs.map(m => `<div class="msg ${m.from === 'me' ? 'dr' : 'me'}">${esc(m.text)}<div>${m.from === 'me' ? 'Member' : 'Care team'} · ${esc(m.label || '')}</div></div>`).join('') || '<p class="mute">No messages</p>'}</div>
     <form id="fr2" class="row" style="margin-top:10px"><input id="ri" placeholder="Reply to ${esc((p.name || '').split(' ')[0])}" autocomplete="off" maxlength="2000"><button class="btn" style="width:auto">Send</button></form></div>
     <div class="card"><h3>${psy ? 'Therapy notes (private)' : 'Care notes (doctor, nutritionist, fitness coach)'}</h3>${(psy ? p.therapy : p.notes).slice().reverse().map(n => `<div class="res" style="display:block"><span class="mute sm">${fmt(n.d)}${n.by ? ' · ' + esc(n.by) : ''}</span><div>${esc(n.text)}</div></div>`).join('') || '<p class="mute">No notes yet</p>'}
     <form id="fn"><textarea id="ni" rows="3" placeholder="Add a note" style="margin-top:10px"></textarea>${doc || psy ? `<select id="nb" style="margin-top:8px"><option value="">${psy ? 'Next session' : 'Follow-up'}: keep as is (${esc(psy ? p.psyNext || 'Not booked' : p.next || 'Not booked')})</option>${nextOpts.map(s => `<option>${s}</option>`).join('')}</select>` : ''}<button class="btn" style="margin-top:8px">Save</button></form></div></div>`,
    plan: () => `<div class="dg"><form class="card" id="ft"><h3>${psy ? 'Wellbeing tasks' : 'Targets and tasks'}</h3>
     ${psy ? '' : `<div class="tg"><div><label for="tk">Calories a day</label><input id="tk" type="number" value="${p.t.kcal}"></div><div><label for="ts">Steps a day</label><input id="ts" type="number" value="${p.t.steps}"></div><div><label for="tmv">Active min a week</label><input id="tmv" type="number" value="${p.t.move}"></div><div><label for="tg2">Goal weight (kg)</label><input id="tg2" type="number" step="0.1" value="${p.t.goal}"></div><div><label for="tgl">Fasting glucose max</label><input id="tgl" type="number" step="0.1" value="${p.t.gluMax}"></div><div><label for="tpl">Membership plan</label><select id="tpl">${Object.entries(PLANS).map(([kk, v]) => `<option value="${kk}" ${p.plan === kk ? 'selected' : ''}>${v.n}</option>`).join('')}</select></div></div>
     <label for="tpr">Programme</label><input id="tpr" value="${esc(p.programme || '')}">
     <label>Tracking in the member's app</label><div class="row" style="flex-wrap:wrap;gap:16px">${[['weight', 'Weight'], ['glucose', 'Glucose'], ['meno', 'Menopause'], ['mind', 'Mind focus']].map(([m, n]) => `<label style="margin:0;color:var(--ink);display:flex;gap:6px;align-items:center"><input type="checkbox" data-mod="${m}" ${p.mods.includes(m) ? 'checked' : ''} style="width:20px;min-height:20px;accent-color:var(--teal2)">${n}</label>`).join('')}</div>`}
     <label for="tt">Daily tasks, one per line</label><textarea id="tt" rows="5">${esc(p.tasks.map(t => t.text).join('\n'))}</textarea>
     <button class="btn" style="margin-top:12px">Save plan</button></form>
     ${!doc ? '' : `<div class="card"><h3>Medication</h3>${p.meds.map((m, i) => `<div class="res"><span><b>${esc(m.n)}</b> <span class="mute">${esc(m.f)}</span></span><button class="x" data-delmed="${i}" aria-label="Remove ${esc(m.n)}">×</button></div>`).join('') || '<p class="mute">None</p>'}
     <form id="fmed" style="margin-top:10px"><div class="tg"><input id="mn2" placeholder="Drug and dose" required><input id="mf" placeholder="How often"></div><button class="btn o" style="margin-top:8px">Add prescription</button></form></div>`}</div>`
  };
  $('det').innerHTML = `<div class="dh"><h2>${esc(p.name || 'New member')}</h2><div class="mute" style="margin-top:4px">${p.age || '–'} · ${p.sex === 'F' ? 'Female' : 'Male'} · ${PLANS[p.plan || 'essential'].n} · ${esc(p.programme || '')}</div><div style="margin-top:6px;color:var(--goldi);font-weight:600;font-size:14px">${psy ? 'Next session: ' + esc(p.psyNext || 'Not booked') : 'Next follow-up: ' + esc(p.next || 'Not booked')}</div></div>
  <nav class="dtabs">${tabsD.map(([kk, n]) => `<button data-dtab="${kk}" aria-pressed="${S.dtab === kk}">${n}</button>`).join('')}</nav>${B[S.dtab]()}`;
  if (S.dtab === 'coach' && S.dcoach === null) store.staffCoach(sel).then(r => { S.dcoach = r || []; if (S.dtab === 'coach') renderDetail(); }).catch(e => { S.dcoach = []; toast(errText(e)); renderDetail(); });
  chart($('d1'), ws.map(x => ({ y: x.kg, l: fmt(x.d) })), 'var(--teal2)');
  chart($('d2'), p.mood.slice(-14).map(x => ({ y: x.v, l: fmt(x.d) })), 'var(--rose)');
}
async function staffAct(fn, msg) { try { await fn(); members = (await store.listMembers()).map(m => ({ ...m, flags: decFlags(m.flags) })); await openMember(sel); if (msg) toast(msg); } catch (e) { console.error(e); toast('Could not save: ' + errText(e)); } }
function onPortalClick(e) {
  const b = e.target.closest('button'); if (!b) return; const D = b.dataset;
  if (D.signout) { sel = null; store.signOut(); return; }
  if (D.sel) { S.dcoach = null; openMember(D.sel); return; }
  if (D.dtab) { S.dtab = D.dtab; renderDetail(); return; }
  if (D.wpadd) { $('wprows').insertAdjacentHTML('beforeend', `<div class="wp"><select data-wp="day" aria-label="Day">${DAYS.map((n, j) => `<option value="${j}">${n}</option>`).join('')}</select><input data-wp="title" placeholder="Workout, e.g. Brisk walk" maxlength="60"><input data-wp="min" type="number" min="0" max="300" placeholder="min"><input data-wp="note" placeholder="Note for the member (optional)" maxlength="120" style="grid-column:2/4"></div>`); return; }
  if (D.delmed) { const meds = pm.meds.filter((_, i) => i !== +D.delmed); staffAct(() => store.updateProfile(sel, { meds })); }
}
function onPortalSubmit(e) {
  e.preventDefault(); const id = e.target.id, g = x => $(x).value, psy = role === 'psychologist', p = pm;
  if (id === 'ft') {
    const old = p.tasks.map(t => t.text), tasks = g('tt').split('\n').map(s => s.trim()).filter(Boolean);
    const patch = { tasks };
    if (!psy) Object.assign(patch, { t: { ...p.t, kcal: +g('tk'), steps: +g('ts'), move: +g('tmv'), goal: +g('tg2'), gluMax: +g('tgl') }, plan: g('tpl'), programme: g('tpr').trim(), mods: [...document.querySelectorAll('[data-mod]:checked')].map(c => c.dataset.mod) });
    staffAct(async () => { await store.updateProfile(sel, patch); if (JSON.stringify(old) !== JSON.stringify(tasks) || !psy) await store.sendMsg(sel, 'dr', psy ? 'Your psychologist updated your wellbeing plan. See it on Home.' : 'Your ' + (ROLE_NAME[role] || 'care team').toLowerCase() + ' updated your plan. See it on Home.'); }, 'Plan saved. The member sees it in their app.');
  }
  if (id === 'fr2') { const t = g('ri').trim(); if (t) staffAct(() => store.sendMsg(sel, 'dr', t)); }
  if (id === 'fn') {
    const t = g('ni').trim(), nb = $('nb')?.value || '';
    staffAct(async () => { if (t) await store.addNote(sel, psy ? 'therapy' : 'notes', t, (ROLE_NAME[role] || '')); if (nb) { await store.updateProfile(sel, psy ? { psyNext: nb + ' · Psychologist video' } : { next: nb + ' · Doctor video consult' }); await store.sendMsg(sel, 'dr', 'Your ' + (psy ? 'session' : 'follow-up') + ' is confirmed: ' + nb + '.'); } }, 'Saved');
  }
  if (id === 'frw') { const n = x => +g(x) || 0; return staffAct(() => store.saveLog(sel, 'w', { kg: n('rkg'), fat: n('rfat'), mus: n('rmus'), waist: n('rwa') }, null, g('rwd')), 'Measurements saved to the record'); }
  if (id === 'frg') { const a = g('rgc') === 'a1c', val = +g('rgv'); if (a && (val < 3 || val > 20)) return toast('HbA1c is a percentage between 3 and 20'); return staffAct(() => a ? store.saveLog(sel, 'a1c', { v: val }, null, g('rgd')) : store.saveLog(sel, 'glu', { c: g('rgc'), v: val }, null, g('rgd')), (a ? 'HbA1c' : 'Blood sugar') + ' saved to the record'); }
  if (id === 'fdiet') {
    const v = x => $(x)?.value, carbs = {};
    MEALS.forEach(mm => { carbs[mm] = [0, 1].map(i => +document.querySelector(`[data-cb="${mm}"][data-i="${i}"]`).value || 0); });
    staffAct(() => store.updateProfile(sel, { ...(v('ddm') !== 'none' && !pm.mods.includes('glucose') ? { mods: [...pm.mods, 'glucose'] } : {}), diet: { ...pm.diet, dm: v('ddm'), lows: !!$('dlows')?.checked, carbs, guide: v('dguide').trim() } }), 'Saved. Nuru will follow this from the next message.');
  }
  if (id === 'fwp') {
    const wplan = [...$('wprows').querySelectorAll('.wp')].map(r => { const v = k => r.querySelector(`[data-wp="${k}"]`).value; return { day: +v('day'), title: v('title').trim(), min: +v('min') || 0, note: v('note').trim() }; }).filter(x => x.title);
    staffAct(() => store.updateProfile(sel, { wplan }), 'Workout plan saved');
  }
  if (id === 'fmed') staffAct(() => store.updateProfile(sel, { meds: [...p.meds, { n: g('mn2').trim(), f: g('mf').trim() || 'As directed' }] }));
}

/* ---------- start ---------- */
function showNotice(title, text) {
  root.onclick = null;
  root.innerHTML = `<div class="auth"><div class="notice"><img class="logo" src="./logo.png" alt=""><h1>${title}</h1><p>${text}</p><button class="btn o" id="so">Sign out</button></div></div>`;
  $('so').onclick = () => store.signOut();
}
async function enter() {
  role = await store.role(user.uid);
  const staffRole = !['member', 'new'].includes(role);
  if (DASH && !staffRole) return showNotice('For clinicians only', 'This dashboard is for Evolve Well clinicians. Members, please use the Evolve Well app on your phone.');
  if (!DASH && staffRole) return showNotice('Use the clinician dashboard', 'Clinician accounts open members\' records on ' + DASH_URL + '. This app is for members.');
  if (role === 'new') return showOnboard();
  if (role === 'member') { await reloadMe(); S.tab = 'home'; showMember(); syncSteps(true).catch(() => { }); return; }
  return showPortal();
}
async function boot() {
  store = await createStore();
  if (Capacitor.isNativePlatform()) {
    import('@capacitor/splash-screen').then(m => m.SplashScreen.hide()).catch(() => { });
    import('@capacitor/app').then(({ App }) => App.addListener('resume', () => syncSteps(true).catch(() => { }))).catch(() => { });
    import('@capacitor/app').then(({ App }) => App.addListener('backButton', ({ canGoBack }) => { if (curSheet) closeS(); else if (role === 'member' && S.coach !== 'home') { S.coach = 'home'; renderM(); } else if (role === 'member' && S.tab !== 'home') { S.tab = 'home'; renderM(); } else if (!canGoBack) App.exitApp(); })).catch(() => { });
  }
  store.onAuth(async u => {
    user = u; role = null; p = null; sel = null;
    if (!u) {
      // Demo of the members' app: always open straight into the app. The sign-in screen shows only
      // right after someone taps Sign out (so the demo buttons can be seen), never on opening.
      let out = false; try { out = sessionStorage.getItem('ew-demo-out') === '1'; sessionStorage.removeItem('ew-demo-out'); } catch (e) { }
      if (store.demo && !DASH && !out) return store.signInAs('demo-member');
      return showAuth();
    }
    try { await enter(); } catch (e) { console.error(e); root.innerHTML = `<div class="auth"><div><img class="logo" src="./logo.png" alt=""><h1>Could not load</h1><p>${esc(errText(e))}</p><button class="btn g" id="retry">Try again</button><button class="link" style="width:100%;margin-top:10px" id="so">Sign out</button></div></div>`; $('retry').onclick = () => enter().catch(x => toast(errText(x))); $('so').onclick = () => store.signOut(); }
  });
}
boot();
