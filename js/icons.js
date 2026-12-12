// Parametric front-view camera silhouettes, viewBox 0 0 120 80, 1.5px strokes.
// Each built-in profile describes its body with a small spec; this module turns
// the spec into an SVG string for either finish.

const PALETTE = {
  black: {
    plate: '#1a1a1a', plateStroke: '#a6a6a6',
    prism: '#1d1d1d', prismStroke: '#a6a6a6',
    body: '#121212', bodyStroke: '#8c8c8c',
    detail: '#c8c8c8', mount: '#262626', mountInner: '#050505',
  },
  'silver-black': {
    plate: '#d3d3cf', plateStroke: '#2b2b2b',
    prism: '#cbcbc7', prismStroke: '#2b2b2b',
    body: '#141414', bodyStroke: '#8c8c8c',
    detail: '#3a3a3a', mount: '#bdbdb9', mountInner: '#050505',
  },
};

const PRISMS = {
  // Classic pointed pentaprism (FM / FE family)
  pointed: 'M44 36 L50 22 L57 15 L63 15 L70 22 L76 36 Z',
  // Tall, sharp eye-level finder
  tall: 'M45 36 L51 21 L58 11 L62 11 L69 21 L75 36 Z',
  // Boxy metering finder
  box: 'M37 36 L39 21 L45 14 L75 14 L81 21 L83 36 Z',
  // Narrow tall finder with flat crown
  crown: 'M44 36 L46 19 L51 12 L69 12 L74 19 L76 36 Z',
  // Rounded large finder hump
  hump: 'M36 36 C36 24 40 13 52 12 L68 12 C80 13 84 24 84 36 Z',
  // Prism integrated into the body shoulders
  integrated: 'M14 36 L30 30 L42 15 L78 15 L90 30 L106 36 Z',
  // Soft-cornered compact finder
  soft: 'M43 36 L47 23 Q49 17 55 16 L65 16 Q71 17 73 23 L77 36 Z',
};

