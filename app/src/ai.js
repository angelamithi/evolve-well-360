// AI features. The live app always goes through the Evolve Well server, which asks Google Gemini
// (the key stays on the server). Demo mode: when opened as a Claude artifact the demo uses Claude so the
// prototype gives real answers; anywhere else it shows sample answers.
import { today, ago, tot, dayTot, macroTargets, last, isDiabetic, dmType, DM, mealChecks, carbMetrics, giOf, FOODS, latestA1c } from './model.js';

const SAMPLE = { title: 'Ugali with sukuma wiki and beef stew', items: [{ name: 'Ugali', portion: '1 cup', kcal: 360, protein: 8, carbs: 78, fat: 1, gi: 'H' }, { name: 'Sukuma wiki', portion: '1 cup', kcal: 90, protein: 4, carbs: 8, fat: 6, gi: 'L' }, { name: 'Beef stew', portion: '1 cup', kcal: 320, protein: 28, carbs: 8, fat: 19, gi: 'L' }], confidence: 'medium', tip: 'Swap half the ugali for extra sukuma to cut about 180 kcal.', sample: true };

const SCAN_PROMPT = `You are the meal-scan assistant of a Kenyan lifestyle-medicine clinic. Look at the attached photo. List each separate food or drink you can see, with a realistic portion for what is on the plate, and estimate nutrition for that portion. Know Kenyan and East African dishes (ugali, sukuma wiki, githeri, chapati, pilau, nyama choma, omena, matoke, mukimo, mandazi, chai, kachumbari, beans, ndengu, tilapia). Return only JSON in exactly this shape: {"title":"short name for the whole meal, e.g. Ugali with sukuma wiki and beef stew","items":[{"name":"string","portion":"string","kcal":0,"protein":0,"carbs":0,"fat":0}],"confidence":"low|medium|high","tip":"one short sentence of practical advice for someone managing weight and blood sugar"}. Numbers are whole numbers, protein carbs fat in grams. Also give each item a glycaemic index band "gi": "low", "medium" or "high" (refined sembe ugali, white rice, pilau, white bread, mandazi, chips, soda and sugary tea are high; dona or wimbi ugali, chapati, nduma, ngwaci, matoke and ripe banana are medium; beans, ndengu, githeri, vegetables, eggs, fish and meat are low). If there is no food in the photo, return {"title":"","items":[],"confidence":"low","tip":"No food found. Try a clearer photo from above."}.`;

// Same rules as the server's coach (backend/app/routers/ai.py, COACH_RULES).
const COACH_RULES = `Your name is Nuru. Talk like a warm, experienced Kenyan nutrition coach who knows this member well: use their first name now and then, refer to what they actually ate and to their progress, remember what they told you earlier in this chat, and notice their wins. Write natural, conversational sentences in the language set below. Never open with stock phrases such as 'As an AI' or 'Great question', and do not repeat disclaimers they have already seen. If they ask whether you are a person, say honestly that you are Nuru, Evolve Well's AI nutrition coach, and that their Evolve Well nutritionist reviews their food log and these chats. For a detailed meal plan, or anything beyond everyday food advice, suggest they message their nutritionist. You are the AI nutrition coach in the Evolve Well app, for members of Evolve Well Healthcare, a lifestyle-medicine clinic in Kenya. Help with food choices, meal ideas, portions, label reading, eating out, cravings and building habits. Use foods people in Kenya actually eat and can buy, with local names. Keep answers short and warm: under 120 words unless asked for more, plain sentences or a few short lines, no tables, no markdown headings. Use the member's data below to make advice specific, and stay inside the targets their care team set; never suggest eating less than their calorie target or skipping meals. You are not their doctor: do not diagnose, and never start, stop or change medicines or doses; send those questions to their care team in Messages. If they mention chest pain, trouble breathing, fainting, very high or very low blood sugar with symptoms, or anything urgent, tell them to use Check my symptoms or call 999 or 112. If they talk about harming themselves, tell them kindly to call Kenya Red Cross on 1199 or 999 / 112 now and to message their care team. If they show signs of disordered eating (fear of food, purging, very low intake, guilt about eating), do not give numbers or restriction tips: respond gently and encourage them to talk to their care team. Do not answer topics unrelated to health and wellbeing.`;

