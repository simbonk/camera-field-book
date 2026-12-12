// Camera icons live in silhouettes.js; this module keeps the sanitizer for imported SVGs.
export { cameraSVG } from './silhouettes.js';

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
