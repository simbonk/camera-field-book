// App data layer: camera profiles (built-in + user overrides) and inspection sessions.
import { db, uuid } from './db.js';
import { BUILT_INS } from './cameras.js';

let profiles = [];
// Backup bookkeeping: when data last changed and when it was last backed up.
const LS = { changed: 'fb.changedAt', backup: 'fb.lastBackup', active: 'fb.activeMin', base: 'fb.nudgeBase' };
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const touch = () => lsSet(LS.changed, new Date().toISOString());
export const lastBackup = () => lsGet(LS.backup);

// Backup nudge, measured only on this phone:
// - Active use is minutes the app is open and on screen (counted once a minute).
// - The save icon shows when something changed since the last backup or "Ignore", and either
//   10 or more cameras were added since then, or 90 days passed with at least 2 hours of use.
// Light users never see it. Backing up or ignoring starts the count again.
const NUDGE = { cameras: 10, days: 90, minutes: 120 };
export const activeMinutes = () => Number(lsGet(LS.active)) || 0;
export function tickActive() { lsSet(LS.active, String(activeMinutes() + 1)); }
const nudgeBase = () => {
  try { const b = JSON.parse(lsGet(LS.base) || 'null'); if (b && b.at) return b; } catch {}
  const first = sessions.reduce((m, s) => (s.createdAt && s.createdAt < m ? s.createdAt : m), lsGet(LS.backup) || new Date().toISOString());
  return { at: lsGet(LS.backup) || first, min: 0 };
};
const resetNudge = () => lsSet(LS.base, JSON.stringify({ at: new Date().toISOString(), min: activeMinutes() }));
export function markBackedUp() { lsSet(LS.backup, new Date().toISOString()); resetNudge(); }
export function ignoreBackup() { resetNudge(); }
export function backupDue() {
  if (!sessions.length) return null;
  const base = nudgeBase();
  const changed = lsGet(LS.changed) || sessions[0].updatedAt || sessions[0].createdAt;
  if (!changed || changed <= base.at) return null;
  const added = sessions.filter((s) => (s.createdAt || '') > base.at).length;
  const days = (Date.now() - new Date(base.at)) / 864e5;
  const used = activeMinutes() - (base.min || 0);
  if (added >= NUDGE.cameras || (days >= NUDGE.days && used >= NUDGE.minutes)) {
    const last = lsGet(LS.backup);
    const pending = last ? sessions.filter((s) => (s.updatedAt || s.createdAt) > last).length : sessions.length;
    return { last, pending, added, hours: Math.round(used / 60) };
  }
  return null;
}
let sessions = [];

export async function load() {
  const [custom, sess] = await Promise.all([db.all('profiles'), db.all('sessions')]);
  const byId = new Map(custom.map((p) => [p.id, p]));
  profiles = BUILT_INS.map((b) => (byId.has(b.id) ? { ...byId.get(b.id), overridden: true, builtInId: b.id } : b));
  for (const c of custom) if (!BUILT_INS.some((b) => b.id === c.id)) profiles.push({ ...c, custom: true });
  sessions = sess.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export const getProfiles = () => profiles;
export const getProfile = (id) => profiles.find((p) => p.id === id) || null;
// An inspection keeps working after its camera type is deleted: it falls back to a saved copy.
export const profileFor = (s) => getProfile(s.cameraModelId) || s.profileSnapshot || null;
export const getBuiltIn = (id) => BUILT_INS.find((b) => b.id === id) || null;

export async function saveProfile(p) {
  const clean = { ...p };
  delete clean.builtIn; delete clean.overridden; delete clean.custom; delete clean.icon; delete clean.builtInId;
  await db.put('profiles', clean);
  touch();
  await load();
}

export async function deleteProfile(id) {
  await db.del('profiles', id);
  touch();
  await load();
}

// Remove a camera type you added. Inspections of it keep their checklist (a copy of the
// profile without its drawing is stored on each one).
export async function deleteCustomProfile(id) {
  const p = getProfile(id);
  if (p) {
    const snap = { ...p, svg: {} };
    delete snap.custom; delete snap.overridden; delete snap.builtInId;
    for (const s of sessions.filter((x) => x.cameraModelId === id)) { s.profileSnapshot = snap; await saveSession(s); }
  }
  await deleteProfile(id);
}
export const sessionsUsing = (id) => sessions.filter((s) => s.cameraModelId === id).length;

export const getSessions = () => sessions;
export const getSession = (id) => sessions.find((s) => s.sessionId === id) || null;

export function newSession(fields) {
  return {
    sessionId: uuid(),
    createdAt: new Date().toISOString(),
    cameraModelId: fields.cameraModelId,
    finish: fields.finish || 'black',
    variantNote: fields.variantNote || '',
    serialNumber: fields.serialNumber || '',
    location: fields.location || '',
    askingPrice: fields.askingPrice ?? null,
    pricePaid: null,
    outcome: 'in_progress',
    isBaselineReference: false,
    shutterTests: [],
    checklist: {},
    generalNotes: '',
  };
}

export async function saveSession(s) {
  s.updatedAt = new Date().toISOString();
  await db.put('sessions', s);
  touch();
  const i = sessions.findIndex((x) => x.sessionId === s.sessionId);
  if (i >= 0) sessions[i] = s; else sessions.unshift(s);
}

export async function deleteSession(id) {
  await db.del('sessions', id);
  touch();
  sessions = sessions.filter((s) => s.sessionId !== id);
}

// Baselines: one record per model + dialed speed, with a normalised envelope signature.
export const baselineKey = (modelId, speed) => `${modelId}|${speed}`;
export const getBaseline = (modelId, speed) => db.get('baselines', baselineKey(modelId, speed));
export const putBaseline = (rec) => db.put('baselines', { ...rec, key: baselineKey(rec.modelId, rec.speed) });
export const allBaselines = () => db.all('baselines');

export async function exportAll() {
  const [custom, base] = await Promise.all([db.all('profiles'), db.all('baselines')]);
  return { app: 'field-inspector', version: 1, exportedAt: new Date().toISOString(), sessions, profiles: custom, baselines: base };
}

export async function importAll(data) {
  if (!data || data.app !== 'field-inspector') throw new Error('Not a Field Inspector backup file.');
  for (const s of data.sessions || []) await db.put('sessions', s);
  for (const p of data.profiles || []) await db.put('profiles', p);
  for (const b of data.baselines || []) await db.put('baselines', b);
  await load();
}