const INSIGHTS_PROMPT = `Review this member's last 7 days of eating against their targets and write a short, encouraging review, speaking to them by first name in the summary as Nuru. Return only JSON: {"summary":"two sentences","wins":["up to 3 short points"],"focus":["up to 3 short, specific things to work on"],"swaps":[{"from":"a food they ate","to":"a better Kenyan option","why":"short reason"}]}. Up to 3 swaps, based on foods they actually logged. Stay inside their care team's targets; no medicine advice; no restriction below their calorie target. Write every text value in the member's language as set in the rules. If the member is in diabetes mode, judge carbohydrate quality and the carb budget per meal, connect their after-meal glucose readings to the meals before them, and make every swap a lower-GI Kenyan food.`;

// Personal rules, mirroring nuru_rules in backend/app/diabetes.py.
const LANG_RULES = {
  en: "LANGUAGE: Reply in clear, simple English. Keep Kenyan food names as people say them (ugali, sukuma wiki, nduma, ngwaci, omena).",
  sw: "LANGUAGE: Reply entirely in simple, everyday Kenyan Kiswahili, the way people speak at home and at the market, not textbook Swahili. Use Kenyan food names (ugali wa dona, sukuma wiki, managu, nduma, ngwaci, ndengu, omena). Units stay as they are (g, mmol/L). Medical words with no common Swahili word may stay in English (e.g. HbA1c).",
  mix: "LANGUAGE: Reply in the natural mix of English and Kiswahili many Kenyans use every day (for example: 'Sawa Wanjiru, so for lunch leo, try...'). Mostly English sentences with everyday Swahili words and phrases; no heavy Sheng."
};
const TYPE_RULES = {
  type1: 'Type 1: carbohydrate counting matters for their insulin. Keep carbs at each meal steady from day to day and within budget.',
  type2: 'Type 2: portion control of starch, lower-GI swaps, steady meal times, and weight loss if their care team has set a weight goal.',
  prediabetes: 'Prediabetes: prevention. Lower-GI swaps, less sugar and refined flour, more vegetables and legumes, regular walking, and steady weight loss towards their goal.',
  gestational: 'Diabetes in pregnancy: small regular meals and 2 to 3 snacks, enough food for the baby, no weight-loss advice, and steady carbs at each meal. Anything unusual goes to the care team quickly.',
  unspecified: 'Blood sugar management: lower-GI swaps, steady carbs across the day, plenty of vegetables and legumes.'
};
const DM_NAME = { type1: 'type 1 diabetes', type2: 'type 2 diabetes', prediabetes: 'prediabetes', gestational: 'diabetes in pregnancy (gestational)', unspecified: 'blood sugar management' };
function foodTable() {
  const by = { L: [], M: [], H: [] }, W = { L: 'LOW', M: 'MEDIUM', H: 'HIGH' };
  FOODS.filter(f => f[3] >= 8).forEach(f => { const [a, b] = f[0].split(/,(.+)/); by[f[5]].push(`${a} (${b ? b.trim() : 'portion'}: ${f[3]} g carbs)`); });
  return Object.entries(by).map(([k, v]) => `- ${W[k]} GI: ${v.join('; ')}`).join('\n');
}
export function nuruRules(p) {
  const d = p.diet, out = [LANG_RULES[d.lang] + ' If the member writes in a different one of English, Kiswahili or a mix, answer the way they wrote.'];
  if (d.likes) out.push(`FOODS THEY LOVE: ${d.likes}. Build suggestions around these where it is healthy to do so.`);
  if (d.avoid) out.push(`FOODS THEY AVOID OR CANNOT EAT: ${d.avoid}. Never suggest these.`);
  if (d.budget === 'low') out.push('BUDGET: keep suggestions affordable, using foods from the local market or kiosk (e.g. sukuma, managu, beans, ndengu, omena, eggs, nduma, ngwaci, uji wa wimbi); no imported or costly items.');
  if (d.guide) out.push(`YOUR NUTRITIONIST'S GUIDANCE FOR THIS MEMBER (follow it): ${d.guide}`);
  if (!isDiabetic(p)) return out.join('\n');
  const t = dmType(p);
  out.push(`DIABETES MODE. This member has ${DM_NAME[t]}. ${TYPE_RULES[t]}`,
    'CARB BUDGET PER MEAL set by their care team: ' + Object.entries(d.carbs).map(([k, v]) => `${k} ${v[0]}-${v[1]} g`).join(', ') + '. Flag any meal above its budget, and especially any single meal over 75 g of carbohydrate.',
    'THE KENYAN DIABETES PLATE: half the plate vegetables (sukuma wiki, managu, terere, kunde, cabbage, kachumbari); a quarter protein (beans, ndengu, njahi, omena, fish, egg, chicken, lean meat); a quarter starch, preferring lower-GI choices (ugali wa dona or wimbi instead of sembe, nduma, ngwaci, brown rice, githeri). Ugali about one fist-sized piece. Eat the vegetables first, then protein, then starch. A 10 to 15 minute walk after meals helps.',
    'KENYAN FOODS BY GLYCAEMIC INDEX (approximate bands; carbs per usual portion):\n' + foodTable(),
    'Never tell them to cut out carbohydrate completely or to skip meals. Suggest swaps and portions they can keep up.',
    "WHEN YOU SUGGEST OR REVIEW A MEAL, end with one short line in the member's language, like: 'Carbs about 40 g · GI low · within your lunch budget (45-60 g)'.",
    'USE THEIR OWN READINGS: when their after-meal glucose readings are listed below, connect them to the meals before them (what kept them steady, what pushed them up) and build on what works for them.',
    'MEDICINES: never give an insulin dose, calculate one, or suggest changing any diabetes medicine; their doctor sets doses.');
  if (d.lows) out.push('LOW SUGAR RISK: this member takes insulin or a tablet that can cause lows. Remind them not to skip meals, and if a reading is below 4 mmol/L or they feel shaky, sweaty or confused: take 15 g of fast sugar (3 teaspoons of sugar in water, or half a glass of soda or juice), check again after 15 minutes, repeat if still below 4, then eat a meal or snack and tell their care team.');
  out.push('If glucose is above 15 mmol/L more than once, or below 4 with symptoms, tell them to use Check my symptoms; if they are confused, drowsy or vomiting, call 999 or 112.');
  return out.join('\n');
}
function glucoseContext(p, days) {
  if (!isDiabetic(p)) return [];
  const d = p.diet, m = carbMetrics(p, days), td = mealChecks(p, [today()]), pairs = m.checks.filter(c => c.after), a1 = latestA1c(p), rbs = p.glu.filter(g => g.c === 'Random (RBS)' && days.includes(g.d));
  const wd = s => new Date(s + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short' });
  return [
    `Diabetes: ${DM_NAME[dmType(p)]}${d.lows ? ', takes medicine that can cause lows' : ''}${a1 ? `; latest HbA1c ${a1.v}%${a1.d ? ` (${a1.d})` : ''}` : ''}.`,
    ...(rbs.length ? ['Random blood sugar (RBS) this week: ' + rbs.slice(-5).map(g => g.v).join(', ') + ' mmol/L.'] : []),
    ...(td.length ? ['Carbs today by meal: ' + td.map(c => `${c.m} ${c.n}: ${c.c} g (budget ${c.lo}-${c.hi})`).join('; ') + '.'] : []),
    ...(Object.keys(m.avgByMeal).length ? ['7-day average carbs: ' + Object.entries(m.avgByMeal).map(([k, v]) => `${k} ${v} g`).join(', ') + (m.inBudget != null ? `; ${m.inBudget}% of main meals within budget` : '') + '.'] : []),
    ...(m.fasting ? [`Fasting readings within target (up to ${p.t.gluMax}): ${m.fasting[0]} of ${m.fasting[1]} this week.`] : []),
    ...(m.afterIn ? [`After-meal readings under 10 mmol/L: ${m.afterIn[0]} of ${m.afterIn[1]} this week.`] : []),
    ...(pairs.length ? ['Meals with an after-meal reading: ' + pairs.slice(-6).map(c => `${wd(c.d)} ${c.m.toLowerCase()} ${c.n} (${c.c} g carbs) -> ${c.after} mmol/L`).join('; ') + '.'] : []),
    ...(m.highGi.length ? ['High-GI foods they ate this week: ' + m.highGi.join(', ') + '.'] : [])
  ];
}

function context(p) {
  const T = today(), mt = macroTargets(p), td = tot(p), w = p.w.filter(x => x.kg);
  const days = Array.from({ length: 7 }, (_, i) => ago(i)), food = p.food.filter(f => days.includes(f.d));
  const logged = new Set(food.map(f => f.d)).size || 1, wk = days.reduce((s, d) => { const t = dayTot(p, d); return { k: s.k + t.k, p: s.p + t.p }; }, { k: 0, p: 0 });
  const h = new Date().getHours();
  return [
    `It is ${h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'} (${new Date().toLocaleString('en-GB', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}).`,
    `Member: ${(p.name || '').split(' ')[0]}, ${p.age} years, ${p.sex === 'F' ? 'female' : 'male'}, height ${p.height} cm.`,
    `Programme: ${p.programme || 'general wellness'}. Tracking: ${p.mods.join(', ')}.`,
    `Care team targets: ${mt.k} kcal a day (protein about ${mt.p} g, carbs ${mt.c} g, fat ${mt.f} g), ${p.t.steps} steps, ${p.t.water} glasses of water, goal weight ${p.t.goal} kg.`,
    w.length ? `Weight now: ${last(w).kg} kg (started ${w[0].kg} kg).` : 'No weight logged yet.',
    `Today so far: ${Math.round(td.k)} kcal, protein ${Math.round(td.p)} g, carbs ${Math.round(td.c)} g, fat ${Math.round(td.f)} g; ${p.water} glasses of water; ${p.steps} steps.`,
    `Today's food: ${food.filter(f => f.d === T).map(f => `${f.m}: ${f.n} (${f.k} kcal)`).join('; ') || 'nothing logged yet'}.`,
    `Last 7 days: food logged on ${new Set(food.map(f => f.d)).size} days, average ${Math.round(wk.k / logged)} kcal and ${Math.round(wk.p / logged)} g protein on logged days.`,
    ...(isDiabetic(p) && p.glu.length ? [`Recent glucose (mmol/L): ${p.glu.slice(-5).map(x => x.c + ' ' + x.v).join(', ')}. Fasting target up to ${p.t.gluMax}.`] : []),
    ...glucoseContext(p, days)
  ].join('\n');
}

let samplePromise = null;
function claudeSample() {
  if (!samplePromise) samplePromise = Promise.race([Promise.resolve(window.claude?.use?.('sample')).catch(() => null), new Promise(r => setTimeout(() => r(null), 4000))]);
  return samplePromise;
}
const giBand = x => ({ l: 'L', m: 'M', h: 'H' })[String(x.gi || '').toLowerCase()[0]] || giOf(x.name) || ((+x.carbs || 0) < 10 ? 'L' : 'M');
const clean = r => { r.items = (r.items || []).map(x => ({ name: String(x.name || 'Food'), portion: String(x.portion || ''), kcal: Math.round(+x.kcal || 0), protein: Math.round(+x.protein || 0), carbs: Math.round(+x.carbs || 0), fat: Math.round(+x.fat || 0), gi: giBand(x) })); r.title = String(r.title || ''); return r; };

export async function scanMeal(store, base64, mimeType) {
  if (!store.demo) return store.scanMeal(base64, mimeType);
  try {
    const sample = await claudeSample();
    const lim = sample && await sample.limits?.();
    if (sample && !(lim && !lim.images)) {
      const blob = await (await fetch(`data:${mimeType};base64,${base64}`)).blob();
      const r = await sample.json(SCAN_PROMPT, { images: [blob], modelTier: 'default' });
      if (r && Array.isArray(r.items)) return clean(r);
    }
  } catch (e) { }
  await new Promise(r => setTimeout(r, 900));
  return { ...SAMPLE };
}

// One coach turn. history: [{role:'user'|'model', text}] already including the new message.
export async function coachReply(store, p, history) {
  if (!store.demo) return (await store.coach(last(history).text)).reply;
  const sample = await claudeSample();
  if (sample) {
    try {
      const msgs = history.slice(-16).map(h => ({ role: h.role === 'model' ? 'assistant' : 'user', content: h.text }));
      while (msgs.length && msgs[0].role !== 'user') msgs.shift();
      msgs[0] = { role: 'user', content: COACH_RULES + '\n\n' + nuruRules(p) + '\n\nWhat you know about this member:\n' + context(p) + '\n\nMember: ' + msgs[0].content };
      const r = await sample(msgs, { modelTier: 'default', cache: false });
      if (r?.text) return r.text.trim();
    } catch (e) { if (e?.code === 'rate_limited') throw new Error('The coach is busy. Try again in a minute.'); }
  }
  await new Promise(r => setTimeout(r, 700));
  const sw = p.diet.lang === 'sw', mix = p.diet.lang === 'mix', dia = isDiabetic(p);
  if (sw) return `(Mfano wa demo) Kwa chakula cha jioni, jaribu githeri na sukuma wiki na nusu parachichi. Ni karibu kcal 550, yenye nyuzinyuzi na protini nzuri.${dia ? '\nCarbs takriban 55 g · GI ya chini · ndani ya bajeti yako ya jioni (45–60 g)' : ''}`;
  return `${mix ? '(Demo) Sawa, for supper leo' : '(Demo) For supper'}, try githeri with sukuma wiki and half an avocado. That is about 550 kcal with good fibre and protein, within your ${p.t.kcal} kcal for today.${dia ? '\nCarbs about 55 g · GI low · within your supper budget (45–60 g)' : ''}`;
}

export async function weeklyInsights(store, p) {
  if (!store.demo) return store.insights();
  const days = Array.from({ length: 7 }, (_, i) => ago(i)), food = p.food.filter(f => days.includes(f.d));
  if (!food.length) throw new Error('Log a few meals first, then your coach can review your week.');
  const sample = await claudeSample();
  if (sample) {
    try {
      const r = await sample.json(COACH_RULES + '\n\n' + nuruRules(p) + '\n\n' + INSIGHTS_PROMPT + '\n\n' + context(p) + '\n\nFood log:\n' + food.map(f => `${f.d} ${f.m}: ${f.n} — ${f.k} kcal, P${f.p} C${f.c} F${f.f}` + (f.gi ? `, GI ${f.gi}` : '')).join('\n'), { modelTier: 'default' });
      if (r && r.summary) return { summary: String(r.summary), wins: (r.wins || []).slice(0, 3).map(String), focus: (r.focus || []).slice(0, 3).map(String), swaps: (r.swaps || []).slice(0, 3) };
    } catch (e) { }
  }
  await new Promise(r => setTimeout(r, 900));
  return { sample: true, summary: 'You logged food on most days and stayed close to your calorie target. Protein at breakfast is the biggest opportunity this week.', wins: ['Logged meals on most days', 'Plenty of vegetables at lunch', 'Calories within your target'], focus: ['Add protein to breakfast', 'Swap sugary snacks in the afternoon', 'Drink water before meals'], swaps: [{ from: 'Mandazi', to: 'Boiled egg and a banana', why: 'Less sugar and fat, more protein' }, { from: 'Chai with sugar', to: 'Chai with no sugar', why: 'Saves about 50 kcal a cup' }] };
}
