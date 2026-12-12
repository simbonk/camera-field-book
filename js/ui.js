// Small DOM helpers and line icons.
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const P = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  battery: '<rect x="3" y="7" width="16" height="10" rx="1.5"/><path d="M21 10.5v3M6 10v4M9 10v4"/>',
  shutter: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5l3 7.5M20.5 12l-7.5 3M12 20.5l-3-7.5M3.5 12l7.5-3"/>',
  roll: '<rect x="5" y="5" width="10" height="14" rx="1.5"/><path d="M7 3h6M7 21h6M15 8h5v6h-2.5L15 16"/>',
  sort: '<path d="M7 4v16M3 16l4 4 4-4"/><path d="M14 6h7M14 11h5M14 16h3"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
  rows: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>',
  tools: '<circle cx="11" cy="11" r="6"/><path d="M15.5 15.5L21 21"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  ev: '<circle cx="12" cy="12" r="9"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/><path d="M12 12l4-4"/>',
  meter: '<path d="M4 17a8 8 0 0116 0"/><path d="M12 17l4-6"/><path d="M4 20h16"/>',
  loupe: '<circle cx="10" cy="10" r="6.5"/><path d="M15 15l6 6"/><path d="M7.5 10h5M10 7.5v5"/>',
  note: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>',
  film: '<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M8 3v18M16 3v18M4 7h4M4 11h4M4 15h4M16 7h4M16 11h4M16 15h4"/>',
  flag: '<path d="M5 21V4h12l-2 4 2 4H5"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="1"/><path d="M16 8V4H4v12h4"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
};
export const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round">${P[name] || ''}</svg>`;

let toastTimer;
export function toast(msg) {
  let el = $('.toast');
  if (!el) { el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); document.body.append(el); }
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
}

export function fmtDate(iso) {
  try {
    return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  } catch { return ''; }
}

export function money(v) {
  if (v == null || v === '' || isNaN(v)) return '';
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: currencyGuess(), maximumFractionDigits: 0 }).format(v); }
  catch { return String(v); }
}
function currencyGuess() {
  const loc = (navigator.language || 'en-US').toUpperCase();
  if (loc.endsWith('-GB')) return 'GBP';
  if (loc.endsWith('-JP')) return 'JPY';
  if (loc.endsWith('-CA')) return 'CAD';
  if (loc.endsWith('-AU')) return 'AUD';
  if (/-(DE|FR|IT|ES|NL|BE|AT|IE|FI|PT)$/.test(loc)) return 'EUR';
  return 'USD';
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.append(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch {}
    ta.remove();
    return ok;
  }
}

// The camera's battery, shown wherever the camera is.
export const battLine = (p) => (p && p.batterySpec
  ? `<div class="batt" title="Battery">${icon('battery')}<span>${esc(p.batterySpec)}</span></div>` : '');

// Collapsible instructions. Open until the user closes them; the choice is remembered per panel.
export function howto(key, title, peek, body) {
  let open = true;
  try { open = localStorage.getItem(`fb.howto.${key}`) !== 'closed'; } catch {}
  return `<details class="panel howto" data-howto="${key}" ${open ? 'open' : ''}>
    <summary><span class="label">${title}</span><span class="peek muted small">${peek}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary>
    ${body}
  </details>`;
}
document.addEventListener('toggle', (e) => {
  const d = e.target;
  if (!(d instanceof HTMLDetailsElement) || !d.dataset.howto) return;
  try { localStorage.setItem(`fb.howto.${d.dataset.howto}`, d.open ? 'open' : 'closed'); } catch {}
}, true);
