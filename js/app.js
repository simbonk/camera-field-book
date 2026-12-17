import * as store from './store.js';
import { iconFor, sortQuirks } from './cameras.js';
import { esc, $, $$, icon, toast, fmtDate, money, battLine, copyText } from './ui.js';
import { grade, formatSpeed, formatStops } from './analysis.js';
import { renderChecklist, checklistProgress } from './views/checklist.js';
import { applies } from './checklist.js';
import { renderShutter } from './views/shutter.js';
import { renderTools } from './views/tools.js';
import { renderImporter } from './views/importer.js';
import { renderEditor } from './views/editor.js';
import { shutterSummary, meterSummary, autoVerdict, verdictOf, TEST_IDS } from './tests.js';
import { rollsHTML, bindRolls, rememberFilm } from './views/rolls.js';
import { buildReportText } from './views/report.js';

const app = $('#app');
let cleanup = null;
const pref = (k, d) => { try { return localStorage.getItem(`fb.${k}`) || d; } catch { return d; } };
const setPref = (k, v) => { try { localStorage.setItem(`fb.${k}`, v); } catch {} };
const ui = { garageFilter: null, garageView: pref('view', 'grid'), garageSort: pref('sort', 'name'), setup: null };
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

// iOS 26 Home Screen apps sometimes report a window shorter than the screen (as if Safari's
// toolbar were still there), and whether it does changes from launch to launch and on resume.
// An iPhone Home Screen app always fills the screen, so there the app is simply sized to the
// screen every time, with no measuring. iPads are left alone: their windows can be resized.
const isIPhone = /iPhone|iPod/.test(navigator.userAgent);
function fitScreen() {
  const root = document.documentElement;
  if (!isIPhone || !isStandalone()) return;
  const portrait = window.matchMedia('(orientation: portrait)').matches;
  const full = portrait ? Math.max(screen.height, screen.width) : Math.min(screen.height, screen.width);
  root.style.setProperty('--app-h', `${full}px`);
}
fitScreen();
for (const ev of ['orientationchange', 'resize', 'pageshow']) window.addEventListener(ev, () => requestAnimationFrame(fitScreen));
const screenInfo = () => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
  document.body.append(probe);
  const cs = getComputedStyle(probe); const t = parseFloat(cs.paddingTop); const bt = parseFloat(cs.paddingBottom);
  probe.parentNode.removeChild(probe);
  return `Screen ${screen.width}×${screen.height} · window ${window.innerWidth}×${window.innerHeight} · safe ${t}/${bt} · ${isStandalone() ? 'app' : 'browser'}${document.documentElement.style.getPropertyValue('--app-h') ? ` · fitted ${document.documentElement.style.getPropertyValue('--app-h')}` : ''}`;
};

// ---------- Router ----------
function parse() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  return { parts: path.split('/').filter(Boolean), query: new URLSearchParams(qs || '') };
}

// Native-app feel: block pinch zoom (iOS ignores user-scalable=no) and double-tap zoom.
document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });

export function go(path) { location.hash = path; }

// Collapse the header to one compact line once the content scrolls.
// Read once per frame, and use a gap between the two thresholds so the header never
// flips back and forth while the page settles (that was the jitter on iPhone).
let scrollFrame = 0;
document.addEventListener('scroll', (e) => {
  const m = e.target;
  if (!(m instanceof HTMLElement) || !m.matches('main.view') || scrollFrame) return;
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0;
    const bar = m.parentNode && m.parentNode.querySelector('.topbar');
    if (!bar) return;
    const y = m.scrollTop;
    const compact = bar.classList.contains('compact');
    // Only collapse when there is enough content that it stays collapsed.
    if (!compact && y > 64 && m.scrollHeight - m.clientHeight > 160) bar.classList.add('compact');
    else if (compact && y < 4) bar.classList.remove('compact');
  });
}, { capture: true, passive: true });

async function route() {
  if (cleanup) { try { cleanup(); } catch {} cleanup = null; }
  const { parts, query } = parse();
  window.scrollTo(0, 0);
  const [a, b, c] = parts;
  if (!a) return garage();
  if (a === 'new') return b ? setup(decodeURIComponent(b)) : picker();
  if (a === 'quick') return quick(b, query);
  if (a === 'help') return help(query);
  if (a === 'edit' && b) return mount(renderEditor, { id: decodeURIComponent(b), back: query.get('back') });
  if (a === 'import') return mount(renderImporter, { fromId: query.get('from'), back: query.get('back') });
  if (a === 's' && b) {
    const s = store.getSession(b);
    if (!s) return go('/');
    if (c === 'wrap') return go(`/s/${s.sessionId}/overview`);
    if (c === 'report') return reportScreen(s);
    if (c === 'test') return testScreen(s, parts[3] === 'meter' ? 'meter' : 'shutter', query);
    return workspace(s, c || 'overview', { query });
  }
  go('/');
}

function mount(fn, ...args) {
  const r = fn(app, ...args);
  if (typeof r === 'function') cleanup = r;
}

// ---------- Shared bits ----------
function topbar({ back, title, kicker, right = '', sub = '' }) {
  return `
  <header class="topbar">
    <div class="topbar-row">
      ${back ? `<a class="iconbtn" href="#${back}" aria-label="Back">${icon('back')}</a>` : ''}
      <div class="title">${kicker ? `<div class="label">${esc(kicker)}</div>` : ''}<h1>${title}</h1></div>
      ${right}
    </div>
    ${sub ? `<div class="topbar-meta">${sub}</div>` : ''}
    <div class="scale"></div>
  </header>`;
}

const STATUS = {
  purchased: ['Owned', 'solid'],
  passed: ['Skipped', ''],
  in_progress: ['Considering', 'warn'],
};
const TOOL_NAMES = { ev: 'EV reference', meter: 'Light meter test' };
const OUTCOMES = [['purchased', 'Owned'], ['in_progress', 'Considering'], ['passed', 'Skipped']];
const FILTERS = [['owned', 'Owned'], ['considering', 'Considering'], ['skipped', 'Skipped'], ['all', 'All']];
const SHELVES = [['top', 'Top shelf'], ['middle', 'Middle shelf'], ['bottom', 'Bottom shelf']];
const SORTS = [['name', 'Name A–Z'], ['shelf', 'Shelf'], ['film', 'Loaded film'], ['newest', 'Newest first']];
const filmOf = (s) => (s.outcome === 'purchased' && s.loadedFilm ? s.loadedFilm.trim() : '');
// Viewfinder-style segmented bar: lit segments for checks done; red when anything failed.
function scoreBar(prog, fails) {
  if (!prog) return '';
  const n = 10; const lit = prog.total ? Math.round((prog.done / prog.total) * n) : 0;
  return `<span class="vf ${fails ? 'has-fail' : prog.done === prog.total ? 'full' : ''}" aria-label="${prog.done} of ${prog.total} checks done">${Array.from({ length: n }, (_, i) => `<i class="${i < lit ? 'on' : ''}${i === lit - 1 ? ' vf-tip' : ''}"></i>`).join('')}</span>`;
}
// Two tiny dots: shutter and meter. Filled green = pass, red = fail, hollow = not run, dash = N/A.
function testDots(s) {
  const p = store.profileFor(s);
  const dot = (kind, sum, l) => {
    if (!applies(p, TEST_IDS[kind])) return '';
    const v = verdictOf(s, kind) || (sum ? sum.suggest : null);
    const c = v === 'pass' ? 'ok' : v === 'fail' ? (s.outcome === 'purchased' ? 'done' : 'bad') : v === 'na' ? 'na' : '';
    return `<span class="tdot ${c}" title="${l}: ${v || 'not run'}">${l}<i></i></span>`;
  };
  return `<span class="dots">${dot('shutter', shutterSummary(s), 'S')}${dot('meter', meterSummary(s), 'M')}</span>`;
}
const inFilter = (s, f) => f === 'all' || (f === 'owned' ? s.outcome === 'purchased' : f === 'skipped' ? s.outcome === 'passed' : s.outcome !== 'purchased' && s.outcome !== 'passed');
const verdictBadge = (s, kind, sum) => {
  const v = verdictOf(s, kind);
  if (!sum && !v) return '';
  const label = kind === 'shutter' ? 'Shutter' : 'Meter';
  if (v === 'fail') return `<span class="badge bad">${label} ✕${kind === 'meter' && sum ? ` ${sum.ev}` : ''}</span>`;
  if (v === 'pass') return `<span class="badge ok">${label} ✓</span>`;
  if (v === 'na') return '';
  return sum ? `<span class="badge ${sum.cls}">${sum.short}</span>` : '';
};

