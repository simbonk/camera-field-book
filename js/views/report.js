// Seller-ready report as plain text: caps headings and simple dashes, so it pastes cleanly
// into eBay, Marketplace or a message, and the user can delete anything before sending.
import { universalFor, applies } from '../checklist.js';
import { shutterSummary, meterSummary, verdictOf } from '../tests.js';
import { formatStops } from '../analysis.js';
import { fmtDate, money } from '../ui.js';
import { checklistProgress } from './checklist.js';

function items(s, p) {
  const all = [
    ...(p.quirks || []).map((q) => ({ id: q.id, title: q.title })),
    ...universalFor(p).flatMap((g) => g.items.map(([id, title]) => ({ id, title }))),
  ];
  return all.map((x) => ({ ...x, status: s.checklist?.[x.id]?.status, note: (s.checklist?.[x.id]?.note || '').trim() }));
}

export function buildReportText(s, p, opts = {}) {
  const L = [];
  const head = (t) => { L.push('', t.toUpperCase()); };
  const verdict = (kind) => ({ pass: 'Pass', fail: 'Fail', na: 'N/A' }[verdictOf(s, kind)] || 'Not tested');

  L.push(`${p.name || s.cameraModelId} – inspection report`);
  const ident = [
    s.variantNote,
    (p.availableFinishes || []).length > 1 ? (s.finish === 'black' ? 'Black' : 'Silver & black') : '',
  ].filter(Boolean).join(', ');
  if (ident) L.push(ident);
  if (s.serialNumber) L.push(`Serial no. ${s.serialNumber}`);
  L.push(`Inspected ${fmtDate(s.createdAt)}`);
  if (opts.prices) {
    if (s.askingPrice != null) L.push(`Asking ${money(s.askingPrice)}`);
    if (s.outcome === 'purchased' && s.pricePaid != null) L.push(`Paid ${money(s.pricePaid)}`);
  }

  const prog = checklistProgress(s, p);
  const list = items(s, p);
  const na = list.filter((x) => x.status === 'na').length + ['shutter', 'meter'].filter((k) => applies(p, `test_${k}`) && verdictOf(s, k) === 'na').length;
  head('Summary');
  // N/A items are left out of the report entirely, counts included.
  L.push(`${prog.done - na} of ${prog.total - na} checks done: ${prog.pass} passed, ${prog.fail} failed.`);

  if (verdictOf(s, 'shutter') !== 'na' && applies(p, 'test_shutter')) {
  head('Shutter');
  L.push(`Result: ${verdict('shutter')}`);
  for (const t of s.shutterTests || []) {
    const err = isFinite(t.stopError) ? ` (${formatStops(t.stopError).replace(' EV', ' stop')})` : '';
    L.push(`- Set ${t.dialedSpeed}, measured ${t.measuredSpeed || '–'}${err}${t.method === 'slowmo_video' ? ', slow-mo video' : ', by sound'}${t.cappingDetected ? ', capping seen' : ''}`);
  }
  if (!shutterSummary(s)) L.push('- Not timed.');
  }

  if (verdictOf(s, 'meter') !== 'na' && applies(p, 'test_meter')) {
  head('Light meter');
  const me = meterSummary(s);
  L.push(`Result: ${verdict('meter')}`);
  L.push(me ? `- ${me.text}, ${me.ev}` : '- Not compared.');
  }

  const group = (title, st) => {
    const xs = list.filter((x) => x.status === st);
    if (!xs.length) return;
    head(title);
    for (const x of xs) L.push(`- ${x.title}${x.note ? `: ${x.note}` : ''}`);
  };
  group('Issues found', 'fail');
  group('Checked and fine', 'pass');
  if (opts.notes !== false && (s.generalNotes || '').trim()) {
    head('Notes');
    L.push(s.generalNotes.trim());
  }
  L.push('', 'Checked with Field Book · camera-field-book.vercel.app');
  return L.join('\n');
}
