// Seller-ready report: one tall page drawn on a canvas, so it can be shared as a PNG
// through the share sheet, saved, or printed to PDF. No libraries.
import { iconFor } from '../cameras.js';
import { UNIVERSAL } from '../checklist.js';
import { TEST_IDS, shutterSummary, meterSummary, verdictOf } from '../tests.js';
import { formatStops } from '../analysis.js';
import { fmtDate, money } from '../ui.js';
import { checklistProgress } from './checklist.js';

const W = 1240; const PAD = 84; const INNER = W - PAD * 2;
const C = { paper: '#f5f3ee', ink: '#121314', ink2: '#45464a', ink3: '#8a8a85', line: '#d9d6cf', red: '#c8202f', ok: '#2f7d4a' };
const FONT = '-apple-system, "SF Pro Text", "Helvetica Neue", Inter, Arial, sans-serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, monospace';
const f = (w, size, fam = FONT) => `${w} ${size}px ${fam}`;

function loadSVG(svg) {
  return new Promise((resolve) => {
    if (!svg) return resolve(null);
    let src = svg;
    if (!/xmlns=/.test(src)) src = src.replace(/<svg\b/, "<svg xmlns='http://www.w3.org/2000/svg'");
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(src)}`;
  });
}

function wrap(ctx, text, maxW) {
  const out = [];
  for (const para of String(text || '').split(/\n/)) {
    let line = '';
    for (const word of para.split(/\s+/)) {
      const t = line ? `${line} ${word}` : word;
      if (ctx.measureText(t).width > maxW && line) { out.push(line); line = word; } else line = t;
    }
    out.push(line);
  }
  return out;
}

function items(s, p) {
  const all = [
    { id: TEST_IDS.shutter, title: 'Shutter test' },
    { id: TEST_IDS.meter, title: 'Light meter test' },
    ...(p.quirks || []).map((q) => ({ id: q.id, title: q.title })),
    ...UNIVERSAL.flatMap((g) => g.items.map(([id, title]) => ({ id, title }))),
  ];
  return all.map((x) => ({ ...x, status: s.checklist?.[x.id]?.status, note: s.checklist?.[x.id]?.note }));
}

export async function drawReport(s, p, opts = {}) {
  const scale = 2;
  const cv = document.createElement('canvas');
  cv.width = W * scale; cv.height = 7000 * scale;
  const ctx = cv.getContext('2d');
  ctx.scale(scale, scale);
  ctx.fillStyle = C.paper; ctx.fillRect(0, 0, W, 7000);
  ctx.textBaseline = 'alphabetic';
  let y = PAD;

  const text = (t, x, yy, font, color = C.ink, align = 'left', spacing = 0) => {
    ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
    ctx.fillText(t, x, yy);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  };
  const rule = (yy, color = C.line, w = 1) => { ctx.fillStyle = color; ctx.fillRect(PAD, yy, INNER, w); };
  const label = (t) => {
    y += 18;
    text(t.toUpperCase(), PAD, y, f(700, 15), C.ink3, 'left', 3);
    ctx.fillStyle = C.red; ctx.fillRect(PAD + ctx.measureText(t.toUpperCase()).width + t.length * 3 + 14, y - 6, 22, 2);
    y += 16; rule(y); y += 30;
  };
  const para = (t, font = f(400, 22), color = C.ink2, lh = 32, indent = 0) => {
    ctx.font = font;
    for (const line of wrap(ctx, t, INNER - indent)) { text(line, PAD + indent, y, font, color); y += lh; }
  };

  // Header: wordmark, red dash, scale
  text('FIELD BOOK', PAD, y + 18, f(300, 22), C.ink, 'left', 8);
  ctx.font = f(300, 22);
  ctx.fillStyle = C.red; ctx.fillRect(PAD + 210, y + 10, 26, 2);
  text('INSPECTION REPORT', W - PAD, y + 18, f(700, 15), C.ink3, 'right', 3);
  y += 44;
  for (let i = 0; i <= 120; i++) { const x = PAD + (INNER * i) / 120; ctx.fillStyle = C.ink3; ctx.fillRect(x, y, 1, i % 10 === 0 ? 14 : i % 5 === 0 ? 10 : 6); }
  y += 58;

  // Camera block with icon
  const img = await loadSVG(iconFor(p, s.finish));
  const iconW = 330; const iconH = 220;
  if (img) ctx.drawImage(img, W - PAD - iconW, y - 30, iconW, iconH);
  const leftW = INNER - iconW - 30;
  ctx.font = f(600, 50);
  for (const line of wrap(ctx, p.name || s.cameraModelId, leftW)) { text(line, PAD, y + 20, f(600, 50), C.ink); y += 60; }
  const ident = [s.variantNote, s.finish === 'black' ? 'Black' : (p.availableFinishes || []).length > 1 ? 'Silver & black' : '', p.brand].filter(Boolean).join(' · ');
  if (ident) { text(ident, PAD, y + 4, f(400, 22), C.ink2); y += 36; }
  if (s.serialNumber) { text(`No. ${s.serialNumber}`, PAD, y + 4, f(500, 22, MONO), C.ink); y += 36; }
  text(`Inspected ${fmtDate(s.createdAt)}`, PAD, y + 4, f(400, 20), C.ink3); y += 32;
  if (opts.prices && (s.askingPrice != null || s.pricePaid != null)) {
    text([s.askingPrice != null ? `Asking ${money(s.askingPrice)}` : '', s.outcome === 'purchased' && s.pricePaid != null ? `Paid ${money(s.pricePaid)}` : ''].filter(Boolean).join(' · '), PAD, y + 4, f(500, 20), C.ink2); y += 32;
  }
  y = Math.max(y, PAD + 102 + iconH) + 10;

  // Summary tiles
  const prog = checklistProgress(s, p);
  const list = items(s, p);
  const na = list.filter((x) => x.status === 'na').length;
  const tiles = [['Checked', `${prog.done}/${prog.total}`], ['Passed', String(prog.pass)], ['Failed', String(prog.fail)], ['N/A', String(na)]];
  const tw = (INNER - 3 * 16) / 4;
  tiles.forEach(([l, v], i) => {
    const x = PAD + i * (tw + 16);
    ctx.strokeStyle = C.line; ctx.lineWidth = 1.5; ctx.strokeRect(x, y, tw, 96);
    text(l.toUpperCase(), x + 18, y + 32, f(700, 13), C.ink3, 'left', 2.5);
    text(v, x + 18, y + 76, f(600, 34, MONO), l === 'Failed' && prog.fail ? C.red : C.ink);
  });
  y += 96 + 30;

  // Tests
  label('Tests');
  const verdictTxt = (kind) => ({ pass: 'PASS', fail: 'FAIL', na: 'N/A' }[verdictOf(s, kind)] || 'NOT RUN');
  const testRow = (name, kind, detail, lines) => {
    text(name, PAD, y, f(600, 26), C.ink);
    const v = verdictTxt(kind);
    text(v, W - PAD, y, f(700, 18), v === 'FAIL' ? C.red : v === 'PASS' ? C.ink : C.ink3, 'right', 3);
    y += 34;
    if (detail) para(detail, f(400, 20), C.ink2, 30);
    for (const l of lines) { text(l[0], PAD + 18, y, f(500, 19, MONO), C.ink2); text(l[1], W - PAD, y, f(500, 19, MONO), l[2] ? C.red : C.ink2, 'right'); y += 30; }
    y += 18;
  };
  const sh = shutterSummary(s);
  testRow('Shutter', 'shutter', sh ? sh.text : 'Not timed.', (s.shutterTests || []).map((t) => [
    `${t.dialedSpeed}  →  ${t.measuredSpeed || '—'}${t.method === 'slowmo_video' ? '  (slow-mo)' : ''}${t.cappingDetected ? '  capping' : ''}`,
    isFinite(t.stopError) ? formatStops(t.stopError).replace(' EV', ' stop') : '', Math.abs(t.stopError) > 0.67 || t.cappingDetected,
  ]));
  const me = meterSummary(s);
  testRow('Light meter', 'meter', me ? `${me.text} · ${me.ev}` : 'Not compared.', []);

  // Checklist outcome
  const fails = list.filter((x) => x.status === 'fail' && x.id !== TEST_IDS.shutter && x.id !== TEST_IDS.meter);
  const nas = list.filter((x) => x.status === 'na' && x.id !== TEST_IDS.shutter && x.id !== TEST_IDS.meter);
  const passes = list.filter((x) => x.status === 'pass' && x.id !== TEST_IDS.shutter && x.id !== TEST_IDS.meter);
  const noted = passes.filter((x) => x.note);
  if (fails.length) {
    label('Issues found');
    for (const x of fails) {
      ctx.fillStyle = C.red; ctx.fillRect(PAD, y - 18, 3, 22);
      text(x.title, PAD + 18, y, f(600, 22), C.ink); y += 30;
      if (x.note) para(x.note, f(400, 20), C.ink2, 28, 18);
      y += 10;
    }
  }
  if (passes.length) {
    label('Passed');
    const plain = passes.filter((x) => !x.note);
    if (plain.length) para(plain.map((x) => x.title).join(' · '), f(400, 19), C.ink2, 28);
    for (const x of noted) { y += 6; text(x.title, PAD, y, f(600, 19), C.ink); y += 26; para(x.note, f(400, 19), C.ink2, 27, 18); }
    y += 8;
  }
  if (nas.length) {
    label('Not applicable');
    para(nas.map((x) => x.title + (x.note ? ` (${x.note})` : '')).join(' · '), f(400, 19), C.ink3, 28);
    y += 8;
  }
  if (opts.notes !== false && s.generalNotes && s.generalNotes.trim()) {
    label('Notes');
    para(s.generalNotes.trim(), f(400, 21), C.ink2, 31);
  }

  // Footer
  y += 30; rule(y); y += 36;
  text('Generated with Field Book · camera-field-book.vercel.app', PAD, y, f(400, 16), C.ink3);
  text(new Date().toLocaleDateString(), W - PAD, y, f(400, 16), C.ink3, 'right');
  y += PAD - 20;

  const out = document.createElement('canvas');
  out.width = W * scale; out.height = Math.ceil(y * scale);
  out.getContext('2d').drawImage(cv, 0, 0);
  return out;
}

export const reportFileName = (s, p) => `${(p.name || 'camera').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '')}${s.serialNumber ? `-${String(s.serialNumber).replace(/[^\w]+/g, '')}` : ''}-report.png`;
