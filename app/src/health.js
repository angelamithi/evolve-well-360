// Automatic steps: read daily step totals (and active minutes) from the phone's own health store,
// Apple Health on iPhone and Health Connect on Android, through @capgo/capacitor-health.
// The phone counts steps with its own sensors and from paired watches; the app only reads the totals.
import { Capacitor } from '@capacitor/core';
import { ds } from './model.js';

const KEY = 'ew-health-connected';
export const platform = () => ({ ios: 'apple', android: 'android' }[Capacitor.getPlatform()] || null);
export const storeName = () => platform() === 'android' ? 'Health Connect' : 'Apple Health';
export const isNative = () => !!platform();
export function isConnected() { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } }
function setConnected(v) { try { v ? localStorage.setItem(KEY, '1') : localStorage.removeItem(KEY); } catch (e) { } }
export const disconnect = () => setConnected(false);
export const markConnected = () => setConnected(true);

const types = () => platform() === 'apple' ? ['steps', 'exerciseTime'] : ['steps', 'workouts'];

export async function connect() {
  const { Health } = await import('@capgo/capacitor-health');
  const a = await Health.isAvailable();
  if (!a.available) throw new Error(platform() === 'android'
    ? 'Health Connect is not set up on this phone. Install "Health Connect by Android" from the Play Store, then try again.'
    : 'Apple Health is not available on this device.');
  await Health.requestAuthorization({ read: types() });
  setConnected(true);
}

// Daily totals for the last n days: [{ d: 'YYYY-MM-DD', steps, active }]
export async function readDays(n = 14) {
  const { Health } = await import('@capgo/capacitor-health');
  const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - (n - 1));
  const range = { startDate: start.toISOString(), endDate: new Date().toISOString() };
  const out = {};
  for (let i = 0; i < n; i++) { const d = new Date(start); d.setDate(start.getDate() + i); out[ds(d)] = { d: ds(d), steps: 0, active: 0 }; }
  const st = await Health.queryAggregated({ dataType: 'steps', ...range, bucket: 'day', aggregation: 'sum' });
  for (const b of st.samples || []) { const k = ds(new Date(b.startDate)); if (out[k]) out[k].steps = Math.round(b.value || 0); }
  try {
    if (platform() === 'apple') {
      const ex = await Health.queryAggregated({ dataType: 'exerciseTime', ...range, bucket: 'day', aggregation: 'sum' });
      for (const b of ex.samples || []) { const k = ds(new Date(b.startDate)); if (out[k]) out[k].active = Math.round(b.value || 0); }
    } else {
      const w = await Health.queryWorkouts({ ...range, limit: 200 });
      for (const x of w.workouts || []) { const k = ds(new Date(x.startDate)); if (out[k]) out[k].active += Math.round((x.duration || 0) / 60); }
    }
  } catch (e) { /* active minutes are optional */ }
  return Object.values(out);
}

// Sample numbers for the demo on the web (a web page cannot reach the phone's step counter).
export function sampleDays(n = 14) {
  const out = [], t = new Date();
  for (let i = n - 1; i >= 0; i--) { const d = new Date(t); d.setDate(t.getDate() - i); const k = (d.getDate() * 37) % 11; out.push({ d: ds(d), steps: i === 0 ? 5400 : 4200 + k * 520, active: i === 0 ? 20 : 10 + k * 3 }); }
  return out;
}
