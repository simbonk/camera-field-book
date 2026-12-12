// Roll log for owned cameras: load a roll, unload it, and keep the history.
// s.rolls = [{ id, stock, iso, push, loadedAt, unloadedAt, shots, status, lab, notes }]
// s.loadedFilm mirrors the stock of the roll that is in the camera now, for Home and sorting.
import * as store from '../store.js';
import { uuid } from '../db.js';
import { esc, $, $$, icon, toast, fmtDate } from '../ui.js';

export const FILM_STOCKS = ['Portra 160', 'Portra 400', 'Portra 800', 'Ektar 100', 'Gold 200', 'UltraMax 400', 'ColorPlus 200', 'Ektachrome E100', 'Tri-X 400', 'T-Max 100', 'T-Max 400', 'HP5 Plus', 'FP4 Plus', 'Delta 100', 'Delta 400', 'Delta 3200', 'Pan F Plus 50', 'XP2 Super', 'Fomapan 100', 'Fomapan 400', 'Ilford Pan 400', 'Kentmere 400', 'CineStill 800T', 'CineStill 400D', 'Lomo 400', 'Velvia 50', 'Provia 100F'];
const BOX_ISO = { hp5: 400, fp4: 125, xp2: 400, 'pan f': 50, sfx: 200 };
const STATUSES = [['shot', 'Not developed'], ['lab', 'At the lab'], ['developed', 'Developed'], ['scanned', 'Scanned']];
const PUSH = [[-2, 'Pull 2'], [-1, 'Pull 1'], [0, 'Box speed'], [1, 'Push 1'], [2, 'Push 2'], [3, 'Push 3']];
const today = () => new Date().toISOString().slice(0, 10);
const day = (iso) => (iso ? fmtDate(iso.length === 10 ? `${iso}T12:00:00` : iso) : '');

// Best guess at box speed from the stock name.
export function isoFor(stock) {
  const t = String(stock || '').toLowerCase();
  for (const [k, v] of Object.entries(BOX_ISO)) if (t.includes(k)) return v;
  const m = t.match(/(\d{2,4})(?!.*\d)/);
  const n = m ? Number(m[1]) : NaN;
  return n >= 6 && n <= 6400 ? n : null;
}

// Film names used before come first, then common stocks; no duplicates by spelling.
// Every film name used before: the remembered list, every roll in every camera, and
// the older single loaded-film field.
function usedFilms() {
  let used = [];
  try { used = JSON.parse(localStorage.getItem('fb.films') || '[]'); } catch {}
  for (const s of store.getSessions()) {
    for (const r of s.rolls || []) if (r.stock) used.push(r.stock);
    if (s.loadedFilm) used.push(s.loadedFilm);
  }
  return used.map((f) => String(f).trim()).filter(Boolean);
}
export function filmSuggestions() {
  const used = usedFilms();
  const seen = new Set(); const out = [];
  for (const f of [...used, ...FILM_STOCKS]) { const k = String(f || '').trim().toLowerCase(); if (k && !seen.has(k)) { seen.add(k); out.push(String(f).trim()); } }
  return out;
}
// Match the spelling already in use, and remember it for next time.
export function rememberFilm(name) {
  if (!name) return name;
  const canon = filmSuggestions().find((f) => f.toLowerCase() === name.toLowerCase()) || name;
  try {
    const used = JSON.parse(localStorage.getItem('fb.films') || '[]').filter((f) => f.toLowerCase() !== canon.toLowerCase());
    localStorage.setItem('fb.films', JSON.stringify([canon, ...used].slice(0, 40)));
  } catch {}
  return canon;
}

// Our own suggestion list under a film field. iOS ignores <datalist> in Home Screen apps,
// so this matches anywhere in the name, ignores case, and puts films you've used first.
function attachSuggest(input) {
  const box = document.createElement('div');
  box.className = 'suggest hidden';
  input.parentNode.insertAdjacentElement('afterend', box);
  let usedSet = null;
  const show = () => {
    const all = filmSuggestions();
    if (!usedSet) usedSet = new Set(usedFilms().map((f) => f.toLowerCase()));
    const q = input.value.trim().toLowerCase();
    const hits = all.filter((f) => !q || f.toLowerCase().includes(q)).filter((f) => f.toLowerCase() !== q);
    hits.sort((a, b) => (Number(!a.toLowerCase().startsWith(q)) - Number(!b.toLowerCase().startsWith(q))) || (Number(!usedSet.has(a.toLowerCase())) - Number(!usedSet.has(b.toLowerCase()))));
    const top = (q ? hits : hits.filter((f) => usedSet.has(f.toLowerCase())).concat(hits.filter((f) => !usedSet.has(f.toLowerCase())))).slice(0, 6);
    box.innerHTML = top.map((f) => `<button type="button" data-pick="${esc(f)}">${usedSet.has(f.toLowerCase()) ? icon('roll') : ''}<span>${esc(f)}</span></button>`).join('');
    box.classList.toggle('hidden', !top.length);
  };
  input.addEventListener('input', show);
  input.addEventListener('focus', show);
  input.addEventListener('blur', () => setTimeout(() => box.classList.add('hidden'), 150));
  // pointerdown keeps focus logic simple: pick before the blur hides the list
  box.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('[data-pick]');
    if (!b) return;
    e.preventDefault();
    input.value = b.dataset.pick;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    box.classList.add('hidden');
  });
}

