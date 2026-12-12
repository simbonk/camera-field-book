import * as store from './store.js';
import { iconFor, sortQuirks } from './cameras.js';
import { esc, $, $$, icon, toast, fmtDate, money, battLine } from './ui.js';
import { grade, formatSpeed, formatStops } from './analysis.js';
import { renderChecklist, checklistProgress } from './views/checklist.js';
import { renderShutter } from './views/shutter.js';
import { renderTools } from './views/tools.js';
import { renderImporter } from './views/importer.js';
import { renderEditor } from './views/editor.js';

const app = $('#app');
let cleanup = null;
const ui = { garageFilter: 'all', setup: null };
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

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
    if (c === 'wrap') return wrap(s);
    if (c === 'baseline') return workspace(s, 'shutter', { baseline: true });
    return workspace(s, c || 'checklist', { query });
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

export function shutterSummary(s) {
  const t = s.shutterTests || [];
  if (!t.length) return null;
  const grades = t.filter((x) => isFinite(x.stopError)).map((x) => grade(x.stopError));
  const ok = grades.filter((g) => g === 'ok').length;
  const worst = grades.includes('bad') ? 'bad' : grades.includes('warn') ? 'warn' : 'ok';
  const capping = t.some((x) => x.cappingDetected);
  return { text: `Shutter ${ok}/${grades.length}${capping ? ' · capping' : ''}`, cls: capping ? 'bad' : worst };
}

const STATUS = {
  purchased: ['Purchased', 'solid'],
  passed: ['Passed', ''],
  in_progress: ['In progress', 'warn'],
};

// ---------- Garage ----------
function garage() {
  const all = store.getSessions();
  const f = ui.garageFilter;
  const list = all.filter((s) => f === 'all' || (f === 'owned' ? s.outcome === 'purchased' : s.outcome === 'passed'));

  const card = (s) => {
    const p = store.getProfile(s.cameraModelId);
    const sum = shutterSummary(s);
    const [st, stc] = STATUS[s.outcome] || STATUS.in_progress;
    const sub = [s.serialNumber && `No. ${esc(s.serialNumber)}`, fmtDate(s.createdAt), s.location && esc(s.location)].filter(Boolean).join(' · ');
    const price = s.outcome === 'purchased' && s.pricePaid != null ? money(s.pricePaid) : money(s.askingPrice);
    return `
    <a class="card" href="#/s/${s.sessionId}/${s.outcome === 'in_progress' ? 'checklist' : 'wrap'}">
      <div class="icon">${iconFor(p, s.finish)}</div>
      <div class="meta">
        <h3>${esc(p ? p.name : s.cameraModelId)}</h3>
        <div class="sub">${sub}${price ? ` · <span class="num">${price}</span>` : ''}</div>
        ${battLine(p)}
        <div class="badges">
          <span class="badge ${stc}">${st}</span>
          ${sum ? `<span class="badge ${sum.cls}">${sum.text}</span>` : ''}
          ${s.isBaselineReference ? '<span class="badge ok">Baseline</span>' : ''}
        </div>
      </div>
    </a>`;
  };

  const fLabel = { owned: 'Owned', passed: 'Passed', all: 'All' }[f];
  app.innerHTML = `
  <header class="topbar">
    <div class="topbar-row">
      <div class="title wordmark"><h1>Field&nbsp;Book</h1><span class="rl"></span></div>
      <button class="iconbtn" data-act="menu" aria-label="Menu" aria-haspopup="dialog">${icon('more')}</button>
    </div>
    <div class="scale"></div>
  </header>
  <main class="view">
    <div class="row" style="margin-bottom:10px">
      <span class="label grow">${fLabel} · ${list.length}</span>
      ${f !== 'all' ? '<button class="linkbtn small" data-filter="all">Show all</button>' : ''}
    </div>
    <div class="cards">
      ${list.length ? list.map(card).join('') : `
        <div class="empty">
          ${iconFor(store.getProfile('nikon-f3'), 'black')}
          <p>${all.length ? 'Nothing in this view.' : 'No inspections yet. Start one when you are standing in front of a camera.'}</p>
        </div>`}
    </div>
  </main>
  <div class="dock"><a class="btn primary block" href="#/new">${icon('plus')} New inspection</a></div>`;

  $$('[data-filter]', app).forEach((b) => b.addEventListener('click', () => { ui.garageFilter = b.dataset.filter; garage(); }));
  $('[data-act="menu"]', app).addEventListener('click', () => openMenu(f));
}

