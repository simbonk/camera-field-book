// App data layer: camera profiles (built-in + user overrides) and inspection sessions.
import { db, uuid } from './db.js';
import { BUILT_INS } from './cameras.js';

let profiles = [];
// Backup bookkeeping: when data last changed and when it was last backed up.
const LS = { changed: 'fb.changedAt', backup: 'fb.lastBackup', snooze: 'fb.backupSnooze' };
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const touch = () => lsSet(LS.changed, new Date().toISOString());
export const lastBackup = () => lsGet(LS.backup);
export function markBackedUp() { lsSet(LS.backup, new Date().toISOString()); lsSet(LS.snooze, ''); }
export function snoozeBackup(days = 3) { lsSet(LS.snooze, new Date(Date.now() + days * 864e5).toISOString()); }
// Ask for a backup when there are changes since the last one and it has been a while.
export function backupDue() {
  if (!sessions.length) return null;
  const last = lsGet(LS.backup);
  const changed = lsGet(LS.changed) || sessions[0].updatedAt || sessions[0].createdAt;
  if (last && changed && changed <= last) return null;
  const snooze = lsGet(LS.snooze);
  if (snooze && snooze > new Date().toISOString()) return null;
  const since = last || sessions.reduce((m, s) => (s.createdAt < m ? s.createdAt : m), sessions[0].createdAt);
  const days = (Date.now() - new Date(since)) / 864e5;
  const pending = last ? sessions.filter((s) => (s.updatedAt || s.createdAt) > last).length : sessions.length;
  if (days >= 7 || (!last && sessions.length >= 3)) return { last, pending, days: Math.floor(days) };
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