// ---------- Garage ----------
function garage() {
  const all = store.getSessions();
  if (!ui.garageFilter) ui.garageFilter = all.some((s) => s.outcome === 'purchased') || !all.length ? 'owned' : 'all';
  const f = ui.garageFilter;
  const due = store.backupDue();
  // Frame numbers follow the order cameras were added: 01A, 02A…
  const frame = new Map([...all].sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || '')).map((s, i) => [s.sessionId, `${String(i + 1).padStart(2, '0')}A`]));
  const info = (s) => {
    const p = store.profileFor(s);
    const prog = p ? checklistProgress(s, p) : null;
    // Owned cameras don't keep flagging failures: their score and bar stay grey.
    const fails = prog && s.outcome !== 'purchased' ? prog.fail : 0;
    return { s, p, prog, fails, name: p ? p.name : s.cameraModelId, pct: prog && prog.total ? prog.done / prog.total : 0 };
  };
  const rank = { top: 0, middle: 1, bottom: 2 };
  const byNewest = (a, b) => (b.s.createdAt || '').localeCompare(a.s.createdAt || '');
  const sorters = {
    newest: byNewest,
    name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) || byNewest(a, b),
    shelf: (a, b) => ((rank[a.s.shelf] ?? 3) - (rank[b.s.shelf] ?? 3)) || byNewest(a, b),
    film: (a, b) => (!filmOf(a.s) - !filmOf(b.s)) || filmOf(a.s).localeCompare(filmOf(b.s)) || byNewest(a, b),
  };
  const sort = sorters[ui.garageSort] ? ui.garageSort : 'name';
  const list = all.filter((s) => inFilter(s, f)).map(info).sort(sorters[sort]);
  const grid = ui.garageView !== 'list';

  const statusTag = (s) => {
    if (f !== 'all') return '';
    const [st, stc] = STATUS[s.outcome] || STATUS.in_progress;
    return `<span class="st-tag ${stc}">${st}</span>`;
  };
  const tile = ({ s, p, prog, fails, name }) => `
    <a class="tile" href="#/s/${s.sessionId}/overview">
      <div class="tile-top"><span class="frame num">${frame.get(s.sessionId)}</span>${prog ? `<span class="score num ${fails ? 'bad' : ''}">${prog.done}/${prog.total}</span>` : ''}</div>
      <div class="tile-art">${iconFor(p, s.finish)}</div>
      <div class="tile-name">${esc(name)}</div>
      <div class="tile-foot">${testDots(s)}<span class="tile-flags">${statusTag(s)}${filmOf(s) ? `<span class="roll" title="Film loaded" aria-label="Film loaded">${icon('roll')}</span>` : ''}</span></div>
      ${scoreBar(prog, fails)}
    </a>`;
  const row = ({ s, p, prog, fails, name }) => `
    <a class="mrow" href="#/s/${s.sessionId}/overview">
      <span class="frame num">${frame.get(s.sessionId)}</span>
      <span class="mrow-icon">${iconFor(p, s.finish)}</span>
      <span class="mrow-main"><b>${esc(name)}${filmOf(s) ? `<span class="roll" title="Film loaded" aria-label="Film loaded">${icon('roll')}</span>` : ''}</b><small class="num">${s.serialNumber ? `No. ${esc(s.serialNumber)}` : fmtDate(s.createdAt)}</small></span>
      <span class="mrow-score">${scoreBar(prog, fails)}<small class="num ${fails ? 'bad' : ''}">${prog ? `${prog.done}/${prog.total}` : ''}</small></span>
    </a>`;
  const render = (items) => (grid ? `<div class="sheet-grid">${items.map(tile).join('')}</div>` : `<div class="manifest">${items.map(row).join('')}</div>`);
  let body;
  if (sort === 'film' && list.some((x) => filmOf(x.s))) {
    const stocks = [...new Set(list.map((x) => filmOf(x.s)).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const groups = [...stocks.map((f) => [f, list.filter((x) => filmOf(x.s) === f)]), ['No film loaded', list.filter((x) => !filmOf(x.s))]].filter(([, xs]) => xs.length);
    body = groups.map(([l, xs]) => `<div class="shelf"><div class="shelf-head"><span class="label">${esc(l)}</span><span class="rl"></span><span class="num muted small">${xs.length}</span></div>${render(xs)}</div>`).join('');
  } else if (sort === 'shelf' && list.some((x) => x.s.shelf)) {
    const groups = [...SHELVES, [null, 'Not shelved']].map(([k, l]) => [l, list.filter((x) => (x.s.shelf || null) === k)]).filter(([, xs]) => xs.length);
    body = groups.map(([l, xs]) => `<div class="shelf"><div class="shelf-head"><span class="label">${l}</span><span class="rl"></span><span class="num muted small">${xs.length}</span></div>${render(xs)}</div>`).join('');
  } else body = render(list);

  app.innerHTML = `
  <header class="topbar">
    <div class="topbar-row">
      <div class="title wordmark"><h1>Field&nbsp;Book</h1><span class="rl"></span></div>
      ${due ? `<button class="iconbtn save-nudge" data-act="nudge" aria-label="Back up your data" aria-haspopup="dialog">${icon('download')}<i aria-hidden="true"></i></button>` : ''}
      <button class="iconbtn" data-act="menu" aria-label="Menu" aria-haspopup="dialog">${icon('more')}</button>
    </div>
    <div class="filters" role="group" aria-label="Filter">
      ${FILTERS.map(([k, l]) => `<button data-filter="${k}" aria-pressed="${f === k}">${l}<span class="num">${all.filter((s) => inFilter(s, k)).length}</span></button>`).join('')}
    </div>
    <div class="scale"></div>
  </header>
  <main class="view">
    ${list.length ? `<div class="viewbar">
      <span class="label">${list.length} camera${list.length === 1 ? '' : 's'} · ${SORTS.find((x) => x[0] === sort)[1]}</span>
      <div class="sort-wrap">
        <button class="iconbtn" data-act="sort" aria-label="Sort: ${SORTS.find((x) => x[0] === sort)[1]}" aria-haspopup="menu" aria-expanded="false">${icon('sort')}</button>
        <div class="sort-menu hidden" role="menu">
          <span class="label">Sort by</span>
          ${SORTS.map(([k, l]) => `<button role="menuitemradio" data-sort="${k}" aria-checked="${sort === k}">${l}${sort === k ? icon('check') : ''}</button>`).join('')}
        </div>
      </div>
      <button class="iconbtn" data-act="view" aria-label="${grid ? 'Show as list' : 'Show as grid'}">${icon(grid ? 'rows' : 'grid')}</button>
    </div>` : ''}
    ${list.length ? body : `
        <div class="empty">
          ${iconFor(store.getProfile('nikon-f3'), 'black')}
          <p>${!all.length ? 'No cameras yet. Tap Add camera to inspect one in front of you, or to log one you own.' : { owned: 'No cameras you own yet.', considering: "No cameras you're considering right now.", skipped: 'No skipped cameras.' }[f] || 'Nothing here yet.'}</p>
        </div>`}
  </main>
  <div class="dock"><a class="btn primary block" href="#/new">${icon('plus')} Add camera</a></div>`;

  $$('[data-filter]', app).forEach((b) => b.addEventListener('click', () => { ui.garageFilter = b.dataset.filter; garage(); }));
  const sortBtn = $('[data-act="sort"]', app); const sortMenu = $('.sort-menu', app);
  const closeSort = (e) => { if (e && e.target.closest('.sort-wrap')) return; sortMenu.classList.add('hidden'); sortBtn.setAttribute('aria-expanded', 'false'); document.removeEventListener('click', closeSort, true); };
  sortBtn?.addEventListener('click', () => {
    const open = sortMenu.classList.toggle('hidden') === false;
    sortBtn.setAttribute('aria-expanded', String(open));
    if (open) setTimeout(() => document.addEventListener('click', closeSort, true));
  });
  $$('[data-sort]', app).forEach((b) => b.addEventListener('click', () => { ui.garageSort = b.dataset.sort; setPref('sort', ui.garageSort); document.removeEventListener('click', closeSort, true); garage(); }));
  $('[data-act="view"]', app)?.addEventListener('click', () => { ui.garageView = grid ? 'list' : 'grid'; setPref('view', ui.garageView); garage(); });
  $('[data-act="menu"]', app).addEventListener('click', openMenu);
  $('[data-act="nudge"]', app)?.addEventListener('click', () => openBackupNudge(due));
}

// The small save icon on Home opens this: why to back up, and a one-tap backup.
function openBackupNudge(due) {
  const back = document.createElement('div');
  back.className = 'sheet-back';
  back.innerHTML = `
    <div class="sheet" role="dialog" aria-label="Back up">
      <div class="grab" aria-hidden="true"></div>
      <button class="iconbtn sheet-x" data-act="close" aria-label="Close">${icon('x')}</button>
      <h2 class="sheet-title">Save a backup</h2>
      <p class="small" style="margin:0 0 10px">Nothing in Field Book is backed up to the cloud. Your inspections live only on this phone, so if Safari clears website data or the app is removed, they're gone.</p>
      <p class="muted small" style="margin:0 0 16px">${due.last ? `Last backup ${fmtDate(due.last)}. ${due.pending} inspection${due.pending === 1 ? ' has' : 's have'} changed since.` : `You have ${due.pending} inspection${due.pending === 1 ? '' : 's'} and no backup yet.`} A backup is one small file saved to your phone. It takes about 10 seconds.</p>
      <button class="btn primary block" data-act="save">${icon('download')} Back up now</button>
      <button class="btn block" data-act="ignore" style="margin-top:8px">Ignore</button>
    </div>`;
  document.body.append(back);
  requestAnimationFrame(() => back.classList.add('open'));
  const close = () => { back.classList.remove('open'); setTimeout(() => back.parentNode && back.parentNode.removeChild(back), 200); };
  back.addEventListener('click', (e) => { if (e.target === back) close(); });
  $('[data-act="close"]', back).addEventListener('click', close);
  $('[data-act="save"]', back).addEventListener('click', () => backUp().then(() => { close(); garage(); }));
  $('[data-act="ignore"]', back).addEventListener('click', () => { store.ignoreBackup(); close(); garage(); });
}

// Count minutes of real use (app open and on screen) for the backup nudge.
setInterval(() => { if (document.visibilityState === 'visible') store.tickActive(); }, 60000);

// Save every inspection and custom camera to one JSON file.
async function backUp() {
  const data = await store.exportAll();
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `field-book-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a); a.click(); a.parentNode.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  store.markBackedUp();
  toast('Backup saved');
}

// Bottom sheet with the filter, quick tools, help and data.
function openMenu() {
  const back = document.createElement('div');
  back.className = 'sheet-back';
  back.innerHTML = `
    <div class="sheet" role="dialog" aria-label="Menu">
      <div class="grab" aria-hidden="true"></div>
      <button class="iconbtn sheet-x" data-act="close" aria-label="Close menu">${icon('x')}</button>
      <span class="label" style="display:block">Quick tools · any camera</span>
      <div class="menu-list">
        <a href="#/quick/shutter">${icon('shutter')}<span><b>Shutter test</b><small>Time a shutter by sound or slow-mo</small></span></a>
        <a href="#/quick/tools?open=meter">${icon('meter')}<span><b>Light meter test</b><small>Meter from a photo and compare</small></span></a>
        <a href="#/quick/tools">${icon('tools')}<span><b>All tools</b><small>Light table, EV reference, loupe</small></span></a>
      </div>
      <span class="label" style="margin-top:18px;display:block">Help</span>
      <div class="menu-list">
        <a href="#/help">${icon('note')}<span><b>How to use Field Book</b><small>Tests, the meter and tips</small></span></a>
        <a href="https://github.com/simbonk/camera-field-book/issues" target="_blank" rel="noopener">${icon('flag')}<span><b>Report an issue</b><small>Opens the GitHub page for Field Book</small></span></a>
        ${isStandalone() ? '' : `<a href="#/help?s=install">${icon('download')}<span><b>Add to Home Screen</b><small>Full screen and offline</small></span></a>`}
      </div>
      <span class="label" style="margin-top:18px;display:block">Data on this phone</span>
      <div class="grid2" style="margin-top:8px">
        <button class="btn small" data-act="export">${icon('download')} Back up</button>
        <label class="btn small">Restore<input type="file" accept="application/json" data-act="restore" hidden></label>
      </div>
      <p class="muted small" style="margin:8px 0 0">Everything stays on this device. ${store.lastBackup() ? `Last backup ${fmtDate(store.lastBackup())}.` : 'No backup yet.'} Back up before deleting the app or clearing Safari data.</p>
      <div class="share-box">
        <span class="label">Share Field Book</span>
        <img src="icons/share-qr.svg" alt="QR code for camera-field-book.vercel.app" class="qr">
        <div class="small num">camera-field-book.vercel.app</div>
        <div class="muted small">Point another phone's camera at the code.</div>
        ${navigator.share ? '<button class="btn small" data-act="share">Share link</button>' : ''}
      </div>
    </div>`;
  document.body.append(back);
  requestAnimationFrame(() => back.classList.add('open'));
  const close = () => { back.classList.remove('open'); setTimeout(() => back.parentNode && back.parentNode.removeChild(back), 200); };
  back.addEventListener('click', (e) => { if (e.target === back) close(); });
  // Drag the sheet down to dismiss.
  const sheet = $('.sheet', back); let y0 = null; let dy = 0;
  sheet.addEventListener('touchstart', (e) => { if (sheet.scrollTop <= 0) { y0 = e.touches[0].clientY; dy = 0; sheet.style.transition = 'none'; } }, { passive: true });
  sheet.addEventListener('touchmove', (e) => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); sheet.style.transform = `translateY(${dy}px)`; }, { passive: true });
  sheet.addEventListener('touchend', () => { if (y0 == null) return; sheet.style.transition = ''; sheet.style.transform = ''; if (dy > 90) close(); y0 = null; });
  $('[data-act="close"]', back).addEventListener('click', close);
  $('[data-act="share"]', back)?.addEventListener('click', () => navigator.share({ title: 'Field Book', url: 'https://camera-field-book.vercel.app' }).catch(() => {}));
  $$('a', back).forEach((x) => x.addEventListener('click', close));
  $('[data-act="export"]', back).addEventListener('click', () => backUp().then(close));
  $('[data-act="restore"]', back).addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try { await store.importAll(JSON.parse(await file.text())); toast('Backup restored'); close(); garage(); }
    catch (err) { toast(err.message || 'Could not read that file'); }
  });
  cleanup = close;
}

// ---------- Quick tools: no camera, nothing saved ----------
let scratch = null;
function quick(tab, query) {
  if (!scratch) scratch = { sessionId: 'quick', cameraModelId: 'quick', shutterTests: [], checklist: {} };
  const p = { id: 'quick', name: 'Any camera', quirks: [], availableFinishes: ['black'], svg: {} };
  const tabs = [['shutter', 'Shutter', 'shutter'], ['tools', 'Tools', 'tools']];
  if (!tabs.some((t) => t[0] === tab)) tab = 'shutter';
  app.innerHTML = `
  ${tab === 'tools' && TOOL_NAMES[query.get('open')] ? topbar({ back: '/quick/tools', kicker: 'Quick tools', title: TOOL_NAMES[query.get('open')] }) : topbar({ back: '/', kicker: 'Quick tools', title: 'Any camera' })}
  <main class="view" id="tabview"></main>
  <nav class="tabbar two" aria-label="Quick tools">
    ${tabs.map(([k, l, ic]) => `<a href="#/quick/${k}" ${k === tab ? 'aria-current="page"' : ''}>${icon(ic)}<span>${l}</span></a>`).join('')}
  </nav>`;
  const view = $('#tabview', app);
  const ctx = {
    session: scratch, profile: p, save: async () => {}, quick: true,
    open: query.get('open'), mode: query.get('mode'),
  };
  if (tab === 'shutter') {
    view.insertAdjacentHTML('afterbegin', '<div class="notice" style="margin-bottom:12px">Quick test: results aren\'t saved. Add the camera to keep them.</div>');
    const host = document.createElement('div'); view.append(host);
    cleanup = renderShutter(host, ctx);
  } else cleanup = renderTools(view, ctx);
}

// ---------- Help ----------
function help(query) {
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  // iOS 26 Safari reports an older OS version, so one set of steps covers both layouts.
  // Small drawings of Safari's own buttons, so each step shows what to look for.
  const sk = (d) => `<svg class="ico-inline" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const SAF = {
    menu: sk('<path d="M5 7h14M5 12h11M5 17h7"/>'),
    share: sk('<path d="M12 3v12M8 7l4-4 4 4"/><path d="M8.5 10H6.5v10h11V10h-2"/>'),
    add: sk('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>'),
  };
  const iosSteps = `
      <ol class="steps">
        <li>Open Field Book in <b>Safari</b>.</li>
        <li>Tap the menu button ${SAF.menu} at the left of the address bar.</li>
        <li>Tap <b>Share</b> ${SAF.share}.</li>
        <li>Tap <b>View More</b>.</li>
        <li>Tap ${SAF.add} <b>Add to Home Screen</b>, then <b>Add</b>.</li>
      </ol>
      <p class="muted small" style="margin:0">On iOS 18 and earlier, tap the ${SAF.share} <b>Share</b> button in the toolbar, then scroll down to <b>Add to Home Screen</b>.</p>`;
  const sec = (id, title, body, open = false) => `
    <details class="panel help-sec" id="${id}" ${open ? 'open' : ''}>
      <summary><span class="label">${title}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary>
      <div class="stack small">${body}</div>
    </details>`;
  const s0 = query.get('s');
  // Not installed yet: the install steps come first and open. Installed: they sit lower, closed.
  const installSec = sec('install', 'Add to Home Screen', `
      ${isStandalone() ? '<p style="margin:0"><b>You are already using the Home Screen app.</b> Nothing to do here.</p>' : ''}
      <p style="margin:0">It opens full screen, works offline at the market, and Safari is less likely to clear its data.</p>
      ${isStandalone() ? '<details class="install-more"><summary class="linkbtn">Install on another phone</summary>' : ''}
      <div class="label ink steps-head">iPhone and iPad${ios && !isStandalone() ? ' · this device' : ''}</div>
      ${iosSteps}
      <div class="label ink steps-head">Android · Chrome${!ios && !isStandalone() ? ' · likely this device' : ''}</div>
      <ol class="steps">
        <li>Tap the ${sk('<circle cx="12" cy="6" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="12" cy="18" r="1.3"/>')} menu at the top right.</li>
        <li>Tap <b>Add to Home screen</b> or <b>Install app</b>, then <b>Install</b>.</li>
      </ol>
      ${isStandalone() ? '</details>' : ''}
      <p class="muted" style="margin:0">The Home Screen app keeps its own data, separate from Safari. If you started in Safari, back up there and restore in the Home Screen app.</p>
    `, s0 === 'install' || (!s0 && !isStandalone()));
  app.innerHTML = `
  ${topbar({ back: '/', kicker: 'Help', title: 'Using Field Book' })}
  <main class="view stack">
    <p class="muted small" style="margin:0">Field Book helps you check a used film camera in the shop or at the market: work through its known faults, time the shutter, test the meter, and keep notes on what you bought or passed on.</p>

    ${isStandalone() ? '' : installSec}
    ${sec('start', 'Inspect a camera', `
      <ol class="steps">
        <li>Tap <b>Add camera</b>, then pick the model. Type in the filter box (for example "nikon" or "f3") to narrow the list.</li>
        <li>Choose the finish and finder, add the serial number and asking price if you have them, then tap <b>Add camera</b>.</li>
        <li>Work down the <b>Checklist</b>. Mark each item <b>Pass</b>, <b>Fail</b> or <b>N/A</b> (when it doesn't apply to this camera). Use the pencil to add a note.</li>
        <li>On <b>Overview</b>, set the camera to <b>Owned</b>, <b>Considering</b> or <b>Skipped</b>, give it a <b>Top</b>, <b>Middle</b> or <b>Bottom shelf</b> rating, and keep the price, serial, where you found it and your notes. For cameras you own, <b>Load film</b> and <b>Unload</b> keep a roll log with stock, ISO, push or pull, dates, shots and lab status.</li>
        <li><b>Seller report</b> on Overview writes the inspection up as plain text with headings. Edit out anything you don't want, then Copy or Share it. Prices are left off unless you switch them on.</li>
      </ol>
      <p style="margin:0">On Home, switch between the contact sheet and the list with the button under the filters, and use the sort button beside it to order by name, shelf, loaded film or newest. The bar under each camera shows how far through its checklist you are, and its end turns red if anything failed; the S and M dots show the shutter and meter results.</p>
      <p style="margin:0">Passed and N/A items fold away so you can see what's left. Tap a folded item to open it again. Red means failed, amber means take care, green means passed.</p>
    `, s0 === 'start' || (!s0 && !store.getSessions().length))}

    ${sec('shutter', 'Shutter test', `
      <p style="margin:0">Open it from Checklist item 1, the Overview or the Tools tab. There are two ways to time the shutter:</p>
      <p style="margin:0"><b>Microphone.</b> Choose a speed, set the camera to it and wind on. Tap <b>Ready</b>, stay quiet for a moment, and fire once when it says <b>Fire the shutter now</b>. It records that one firing, then stops. Use <b>Stop</b> to cancel. 1s to 1/30 are the most reliable; 1/60 is a rough check only.</p>
      <p style="margin:0"><b>Slow-mo video</b><sup class="exp-star">*</sup> (experimental, for faster speeds and curtain checks). Remove the lens, open the back, point the camera at a bright, even light, and film one firing in your phone's Slo-Mo mode. Choose the clip and the app counts the frames of light. It also compares the left, centre and right of the gate to spot capping. It has not been tested widely yet, so treat odd results with caution.</p>
      <p style="margin:0">Within ⅓ stop is good and within ⅔ stop is usable. Anything further out, or capping, suggests a fail. The verdict fills itself in from your results, and you can change it to Pass, Fail or N/A yourself.</p>
    `, s0 === 'shutter')}

    ${sec('meter', 'Light meter test', `
      <ol class="steps">
        <li>Take a photo of the scene in your phone's <b>Camera app</b>.</li>
        <li>In Field Book tap <b>Upload</b> and choose <b>Photo Library</b>. Avoid <b>Take Photo</b>: it removes the exposure data the app needs.</li>
        <li>Set your film ISO and an aperture on the sliders. The shutter speed follows, and the dials stay linked if you move any of them.</li>
        <li>Set the camera to the same ISO and aperture, point it at the same scene, and pick the speed its meter asks for.</li>
      </ol>
      <p style="margin:0">Within ½ stop is good and within 1 stop is fine for an old meter. Inside an inspection, tap <b>Save this reading</b> to keep it and fill in the verdict.</p>
    `, s0 === 'meter')}

    ${sec('tools', 'Other tools', `
      <p style="margin:0"><b>Light table.</b> A full-screen white panel. Look through the lens or the open shutter against it to spot haze, fungus and scratches. Close it with × or a double-tap.</p>
      <p style="margin:0"><b>EV reference.</b> Typical light levels for common scenes, with the matching settings. Use it to sanity-check a meter when you have no photo to upload.</p>
      <p style="margin:0"><b>Inspection loupe.</b> Uses the phone's rear camera at full zoom, with contrast and invert, to look at screws, light seals and serial numbers.</p>
      <p style="margin:0"><b>Quick tools</b> in the ••• menu work for any camera without starting an inspection. Their results are not saved.</p>
    `, s0 === 'tools')}

    ${sec('cameras', 'Add or edit a camera', `
      <p style="margin:0">If your camera isn't listed, tap <b>Add / custom camera</b> at the end of the list. Copy the prompt into ChatGPT, Gemini or Claude, paste its reply back, and check the preview before saving. The AI researches the camera's common faults and draws an icon of it. If the drawing looks wrong, ask the AI to redo just the drawing.</p>
      <p style="margin:0">To change a camera's faults or icon, or untick standard checks it can't have (like the lens mount on a fixed-lens camera), pick it and tap <b>Edit</b>. Cameras added from an AI reply come with those already chosen. Built-in cameras can be reset to their defaults. A camera you added can be deleted from the bottom of its Edit page. Inspections you already did of it keep their checklist.</p>
    `, s0 === 'cameras')}

    ${isStandalone() ? installSec : ''}

    ${sec('data', 'Your data and backups', `
      <p style="margin:0">Everything stays on this phone: there is no account and nothing is uploaded. Field Book counts anonymous visits to see which screens are used, without camera details or ids.</p>
      <p style="margin:0">The phone can clear website data. Safari may do it after about a week without a visit (the Home Screen app is exempt), and deleting the Home Screen app always does. Tap <b>Back up</b> in the ••• menu to save a file. Use <b>Restore</b> to load it on a new phone or after reinstalling. If you use Field Book a lot, a small save icon appears at the top of Home: after 10 new cameras, or after 3 months with at least 2 hours of use. Tap it to back up or ignore it. Light users never see it.</p>
    `, s0 === 'data')}

    ${sec('issues', 'Report an issue', `
      <p style="margin:0">Found a bug or have an idea? Open an issue on GitHub. Say which phone you use and what you tapped.</p>
      <a class="btn block" href="https://github.com/simbonk/camera-field-book/issues" target="_blank" rel="noopener">Report an issue on GitHub</a>
      <p class="muted small num" style="margin:0">${screenInfo()}</p>
    `, s0 === 'issues')}
  </main>`;
  if (s0) $(`#${CSS.escape(s0)}`, app)?.scrollIntoView();
}

// ---------- Add camera, step 1: pick a camera ----------
function picker() {
  const profiles = [...store.getProfiles()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  const st = ui.setup;
  app.innerHTML = `
  ${topbar({ back: '/', kicker: 'Add camera · step 1 of 2', title: 'Choose a camera' })}
  <main class="view">
    <label class="search-in"><span class="sr">Filter cameras</span>
      <input class="input" id="pick-q" type="search" placeholder="Filter: Nikon, F3, Instax…" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" value="${esc(ui.pickQuery || '')}"></label>
    <p class="muted small hidden" id="pick-none" style="margin:4px 0 10px">No camera matches. Add it below.</p>
    <div class="picker">
      ${profiles.map((m) => `
        <a class="pick" data-q="${esc([m.name, m.brand, m.id, (m.variants || []).join(' ')].join(' ').toLowerCase())}" href="#/new/${encodeURIComponent(m.id)}" aria-pressed="${st && st.modelId === m.id}">
          <div class="icon">${iconFor(m, m.availableFinishes.includes('silver-black') ? 'silver-black' : m.availableFinishes[0])}</div>
          <div class="name">${esc(m.name)}</div>
          <div class="tag">${m.custom ? 'Custom' : m.overridden ? 'Customized' : esc(m.maxShutterSpeed ? `${m.shutterType} · ${m.maxShutterSpeed}` : m.shutterType)}</div>
          ${battLine(m)}
        </a>`).join('')}
      <a class="pick add" href="#/import?back=new">${icon('plus')}<div class="name">Add / custom camera</div></a>
    </div>
  </main>`;
  const q = $('#pick-q', app);
  const apply = () => {
    ui.pickQuery = q.value;
    const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    $$('.pick[data-q]', app).forEach((el) => { const on = words.every((w) => el.dataset.q.includes(w)); el.classList.toggle('hidden', !on); if (on) shown++; });
    $('#pick-none', app).classList.toggle('hidden', shown > 0);
  };
  q.addEventListener('input', apply);
  apply();
}

// ---------- Add camera, step 2: set up the chosen body ----------
function setup(modelId) {
  const p = store.getProfile(modelId);
  if (!p) return go('/new');
  if (!ui.setup || ui.setup.modelId !== modelId) {
    ui.setup = { modelId, finish: p.availableFinishes[0], variant: '', serial: '', asking: '', location: '' };
  }
  const st = ui.setup;
  const variants = p.variants && p.variants.length ? p.variants : null;
  const quirkCount = (p.quirks || []).length;
  const common = (p.quirks || []).filter((q) => q.frequency === 'common').length;

  app.innerHTML = `
  ${topbar({ back: '/new', kicker: 'Step 2 of 2', title: esc(p.name), sub: battLine(p), right: `<a class="btn small" href="#/edit/${encodeURIComponent(p.id)}?back=setup">Edit</a>` })}
  <main class="view stack">
    <div class="hero">
      <div class="hero-icon" id="hero">${iconFor(p, st.finish)}</div>
      <div class="muted small" style="text-align:center">${esc(p.shutterNote || `${p.shutterType} shutter`)} · ${esc(p.shutterOrientation)} · ${quirkCount} known issues, ${common} common</div>
    </div>
    ${p.availableFinishes.length > 1 ? `
    <div class="seg" role="group" aria-label="Finish">${p.availableFinishes.map((f) => `<button data-finish="${f}" aria-pressed="${st.finish === f}">${f === 'black' ? 'Black' : 'Silver & black'}</button>`).join('')}</div>` : ''}
    ${variants ? `
    <label class="field"><span class="label">Finder / variant</span>
      <select class="input" data-f="variant">
        <option value="">Not noted</option>
        ${variants.map((v) => `<option ${st.variant === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}
      </select>
    </label>` : `
    <label class="field"><span class="label">Variant note</span>
      <input class="input" data-f="variant" value="${esc(st.variant)}" placeholder="Optional, e.g. late black paint"></label>`}
    <div class="grid2">
      <label class="field"><span class="label">Asking price</span>
        <span class="money-in"><input class="input num" data-f="asking" inputmode="decimal" value="${esc(st.asking)}" placeholder="450"></span></label>
      <label class="field"><span class="label">Serial no.</span>
        <input class="input num" data-f="serial" value="${esc(st.serial)}" autocapitalize="characters" placeholder="Optional"></label>
    </div>
    <label class="field"><span class="label">Where</span>
      <input class="input" data-f="location" value="${esc(st.location)}" placeholder="Estate sale, shop, market…"></label>
  </main>
  <div class="dock"><button class="btn primary block" data-act="start">Add camera</button></div>`;

  $$('[data-finish]', app).forEach((b) => b.addEventListener('click', () => {
    st.finish = b.dataset.finish;
    $('#hero', app).innerHTML = iconFor(p, st.finish);
    $$('[data-finish]', app).forEach((x) => x.setAttribute('aria-pressed', x === b));
  }));
  $$('[data-f]', app).forEach((el) => el.addEventListener('input', () => { st[el.dataset.f] = el.value; }));
  $('[data-act="start"]', app).addEventListener('click', async () => {
    const price = parseFloat(String(st.asking).replace(/[^\d.]/g, ''));
    const s = store.newSession({
      cameraModelId: st.modelId, finish: st.finish, variantNote: st.variant, serialNumber: st.serial.trim(),
      location: st.location.trim(), askingPrice: isFinite(price) ? price : null,
    });
    await store.saveSession(s);
    ui.setup = null;
    go(`/s/${s.sessionId}/checklist`);
  });
}

// ---------- Active inspection workspace ----------
function tally(s, p) {
  const { pass, fail } = checklistProgress(s, p);
  return `<span class="t-pass">${pass}&nbsp;✓</span><span class="t-fail ${fail ? 'on' : ''}">${fail}&nbsp;✕</span>`;
}

function workspace(s, tab, opts = {}) {
  const p = store.profileFor(s) || { name: s.cameraModelId, quirks: [], availableFinishes: ['black'], svg: {} };
  const tabs = [['overview', 'Overview', 'note'], ['checklist', 'Checklist', 'list'], ['tools', 'Tools', 'tools']];
  if (!tabs.some((t) => t[0] === tab)) tab = 'overview';
  const prog = checklistProgress(s, p);
  const sub = tab === 'tools' && opts.query && TOOL_NAMES[opts.query.get('open')];

  app.innerHTML = `
  ${sub ? header(s, p, { back: `/s/${s.sessionId}/tools`, kicker: sub }) : header(s, p)}
  <main class="view" id="tabview"></main>
  <nav class="tabbar" aria-label="Inspection">
    ${tabs.map(([k, l, ic]) => `<a href="#/s/${s.sessionId}/${k}" ${k === tab ? 'aria-current="page"' : ''}>${icon(ic)}<span>${l}${k === 'checklist' ? ` <span class="num">${prog.done}/${prog.total}</span>` : ''}</span></a>`).join('')}
  </nav>`;

  const view = $('#tabview', app);
  const ctx = {
    session: s, profile: p, save: () => store.saveSession(s),
    open: opts.query ? opts.query.get('open') : null,
    mode: opts.query ? opts.query.get('mode') : null,
    onTestSaved: (kind) => { autoVerdict(s, kind); return store.saveSession(s); },
  };
  if (tab === 'overview') overview(view, s, p);
  else if (tab === 'tools') cleanup = renderTools(view, ctx);
  else cleanup = renderChecklist(view, ctx, () => {
    const pr = checklistProgress(s, p);
    const n = $('.tabbar a[aria-current] .num', app);
    if (n) n.textContent = `${pr.done}/${pr.total}`;
    const t = $('#tally', app);
    if (t) t.innerHTML = tally(s, p);
  });
}

// ---------- Seller report ----------
function reportScreen(s) {
  const p = store.profileFor(s) || { name: s.cameraModelId, quirks: [], availableFinishes: ['black'], svg: {} };
  const opts = { prices: false, notes: true };
  app.innerHTML = `
  ${header(s, p, { back: `/s/${s.sessionId}/overview`, kicker: 'Seller report', right: '' })}
  <main class="view stack">
    <p class="muted small" style="margin:0">Plain text that pastes cleanly into a listing or message. Edit or delete anything before you send it.</p>
    <div class="ov-grid report-opts">
      <label class="switch"><input type="checkbox" data-o="prices"><span>Include prices</span></label>
      <label class="switch"><input type="checkbox" data-o="notes" checked><span>Include notes</span></label>
    </div>
    <textarea class="input report-text" id="report-text" spellcheck="true" autocapitalize="sentences"></textarea>
  </main>
  <div class="dock row" style="gap:10px">
    <button class="btn block" data-act="copy">${icon('copy')} Copy</button>
    <button class="btn primary block" data-act="share">Share</button>
  </div>`;
  const ta = $('#report-text', app);
  let edited = false;
  const fill = () => { ta.value = buildReportText(s, p, opts); edited = false; };
  ta.addEventListener('input', () => { edited = true; });
  $$('[data-o]', app).forEach((el) => el.addEventListener('change', () => {
    if (edited && !confirm('Rebuild the report? Your edits to the text will be replaced.')) { el.checked = !el.checked; return; }
    opts[el.dataset.o] = el.checked; fill();
  }));
  $('[data-act="copy"]', app).addEventListener('click', async () => { await copyText(ta.value); toast('Report copied'); });
  $('[data-act="share"]', app).addEventListener('click', async () => {
    if (navigator.share) { try { await navigator.share({ title: `${p.name} inspection`, text: ta.value }); } catch {} return; }
    await copyText(ta.value); toast('Report copied');
  });
  fill();
}

function header(s, p, { back = '/', kicker = 'Inspection', right } = {}) {
  return topbar({
    back, kicker, title: esc(p.name),
    sub: [s.variantNote, s.serialNumber && `No. ${s.serialNumber}`].filter(Boolean).map((t) => `<span class="ident">${esc(t)}</span>`).join('') + battLine(p),
    right: right ?? `<div class="tally num" id="tally" aria-label="Passed and failed checks">${tally(s, p)}</div>`,
  });
}

// ---------- Overview: the camera's own page ----------
function overview(view, s, p) {
  const prog = checklistProgress(s, p);
  const fails = Object.values(s.checklist || {}).filter((v) => v.status === 'fail').length;
  const sh = shutterSummary(s); const me = meterSummary(s);
  const base = `#/s/${s.sessionId}`;
  const verdict = (kind, sum) => {
    const v = verdictOf(s, kind);
    if (v === 'pass') return '<span class="vd ok">Pass</span>';
    if (v === 'na') return '<span class="vd">N/A</span>';
    if (v === 'fail') return `<span class="vd bad">Fail${kind === 'meter' && sum ? ` ${sum.ev}` : ''}</span>`;
    return sum ? `<span class="vd ${sum.cls}">${kind === 'meter' ? sum.ev : 'Check'}</span>` : '<span class="vd">Not run</span>';
  };
  const draw = () => {
    const owned = s.outcome === 'purchased';
    const finishes = p.availableFinishes || [];
    view.innerHTML = `
    <div class="ov">
      <div class="hero-row">
        <div class="hero-icon-sm">${iconFor(p, s.finish)}</div>
        <div class="grow">
          <div class="muted small">${fmtDate(s.createdAt)}${s.location ? ` · ${esc(s.location)}` : ''}</div>
          ${owned && s.pricePaid != null ? `<div class="num small">Paid ${money(s.pricePaid)}${s.askingPrice != null && s.askingPrice !== s.pricePaid ? ` <span class="muted">· asked ${money(s.askingPrice)}</span>` : ''}</div>` : s.askingPrice != null ? `<div class="num small">Asking ${money(s.askingPrice)}</div>` : ''}
          ${filmOf(s) ? `<div class="small film-now">${icon('roll')}${esc(filmOf(s))}</div>` : ''}
        </div>
      </div>

      ${owned ? `<section class="ov-sec"><h2 class="ov-h">Film</h2>${rollsHTML(s)}</section>` : ''}
      <section class="ov-sec">
        <label class="ov-field"><span class="ov-lab">Notes</span>
          <textarea class="input grow-ta" data-f="notes" placeholder="Condition, what the seller said, why you bought or skipped it…">${esc(s.generalNotes || '')}</textarea></label>
      </section>

      <section class="ov-sec">
        <h2 class="ov-h">Tests</h2>
        <div class="ov-list">
          ${applies(p, TEST_IDS.shutter) ? `<a class="test-row" href="${base}/test/shutter?back=overview">
            ${icon('shutter')}<div class="grow"><b>Shutter test</b><div class="muted small">${sh ? esc(sh.text) : 'Time 1s to 1/30s by sound'}</div></div>${verdict('shutter', sh)}<span class="go">›</span></a>` : ''}
          ${applies(p, TEST_IDS.meter) ? `<a class="test-row" href="${base}/test/meter?back=overview">
            ${icon('meter')}<div class="grow"><b>Light meter test</b><div class="muted small">${me ? esc(me.text) : 'Compare the camera with a photo reading'}</div></div>${verdict('meter', me)}<span class="go">›</span></a>` : ''}
          <a class="test-row" href="${base}/checklist">
            ${icon('list')}<div class="grow"><b>Checklist</b><div class="muted small">${prog.done} of ${prog.total} checked${prog.fail ? ` · ${prog.fail} failed` : ''}</div></div><span class="go">›</span></a>
        </div>
      </section>

      <section class="ov-sec">
        <h2 class="ov-h">Details</h2>
        <div class="ov-grid">
          ${owned ? `
          <label class="ov-field"><span class="ov-lab">Paid</span>
            <span class="money-in"><input class="input num" data-f="pricePaid" inputmode="decimal" value="${esc(s.pricePaid ?? '')}" placeholder="${esc(s.askingPrice ?? '')}"></span></label>` : ''}
          <label class="ov-field"><span class="ov-lab">Asking</span>
            <span class="money-in"><input class="input num" data-d="askingPrice" inputmode="decimal" value="${esc(s.askingPrice ?? '')}" placeholder="450"></span></label>
          <label class="ov-field"><span class="ov-lab">Serial no.</span>
            <input class="input num" data-d="serialNumber" autocapitalize="characters" value="${esc(s.serialNumber || '')}" placeholder="Optional"></label>
          <label class="ov-field"><span class="ov-lab">Where</span>
            <input class="input" data-d="location" value="${esc(s.location || '')}" placeholder="Shop, market…"></label>
        </div>
        ${p.variants && p.variants.length ? `
        <label class="ov-field"><span class="ov-lab">Finder / variant</span>
          <select class="input" data-d="variantNote">
            <option value="">Not noted</option>
            ${p.variants.map((v) => `<option ${s.variantNote === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}
          </select></label>` : `
        <label class="ov-field"><span class="ov-lab">Variant note</span>
          <input class="input" data-d="variantNote" value="${esc(s.variantNote || '')}" placeholder="Optional"></label>`}
        ${finishes.length > 1 ? `
        <div class="ov-field"><span class="ov-lab">Finish</span>
          <div class="seg sm" role="group" aria-label="Finish">${finishes.map((f) => `<button data-finish="${f}" aria-pressed="${s.finish === f}">${f === 'black' ? 'Black' : 'Silver & black'}</button>`).join('')}</div></div>` : ''}
      </section>

      <section class="ov-sec">
        <h2 class="ov-h">Collection</h2>
        <div class="ov-field"><span class="ov-lab">Shelf</span>
          <div class="seg sm" role="group" aria-label="Shelf">${SHELVES.map(([k, l]) => `<button data-shelf="${k}" aria-pressed="${s.shelf === k}">${l.replace(' shelf', '')}</button>`).join('')}</div></div>
        <div class="ov-field"><span class="ov-lab">Status</span>
          <div class="seg sm" role="group" aria-label="Status">${OUTCOMES.map(([k, l]) => `<button data-outcome="${k}" aria-pressed="${(s.outcome || 'in_progress') === k}">${l}</button>`).join('')}</div></div>
      </section>

      <section class="ov-sec">
        <h2 class="ov-h">Share</h2>
        <a class="test-row" href="${base}/report">${icon('copy')}<div class="grow"><b>Seller report</b><div class="muted small">The inspection as text you can edit and share</div></div><span class="go">›</span></a>
      </section>

      <button class="btn block danger-soft" data-act="delete">${icon('trash')} Delete this camera</button>
    </div>`;
    bindRolls(view, s, () => { const y = $('main', app).scrollTop; workspace(s, 'overview'); $('main', app).scrollTop = y; });

    $$('[data-shelf]', view).forEach((b) => b.addEventListener('click', async () => {
      s.shelf = s.shelf === b.dataset.shelf ? null : b.dataset.shelf;
      await store.saveSession(s);
      $$('[data-shelf]', view).forEach((x) => x.setAttribute('aria-pressed', x.dataset.shelf === s.shelf));
    }));
    $$('[data-outcome]', view).forEach((b) => b.addEventListener('click', async () => {
      s.outcome = b.dataset.outcome;
      if (s.outcome === 'purchased' && s.pricePaid == null) s.pricePaid = s.askingPrice ?? null;
      await store.saveSession(s);
      toast(`Marked ${STATUS[s.outcome][0].toLowerCase()}`);
      draw();
    }));
    let t;
    $$('[data-f]', view).forEach((el) => el.addEventListener('input', () => {
      if (el.dataset.f === 'notes') s.generalNotes = el.value;
      else { const v = parseFloat(String(el.value).replace(/[^\d.]/g, '')); s.pricePaid = isFinite(v) ? v : null; }
      clearTimeout(t); t = setTimeout(() => store.saveSession(s), 400);
    }));
    // Setup details: saved on change, then the header and icon are redrawn.
    $$('[data-d]', view).forEach((el) => el.addEventListener('change', async () => {
      const k = el.dataset.d;
      if (k === 'askingPrice') { const v = parseFloat(String(el.value).replace(/[^\d.]/g, '')); s.askingPrice = isFinite(v) ? v : null; }
      else if (k === 'loadedFilm') s.loadedFilm = rememberFilm(el.value.trim());
      else s[k] = el.value.trim();
      await store.saveSession(s);
      toast('Saved');
      const y = $('main', app).scrollTop; workspace(s, 'overview'); $('main', app).scrollTop = y;
    }));
    $$('[data-finish]', view).forEach((b) => b.addEventListener('click', async () => {
      s.finish = b.dataset.finish;
      await store.saveSession(s);
      const y = $('main', app).scrollTop; workspace(s, 'overview'); $('main', app).scrollTop = y;
    }));
    $('[data-act="delete"]', view).addEventListener('click', async () => {
      if (!confirm('Delete this camera and its inspection? This cannot be undone.')) return;
      await store.deleteSession(s.sessionId);
      go('/');
    });
  };
  draw();
}

// ---------- Test screens: shutter and light meter, opened from the checklist or overview ----------
function testScreen(s, kind, query) {
  const p = store.profileFor(s) || { name: s.cameraModelId, quirks: [], availableFinishes: ['black'], svg: {} };
  const back = query.get('back') === 'checklist' ? 'checklist' : query.get('back') === 'tools' ? 'tools' : 'overview';
  const id = TEST_IDS[kind];
  app.innerHTML = `
  ${header(s, p, { back: `/s/${s.sessionId}/${back}`, kicker: kind === 'shutter' ? 'Shutter test' : 'Light meter test', right: '' })}
  <main class="view">
    <div class="verdict-bar" id="verdict"></div>
    <div id="test-host" style="margin-top:12px"></div>
    <div id="meter-results" class="section"></div>
  </main>`;
  const drawVerdict = () => {
    const cur = s.checklist?.[id] || {};
    $('#verdict', app).innerHTML = `
      <span class="label grow">Verdict${cur.auto ? ' · from results' : ''}</span>
      <button data-v="pass" aria-pressed="${cur.status === 'pass'}" ${cur.status === 'pass' ? 'data-on="pass"' : ''}>${icon('check')} Pass</button>
      <button data-v="fail" aria-pressed="${cur.status === 'fail'}" ${cur.status === 'fail' ? 'data-on="fail"' : ''}>${icon('x')} Fail</button>
      <button data-v="na" aria-pressed="${cur.status === 'na'}" ${cur.status === 'na' ? 'data-on="na"' : ''} aria-label="Not applicable">N/A</button>`;
    $$('[data-v]', app).forEach((b) => b.addEventListener('click', async () => {
      s.checklist = s.checklist || {};
      const c = s.checklist[id] || {};
      c.status = c.status === b.dataset.v && !c.auto ? undefined : b.dataset.v;
      delete c.auto;
      if (!c.status && !c.note) delete s.checklist[id]; else s.checklist[id] = c;
      await store.saveSession(s);
      drawVerdict();
    }));
  };
  const drawMeterResults = () => {
    const el = $('#meter-results', app);
    const list = s.meterTests || [];
    if (kind !== 'meter' || !list.length) { el.innerHTML = ''; return; }
    el.innerHTML = `
      <span class="label">Saved readings</span>
      <table class="tests">
        <tr><th>Settings</th><th>Phone</th><th>Camera</th><th>Diff</th><th></th></tr>
        ${list.map((t, i) => `<tr>
          <td class="small">ISO ${t.iso}<br>f/${t.ap < 10 ? Math.round(t.ap * 10) / 10 : Math.round(t.ap)}</td>
          <td>${formatSpeed(t.phoneT)}</td><td>${formatSpeed(t.cameraT)}</td>
          <td class="${Math.abs(t.diff) <= 0.4 ? 'ok' : Math.abs(t.diff) <= 1 ? 'warn' : 'bad'}">${t.diff >= 0 ? '+' : '−'}${Math.abs(t.diff).toFixed(1)}</td>
          <td style="text-align:right"><button class="iconbtn" data-del="${i}" aria-label="Delete reading" style="width:44px;height:44px">${icon('trash')}</button></td></tr>`).join('')}
      </table>`;
    $$('[data-del]', el).forEach((b) => b.addEventListener('click', async () => {
      s.meterTests.splice(Number(b.dataset.del), 1);
      autoVerdict(s, 'meter');
      await store.saveSession(s);
      drawMeterResults(); drawVerdict();
    }));
  };
  const ctx = {
    session: s, profile: p, save: () => store.saveSession(s), testMode: true,
    open: kind === 'meter' ? 'meter' : null, mode: query.get('mode'),
    onTestSaved: async (k) => { autoVerdict(s, k); await store.saveSession(s); drawVerdict(); drawMeterResults(); },
  };
  const host = $('#test-host', app);
  cleanup = kind === 'shutter' ? renderShutter(host, ctx) : renderTools(host, ctx);
  drawVerdict(); drawMeterResults();
}

// ---------- Boot ----------
async function boot() {
  try { await store.load(); }
  catch (e) {
    app.innerHTML = `<main class="view"><div class="notice red">Storage is unavailable (${esc(e.message)}). Private browsing can block it.</div></main>`;
    return;
  }
  window.addEventListener('hashchange', route);
  route();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}
boot();
