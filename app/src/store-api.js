// Live data store: talks to the Evolve Well Python API (backend/ folder).
// Same functions as store-demo.js, so the screens do not care which one is in use.
import { Capacitor } from '@capacitor/core';
import { today } from './model.js';

const KEY = 'ew-session';

async function readToken() {
  if (Capacitor.isNativePlatform()) { const { Preferences } = await import('@capacitor/preferences'); return (await Preferences.get({ key: KEY })).value; }
  try { return localStorage.getItem(KEY); } catch (e) { return null; }
}
async function writeToken(t) {
  if (Capacitor.isNativePlatform()) { const { Preferences } = await import('@capacitor/preferences'); return t ? Preferences.set({ key: KEY, value: t }) : Preferences.remove({ key: KEY }); }
  try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY); } catch (e) { }
}

export function createApiStore(base) {
  let token = null, me = null, cb = () => { };

  async function call(method, path, body) {
    let res;
    try {
      res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch (e) { throw new Error('No connection to the server. Check your internet and try again.'); }
    if (res.status === 401 && token && !path.startsWith('/auth/')) { token = null; me = null; await writeToken(null); cb(null); }
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) {
      const d = data?.detail;
      throw new Error(typeof d === 'string' ? d : Array.isArray(d) ? 'Please check the details you entered' : 'Server error (' + res.status + ')');
    }
    return data;
  }
  async function start(r) { token = r.token; await writeToken(token); await refreshMe(); cb({ uid: me.uid, email: me.email }); }
  async function refreshMe() { me = await call('GET', '/me'); return me; }
  const M = id => '/members/' + encodeURIComponent(id);

  return {
    demo: false,
    async onAuth(f) {
      cb = f;
      token = await readToken();
      if (!token) return f(null);
      try { await refreshMe(); f({ uid: me.uid, email: me.email }); } catch (e) { if (!token) return; f(null); }
    },
    signIn: async (email, password) => start(await call('POST', '/auth/login', { email, password })),
    signUp: async (email, password) => start(await call('POST', '/auth/signup', { email, password, consent: true })),
    reset: email => call('POST', '/auth/forgot', { email }),
    resetWithCode: async (email, code, password) => start(await call('POST', '/auth/reset', { email, code, password })),
    async signOut() { try { await call('POST', '/auth/logout'); } catch (e) { } token = null; me = null; await writeToken(null); cb(null); },
    async role() { return (await refreshMe()).role; },
    async staffName() { return me?.name || ''; },
    async createProfile(uid, prof, firstW) { await call('POST', '/me/profile', { ...prof, weight: firstW?.kg || null, d: today() }); },
    async loadMember(id) {
      const m = await call('GET', M(id));
      const origin = new URL(base, location.href).origin;   // photo links come back as /api/photos/...
      for (const f of m.food || []) if (f.img && f.img.startsWith('/')) f.img = origin + f.img;
      return m;
    },
    async saveLog(id, type, entry, lid, d) { return (await call('POST', M(id) + '/logs', { type, data: entry, id: lid || null, d: d || today() })).id; },
    delLog: (id, lid) => call('DELETE', M(id) + '/logs/' + encodeURIComponent(lid)),
    saveJournal: (id, d, text) => call('PUT', M(id) + '/journal/' + d, { text }),
    setDay: (id, patch) => call('PATCH', M(id) + '/day', { ...patch, d: today() }),
    updateProfile: (id, patch) => call('PATCH', M(id), patch),
    sendMsg: (id, from, text) => call('POST', M(id) + '/messages', { text }),
    addNote: (id, kind, text) => call('POST', M(id) + '/notes', { kind, text }),
    listMembers: () => call('GET', '/members'),
    async scanMeal(image, mimeType) {
      const r = await call('POST', '/ai/scan-meal', { image, mimeType });
      if (r.photo?.url?.startsWith('/')) r.photo.url = new URL(base, location.href).origin + r.photo.url;
      return r;
    },
    coachHistory: () => call('GET', '/ai/coach'),
    staffCoach: id => call('GET', M(id) + '/coach'),
    syncSteps: (id, src, days) => call('POST', M(id) + '/steps-sync', { src, days }),
    coach: text => call('POST', '/ai/coach', { text }),
    coachClear: () => call('DELETE', '/ai/coach'),
    insights: () => call('POST', '/ai/insights'),
    async deleteAccount() { await call('DELETE', '/me'); token = null; me = null; await writeToken(null); cb(null); }
  };
}