export function cameraSVG(spec, finish = 'black') {
  const c = PALETTE[finish] || PALETTE.black;
  const sw = 'stroke-width="1.5" stroke-linejoin="round"';
  const bodyBottom = spec.tallBody ? 72 : 64;
  const parts = [];

  // Body
  parts.push(`<rect x="12" y="36" width="96" height="${bodyBottom - 36}" rx="3" fill="${c.body}" stroke="${c.bodyStroke}" ${sw}/>`);
  // Top plate band
  parts.push(`<rect x="12" y="36" width="96" height="8" rx="2" fill="${c.plate}" stroke="${c.plateStroke}" ${sw}/>`);

  // Left (rewind) and right (shutter) dials
  if (spec.dials !== 'none') {
    parts.push(`<rect x="17" y="30" width="13" height="6" rx="1" fill="${c.plate}" stroke="${c.plateStroke}" ${sw}/>`);
    parts.push(`<rect x="86" y="30" width="14" height="6" rx="1" fill="${c.plate}" stroke="${c.plateStroke}" ${sw}/>`);
    parts.push(`<line x1="88" y1="28.5" x2="104" y2="28.5" stroke="${c.plateStroke}" stroke-width="1.5" stroke-linecap="round"/>`);
  } else {
    // Modern top LCD / mode buttons
    parts.push(`<rect x="88" y="32" width="12" height="4" rx="1" fill="${c.plate}" stroke="${c.plateStroke}" ${sw}/>`);
  }

  // Prism
  parts.push(`<path d="${PRISMS[spec.prism] || PRISMS.pointed}" fill="${c.prism}" stroke="${c.prismStroke}" ${sw}/>`);
  // Nameplate / prism detail line
  if (spec.prism !== 'integrated') {
    parts.push(`<line x1="52" y1="30" x2="68" y2="30" stroke="${c.detail}" stroke-width="1" stroke-linecap="round"/>`);
  } else {
    parts.push(`<line x1="48" y1="24" x2="72" y2="24" stroke="${c.detail}" stroke-width="1" stroke-linecap="round"/>`);
  }
  if (spec.meterWindow) {
    parts.push(`<rect x="56" y="18" width="8" height="5" rx="1" fill="${c.mountInner}" stroke="${c.detail}" stroke-width="1"/>`);
  }
  if (spec.illuminator) {
    parts.push(`<circle cx="71" cy="16" r="1.6" fill="#c8102e" stroke="none"/>`);
  }

  // Grip
  if (spec.grip === 'slim') {
    parts.push(`<rect x="90" y="45" width="10" height="17" rx="2" fill="${c.body}" stroke="${c.bodyStroke}" ${sw}/>`);
    if (spec.gripStripe) parts.push(`<line x1="95" y1="47" x2="95" y2="60" stroke="#c8102e" stroke-width="1.5" stroke-linecap="round"/>`);
  } else if (spec.grip === 'large') {
    parts.push(`<path d="M86 44 L104 44 Q110 46 110 54 L110 ${bodyBottom - 4} Q110 ${bodyBottom} 104 ${bodyBottom} L86 ${bodyBottom} Z" fill="${c.body}" stroke="${c.bodyStroke}" ${sw}/>`);
    parts.push(`<circle cx="98" cy="40" r="2.4" fill="${c.plate}" stroke="${c.plateStroke}" ${sw}/>`);
  }

  // Integrated vertical grip
  if (spec.tallBody) {
    parts.push(`<line x1="14" y1="66" x2="106" y2="66" stroke="${c.bodyStroke}" stroke-width="1" />`);
    parts.push(`<circle cx="98" cy="69" r="1.8" fill="${c.plate}" stroke="${c.plateStroke}" stroke-width="1"/>`);
  }

  // Self-timer / lever on the front left
  if (spec.timerLever) {
    parts.push(`<line x1="34" y1="48" x2="38" y2="56" stroke="${c.bodyStroke}" stroke-width="1.5" stroke-linecap="round"/>`);
  }

  // Lens mount
  parts.push(`<circle cx="60" cy="52" r="12.5" fill="${c.mount}" stroke="${c.bodyStroke}" ${sw}/>`);
  parts.push(`<circle cx="60" cy="52" r="8.5" fill="${c.mountInner}" stroke="${c.detail}" stroke-width="1"/>`);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80">${parts.join('')}</svg>`;
}

// Allow-list SVG sanitizer for icons pasted from an LLM.
const ALLOWED_TAGS = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
  'defs', 'lineargradient', 'radialgradient', 'stop', 'title', 'desc', 'clippath', 'mask', 'use', 'text', 'tspan']);

export function sanitizeSVG(raw) {
  const issues = [];
  if (typeof raw !== 'string' || !raw.trim()) return { ok: false, svg: '', issues: ['SVG is empty'] };
  const doc = new DOMParser().parseFromString(raw.trim(), 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== 'svg' || doc.getElementsByTagName('parsererror').length) {
    return { ok: false, svg: '', issues: ['SVG could not be parsed'] };
  }
  const vb = (root.getAttribute('viewBox') || '').trim().replace(/[\s,]+/g, ' ');
  if (vb !== '0 0 120 80') issues.push(`viewBox must be "0 0 120 80" (got "${vb || 'none'}")`);

  let stripped = 0;
  const walk = (el) => {
    for (const child of [...el.children]) {
      const tag = child.nodeName.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) { child.remove(); stripped++; continue; }
      for (const attr of [...child.attributes]) {
        const name = attr.name.toLowerCase();
        const val = attr.value.toLowerCase();
        if (name.startsWith('on') || ((name === 'href' || name === 'xlink:href') && !val.startsWith('#')) ||
            (name === 'style' && /url\s*\(|expression|javascript:/.test(val))) {
          child.removeAttribute(attr.name); stripped++;
        }
      }
      walk(child);
    }
  };
  for (const attr of [...root.attributes]) {
    if (attr.name.toLowerCase().startsWith('on')) { root.removeAttribute(attr.name); stripped++; }
  }
  walk(root);
  root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const svg = new XMLSerializer().serializeToString(root);
  return { ok: issues.length === 0, svg, issues, stripped };
}