// Bottom sheet with the filter, quick tools, help and data.
function openMenu(f) {
  const back = document.createElement('div');
  back.className = 'sheet-back';
  back.innerHTML = `
    <div class="sheet" role="dialog" aria-label="Menu">
      <div class="grab"></div>
      <span class="label">Show</span>
      <div class="seg" role="group" aria-label="Filter" style="margin-top:8px">
        ${[['owned', 'Owned'], ['passed', 'Passed'], ['all', 'All']].map(([k, l]) => `<button data-filter="${k}" aria-pressed="${f === k}">${l}</button>`).join('')}
      </div>
      <span class="label" style="margin-top:18px;display:block">Quick tools · any camera</span>
      <div class="menu-list">
        <a href="#/quick/shutter">${icon('shutter')}<span><b>Shutter checker</b><small>Time a shutter by sound</small></span></a>
        <a href="#/quick/tools?open=meter">${icon('meter')}<span><b>Light meter</b><small>Meter from a photo and compare</small></span></a>
        <a href="#/quick/tools">${icon('tools')}<span><b>All tools</b><small>Light table, EV reference, loupe</small></span></a>
      </div>
      <span class="label" style="margin-top:18px;display:block">Help</span>
      <div class="menu-list">
        <a href="#/help">${icon('note')}<span><b>How to use Field Book</b><small>Tests, the meter and tips</small></span></a>
        ${isStandalone() ? '' : `<a href="#/help?s=install">${icon('download')}<span><b>Add to Home Screen</b><small>Full screen and offline</small></span></a>`}
      </div>
      <span class="label" style="margin-top:18px;display:block">Data on this phone</span>
      <div class="grid2" style="margin-top:8px">
        <button class="btn small" data-act="export">${icon('download')} Back up</button>
        <label class="btn small">Restore<input type="file" accept="application/json" data-act="restore" hidden></label>
      </div>
      <p class="muted small" style="margin:8px 0 0">Everything stays on this device. Back up before deleting the app or clearing Safari data.</p>
      <button class="btn block" data-act="close" style="margin-top:14px">Close</button>
    </div>`;
  document.body.append(back);
  requestAnimationFrame(() => back.classList.add('open'));
  const close = () => { back.classList.remove('open'); setTimeout(() => back.parentNode && back.parentNode.removeChild(back), 200); };
  back.addEventListener('click', (e) => { if (e.target === back) close(); });
  $('[data-act="close"]', back).addEventListener('click', close);
  $$('a', back).forEach((x) => x.addEventListener('click', close));
  $$('[data-filter]', back).forEach((b) => b.addEventListener('click', () => { ui.garageFilter = b.dataset.filter; close(); garage(); }));
  $('[data-act="export"]', back).addEventListener('click', async () => {
    const data = await store.exportAll();
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `field-book-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a); a.click(); a.parentNode.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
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
  ${topbar({ back: '/', kicker: 'Quick tools', title: 'Any camera' })}
  <main class="view" id="tabview"></main>
  <nav class="tabbar two" aria-label="Quick tools">
    ${tabs.map(([k, l, ic]) => `<a href="#/quick/${k}" ${k === tab ? 'aria-current="page"' : ''}>${icon(ic)}<span>${l}</span></a>`).join('')}
  </nav>`;
  const view = $('#tabview', app);
  const ctx = {
    session: scratch, profile: p, save: async () => {}, baseline: false, quick: true,
    open: query.get('open'), mode: query.get('mode'),
  };
  if (tab === 'shutter') {
    view.insertAdjacentHTML('afterbegin', '<div class="notice" style="margin-bottom:12px">Quick test: results stay on screen until you leave Field Book and are not saved. Start an inspection to keep them.</div>');
    const host = document.createElement('div'); view.append(host);
    cleanup = renderShutter(host, ctx);
  } else cleanup = renderTools(view, ctx);
}

// ---------- Help ----------
function help(query) {
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const iosMajor = Number((navigator.userAgent.match(/OS (\d+)_/) || [])[1]) || 0;
  const iosSteps = iosMajor && iosMajor < 26 ? `
      <ol class="steps">
        <li>Open Field Book in <b>Safari</b>.</li>
        <li>Tap the <b>Share</b> button (the square with an arrow) in the toolbar.</li>
        <li>Scroll down the list and tap <b>Add to Home Screen</b>. If it isn't there, tap <b>Edit Actions</b> at the bottom and add it.</li>
        <li>Tap <b>Add</b>.</li>
      </ol>` : `
      <ol class="steps">
        <li>Open Field Book in <b>Safari</b>.</li>
        <li>Tap the <b>•••</b> button beside the address bar, then tap <b>Share</b>.</li>
        <li>Tap <b>View More</b> if you see it, then scroll down and tap <b>Add to Home Screen</b>.</li>
        <li>Make sure <b>Open as Web App</b> is on, then tap <b>Add</b>.</li>
      </ol>
      <p class="muted small">On iOS 18 and earlier the Share button sits in the toolbar instead of behind •••.</p>`;
  app.innerHTML = `
  ${topbar({ back: '/', kicker: 'Help', title: 'Using Field Book' })}
  <main class="view stack">
    <section class="panel stack" id="install">
      <span class="label">Add to Home Screen</span>
      ${isStandalone() ? '<p class="small" style="margin:0">You are already using the Home Screen app.</p>' : ''}
      <p class="muted small" style="margin:0">It opens full screen, works offline, and keeps your inspections in one place.</p>
      <div class="label ink">iPhone and iPad${ios ? ' · this device' : ''}</div>
      ${iosSteps}
      <div class="label ink">Android · Chrome${!ios ? ' · likely this device' : ''}</div>
      <ol class="steps">
        <li>Tap the <b>⋮</b> menu at the top right.</li>
        <li>Tap <b>Add to Home screen</b> or <b>Install app</b>, then <b>Install</b>.</li>
      </ol>
      <p class="muted small" style="margin:0">The Home Screen app keeps its own data, separate from Safari. Deleting the app deletes its inspections, so back up from the menu first.</p>
    </section>
    <section class="panel stack">
      <span class="label">Shutter test</span>
      <p class="small" style="margin:0">Microphone only. In a quiet spot, set the speed, wind on, tap Ready, wait for "Fire now", then fire once. It records that one firing and stops. Slow speeds (1s to 1/30) are the most reliable; 1/60 is a reference only.</p>
    </section>
    <section class="panel stack">
      <span class="label">Light meter</span>
      <p class="small" style="margin:0">Take a photo of the scene in the Camera app, then upload it. Set your film ISO and aperture on the sliders, set the camera the same, and compare the shutter speed its meter asks for. Within a stop is fine for an old meter.</p>
    </section>
    <section class="panel stack">
      <span class="label">Your data</span>
      <p class="small" style="margin:0">Everything stays on this phone. Use Back up in the menu to save a file, and Restore to load it on a new phone or after reinstalling.</p>
    </section>
  </main>`;
  if (query.get('s') === 'install') $('#install', app).scrollIntoView();
}

// ---------- New inspection, step 1: pick a camera ----------
function picker() {
  const profiles = store.getProfiles();
  const st = ui.setup;
  app.innerHTML = `
  ${topbar({ back: '/', kicker: 'New inspection · step 1 of 2', title: 'Choose a camera' })}
  <main class="view">
    <div class="picker">
      ${profiles.map((m) => `
        <a class="pick" href="#/new/${encodeURIComponent(m.id)}" aria-pressed="${st && st.modelId === m.id}">
          <div class="icon">${iconFor(m, m.availableFinishes.includes('silver-black') ? 'silver-black' : m.availableFinishes[0])}</div>
          <div class="name">${esc(m.name)}</div>
          <div class="tag">${m.custom ? 'Custom' : m.overridden ? 'Customized' : esc(m.maxShutterSpeed ? `${m.shutterType} · ${m.maxShutterSpeed}` : m.shutterType)}</div>
          ${battLine(m)}
        </a>`).join('')}
      <a class="pick add" href="#/import?back=new">${icon('plus')}<div class="name">Add / custom camera</div></a>
    </div>
  </main>`;
}

// ---------- New inspection, step 2: set up the chosen body ----------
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
        <input class="input num" data-f="asking" inputmode="decimal" value="${esc(st.asking)}" placeholder="${esc(money(450))}"></label>
      <label class="field"><span class="label">Serial no.</span>
        <input class="input num" data-f="serial" value="${esc(st.serial)}" autocapitalize="characters" placeholder="Optional"></label>
    </div>
    <label class="field"><span class="label">Where</span>
      <input class="input" data-f="location" value="${esc(st.location)}" placeholder="Estate sale, shop, market…"></label>
  </main>
  <div class="dock"><button class="btn primary block" data-act="start">Start inspection</button></div>`;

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
function tally(s) {
  const v = Object.values(s.checklist || {});
  const pass = v.filter((x) => x.status === 'pass').length;
  const fail = v.filter((x) => x.status === 'fail').length;
  return `<span class="t-pass">${pass}&nbsp;✓</span><span class="t-fail ${fail ? 'on' : ''}">${fail}&nbsp;✕</span>`;
}

function workspace(s, tab, opts = {}) {
  const p = store.getProfile(s.cameraModelId) || { name: s.cameraModelId, quirks: [], availableFinishes: ['black'], svg: {} };
  const tabs = [['shutter', 'Shutter', 'shutter'], ['checklist', 'Checklist', 'list'], ['tools', 'Tools', 'tools']];
  if (!tabs.some((t) => t[0] === tab)) tab = 'checklist';
  const prog = checklistProgress(s, p);

  app.innerHTML = `
  ${topbar({
    back: '/',
    kicker: opts.baseline ? 'Baseline calibration' : 'Inspection',
    title: esc(p.name),
    sub: [s.variantNote, s.serialNumber && `No. ${s.serialNumber}`].filter(Boolean).map((t) => `<span class="ident">${esc(t)}</span>`).join('') + battLine(p),
    right: opts.baseline ? '' : `<div class="tally num" id="tally" aria-label="Passed and failed checks">${tally(s)}</div><a class="btn small" href="#/s/${s.sessionId}/wrap">Finish</a>`,
  })}
  <main class="view" id="tabview"></main>
  ${opts.baseline ? '' : `
  <nav class="tabbar" aria-label="Inspection">
    ${tabs.map(([k, l, ic]) => `<a href="#/s/${s.sessionId}/${k}" ${k === tab ? 'aria-current="page"' : ''}>${icon(ic)}<span>${l}${k === 'checklist' ? ` <span class="num">${prog.done}/${prog.total}</span>` : ''}</span></a>`).join('')}
  </nav>`}`;

  const view = $('#tabview', app);
  const ctx = {
    session: s, profile: p, save: () => store.saveSession(s), baseline: !!opts.baseline,
    open: opts.query ? opts.query.get('open') : null,
    mode: opts.query ? opts.query.get('mode') : null,
  };
  if (tab === 'shutter') cleanup = renderShutter(view, ctx);
  else if (tab === 'tools') cleanup = renderTools(view, ctx);
  else cleanup = renderChecklist(view, ctx, () => {
    const pr = checklistProgress(s, p);
    const n = $('.tabbar a[aria-current] .num', app);
    if (n) n.textContent = `${pr.done}/${pr.total}`;
    const t = $('#tally', app);
    if (t) t.innerHTML = tally(s);
  });
}

// ---------- Wrap-up ----------
function wrap(s) {
  const p = store.getProfile(s.cameraModelId) || { name: s.cameraModelId, quirks: [], svg: {} };
  const prog = checklistProgress(s, p);
  const fails = Object.entries(s.checklist || {}).filter(([, v]) => v.status === 'fail').length;
  const sum = shutterSummary(s);
  const draft = { outcome: s.outcome, pricePaid: s.pricePaid ?? '', notes: s.generalNotes || '' };

  const render = () => {
    app.innerHTML = `
    ${topbar({ back: `/s/${s.sessionId}/checklist`, kicker: 'Wrap-up', title: esc(p.name), sub: battLine(p) })}
    <main class="view stack">
      <div class="panel redline row">
        <div style="width:110px">${iconFor(p, s.finish)}</div>
        <div class="grow">
          <div class="muted small">${fmtDate(s.createdAt)}${s.location ? ` · ${esc(s.location)}` : ''}</div>
          ${s.askingPrice != null ? `<div class="num">Asking ${money(s.askingPrice)}</div>` : ''}
          <div class="badges row wrap" style="margin-top:6px;gap:6px">
            <span class="badge">${prog.done}/${prog.total} checked</span>
            ${fails ? `<span class="badge bad">${fails} fail${fails > 1 ? 's' : ''}</span>` : ''}
            ${sum ? `<span class="badge ${sum.cls}">${sum.text}</span>` : '<span class="badge">No shutter tests</span>'}
          </div>
        </div>
      </div>

      ${(s.shutterTests || []).length ? `
      <div class="panel">
        <span class="label">Shutter results</span>
        <table class="tests" style="margin-top:6px">
          <tr><th>Dialed</th><th>Measured</th><th>Error</th><th>Method</th></tr>
          ${s.shutterTests.map((t) => `<tr><td>${esc(t.dialedSpeed)}</td><td>${esc(t.measuredSpeed || '—')}${t.measuredMs ? ` <span class="muted small">${t.measuredMs.toFixed(1)} ms</span>` : ''}</td>
            <td class="${isFinite(t.stopError) ? grade(t.stopError) : ''}">${isFinite(t.stopError) ? formatStops(t.stopError) : '—'}${t.cappingDetected ? ' <span class="badge bad">Cap</span>' : ''}</td>
            <td class="muted small">${t.method === 'slowmo_video' ? 'Slow-mo' : 'Live'} · ${esc(t.confidence)}</td></tr>`).join('')}
        </table>
      </div>` : ''}

      <div class="field"><span class="label">Outcome</span>
        <div class="seg">
          ${[['purchased', 'Purchased'], ['passed', 'Passed'], ['in_progress', 'Undecided']].map(([k, l]) => `<button data-outcome="${k}" aria-pressed="${draft.outcome === k}">${l}</button>`).join('')}
        </div>
      </div>
      ${draft.outcome === 'purchased' ? `
      <label class="field"><span class="label">Price paid</span>
        <input class="input num" data-f="pricePaid" inputmode="decimal" value="${esc(draft.pricePaid)}" placeholder="${s.askingPrice ?? ''}"></label>` : ''}
      <label class="field"><span class="label">Notes</span>
        <textarea class="input" data-f="notes" placeholder="Condition, what the seller said, why you passed…">${esc(draft.notes)}</textarea></label>

      ${s.outcome === 'purchased' ? `
      <div class="panel">
        <span class="label">Baseline calibration</span>
        <p class="muted small">Record this known-good body at 1s to 1/30s (plus 1/60s). The sound and vibration signature is shown as a ghost trace when you test the same model in the field.</p>
        <a class="btn block" href="#/s/${s.sessionId}/baseline">${icon('shutter')} Calibrate baseline</a>
      </div>` : ''}

      <div class="row" style="justify-content:space-between">
        <a class="linkbtn" href="#/s/${s.sessionId}/checklist">Back to inspection</a>
        <button class="linkbtn" data-act="delete" style="color:#ff8a95">Delete inspection</button>
      </div>
    </main>
    <div class="dock"><button class="btn primary block" data-act="save">Save</button></div>`;

    $$('[data-outcome]', app).forEach((b) => b.addEventListener('click', () => { draft.outcome = b.dataset.outcome; render(); }));
    $$('[data-f]', app).forEach((el) => el.addEventListener('input', () => { draft[el.dataset.f] = el.value; }));
    $('[data-act="save"]', app).addEventListener('click', async () => {
      s.outcome = draft.outcome;
      const pp = parseFloat(String(draft.pricePaid).replace(/[^\d.]/g, ''));
      s.pricePaid = s.outcome === 'purchased' ? (isFinite(pp) ? pp : s.askingPrice) : null;
      s.generalNotes = draft.notes;
      await store.saveSession(s);
      toast('Saved');
      go('/');
    });
    $('[data-act="delete"]', app).addEventListener('click', async () => {
      if (!confirm('Delete this inspection? This cannot be undone.')) return;
      await store.deleteSession(s.sessionId);
      go('/');
    });
  };
  render();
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
