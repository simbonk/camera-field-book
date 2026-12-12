import { sortQuirks } from '../cameras.js';
import { UNIVERSAL, UNIVERSAL_COUNT } from '../checklist.js';
import { esc, $, $$, icon } from '../ui.js';

export function checklistProgress(s, p) {
  const ids = [...(p.quirks || []).map((q) => q.id), ...UNIVERSAL.flatMap((g) => g.items.map((i) => i[0]))];
  const done = ids.filter((id) => s.checklist?.[id]?.status === 'pass' || s.checklist?.[id]?.status === 'fail').length;
  return { done, total: (p.quirks || []).length + UNIVERSAL_COUNT };
}

const FREQ_LABEL = { common: 'Common', moderate: 'Moderate', rare: 'Rare' };

export function renderChecklist(root, ctx, onChange) {
  const { session: s, profile: p } = ctx;
  s.checklist = s.checklist || {};
  const quirks = sortQuirks(p.quirks);
  const main = quirks.filter((q) => q.frequency !== 'rare');
  const rare = quirks.filter((q) => q.frequency === 'rare');
  let showRare = false;

  const item = ({ id, title, how, detail, freq, sev, warn }) => {
    const st = s.checklist[id] || {};
    return `
    <div class="check ${freq ? `freq-${freq}` : ''} ${warn ? 'warn-item' : ''}" data-id="${esc(id)}">
      <div class="head">
        <h3>${esc(title)}</h3>
        ${freq ? `<span class="freq ${freq}">${FREQ_LABEL[freq] || ''}${sev === 'high' ? ' · High' : ''}</span>` : ''}
      </div>
      ${detail ? `<div class="detail">${esc(detail)}</div>` : ''}
      ${how ? `<div class="how">${freq ? '<b>Test:</b> ' : ''}${esc(how)}</div>` : ''}
      <div class="acts">
        <button data-set="pass" ${st.status === 'pass' ? 'data-on="pass"' : ''} aria-pressed="${st.status === 'pass'}">${icon('check')} Pass</button>
        <button data-set="fail" ${st.status === 'fail' ? 'data-on="fail"' : ''} aria-pressed="${st.status === 'fail'}">${icon('x')} Fail</button>
        <button data-set="note" ${st.note ? 'data-on="note"' : ''} aria-label="Add note">${icon('note')}</button>
      </div>
      <textarea class="input ${st.note ? '' : 'hidden'}" placeholder="Note">${esc(st.note || '')}</textarea>
    </div>`;
  };

  const qItem = (q) => item({ id: q.id, title: q.title, how: q.howToTest, detail: q.detail, freq: q.frequency, sev: q.severity });

  const render = () => {
    root.innerHTML = `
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
    ${UNIVERSAL.map((g) => `
      <div class="section">
        <span class="label ink">${esc(g.group)}</span>
        ${g.items.map(([id, title, how, kind]) => item({ id, title, how, warn: kind === 'warn' })).join('')}
      </div>`).join('')}`;

    $('[data-act="rare"]', root)?.addEventListener('click', () => { showRare = !showRare; render(); });
    $$('.check', root).forEach(bind);
  };

  const bind = (el) => {
    const id = el.dataset.id;
    const ta = $('textarea', el);
    $$('[data-set]', el).forEach((b) => b.addEventListener('click', () => {
      const cur = s.checklist[id] || {};
      const kind = b.dataset.set;
      if (kind === 'note') {
        ta.classList.toggle('hidden');
        if (!ta.classList.contains('hidden')) ta.focus();
        return;
      }
      cur.status = cur.status === kind ? undefined : kind;
      if (!cur.status && !cur.note) delete s.checklist[id]; else s.checklist[id] = cur;
      $$('[data-set="pass"],[data-set="fail"]', el).forEach((x) => {
        const on = cur.status === x.dataset.set;
        x.setAttribute('aria-pressed', on);
        if (on) x.dataset.on = x.dataset.set; else delete x.dataset.on;
      });
      if (cur.status === 'fail' && navigator.vibrate) navigator.vibrate(20);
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
}