// Older inspections only have loadedFilm: turn it into a roll once.
export function migrateRolls(s) {
  if (!s.rolls) s.rolls = [];
  if (s.loadedFilm && !s.rolls.some((r) => !r.unloadedAt)) {
    s.rolls.push({ id: uuid(), stock: s.loadedFilm, iso: isoFor(s.loadedFilm), push: 0, loadedAt: null, unloadedAt: null });
  }
  return s;
}
export const currentRoll = (s) => (s.rolls || []).find((r) => !r.unloadedAt) || null;
const sync = (s) => { const r = currentRoll(s); s.loadedFilm = r ? r.stock : ''; };

const rollLine = (r) => [r.iso ? `ISO ${r.iso}` : '', r.push ? PUSH.find((x) => x[0] === r.push)?.[1] : ''].filter(Boolean).join(' · ');

export function rollsHTML(s) {
  migrateRolls(s);
  const cur = currentRoll(s);
  const past = (s.rolls || []).filter((r) => r.unloadedAt).sort((a, b) => (b.unloadedAt || '').localeCompare(a.unloadedAt || ''));
  return `
    <div class="roll-now ${cur ? 'on' : ''}">
      ${icon('roll')}
      <div class="grow">
        ${cur ? `<b>${esc(cur.stock)}</b><div class="muted small">${[rollLine(cur), cur.loadedAt ? `loaded ${day(cur.loadedAt)}` : ''].filter(Boolean).join(' · ')}</div>`
    : '<b>No film loaded</b><div class="muted small">Log a roll when you load one.</div>'}
      </div>
      ${cur ? '<button class="btn small" data-roll="unload">Unload</button>' : '<button class="btn small primary" data-roll="load">Load film</button>'}
    </div>
    ${past.length ? `
    <details class="roll-hist">
      <summary><span class="ov-lab">Roll history · ${past.length}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary>
      ${past.map((r) => `
        <button class="roll-row" data-roll-edit="${r.id}">
          <span class="grow"><b>${esc(r.stock)}</b><small class="muted">${[rollLine(r), r.shots ? `${r.shots} shots` : '', r.loadedAt ? `${day(r.loadedAt)} – ${day(r.unloadedAt)}` : `finished ${day(r.unloadedAt)}`].filter(Boolean).join(' · ')}</small></span>
          <span class="roll-st">${esc(STATUSES.find((x) => x[0] === r.status)?.[1] || 'Not developed')}${r.lab ? `<small class="muted">${esc(r.lab)}</small>` : ''}</span>
        </button>`).join('')}
    </details>` : ''}`;
}

// A bottom sheet with a small form. fields: [{ k, label, type, value, options, attrs }]
function formSheet(title, fields, { save, remove }) {
  const back = document.createElement('div');
  back.className = 'sheet-back';
  back.innerHTML = `
    <div class="sheet roll-sheet" role="dialog" aria-label="${esc(title)}">
      <div class="grab" aria-hidden="true"></div>
      <button class="iconbtn sheet-x" data-x aria-label="Close">${icon('x')}</button>
      <h2 class="sheet-title">${esc(title)}</h2>
      <div class="ov-grid">
        ${fields.map((f) => `
          <label class="ov-field ${f.wide ? 'wide' : ''}"><span class="ov-lab">${esc(f.label)}</span>
          ${f.type === 'select' ? `<select class="input" data-k="${f.k}">${f.options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(f.value ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`
    : f.type === 'textarea' ? `<textarea class="input" data-k="${f.k}" rows="2" placeholder="${esc(f.placeholder || '')}">${esc(f.value || '')}</textarea>`
      : `<input class="input" data-k="${f.k}" type="${f.type || 'text'}" value="${esc(f.value ?? '')}" placeholder="${esc(f.placeholder || '')}" ${f.attrs || ''}>`}</label>`).join('')}
      </div>
      <button class="btn primary block" data-save>Save</button>
      ${remove ? '<button class="btn block danger-soft" data-remove>Delete this roll</button>' : ''}
    </div>`;
  document.body.append(back);
  requestAnimationFrame(() => back.classList.add('open'));
  const close = () => { back.classList.remove('open'); setTimeout(() => back.parentNode && back.parentNode.removeChild(back), 200); };
  back.addEventListener('click', (e) => { if (e.target === back) close(); });
  $('[data-x]', back).addEventListener('click', close);
  $$('[data-suggest]', back).forEach(attachSuggest);
  const vals = () => Object.fromEntries($$('[data-k]', back).map((el) => [el.dataset.k, el.value.trim()]));
  $('[data-save]', back).addEventListener('click', async () => { if ((await save(vals(), back)) !== false) close(); });
  $('[data-remove]', back)?.addEventListener('click', async () => { if (confirm('Delete this roll from the history?')) { await remove(); close(); } });
  return { back, close };
}

