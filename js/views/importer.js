// BYO-LLM camera profile importer: copy a prompt, paste JSON back, validate, preview, save.
import * as store from '../store.js';
import { sanitizeSVG } from '../icons.js';
import { ICON_SET } from '../camera-icons.js';
import { profileToJSON, sortQuirks } from '../cameras.js';
import { esc, $, icon, toast, copyText } from '../ui.js';
import { UNIVERSAL, TEST_CHECKS, STANDARD_IDS } from '../checklist.js';

// Every standard check with its id and what the buyer does, so the AI can avoid repeating them
// and say which ones make no sense for this camera.
const STANDARD_CHECKS = () => [
  ...TEST_CHECKS.map(([id, title, how]) => `${id}: Tests / ${title}. ${how}`),
  ...UNIVERSAL.flatMap((g) => g.items.map(([id, title, how]) => `${id}: ${g.group} / ${title}. ${how}`)),
].map((t) => `- ${t}`).join('\n');

// One built-in icon, without xmlns, shown to the AI as the house-style reference.
const STYLE_REF = () => (ICON_SET['nikon-fm2'].silverBlack || '').replace(/ xmlns='[^']*'/, '');

export function buildPrompt(name) {
  const n = name.trim() || '{{CAMERA_NAME}}';
  return `You are generating a JSON camera profile for a field inspection app for used analog cameras.
Target Camera: ${n}

Output rules (the app reads your reply directly, so these matter):
- Reply with ONE JSON object and nothing else: no code fences, no headings, no explanation before or after.
- Plain text only. Do not turn anything into a link, and do not write any URLs anywhere.
- Use straight double quotes for JSON and single quotes for attributes inside the SVG strings.
- Do not put an xmlns attribute on the <svg> tags; the app adds it.

Schema:
{
  "id": "kebab-case-id, e.g. olympus-om-1",
  "name": "Display name",
  "brand": "Brand",
  "shutterOrientation": "horizontal" or "vertical",
  "shutterType": "mechanical", "electronic", or "hybrid",
  "maxShutterSpeed": "1/1000",
  "availableFinishes": subset of ["silver-black", "black"],
  "batterySpec": "short, under 50 characters, e.g. 2x SR44 / LR44 (meter only)",
  "variants": ["optional finder or model variants"],
  "drawingNotes": "One or two sentences on the real front view you are drawing",
  "skipChecks": ["ids of standard checks that cannot apply to this camera, e.g. universal_mount for a fixed lens"],
  "svg": {
    "viewBox": "0 0 120 80",
    "silverBlack": "<svg viewBox='0 0 120 80'>...</svg>",
    "black": "<svg viewBox='0 0 120 80'>...</svg>"
  },
  "quirks": [
    { "id": "short-kebab-id", "frequency": "common" | "moderate" | "rare", "severity": "high" | "medium" | "low",
      "title": "Short name", "detail": "One sentence on what fails and why", "howToTest": "Concrete 30-second physical test" }
  ]
}

SVG drawing: likeness first, then house style.
Before drawing, recall what the front of the real ${n} looks like: its overall silhouette and proportions (wide and flat, tall and boxy, rounded, etc.), what kind of camera it is (SLR, rangefinder, compact, instant, TLR, medium format), its real body colours, and where the lens, viewfinder window, flash, grip, buttons and dials sit. The icon must be recognisable as this camera at a glance. If the camera is NOT an SLR, do not draw a prism hump or a centred SLR mount: draw its real shape and put the lens where it really is. Write that short description in "drawingNotes" and then draw from it.

Technical rules:
- Front view, viewBox exactly "0 0 120 80", flat filled shapes only (no gradients, filters, text, logos, brand names, images or external references), no <script>, no event attributes, no <foreignObject>.
- Fill most of the frame: keep the body roughly within x 8 to 112 and y 6 to 77 with the real proportions.
- Colours: use the camera's real colours as flat fills (for example a white or pastel body, a black lens barrel). Outlines are 1 to 1.5 units in a darker shade of the part's fill, stroke-linejoin round.

House style for an SLR or rangefinder (use only what fits this camera). The built-in icons are drawn this way, so a custom camera should sit next to them without looking out of place:
- Proportions: trace the real camera from a straight-on front photo and its published width x height. Scale it so the widest part is about 90 to 96 units wide and the full height (finder included) is no more than about 70 units, bottom edge at about y 74, centred left to right. A near-square body (e.g. a pro body with a built-in vertical grip) stays near-square and narrower; do not stretch it to fill the width.
- Outlines: stroke #101113 on black parts and #1a1b1d on silver parts. Body and finder outlines 1.4 to 1.5, plates and dials 1.1 to 1.3, small buttons 0.8 to 1. stroke-linejoin round.
- Main body: leatherette fill #18191b, corners shaped like the real body (square, chamfered or well rounded).
- Top plate: a band at the top of the body as tall as the real one (typically 8 to 13 units); bottom plate about 3 to 5 units. Black finish fill #26282c; silver-black finish fill #d8d5ce.
- Finder / prism: shaped like the real finder (pointed, flat-ridged, boxy, sculpted, hump), centred over the lens mount, not over the body. Put a dark nameplate band (#141517, no text) on its front face. Silver prism fill #dcd9d2, black prism fill #24262a.
- Dials and controls: seen edge-on as small rects on top of the body, placed and sized like the real ones (a tall knurled shutter dial is a rect with thin vertical lines, stroke #52565e or #8a877f, width 0.6). Black dial fill #2a2c30, silver #d8d5ce. The front view is mirrored: the grip, shutter dial and advance lever are on the LEFT of the drawing, the rewind on the right.
- Grip (only if the camera has one): a slightly lighter panel (#232529) on the left of the body, shaped like the real grip.
- Lens mount: three concentric circles, fill #cfd2d6 (outer, stroke 1.5), #858990 (r minus about 3.4) and #111214 (r minus about 5.8, no stroke). Outer radius about 17 to 19.5, so the mount covers roughly 70 to 85 percent of the body's height. On most SLRs the mount sits a few units RIGHT of the body's centre (toward the rewind side); place it where it really is. A mount surround or mirror-box plate, if the camera has one, is a panel behind the mount in the top-plate colour. Mount index: a 0.9 radius dot just outside the ring at about 1 to 2 o'clock (or the real colour, e.g. red on Pentax).
- Front controls, only where the real camera has them: self-timer lever as a small boss with a short paddle pointing UP from it, on the left of the mount; lens release button as a small ringed circle (r about 2.3, ring #cfd2d6 with a dark centre) usually right of the mount; depth-of-field button, flash sync socket and strap lugs as small shapes.
- Detail level: about 20 to 45 shapes. Keep anything smaller than about 1.5 units to a minimum; the icon is shown as small as 48 x 32 pixels on a dark background, so the silhouette and the finder shape matter most.
- Accents: at most one or two small coloured marks, only where the real camera has them (for example a red grip stripe or swoosh #d92b2b, following its real position and shape).
Style reference: this is the built-in Nikon FM2 in silver & black. Match its palette, stroke weights and level of detail, not its shape:
${STYLE_REF()}
Include one SVG string per finish listed in availableFinishes, using single quotes for attributes inside the SVG. If the camera only comes in one colour scheme that is neither black nor silver (for example white), list only "black" in availableFinishes and draw it in its real colours under "black".

For quirks, research real-world repair and buyer issues for ${n} and sort them from most common to rarest using "frequency": "common" | "moderate" | "rare" and "severity": "high" | "medium" | "low". Each quirk must include a concrete, physical howToTest instruction a buyer can perform in 30 seconds without film. Give 4 to 8 quirks.

The app runs these standard checks on every camera (id: group / check. what the buyer does):
${STANDARD_CHECKS()}

1. Do NOT add quirks that repeat them. Only add a quirk on the same topic when this model has its own specific failure there (for example a known electronic shutter fault, or a meter that dies in a particular way), and then name that model-specific fault and give its specific test.
2. In "skipChecks", list the id of every standard check that cannot be done on, or makes no sense for, the ${n}, so the app hides it. Go by what the camera physically has. Examples: a fixed-lens camera has no bayonet mount or aperture coupling to check; a rangefinder, compact or instant camera has no mirror, mirror foam, prism or focusing screen; a camera with automatic exposure and no settable shutter speeds cannot have its speeds timed or its meter compared; a camera with no self-timer, no film door seals, no frame counter or no rewind crank skips those. Leave a check in if the camera has the part, even in a different form. Use [] if every check applies. Only use ids from the list above.`;
}

