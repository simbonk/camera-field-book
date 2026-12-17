// Form editor for a camera profile: basics, quirks (add / edit / reorder / delete) and icons.
// Saving a built-in creates a non-destructive override that "Reset to default" removes.
import * as store from '../store.js';
import { sanitizeSVG } from '../icons.js';
import { UNIVERSAL, TEST_CHECKS, STANDARD_IDS } from '../checklist.js';
import { esc, $, $$, icon, toast } from '../ui.js';

const FREQS = ['common', 'moderate', 'rare'];
const SEVS = ['high', 'medium', 'low'];
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);

export function renderEditor(app, { id, back }) {
  const base = store.getProfile(id);
  if (!base) { location.hash = '/new'; return; }
  const backHref = back === 'setup' ? `#/new/${encodeURIComponent(id)}` : '#/new';
  // Working copy
  const p = JSON.parse(JSON.stringify({
    id: base.id, name: base.name, brand: base.brand || '',
    shutterOrientation: base.shutterOrientation, shutterType: base.shutterType,
    maxShutterSpeed: base.maxShutterSpeed || '', batterySpec: base.batterySpec || '',
    shutterNote: base.shutterNote || '', variants: base.variants || [],
    availableFinishes: base.availableFinishes, svg: base.svg || {}, quirks: base.quirks || [],
    skipChecks: base.skipChecks || [],
  }));
  const iconDraft = {};
  let dirty = false;

  const finishKey = (f) => (f === 'black' ? 'black' : 'silverBlack');

  const quirkHTML = (q, i) => `
    <div class="panel stack quirk" data-i="${i}" style="border-left:2px solid ${q.frequency === 'common' ? 'var(--red)' : q.frequency === 'moderate' ? 'var(--amber)' : 'var(--line-2)'}">
      <div class="row">
        <span class="label grow">Quirk ${i + 1}</span>
        <button class="iconbtn" style="width:44px;height:44px" data-q="up" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button class="iconbtn" style="width:44px;height:44px" data-q="down" aria-label="Move down" ${i === p.quirks.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="iconbtn" style="width:44px;height:44px" data-q="del" aria-label="Delete quirk">${icon('trash')}</button>
      </div>
      <input class="input" data-k="title" value="${esc(q.title)}" placeholder="Short name">
      <div class="seg">${FREQS.map((f) => `<button data-k="frequency" data-v="${f}" aria-pressed="${q.frequency === f}">${f}</button>`).join('')}</div>
      <div class="seg">${SEVS.map((v) => `<button data-k="severity" data-v="${v}" aria-pressed="${q.severity === v}">${v}</button>`).join('')}</div>
      <span class="label">What goes wrong</span>
      <textarea class="input grow-ta" data-k="detail" placeholder="What fails and why (optional)">${esc(q.detail || '')}</textarea>
      <span class="label">How to test</span>
      <textarea class="input grow-ta" data-k="howToTest" placeholder="30-second physical test">${esc(q.howToTest)}</textarea>
    </div>`;

  const iconHTML = (f) => {
    const key = finishKey(f);
    const draft = iconDraft[key];
    const res = draft != null ? sanitizeSVG(draft) : null;
    const shown = res ? (res.svg && !res.issues.length ? res.svg : '') : p.svg[key];
    return `
      <figure style="margin:0" data-finish="${f}">
        <div style="background:#050505;border:1px solid var(--line);border-radius:var(--radius);padding:8px">${shown || '<div class="muted small" style="padding:30px 0;text-align:center">No valid icon</div>'}</div>
        <figcaption class="label" style="margin-top:6px">${f === 'black' ? 'Black' : 'Silver & black'}</figcaption>
        <details class="specs"><summary class="linkbtn">Replace icon</summary>
          <textarea class="input code" data-icon="${key}" spellcheck="false" placeholder="Paste an <svg viewBox='0 0 120 80'>…</svg>" style="min-height:120px;margin-top:6px">${esc(draft ?? '')}</textarea>
          ${res && res.issues.length ? `<ul class="errors">${res.issues.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
          ${res && res.stripped ? `<p class="small" style="color:#ffd07a">Removed ${res.stripped} unsafe element(s) or attribute(s).</p>` : ''}
        </details>
      </figure>`;
  };

  const render = () => {
    const y = app.querySelector('main')?.scrollTop || 0;
    app.innerHTML = `
    <header class="topbar">
      <div class="topbar-row">
        <a class="iconbtn" href="${backHref}" aria-label="Back">${icon('back')}</a>
        <div class="title"><div class="label">Edit camera</div><h1>${esc(p.name || 'Untitled')}</h1></div>
      </div>
      <div class="scale"></div>
    </header>
    <main class="view stack">
      ${base.overridden ? `
      <div class="panel redline row">
        <div class="grow small">This built-in profile has your edits.</div>
        <button class="btn small danger" data-act="reset">Reset to default</button>
      </div>` : ''}
      <div class="section"><span class="label">Icons</span></div>
      <div class="preview-icons">${p.availableFinishes.map(iconHTML).join('')}</div>

      <div class="section"><span class="label">Basics</span></div>
      <label class="field"><span class="label">Name</span><input class="input" data-b="name" value="${esc(p.name)}"></label>
      <div class="grid2">
        <label class="field"><span class="label">Brand</span><input class="input" data-b="brand" value="${esc(p.brand)}"></label>
        <label class="field"><span class="label">Top speed</span><input class="input" data-b="maxShutterSpeed" value="${esc(p.maxShutterSpeed)}" placeholder="1/1000"></label>
      </div>
      <div class="grid2">
        <label class="field"><span class="label">Shutter type</span>
          <select class="input" data-b="shutterType">${['mechanical', 'electronic', 'hybrid'].map((v) => `<option ${p.shutterType === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label class="field"><span class="label">Travel</span>
          <select class="input" data-b="shutterOrientation">${['horizontal', 'vertical'].map((v) => `<option ${p.shutterOrientation === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      </div>
      <label class="field"><span class="label">Battery</span><input class="input" data-b="batterySpec" value="${esc(p.batterySpec)}"></label>
      <label class="field"><span class="label">Finder / variants (comma separated)</span><input class="input" data-b="variants" value="${esc(p.variants.join(', '))}"></label>

      <div class="section row"><span class="label grow">Quirks · ${p.quirks.length}</span></div>
      <p class="small muted" style="margin:-4px 0 0">The checklist puts common problems first; within each group it keeps your order.</p>
      <div class="stack" id="quirks">${p.quirks.map(quirkHTML).join('')}</div>
      <button class="btn block" data-act="add">${icon('plus')} Add quirk</button>
      <details class="section skip-checks">
        <summary class="label">Standard checks · ${STANDARD_IDS.length - p.skipChecks.length} of ${STANDARD_IDS.length} apply</summary>
        <p class="small muted" style="margin:8px 0 6px">Untick any check this camera can't have, like the lens mount on a fixed-lens camera. It's hidden from the checklist, the score and the seller report.</p>
        ${[{ group: 'Tests', items: TEST_CHECKS }, ...UNIVERSAL].map((g) => `
          <div class="label" style="margin-top:12px">${esc(g.group)}</div>
          ${g.items.map(([cid, title]) => `<label class="skip-row"><input type="checkbox" data-skip="${cid}" ${p.skipChecks.includes(cid) ? '' : 'checked'}><span>${esc(title)}</span></label>`).join('')}`).join('')}
      </details>

      ${base.custom ? `<div class="section"><span class="label">Remove</span></div>
      <p class="small muted" style="margin:-4px 0 0">Takes ${esc(base.name)} off the camera list. ${(() => { const n = store.sessionsUsing(base.id); return n ? `${n > 1 ? `Your ${n} inspections of it keep their` : 'Your inspection of it keeps its'} checklist, without the drawing.` : ''; })()}</p>
      <button class="btn block danger-soft" data-act="remove">${icon('trash')} Delete this camera type</button>` : ''}

      <div class="section" style="text-align:center">
        <a class="linkbtn" href="#/import?from=${encodeURIComponent(p.id)}&back=new">Advanced: edit as JSON or re-import from an AI</a>
      </div>
    </main>
    <div class="dock"><button class="btn primary block" data-act="save">Save changes</button></div>`;
    app.querySelector('main').scrollTop = y;
    bind();
  };

  const bind = () => {
    $$('[data-b]', app).forEach((el) => el.addEventListener('input', () => {
      const k = el.dataset.b;
      p[k] = k === 'variants' ? el.value.split(',').map((v) => v.trim()).filter(Boolean) : el.value;
      dirty = true;
    }));
    $$('[data-b="shutterType"],[data-b="shutterOrientation"]', app).forEach((el) => el.addEventListener('change', () => { p[el.dataset.b] = el.value; dirty = true; }));
    $$('.quirk', app).forEach((el) => {
      const i = Number(el.dataset.i);
      const q = p.quirks[i];
      $$('input[data-k],textarea[data-k]', el).forEach((f) => f.addEventListener('input', () => { q[f.dataset.k] = f.value; dirty = true; }));
      $$('button[data-k]', el).forEach((b) => b.addEventListener('click', () => { q[b.dataset.k] = b.dataset.v; dirty = true; render(); }));
      $('[data-q="up"]', el).addEventListener('click', () => { [p.quirks[i - 1], p.quirks[i]] = [p.quirks[i], p.quirks[i - 1]]; dirty = true; render(); });
      $('[data-q="down"]', el).addEventListener('click', () => { [p.quirks[i + 1], p.quirks[i]] = [p.quirks[i], p.quirks[i + 1]]; dirty = true; render(); });
      $('[data-q="del"]', el).addEventListener('click', () => {
        if (!confirm(`Delete "${q.title || 'this quirk'}"?`)) return;
        p.quirks.splice(i, 1); dirty = true; render();
      });
    });
    $$('[data-icon]', app).forEach((ta) => {
      let t;
      ta.addEventListener('input', () => {
        iconDraft[ta.dataset.icon] = ta.value; dirty = true;
        clearTimeout(t);
        t = setTimeout(() => {
          render();
          const again = $(`[data-icon="${ta.dataset.icon}"]`, app);
          again.closest('details').open = true;
          again.focus(); again.setSelectionRange(again.value.length, again.value.length);
        }, 500);
      });
    });
    $('[data-act="add"]', app).addEventListener('click', () => {
      p.quirks.push({ id: '', frequency: 'common', severity: 'medium', title: '', detail: '', howToTest: '' });
      dirty = true; render();
      const last = $$('.quirk', app).pop();
      last.scrollIntoView({ behavior: 'smooth', block: 'center' });
      $('[data-k="title"]', last).focus();
    });
    $('[data-act="reset"]', app)?.addEventListener('click', async () => {
      if (!confirm(`Reset ${base.name} to the built-in profile? Your edits will be removed.`)) return;
      await store.deleteProfile(base.id);
      toast('Reset to default');
      location.hash = backHref.slice(1);
    });
    $('[data-act="remove"]', app)?.addEventListener('click', async () => {
      if (!confirm(`Delete the ${base.name} camera type? It won't be selectable any more. This can't be undone, but you can import it again.`)) return;
      dirty = false;
      await store.deleteCustomProfile(base.id);
      toast('Camera type deleted');
      location.hash = '#/new';
    });
    $$('[data-skip]', app).forEach((el) => el.addEventListener('change', () => {
      const set = new Set(p.skipChecks);
      if (el.checked) set.delete(el.dataset.skip); else set.add(el.dataset.skip);
      p.skipChecks = STANDARD_IDS.filter((x) => set.has(x));
      const sum = $('.skip-checks summary', app);
      if (sum) sum.textContent = `Standard checks · ${STANDARD_IDS.length - p.skipChecks.length} of ${STANDARD_IDS.length} apply`;
      dirty = true;
    }));
    $('[data-act="save"]', app).addEventListener('click', save);
  };

  async function save() {
    const errors = [];
    if (!p.name.trim()) errors.push('Give the camera a name.');
    for (const [key, draft] of Object.entries(iconDraft)) {
      if (!draft.trim()) continue; // empty box: keep the current icon
      const r = sanitizeSVG(draft);
      if (!r.svg || r.issues.length) errors.push(`The ${key === 'black' ? 'black' : 'silver & black'} icon: ${r.issues.join('; ') || 'could not be read'}.`);
      else p.svg[key] = r.svg;
    }
    p.quirks = p.quirks.filter((q) => q.title.trim() || q.howToTest.trim());
    p.quirks.forEach((q, i) => {
      if (!q.title.trim()) errors.push(`Quirk ${i + 1} needs a name.`);
      if (!q.howToTest.trim()) errors.push(`Quirk ${i + 1} needs a test.`);
    });
    if (errors.length) { toast(errors[0]); return; }
    // Keep existing quirk ids (checklist results refer to them); mint ids for new ones.
    const seen = new Set();
    p.quirks.forEach((q) => {
      let qid = q.id || `${p.id}-${slug(q.title)}`;
      while (seen.has(qid)) qid += '-x';
      seen.add(qid); q.id = qid;
    });
    p.svg.viewBox = '0 0 120 80';
    await store.saveProfile(p);
    dirty = false;
    toast(`${p.name} saved`);
    location.hash = backHref.slice(1);
  }

  const onLeave = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', onLeave);
  render();
  return () => window.removeEventListener('beforeunload', onLeave);
}