export function bindRolls(root, s, redraw) {
  const done = async (msg) => { sync(s); await store.saveSession(s); toast(msg); redraw(); };
  $('[data-roll="load"]', root)?.addEventListener('click', () => {
    const { back } = formSheet('Load film', [
      { k: 'stock', label: 'Film', wide: true, placeholder: 'Start typing, e.g. Gold', attrs: 'data-suggest autocomplete="off" autocorrect="off" autocapitalize="words" spellcheck="false"' },
      { k: 'iso', label: 'ISO', type: 'number', attrs: 'inputmode="numeric"' },
      { k: 'push', label: 'Rated', type: 'select', value: 0, options: PUSH },
      { k: 'loadedAt', label: 'Loaded', type: 'date', value: today() },
      { k: 'notes', label: 'Notes', type: 'textarea', wide: true, placeholder: 'Optional' },
    ], {
      save: async (v) => {
        if (!v.stock) { toast('Add the film name'); return false; }
        const stock = rememberFilm(v.stock);
        s.rolls.push({ id: uuid(), stock, iso: Number(v.iso) || isoFor(stock), push: Number(v.push) || 0, loadedAt: v.loadedAt || today(), unloadedAt: null, notes: v.notes || '' });
        await done(`${stock} loaded`);
      },
    });
    const stock = $('[data-k="stock"]', back); const iso = $('[data-k="iso"]', back);
    stock.addEventListener('input', () => { if (!iso.dataset.touched) iso.value = isoFor(stock.value) || ''; });
    iso.addEventListener('input', () => { iso.dataset.touched = '1'; });
    setTimeout(() => stock.focus(), 250);
  });
  $('[data-roll="unload"]', root)?.addEventListener('click', () => {
    const r = currentRoll(s);
    formSheet(`Unload ${r.stock}`, [
      { k: 'unloadedAt', label: 'Finished', type: 'date', value: today() },
      { k: 'shots', label: 'Shots', type: 'number', attrs: 'inputmode="numeric"', placeholder: '36' },
      { k: 'status', label: 'Status', type: 'select', value: 'shot', options: STATUSES },
      { k: 'lab', label: 'Lab', placeholder: 'Optional' },
      { k: 'notes', label: 'Notes', type: 'textarea', wide: true, value: r.notes, placeholder: 'Optional' },
    ], {
      save: async (v) => {
        Object.assign(r, { unloadedAt: v.unloadedAt || today(), shots: Number(v.shots) || null, status: v.status, lab: v.lab, notes: v.notes });
        await done(`${r.stock} unloaded`);
      },
    });
  });
  $$('[data-roll-edit]', root).forEach((b) => b.addEventListener('click', () => {
    const r = s.rolls.find((x) => x.id === b.dataset.rollEdit);
    if (!r) return;
    formSheet(r.stock, [
      { k: 'stock', label: 'Film', wide: true, value: r.stock, attrs: 'data-suggest autocomplete="off" autocorrect="off" spellcheck="false"' },
      { k: 'iso', label: 'ISO', type: 'number', value: r.iso ?? '', attrs: 'inputmode="numeric"' },
      { k: 'push', label: 'Rated', type: 'select', value: r.push || 0, options: PUSH },
      { k: 'loadedAt', label: 'Loaded', type: 'date', value: (r.loadedAt || '').slice(0, 10) },
      { k: 'unloadedAt', label: 'Finished', type: 'date', value: (r.unloadedAt || '').slice(0, 10) },
      { k: 'shots', label: 'Shots', type: 'number', value: r.shots ?? '', attrs: 'inputmode="numeric"' },
      { k: 'status', label: 'Status', type: 'select', value: r.status || 'shot', options: STATUSES },
      { k: 'lab', label: 'Lab', value: r.lab || '' },
      { k: 'notes', label: 'Notes', type: 'textarea', wide: true, value: r.notes || '' },
    ], {
      save: async (v) => {
        Object.assign(r, { stock: rememberFilm(v.stock) || r.stock, iso: Number(v.iso) || null, push: Number(v.push) || 0, loadedAt: v.loadedAt || r.loadedAt, unloadedAt: v.unloadedAt || r.unloadedAt, shots: Number(v.shots) || null, status: v.status, lab: v.lab, notes: v.notes });
        await done('Roll updated');
      },
      remove: async () => { s.rolls = s.rolls.filter((x) => x !== r); await done('Roll deleted'); },
    });
  }));
}