const ENUMS = {
  shutterOrientation: ['horizontal', 'vertical'],
  shutterType: ['mechanical', 'electronic', 'hybrid'],
  frequency: ['common', 'moderate', 'rare'],
  severity: ['high', 'medium', 'low'],
};

// Shorten at a word boundary with an ellipsis instead of cutting mid-word.
const clip = (s, n) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/[\s,;:(]+\S*$/, '')}…`);
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);

// Undo what chat apps do to a reply: code fences, prose around the JSON, smart quotes,
// auto-linked URLs ([x](y)), HTML-escaped tags and trailing commas.
export function parseLoose(text) {
  let raw = String(text || '').replace(/\r/g, '').trim();
  raw = raw.replace(/```[a-z]*\n?/gi, '');
  raw = raw.replace(/\[([^\]\n]*)\]\((https?:\/\/[^)\s]+)\)/g, '$2');
  raw = raw.replace(/<(https?:\/\/[^>\s]+)>/g, '$1');
  raw = raw.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
  const a = raw.indexOf('{'); const b = raw.lastIndexOf('}');
  if (a < 0 || b < a) return { error: "No JSON found. Paste the AI's whole reply, from the first { to the last }." };
  let body = raw.slice(a, b + 1).replace(/,\s*([}\]])/g, '$1');
  try { return { data: JSON.parse(body) }; } catch (e) {
    const m = /position (\d+)/.exec(e.message);
    if (m) {
      const pos = Number(m[1]);
      const line = body.slice(0, pos).split('\n').length;
      const near = body.slice(Math.max(0, pos - 30), pos + 30).replace(/\s+/g, ' ');
      return { error: `The JSON is broken on line ${line}, near: …${near}… Often a missing comma or quote; ask the AI to send the JSON again.` };
    }
    return { error: `The JSON couldn't be read (${e.message}). Ask the AI to send the JSON again, with nothing else.` };
  }
}

