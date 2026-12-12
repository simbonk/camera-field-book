// The two headline tests (shutter and light meter): summaries, verdicts and the checklist items
// they live in. A verdict is the checklist status of test_shutter / test_meter; it is filled in
// from the results until the user sets it by hand.
import { grade, formatSpeed, formatStops } from './analysis.js';

export const TEST_IDS = { shutter: 'test_shutter', meter: 'test_meter' };

export function shutterSummary(s) {
  const t = s.shutterTests || [];
  if (!t.length) return null;
  const graded = t.filter((x) => isFinite(x.stopError));
  const grades = graded.map((x) => grade(x.stopError));
  const capping = t.some((x) => x.cappingDetected);
  const worst = capping || grades.includes('bad') ? 'bad' : grades.includes('warn') ? 'warn' : 'ok';
  const bad = graded.filter((x) => grade(x.stopError) === 'bad');
  const speeds = t.map((x) => x.dialedSpeed).join(' · ');
  let text;
  if (capping) text = `${speeds} · capping`;
  else if (bad.length) text = bad.map((x) => `${x.dialedSpeed} ${x.stopError > 0 ? 'slow' : 'fast'} ${formatStops(x.stopError)}`).join(', ');
  else text = `${speeds} · all within ${worst === 'ok' ? '⅓' : '⅔'} stop`;
  return { text, cls: worst, short: worst === 'bad' ? 'Shutter ✕' : 'Shutter ✓', suggest: worst === 'bad' ? 'fail' : 'pass' };
}

export function meterSummary(s) {
  const t = s.meterTests || [];
  if (!t.length) return null;
  const last = t[t.length - 1];
  const d = last.diff;
  const ok = Math.abs(d) <= 1;
  const cls = Math.abs(d) <= 0.4 ? 'ok' : ok ? 'warn' : 'bad';
  const ev = `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(1)} EV`;
  return {
    text: `Camera ${formatSpeed(last.cameraT)} vs phone ${formatSpeed(last.phoneT)} · ISO ${last.iso} f/${last.ap < 10 ? (Math.round(last.ap * 10) / 10) : Math.round(last.ap)}`,
    ev, cls, short: `Meter ${Math.abs(d) <= 0.4 ? '✓' : ev}`, suggest: ok ? 'pass' : 'fail',
  };
}

// Fill the verdict from the results unless the user has chosen one.
export function autoVerdict(s, kind) {
  const id = TEST_IDS[kind];
  const sum = kind === 'shutter' ? shutterSummary(s) : meterSummary(s);
  s.checklist = s.checklist || {};
  const cur = s.checklist[id] || {};
  if (cur.status && !cur.auto) return;
  if (!sum) { if (cur.auto) { delete cur.status; delete cur.auto; } }
  else { cur.status = sum.suggest; cur.auto = true; }
  if (!cur.status && !cur.note) delete s.checklist[id]; else s.checklist[id] = cur;
}

export const verdictOf = (s, kind) => s.checklist?.[TEST_IDS[kind]]?.status || null;
