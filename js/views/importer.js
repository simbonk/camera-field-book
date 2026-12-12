// BYO-LLM camera profile importer: copy a prompt, paste JSON back, validate, preview, save.
import * as store from '../store.js';
import { sanitizeSVG } from '../icons.js';
import { profileToJSON, sortQuirks } from '../cameras.js';
import { esc, $, icon, toast, copyText } from '../ui.js';

export function buildPrompt(name) {
  const n = name.trim() || '{{CAMERA_NAME}}';
  return `You are generating a JSON camera profile for a field inspection app for used analog cameras.
Target Camera: ${n}

Return ONLY a single valid JSON object (no markdown fences, no commentary) matching this exact schema:
{
  "id": "kebab-case-id, e.g. olympus-om-1",
  "name": "Display name",
  "brand": "Brand",
  "shutterOrientation": "horizontal" or "vertical",
  "shutterType": "mechanical", "electronic", or "hybrid",
  "maxShutterSpeed": "1/1000",
  "availableFinishes": subset of ["silver-black", "black"],
  "batterySpec": "e.g. 1x PX625 (meter only)",
  "variants": ["optional finder or model variants"],
  "svg": {
    "viewBox": "0 0 120 80",
    "silverBlack": "<svg viewBox='0 0 120 80' xmlns='http://www.w3.org/2000/svg'>...</svg>",
    "black": "<svg viewBox='0 0 120 80' xmlns='http://www.w3.org/2000/svg'>...</svg>"
  },
  "quirks": [
    { "id": "short-kebab-id", "frequency": "common" | "moderate" | "rare", "severity": "high" | "medium" | "low",
      "title": "Short name", "detail": "One sentence on what fails and why", "howToTest": "Concrete 30-second physical test" }
  ]
}

SVG style (match the app's existing icon set exactly):
- Front view of the body, viewBox exactly "0 0 120 80", flat filled shapes only (no gradients, filters, text, logos, images or external references), no <script>, no event attributes, no <foreignObject>.
- Outlines: stroke #101113 on black parts and #1a1b1d on silver parts, stroke-width 1 to 1.5, stroke-linejoin round.
- Main body: a rounded rect around x 16 to 104, y 26 to 72 (taller bodies may reach y 77), leatherette fill #18191b.
- Top plate: a band about 9 to 10 units tall at the top of the body; bottom plate about 5 units tall. Black finish fill #26282c / #27292d; silver-black finish fill #d8d5ce.
- Finder / prism: centred above the body (roughly y 5 to 26), shaped like the real finder (pointed, boxy, rounded hump, etc.), with a dark window rect (#141517 to #18191b) on its face. Silver prism fill #dcd9d2, black prism fill #232528 to #26282c.
- Dials: small rects on top of the body on both sides (fill #2a2c30 black, #d8d5ce silver), placed where the real dials sit. The front view is mirrored: the grip, shutter dial and advance lever are on the LEFT of the drawing.
- Grip (if the camera has one): a slightly lighter panel (#222428 to #24272c) on the left of the body.
- Lens mount: three concentric circles near (60, 50): r about 18 fill #cfd2d6, r about 14.5 fill #858990, r about 12 fill #111214, plus a 1.1 radius index dot (#1a1b1d) at the top of the mount.
- Self-timer or stop-down lever: a small circle at about (34, 46) with a short vertical line below it.
- Accents: at most one or two small coloured marks, only where the real camera has them (for example a red grip stripe #d92b2b).
Include one SVG string per finish listed in availableFinishes, using single quotes for attributes inside the SVG.

For quirks, research real-world repair and buyer issues for ${n} and sort them from most common to rarest using "frequency": "common" | "moderate" | "rare" and "severity": "high" | "medium" | "low". Each quirk must include a concrete, physical howToTest instruction a buyer can perform in 30 seconds without film. Give 4 to 8 quirks.`;
}

const ENUMS = {
  shutterOrientation: ['horizontal', 'vertical'],
  shutterType: ['mechanical', 'electronic', 'hybrid'],
  frequency: ['common', 'moderate', 'rare'],
  severity: ['high', 'medium', 'low'],
};

const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);