// Make a pasted SVG string parseable: unescape &lt;tags&gt;, unwrap links, and set the one
// namespace the app accepts.
export function tidySVG(svg) {
  let s = String(svg).trim(); const changes = [];
  if (/^&lt;svg/i.test(s)) { s = s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'); changes.push('unescaped tags'); }
  const before = s;
  s = s.replace(/\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g, '$2');
  s = s.replace(/\sxmlns\s*=\s*(['"])[^'"]*\1/gi, '');
  s = s.replace(/<svg\b/i, "<svg xmlns='http://www.w3.org/2000/svg'");
  if (/xmlns\s*=\s*['"](?!http:\/\/www\.w3\.org\/2000\/svg['"])/i.test(before)) changes.push('fixed the SVG namespace');
  return { svg: s, changed: changes.join(', ') };
}

export function validateProfile(text, { forceId } = {}) {
  const errors = [];
  const warnings = [];
  const { data, error } = parseLoose(text);
  if (error) return { errors: [error] };
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { errors: ['The reply is not a single camera profile. Paste the one JSON object the AI returned.'] };

  const p = {};
  p.name = String(data.name || '').trim().slice(0, 60);
  if (!p.name) errors.push('name: missing. Add the camera\'s display name, e.g. "Nikon F100".');
  p.brand = String(data.brand || '').trim().slice(0, 40);
  p.id = forceId || slug(data.id || p.name);
  if (!p.id) errors.push('id: missing. Add a short kebab-case id, e.g. "nikon-f100".');
  if (forceId && data.id && slug(data.id) !== forceId) warnings.push(`id changed to "${forceId}" so it overrides the built-in profile.`);

  for (const k of ['shutterOrientation', 'shutterType']) {
    const v = String(data[k] || '').toLowerCase();
    if (!ENUMS[k].includes(v)) errors.push(`${k}: ${v ? `"${v}" isn't allowed` : 'missing'}. Use one of: ${ENUMS[k].join(', ')}.`);
    p[k] = v;
  }
  p.maxShutterSpeed = String(data.maxShutterSpeed || '').slice(0, 12);
  p.batterySpec = clip(String(data.batterySpec || '').trim(), 140);
  p.variants = Array.isArray(data.variants) ? data.variants.map((v) => String(v).slice(0, 40)).slice(0, 12) : [];
  if (data.shutterNote) p.shutterNote = String(data.shutterNote).slice(0, 80);

  const fin = Array.isArray(data.availableFinishes) ? data.availableFinishes.filter((f) => f === 'silver-black' || f === 'black') : [];
  if (!fin.length) errors.push('availableFinishes: needs "black", "silver-black" or both, e.g. ["black"].');
  p.availableFinishes = [...new Set(fin)];

  p.svg = { viewBox: '0 0 120 80' };
  const svgIn = data.svg || {};
  for (const f of p.availableFinishes) {
    const key = f === 'black' ? 'black' : 'silverBlack';
    const rawSvg = svgIn[key] || svgIn[f];
    if (!rawSvg) { errors.push(`svg.${key}: missing. The ${f === 'black' ? 'black' : 'silver & black'} finish is listed but has no drawing.`); continue; }
    const fixed = tidySVG(rawSvg);
    if (fixed.changed) warnings.push(`svg.${key}: tidied (${fixed.changed}).`);
    const r = sanitizeSVG(fixed.svg);
    if (!r.svg) { errors.push(`svg.${key}: the drawing couldn't be read (${r.issues.join('; ')}). Ask the AI to redo just this SVG.`); continue; }
    r.issues.forEach((i) => errors.push(`svg.${key}: ${i}.`));
    if (r.stripped) warnings.push(`svg.${key}: removed ${r.stripped} unsafe element(s) or attribute(s).`);
    p.svg[key] = r.svg;
  }

  const quirks = Array.isArray(data.quirks) ? data.quirks : [];
  if (!quirks.length) errors.push('quirks: none found. The profile needs at least one quirk.');
  const seen = new Set();
  p.quirks = quirks.slice(0, 20).map((q, i) => {
    const fq = String(q.frequency || '').toLowerCase();
    const sv = String(q.severity || '').toLowerCase();
    const who = `quirks[${i + 1}]${q.title ? ` "${String(q.title).slice(0, 40)}"` : ''}`;
    if (!ENUMS.frequency.includes(fq)) errors.push(`${who}: frequency ${fq ? `"${fq}" isn't allowed` : 'is missing'}. Use common, moderate or rare.`);
    if (!ENUMS.severity.includes(sv)) errors.push(`${who}: severity ${sv ? `"${sv}" isn't allowed` : 'is missing'}. Use high, medium or low.`);
    if (!q.title) errors.push(`${who}: title is missing.`);
    if (!q.howToTest) errors.push(`${who}: howToTest is missing.`);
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

  const skipIn = Array.isArray(data.skipChecks) ? data.skipChecks.map((x) => String(x).trim()) : [];
  const unknown = skipIn.filter((x) => !STANDARD_IDS.includes(x));
  if (unknown.length) warnings.push(`skipChecks: ignored ${unknown.length} unknown id${unknown.length === 1 ? '' : 's'} (${unknown.slice(0, 3).join(', ')}).`);
  p.skipChecks = [...new Set(skipIn.filter((x) => STANDARD_IDS.includes(x)))];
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

const CHECK_TITLE = Object.fromEntries([...TEST_CHECKS, ...UNIVERSAL.flatMap((g) => g.items)].map(([id, title]) => [id, title]));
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
    ${p.skipChecks.length ? `<div class="small"><span class="label">Hidden checks (${p.skipChecks.length})</span><div class="muted" style="margin-top:6px">${esc(p.skipChecks.map((id) => CHECK_TITLE[id] || id).join(' · '))}</div></div>` : ''}
    ${r.warnings.length ? `<ul class="errors" style="color:#ffd07a">${r.warnings.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
    ${r.errors.length ? `<span class="label" style="color:#ff8a95">Fix before saving</span><ul class="errors">${r.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : '<div class="badge ok">Valid</div>'}
  </div>`;
}
