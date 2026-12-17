import { sortQuirks } from '../cameras.js';
import { universalFor, applies, skipSet } from '../checklist.js';
import { esc, $, $$, icon } from '../ui.js';
import { shutterSummary, meterSummary, TEST_IDS } from '../tests.js';
import { lightTable, loupe } from './tools.js';

// Counts only the items this camera's checklist shows now, so old answers for quirks that
// were since edited away don't inflate the numbers.
export function checklistProgress(s, p) {
  const ids = [...[TEST_IDS.shutter, TEST_IDS.meter].filter((id) => applies(p, id)), ...(p.quirks || []).map((q) => q.id), ...universalFor(p).flatMap((g) => g.items.map((i) => i[0]))];
  const st = (id) => s.checklist?.[id]?.status;
  const done = ids.filter((id) => ['pass', 'fail', 'na'].includes(st(id))).length;
  return { done, total: ids.length, pass: ids.filter((id) => st(id) === 'pass').length, fail: ids.filter((id) => st(id) === 'fail').length };
}

const FREQ_LABEL = { common: 'Common', moderate: 'Moderate', rare: 'Rare' };

export function renderChecklist(root, ctx, onChange) {
  const { session: s, profile: p } = ctx;
  s.checklist = s.checklist || {};
  const quirks = sortQuirks(p.quirks);
  const main = quirks.filter((q) => q.frequency !== 'rare');
  const rare = quirks.filter((q) => q.frequency === 'rare');
  let showRare = false;
  const expanded = new Set(); // passed items the user reopened
  const base = `#/s/${s.sessionId}`;

  // Turn tool references in the test text into one-tap shortcuts.
  const chipsFor = (text) => {
    const t = text || '';
    const out = [];
    if (/shutter lab|sensor fusion/i.test(t)) out.push(['Shutter test', `${base}/test/shutter?back=checklist`]);
    if (/slow-?mo|240 ?fps/i.test(t)) out.push(['Slow-mo', `${base}/test/shutter?back=checklist&mode=slowmo`]);
    if (/light table|white screen|bright plain wall|bright surface/i.test(t)) out.push(['Light table', 'overlay:light']);
    if (/loupe/i.test(t)) out.push(['Loupe', 'overlay:loupe']);
    if (/\bEV\b|meter vs|compare the camera's meter/i.test(t)) out.push(['Light meter test', `${base}/test/meter?back=checklist`]);
    return out.length ? `<div class="chips">${out.map(([l, h]) => (h.startsWith('overlay:') ? `<button class="chip" data-overlay="${h.slice(8)}">${esc(l)} →</button>` : `<a class="chip" href="${h}">${esc(l)} →</a>`)).join('')}</div>` : '';
  };

  const item = ({ id, title, how, detail, freq, sev, warn, test, sum, run }) => {
    const st = s.checklist[id] || {};
    const collapsed = (st.status === 'pass' || st.status === 'na') && !expanded.has(id);
    return `
    <div class="check ${warn ? 'warn-item' : ''} ${st.status ? `st-${st.status}` : ''} ${collapsed ? 'collapsed' : ''}" data-id="${esc(id)}">
      <button class="mini" data-act="expand"><span class="ok">${st.status === 'na' ? 'N/A' : '✓'}</span><span class="ttl">${esc(title)}</span>${st.note ? icon('note') : ''}</button>
      <div class="head">
        <h3>${esc(title)}</h3>
        ${st.status === 'fail' ? '<span class="tag fail">Failed</span>' : warn ? '<span class="tag caution">Caution</span>' : test ? '<span class="tag">Test</span>' : freq ? `<span class="tag">${FREQ_LABEL[freq] || ''}${sev === 'high' ? ' · High risk' : ''}</span>` : ''}
      </div>
      ${detail ? `<div class="detail">${esc(detail)}</div>` : ''}
      ${how ? `<div class="how">${freq ? '<b>Test:</b> ' : ''}${esc(how)}</div>` : ''}
      ${test ? `${sum ? `<div class="test-sum">${esc(sum)}</div>` : ''}<div class="chips"><a class="chip" href="${run}">${sum ? 'Open test' : 'Run test'} →</a></div>` : chipsFor(how)}
      <div class="acts">
        <button data-set="pass" ${st.status === 'pass' ? 'data-on="pass"' : ''} aria-pressed="${st.status === 'pass'}">${icon('check')} Pass</button>
        <button data-set="fail" ${st.status === 'fail' ? 'data-on="fail"' : ''} aria-pressed="${st.status === 'fail'}">${icon('x')} Fail</button>
        <button data-set="na" ${st.status === 'na' ? 'data-on="na"' : ''} aria-pressed="${st.status === 'na'}" aria-label="Not applicable">N/A</button>
        <button data-set="note" ${st.note ? 'data-on="note"' : ''} aria-label="Add note">${icon('note')}</button>
      </div>
      <textarea class="input ${st.note ? '' : 'hidden'}" placeholder="Note">${esc(st.note || '')}</textarea>
    </div>`;
  };

  const qItem = (q) => item({ id: q.id, title: q.title, how: q.howToTest, detail: q.detail, freq: q.frequency, sev: q.severity });

  const render = () => {
    const tested = (s.shutterTests || []).length;
    const tests = [
      applies(p, TEST_IDS.shutter) && { id: TEST_IDS.shutter, title: 'Shutter test', how: 'Time 1s to 1/30s by sound in a quiet room, or film it in slow-mo.', test: true, sum: shutterSummary(s)?.text, run: `${base}/test/shutter?back=checklist` },
      applies(p, TEST_IDS.meter) && { id: TEST_IDS.meter, title: 'Light meter test', how: "Upload a photo of the scene and compare the shutter speed the camera's meter asks for.", test: true, sum: meterSummary(s)?.text, run: `${base}/test/meter?back=checklist` },
    ].filter(Boolean);
    const skipped = skipSet(p).size;
    root.innerHTML = `
    ${tests.length ? `<span class="label ink">Tests</span>
    <div style="margin-top:10px">
      ${tests.map((t, i) => item({ ...t, title: tests.length > 1 ? `${i + 1} · ${t.title}` : t.title })).join('')}
    </div>
    <div class="section"></div>` : ''}
    ${quirks.length ? `
    <div class="row" style="justify-content:space-between;align-items:baseline">
      <span class="label ink">Known issues · ${esc(p.name)}</span>
      <span class="label">${quirks.length}</span>
    </div>
    <div style="margin-top:10px">${main.map(qItem).join('')}</div>
    ${rare.length ? `
      <button class="toggle-rare" data-act="rare" aria-expanded="${showRare}">${showRare ? 'Hide' : 'Show'} rare / edge-case quirks (${rare.length})</button>
      <div class="${showRare ? '' : 'hidden'}" style="margin-top:8px">${rare.map(qItem).join('')}</div>` : ''}
    ` : ''}
    ${universalFor(p).map((g) => `
      <div class="section">
        <span class="label ink">${esc(g.group)}</span>
        ${g.items.map(([id, title, how, kind]) => item({ id, title, how, warn: kind === 'warn' })).join('')}
      </div>`).join('')}
    ${skipped ? `<p class="muted small" style="margin:18px 0 0">${skipped} standard check${skipped === 1 ? " doesn't" : "s don't"} apply to the ${esc(p.name)} and ${skipped === 1 ? 'is' : 'are'} hidden. Change this under Edit camera.</p>` : ''}`;

    $('[data-act="rare"]', root)?.addEventListener('click', () => { showRare = !showRare; render(); });
    $$('.check', root).forEach(bind);
  };

  const bind = (el) => {
    const id = el.dataset.id;
    const ta = $('textarea', el);
    $('[data-act="expand"]', el).addEventListener('click', () => { expanded.add(id); el.classList.remove('collapsed'); });
    $$('[data-set]', el).forEach((b) => b.addEventListener('click', () => {
      const cur = s.checklist[id] || {};
      const kind = b.dataset.set;
      if (kind === 'note') {
        ta.classList.toggle('hidden');
        if (!ta.classList.contains('hidden')) ta.focus();
        return;
      }
      cur.status = cur.status === kind ? undefined : kind;
      delete cur.auto;
      if (!cur.status && !cur.note) delete s.checklist[id]; else s.checklist[id] = cur;
      el.classList.remove('st-pass', 'st-fail', 'st-na');
      if (cur.status) el.classList.add(`st-${cur.status}`);
      const tag = $('.head .tag', el);
      if (tag && cur.status === 'fail') { tag.className = 'tag fail'; tag.textContent = 'Failed'; }
      $$('[data-set="pass"],[data-set="fail"],[data-set="na"]', el).forEach((x) => {
        const on = cur.status === x.dataset.set;
        x.setAttribute('aria-pressed', on);
        if (on) x.dataset.on = x.dataset.set; else delete x.dataset.on;
      });
      if (cur.status === 'fail' && navigator.vibrate) navigator.vibrate(20);
      if (cur.status === 'pass' || cur.status === 'na') {
        expanded.delete(id);
        const mini = $('.mini', el);
        mini.innerHTML = `<span class="ok">${cur.status === 'na' ? 'N/A' : '✓'}</span><span class="ttl">${esc($('h3', el).textContent)}</span>${cur.note ? icon('note') : ''}`;
        setTimeout(() => { if (['pass', 'na'].includes(s.checklist[id]?.status)) el.classList.add('collapsed'); }, 220);
      }
      ctx.save();
      onChange && onChange();
    }));
    let t;
    ta.addEventListener('input', () => {
      const cur = s.checklist[id] || {};
      cur.note = ta.value.trim() ? ta.value : undefined;
      if (!cur.status && !cur.note) delete s.checklist[id]; else s.checklist[id] = cur;
      const nb = $('[data-set="note"]', el);
      if (cur.note) nb.dataset.on = 'note'; else delete nb.dataset.on;
      clearTimeout(t);
      t = setTimeout(() => ctx.save(), 400);
    });
  };

  render();
  // Light table and loupe open over the checklist and close back to the same spot.
  let closeOverlay = null;
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-overlay]');
    if (!b) return;
    closeOverlay = b.dataset.overlay === 'light' ? lightTable() : loupe();
  });
  return () => { if (closeOverlay) closeOverlay(); };
}