export function validateProfile(text, { forceId } = {}) {
  const errors = [];
  const warnings = [];
  let raw = String(text || '').trim();
  raw = raw.replace(/^```(?:json)?/i, '').replace(/```\s*$/, '').trim();
  const a = raw.indexOf('{'); const b = raw.lastIndexOf('}');
  if (a < 0 || b < a) return { errors: ['No JSON object found. Paste the whole reply from the AI.'] };
  let data;
  try { data = JSON.parse(raw.slice(a, b + 1)); }
  catch (e) { return { errors: [`JSON could not be parsed: ${e.message}`] }; }

  const p = {};
  p.name = String(data.name || '').trim().slice(0, 60);
  if (!p.name) errors.push('Missing "name".');
  p.brand = String(data.brand || '').trim().slice(0, 40);
  p.id = forceId || slug(data.id || p.name);
  if (!p.id) errors.push('Missing "id".');
  if (forceId && data.id && slug(data.id) !== forceId) warnings.push(`id changed to "${forceId}" so it overrides the built-in profile.`);

  for (const k of ['shutterOrientation', 'shutterType']) {
    const v = String(data[k] || '').toLowerCase();
    if (!ENUMS[k].includes(v)) errors.push(`"${k}" must be one of ${ENUMS[k].join(', ')}.`);
    p[k] = v;
  }
  p.maxShutterSpeed = String(data.maxShutterSpeed || '').slice(0, 12);
  p.batterySpec = String(data.batterySpec || '').slice(0, 80);
  p.variants = Array.isArray(data.variants) ? data.variants.map((v) => String(v).slice(0, 40)).slice(0, 12) : [];
  if (data.shutterNote) p.shutterNote = String(data.shutterNote).slice(0, 80);

  const fin = Array.isArray(data.availableFinishes) ? data.availableFinishes.filter((f) => f === 'silver-black' || f === 'black') : [];
  if (!fin.length) errors.push('"availableFinishes" must include "silver-black" and/or "black".');
  p.availableFinishes = [...new Set(fin)];

  p.svg = { viewBox: '0 0 120 80' };
  const svgIn = data.svg || {};
  for (const f of p.availableFinishes) {
    const key = f === 'black' ? 'black' : 'silverBlack';
    const rawSvg = svgIn[key] || svgIn[f];
    if (!rawSvg) { errors.push(`Missing svg.${key} for the ${f} finish.`); continue; }
    const r = sanitizeSVG(rawSvg);
    if (!r.svg) { errors.push(`svg.${key}: ${r.issues.join('; ')}`); continue; }
    r.issues.forEach((i) => errors.push(`svg.${key}: ${i}`));
    if (r.stripped) warnings.push(`svg.${key}: removed ${r.stripped} unsafe element(s) or attribute(s).`);
    p.svg[key] = r.svg;
  }

  const quirks = Array.isArray(data.quirks) ? data.quirks : [];
  if (!quirks.length) errors.push('"quirks" must be a non-empty array.');
  const seen = new Set();
  p.quirks = quirks.slice(0, 20).map((q, i) => {
    const fq = String(q.frequency || '').toLowerCase();
    const sv = String(q.severity || '').toLowerCase();
    if (!ENUMS.frequency.includes(fq)) errors.push(`Quirk ${i + 1}: frequency must be common, moderate or rare.`);
    if (!ENUMS.severity.includes(sv)) errors.push(`Quirk ${i + 1}: severity must be high, medium or low.`);
    if (!q.title) errors.push(`Quirk ${i + 1}: missing title.`);
    if (!q.howToTest) errors.push(`Quirk ${i + 1}: missing howToTest.`);
    let id = slug(q.id) || `${p.id}-${slug(q.title) || i}`;
    while (seen.has(id)) id += '-x';
    seen.add(id);
    return {
      id, frequency: fq, severity: sv,
      title: String(q.title || '').slice(0, 90),
      detail: String(q.detail || '').slice(0, 300),
      howToTest: String(q.howToTest || '').slice(0, 300),
    };
  });
  p.quirks = sortQuirks(p.quirks);
  return { profile: p, errors, warnings };
}

export function renderImporter(app, { fromId, back }) {
  const base = fromId ? store.getProfile(fromId) : null;
  const backHref = back === 'new' ? '#/new' : '#/';
  const builtIn = base ? store.getBuiltIn(base.id) : null;
  const st = {
    name: base ? base.name : '',
    json: base ? JSON.stringify(profileToJSON(base), null, 2) : '',
    result: null,
  };

  const render = () => {
    const r = st.result;
    app.innerHTML = `
    <header class="topbar">
      <div class="topbar-row">
        <a class="iconbtn" href="${backHref}" aria-label="Back">${icon('back')}</a>
        <div class="title"><div class="label">${base ? 'Customize profile' : 'Add camera'}</div><h1>${esc(base ? base.name : 'Custom camera')}</h1></div>
      </div>
      <div class="scale"></div>
    </header>
    <main class="view stack">
      ${base && base.overridden ? `
      <div class="panel redline row">
        <div class="grow small">You are using a customized version of this built-in profile.</div>
        <button class="btn small danger" data-act="reset">Reset to default</button>
      </div>` : ''}
      <div class="panel stack">
        <span class="label">1 · Camera</span>
        <input class="input" data-f="name" value="${esc(st.name)}" placeholder="e.g. Olympus OM-1, Pentax Super Program">
        <button class="btn block" data-act="copy">${icon('copy')} Copy prompt for ChatGPT / Gemini / Claude</button>
        <p class="muted small">Paste the prompt into any AI chat. It will research the camera's common faults and draw its icon.</p>
      </div>
      <div class="panel stack">
        <span class="label">2 · Paste the AI's JSON reply</span>
        <textarea class="input code" data-f="json" spellcheck="false" autocapitalize="off" placeholder='{ "id": "olympus-om-1", ... }'>${esc(st.json)}</textarea>
        <button class="btn block" data-act="validate">Validate</button>
      </div>
      ${r ? previewHTML(r) : ''}
    </main>
    <div class="dock"><button class="btn primary block" data-act="save" ${r && !r.errors.length ? '' : 'disabled'}>Validate &amp; save</button></div>`;

    $('[data-f="name"]', app).addEventListener('input', (e) => { st.name = e.target.value; });
    $('[data-f="json"]', app).addEventListener('input', (e) => { st.json = e.target.value; st.result = null; $('[data-act="save"]', app).disabled = false; });
    $('[data-act="copy"]', app).addEventListener('click', async () => {
      if (!st.name.trim()) { toast('Enter the camera name first'); return; }
      toast((await copyText(buildPrompt(st.name))) ? 'Prompt copied' : 'Copy failed. Select and copy manually.');
    });
    $('[data-act="validate"]', app).addEventListener('click', () => { validate(); render(); $('#preview')?.scrollIntoView({ behavior: 'smooth' }); });
    $('[data-act="save"]', app).addEventListener('click', async () => {
      if (!st.result) { validate(); if (st.result.errors.length) { render(); $('#preview')?.scrollIntoView(); return; } }
      if (st.result.errors.length) return;
      await store.saveProfile(st.result.profile);
      toast(`${st.result.profile.name} saved`);
      location.hash = backHref.slice(1);
    });
    $('[data-act="reset"]', app)?.addEventListener('click', async () => {
      if (!confirm(`Reset ${base.name} to the built-in profile? Your customizations will be removed.`)) return;
      await store.deleteProfile(base.id);
      toast('Reset to default');
      location.hash = backHref.slice(1);
    });
  };

  const validate = () => {
    const forceId = builtIn ? builtIn.id : (base ? base.id : null);
    st.result = validateProfile(st.json, { forceId });
    if (st.result.profile && !forceId && store.getBuiltIn(st.result.profile.id)) {
      st.result.warnings.push(`This will override the built-in ${store.getBuiltIn(st.result.profile.id).name}. You can reset it later.`);
    }
  };

  render();
}

function previewHTML(r) {
  if (!r.profile) {
    return `<div class="panel" id="preview"><span class="label">Problems</span><ul class="errors">${r.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>`;
  }
  const p = r.profile;
  const tier = (f) => p.quirks.filter((q) => q.frequency === f);
  return `
  <div class="panel stack" id="preview">
    <span class="label">Preview</span>
    <div class="preview-icons">
      ${p.svg.silverBlack ? `<figure>${p.svg.silverBlack}<figcaption>Silver &amp; black</figcaption></figure>` : ''}
      ${p.svg.black ? `<figure>${p.svg.black}<figcaption>Black</figcaption></figure>` : ''}
    </div>
    <div><h2>${esc(p.name)}</h2><div class="muted small">${esc([p.shutterType, p.shutterOrientation, p.maxShutterSpeed, p.batterySpec].filter(Boolean).join(' · '))}</div></div>
    ${['common', 'moderate', 'rare'].map((f) => tier(f).length ? `
      <div><span class="freq ${f}">${f} (${tier(f).length})</span>
      ${tier(f).map((q) => `<div class="small" style="margin-top:6px"><b>${esc(q.title)}</b> <span class="muted">· ${esc(q.severity)}</span><div class="muted">${esc(q.howToTest)}</div></div>`).join('')}</div>` : '').join('')}
    ${r.warnings.length ? `<ul class="errors" style="color:#ffd07a">${r.warnings.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
    ${r.errors.length ? `<span class="label" style="color:#ff8a95">Fix before saving</span><ul class="errors">${r.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : '<div class="badge ok">Valid</div>'}
  </div>`;
}
