// Mode B: ephemeral slow-motion video analyser. The clip never leaves RAM and its
// object URL is revoked as soon as the analysis finishes.
import { SLOWMO_SPEEDS, speedToSeconds, formatSpeed, stopError, formatStops, grade } from '../analysis.js';
import { esc, $, $$, icon, toast, howto } from '../ui.js';

const PRESETS = [
  { id: 'iphone-240', label: 'iPhone 1080p · 240 fps', fps: 240 },
  { id: 'iphone-120', label: 'iPhone 4K · 120 fps', fps: 120 },
  { id: 'android-240', label: 'Android · 240 fps', fps: 240 },
  { id: 'android-480', label: 'Android · 480 fps', fps: 480 },
  { id: 'android-960', label: 'Android · 960 fps', fps: 960 },
  { id: 'custom', label: 'Custom FPS', fps: 240 },
];
const MAX_FRAMES = 2400;
const st = { preset: 'iphone-240', fps: 240, speed: '1/250', orientation: null };

export function renderSlowmo(root, ctx, onSaved) {
  const { session: s, profile: p } = ctx;
  if (!st.orientation) st.orientation = p.shutterOrientation || 'horizontal';
  let busy = null;
  let result = null;
  let cancelled = false;
  let errorMsg = '';

  const render = () => {
    const frameMs = 1000 / st.fps;
    root.innerHTML = `
      <p class="exp-note"><span class="exp-star">*</span> Experimental. Slow-mo timing has not been tested on many phones or cameras yet, so check odd results against the Microphone method.</p>
      ${howto('slowmo', 'How to film it', 'Lens off · bright light · Slo-Mo · fire', `
        <ol class="steps" style="margin-top:12px">
          <li>Open the camera back and remove the lens.</li>
          <li>Point the open film gate at a bright, even light: a window, overcast sky, or a second phone's white screen.</li>
          <li>In your phone's Camera app, choose Slo-Mo. Start recording, wait a second, fire the shutter at the speed below, wait a second, then stop.</li>
          <li>Come back here and choose the clip. Shared iPhone slo-mo plays at 30 fps; the app works that out by itself.</li>
        </ol>`)}
      <div class="stack section">
        <label class="field"><span class="label">Phone / frame rate</span>
          <select class="input" data-f="preset">${PRESETS.map((x) => `<option value="${x.id}" ${st.preset === x.id ? 'selected' : ''}>${x.label}</option>`).join('')}</select>
        </label>
        ${st.preset === 'custom' ? `
        <label class="field"><span class="label">Capture FPS</span><input class="input num" data-f="fps" inputmode="numeric" value="${st.fps}"></label>` : ''}
        <div class="grid2">
          <label class="field"><span class="label">Dialed speed</span>
            <select class="input" data-f="speed">${SLOWMO_SPEEDS.map((x) => `<option ${st.speed === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
          </label>
          <label class="field"><span class="label">Shutter travel</span>
            <select class="input" data-f="orientation">
              <option value="horizontal" ${st.orientation === 'horizontal' ? 'selected' : ''}>Horizontal</option>
              <option value="vertical" ${st.orientation === 'vertical' ? 'selected' : ''}>Vertical</option>
            </select>
          </label>
        </div>
        <p class="muted small">One frame = <span class="num">${frameMs.toFixed(2)} ms</span>. ${reliability(st.fps, st.speed)}</p>
      </div>
      <div id="sm-stage" class="section stack"></div>
      <details class="specs section panel">
        <summary class="row"><span class="label grow">What each frame rate can tell you</span>${icon('more')}</summary>
        <table class="physics" style="margin-top:8px">
          <tr><th>FPS</th><th>Frame</th><th>Timing ceiling</th><th>Capping check</th></tr>
          <tr><td>120</td><td>8.33 ms</td><td>Up to 1/30s</td><td>Up to 1/500s</td></tr>
          <tr><td>240</td><td>4.17 ms</td><td>Up to 1/60s (rough 1/125s)</td><td>Frame by frame up to 1/2000s</td></tr>
          <tr><td>480+</td><td>≤2.08 ms</td><td>Up to 1/125s–1/250s</td><td>Clean slit travel up to 1/4000s</td></tr>
        </table>
      </details>`;

    $$('[data-f]', root).forEach((el) => el.addEventListener('change', () => {
      const k = el.dataset.f;
      if (k === 'preset') { st.preset = el.value; st.fps = PRESETS.find((x) => x.id === el.value).fps; }
      else if (k === 'fps') st.fps = Math.max(1, parseFloat(el.value) || st.fps);
      else st[k] = el.value;
      result = null;
      render();
    }));
    stage();
  };

  const stage = () => {
    const el = $('#sm-stage', root);
    if (busy) {
      el.innerHTML = `
        <div class="panel stack">
          <div class="status-big" id="sm-status">Opening video…</div>
          <div class="meter"><i id="sm-bar"></i></div>
          <button class="btn block" data-act="cancel">Cancel</button>
        </div>`;
      $('[data-act="cancel"]', el).addEventListener('click', () => { cancelled = true; });
      return;
    }
    if (result) { el.innerHTML = resultHTML(result); bindResult(el); return; }
    el.innerHTML = `
      ${errorMsg ? `<div class="notice red">${esc(errorMsg)}</div>` : ''}
      <label class="btn primary block">${icon('film')} Choose slow-mo clip
        <input type="file" accept="video/*" hidden data-act="file">
      </label>
      <p class="muted small" style="text-align:center">The video is analysed on this phone and discarded right away.</p>`;
    $('[data-act="file"]', el).addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; errorMsg = ''; if (f) analyse(f); });
  };

  const setStatus = (text, pct) => {
    const a = $('#sm-status'); const b = $('#sm-bar');
    if (a && text != null) a.textContent = text;
    if (b && pct != null) b.style.width = `${pct}%`;
  };

  async function analyse(file) {
    cancelled = false;
    busy = true;
    stage();
    setStatus('Opening video…', 2);
    const url = URL.createObjectURL(file);
    // iOS only loads video data for an element that is in the page and has played.
    const video = document.createElement('video');
    video.muted = true; video.playsInline = true; video.preload = 'auto';
    video.setAttribute('playsinline', ''); video.setAttribute('muted', '');
    video.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
    document.body.append(video);
    video.src = url;
    try {
      await withTimeout(new Promise((res, rej) => {
        video.addEventListener('loadedmetadata', res, { once: true });
        video.addEventListener('error', () => rej(new Error("This video can't be opened in the browser. Try recording again, or share it as \"Most Compatible\" (H.264).")), { once: true });
      }), 15000, "The video didn't open within 15 seconds. Try a shorter clip.");
      if (!isFinite(video.duration) || video.duration <= 0) throw new Error("Couldn't read the clip's length.");

      // Play briefly: wakes up decoding on iOS and lets us measure the file's own frame rate.
      setStatus('Checking frame rate…', 4);
      const measured = await measureFps(video);
      const fromFile = await containerFps(file).catch(() => null);
      const fileFps = fromFile && fromFile > 1 && fromFile < 2000 ? fromFile : measured;
      if (cancelled) throw new Error('cancelled');
      const step = 1 / fileFps;
      let frames = Math.floor(video.duration * fileFps);
      let truncated = false;
      if (frames > MAX_FRAMES) { frames = MAX_FRAMES; truncated = true; }

      const cw = 48; const ch = 32;
      const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
      const g = cv.getContext('2d', { willReadFrequently: true });
      const lum = [];
      let stuck = 0;
      for (let k = 0; k < frames; k++) {
        if (cancelled) throw new Error('cancelled');
        if (!(await seek(video, (k + 0.5) * step))) stuck++;
        if (stuck > 20 && stuck > k / 2) throw new Error("The browser stopped returning frames from this clip. Try a shorter clip, trimmed around the shutter firing.");
        g.drawImage(video, 0, 0, cw, ch);
        const d = g.getImageData(0, 0, cw, ch).data;
        const L = new Uint8Array(cw * ch);
        for (let i = 0; i < L.length; i++) L[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) | 0;
        lum.push(L);
        if (k % 6 === 0) setStatus(`Reading frames · ${Math.round((k / frames) * 100)}%`, 5 + Math.round((k / frames) * 93));
      }
      setStatus('Analysing…', 99);
      const { zones, evenness } = zoneSignals(lum, cw, ch, st.orientation);
      // Slo-mo clips start and end at normal speed while the phone settles; the firing belongs
      // in the slow middle, so ignore the first and last half second of the file.
      if (video.duration > 2) {
        const edge = Math.round(0.5 * fileFps);
        for (const z of zones) for (let k = 0; k < z.length; k++) if (k < edge || k >= z.length - edge) z[k] = 0;
      }
      const r = evaluate(zones, st.fps, speedToSeconds(st.speed));
      r.truncated = truncated;
      r.fileFps = fileFps;
      r.slowed = fileFps < st.fps * 0.75;
      if (r.found) {
        r.uneven = evenness(r.first, r.last);
        if (r.uneven) r.capping = false; // capping needs even light across the gate
        r.thumbs = await thumbs(video, r.stripFrames, fileFps);
      }
      result = r;
    } catch (e) {
      if (e.message !== 'cancelled') { errorMsg = e.message || 'Could not read the clip'; }
    } finally {
      video.pause();
      video.removeAttribute('src'); video.load();
      if (video.parentNode) video.parentNode.removeChild(video);
      URL.revokeObjectURL(url);
      busy = null;
      stage();
    }
  }

  function bindResult(el) {
    $('[data-act="again"]', el)?.addEventListener('click', () => { result = null; stage(); });
    $('[data-act="save"]', el)?.addEventListener('click', async () => {
      const r = result;
      s.shutterTests = s.shutterTests || [];
      s.shutterTests.push({
        method: 'slowmo_video',
        dialedSpeed: st.speed,
        measuredMs: r.resolved ? +r.ms.toFixed(2) : null,
        measuredSpeed: r.resolved ? formatSpeed(r.ms / 1000) : `< 1 frame`,
        stopError: r.resolved ? +r.err.toFixed(2) : null,
        cappingDetected: r.capping,
        openFrames: r.openFrames,
        fps: st.fps,
        confidence: r.resolved && r.openFrames >= 4 ? 'high' : 'medium',
        at: new Date().toISOString(),
      });
      await ctx.save();
      toast(`${st.speed} saved`);
      result = null;
      stage();
      onSaved();
    });
    const c = $('#sm-chart', el);
    if (c) drawChart(c, result);
  }

  render();
  return () => { cancelled = true; };
}

function reliability(fps, speed) {
  const sec = speedToSeconds(speed);
  const frame = 1 / fps;
  if (sec >= frame * 8) return 'Good timing accuracy at this speed.';
  if (sec >= frame * 3) return 'Rough timing at this speed; capping check is reliable.';
  return 'Too fast to time at this frame rate. Use it as a capping check.';
}

// Frame rate from the file itself (MP4 / MOV sample table): timescale / most common sample delta.
async function containerFps(file) {
  const rd = async (off, len) => new DataView(await file.slice(off, off + len).arrayBuffer());
  let off = 0; let moov = null;
  while (off + 8 <= file.size) {
    const h = await rd(off, 16);
    let size = h.getUint32(0); const type = String.fromCharCode(h.getUint8(4), h.getUint8(5), h.getUint8(6), h.getUint8(7));
    let hdr = 8;
    if (size === 1) { size = Number(h.getBigUint64(8)); hdr = 16; } else if (size === 0) size = file.size - off;
    if (size < hdr) return null;
    if (type === 'moov') { if (size > 64 * 1024 * 1024) return null; moov = await rd(off, size); break; }
    off += size;
  }
  if (!moov) return null;
  const kids = (v, start, end) => {
    const out = [];
    let p = start;
    while (p + 8 <= end) {
      let size = v.getUint32(p); let hdr = 8;
      const type = String.fromCharCode(v.getUint8(p + 4), v.getUint8(p + 5), v.getUint8(p + 6), v.getUint8(p + 7));
      if (size === 1) { size = Number(v.getBigUint64(p + 8)); hdr = 16; } else if (size === 0) size = end - p;
      if (size < hdr || p + size > end) break;
      out.push({ type, start: p + hdr, end: p + size });
      p += size;
    }
    return out;
  };
  const find = (v, box, path) => {
    let cur = [box];
    for (const t of path) { cur = cur.flatMap((b) => kids(v, b.start, b.end)).filter((b) => b.type === t); if (!cur.length) return null; }
    return cur[0];
  };
  const root = { start: 8, end: moov.byteLength };
  for (const trak of kids(moov, root.start, root.end).filter((b) => b.type === 'trak')) {
    const hdlr = find(moov, trak, ['mdia', 'hdlr']);
    if (!hdlr) continue;
    const ht = String.fromCharCode(...[0, 1, 2, 3].map((i) => moov.getUint8(hdlr.start + 8 + i)));
    if (ht !== 'vide') continue;
    const mdhd = find(moov, trak, ['mdia', 'mdhd']);
    const stts = find(moov, trak, ['mdia', 'minf', 'stbl', 'stts']);
    if (!mdhd || !stts) return null;
    const ver = moov.getUint8(mdhd.start);
    const timescale = moov.getUint32(mdhd.start + (ver === 1 ? 20 : 12));
    const n = moov.getUint32(stts.start + 4);
    let best = 0; let delta = 0;
    for (let i = 0; i < n && i < 10000; i++) {
      const c = moov.getUint32(stts.start + 8 + i * 8); const d = moov.getUint32(stts.start + 12 + i * 8);
      if (c > best) { best = c; delta = d; }
    }
    return timescale && delta ? timescale / delta : null;
  }
  return null;
}

function withTimeout(p, ms, msg) {
  let t;
  return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(msg)), ms); })]).finally(() => clearTimeout(t));
}

// Play a moment and read frame timestamps; falls back to 30 fps (how iPhone shares slo-mo).
async function measureFps(video) {
  const times = [];
  try {
    await withTimeout(video.play(), 4000, 'play');
    if (video.requestVideoFrameCallback) {
      await new Promise((res) => {
        const onFrame = (_, meta) => {
          times.push(meta.mediaTime);
          if (times.length >= 12) res(); else video.requestVideoFrameCallback(onFrame);
        };
        video.requestVideoFrameCallback(onFrame);
        setTimeout(res, 1500);
      });
    } else {
      await new Promise((r) => setTimeout(r, 300));
    }
  } catch { /* playback refused: still seekable on most browsers */ }
  video.pause();
  const d = [];
  for (let i = 1; i < times.length; i++) { const x = times[i] - times[i - 1]; if (x > 0.0005 && x < 0.2) d.push(x); }
  if (d.length >= 4) {
    const fps = 1 / median(d);
    const common = [24, 25, 30, 48, 50, 60, 120, 240, 480, 960];
    return common.reduce((a, b) => (Math.abs(b - fps) < Math.abs(a - fps) ? b : a));
  }
  return 30; // how iPhone shares slo-mo
}

function seek(video, t) {
  return new Promise((res) => {
    let to;
    const done = () => { clearTimeout(to); video.removeEventListener('seeked', done); res(true); };
    to = setTimeout(() => { video.removeEventListener('seeked', done); res(false); }, 2500);
    video.addEventListener('seeked', done);
    video.currentTime = Math.min(t, Math.max(0, video.duration - 0.0005));
  });
}

// Per-zone light signal: mean of the brightest 10% of per-pixel gains over the background, so a
// small bright patch (lens left on, dim room) still registers as the shutter opening.
function zoneSignals(lum, cw, ch, orientation) {
  const n = lum.length; const P = cw * ch;
  const base = new Float32Array(P);
  const stride = Math.max(1, Math.floor(n / 300));
  const col = [];
  for (let i = 0; i < P; i++) {
    col.length = 0;
    for (let k = 0; k < n; k += stride) col.push(lum[k][i]);
    base[i] = median(col);
  }
  const zoneOf = new Uint8Array(P);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    zoneOf[y * cw + x] = orientation === 'vertical' ? Math.min(2, Math.floor((y / ch) * 3)) : Math.min(2, Math.floor((x / cw) * 3));
  }
  const zones = [[], [], []];
  const buf = [[], [], []];
  for (let k = 0; k < n; k++) {
    buf[0].length = 0; buf[1].length = 0; buf[2].length = 0;
    const L = lum[k];
    for (let i = 0; i < P; i++) buf[zoneOf[i]].push(Math.max(0, L[i] - base[i]));
    for (let z = 0; z < 3; z++) {
      const a = buf[z].sort((p, q) => q - p);
      const top = Math.max(1, Math.round(a.length * 0.1));
      let s = 0; for (let j = 0; j < top; j++) s += a[j];
      zones[z].push(s / top);
    }
  }
  // Even light means most of each zone brightens when open; a lamp spot lights only a few pixels.
  const evenness = (first, last) => {
    let lit = 0; let tot = 0;
    for (let k = first; k <= last; k++) {
      const L = lum[k];
      let peak = 0; for (let i = 0; i < P; i++) peak = Math.max(peak, L[i] - base[i]);
      for (let i = 0; i < P; i++) { tot++; if (L[i] - base[i] > peak * 0.4) lit++; }
    }
    return tot > 0 && lit / tot < 0.15;
  };
  return { zones, evenness };
}

function median(a) { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)] || 0; }

export function evaluate(zones, fps, dialedS) {
  const n = zones[0].length;
  const base = zones.map(median);
  const deltas = zones.map((z, i) => z.map((v) => v - base[i]));
  const peakDelta = Math.max(...deltas.map((d) => Math.max(...d)));
  if (!(peakDelta > 15)) return { found: false, n }; // below this it is flicker or noise, not an open gate
  // Light flicker and exposure drift jitter frame to frame; a real opening stands far above it.
  const jitter = median(deltas[1].slice(1).map((v, k) => Math.abs(v - deltas[1][k])));
  if (peakDelta < 10 * Math.max(jitter, 0.5)) return { found: false, n, dim: true };

  const thr = peakDelta * 0.5;
  const open = deltas.map((d) => d.map((v) => v > thr));
  const anyOpen = [];
  for (let k = 0; k < n; k++) if (open[0][k] || open[1][k] || open[2][k]) anyOpen.push(k);
  const first = anyOpen[0]; const last = anyOpen[anyOpen.length - 1];
  const openFrames = anyOpen.length;

  // Per-zone exposure in frames: integrated light / full-open brightness.
  const zoneOpen = open.map((o) => o.filter(Boolean).length);
  const full = (() => {
    const c = deltas[1].filter((v) => v > thr);
    return c.length >= 3 ? median(c) : peakDelta;
  })();
  const integ = deltas.map((d) => d.reduce((acc, v, k) => (k >= first - 2 && k <= last + 2 ? acc + Math.max(0, Math.min(1.2, v / full)) : acc), 0));
  const frameS = 1 / fps;
  const centerFrames = integ[1];
  const resolved = zoneOpen[1] >= 3 && dialedS >= frameS * 2.5;
  const ms = centerFrames * frameS * 1000;
  const err = resolved ? stopError(ms / 1000, dialedS) : NaN;
  const maxI = Math.max(...integ); const minI = Math.min(...integ);
  // More than half a stop less light on one side of the gate means the slit is closing as it travels.
  const capping = zoneOpen.some((z) => z === 0) || (maxI > 0 && Math.log2(Math.max(minI, 1e-3) / maxI) < -0.5);

  let stripFrames = [];
  const a = Math.max(0, first - 2); const b = Math.min(n - 1, last + 2);
  const count = b - a + 1;
  if (count <= 15) for (let k = a; k <= b; k++) stripFrames.push(k);
  else for (let j = 0; j < 15; j++) stripFrames.push(Math.round(a + (j * (count - 1)) / 14));
  stripFrames = [...new Set(stripFrames)];

  return {
    found: true, n, openFrames, zoneOpen, integ, resolved, ms, err, capping, first, last, stripFrames,
    openSet: new Set(anyOpen), deltas, peakDelta, frameMs: frameS * 1000,
  };
}

async function thumbs(video, frames, fileFps) {
  const cv = document.createElement('canvas');
  cv.width = 168; cv.height = 112;
  const g = cv.getContext('2d');
  const out = [];
  for (const k of frames) {
    await seek(video, (k + 0.5) / fileFps);
    g.drawImage(video, 0, 0, cv.width, cv.height);
    out.push({ k, src: cv.toDataURL('image/jpeg', 0.7) });
  }
  return out;
}

function resultHTML(r) {
  if (!r.found) {
    return `
      <div class="notice red">${r.dim ? 'The light in this clip flickers or drifts about as much as it changes, so the shutter opening can\'t be picked out. ' : 'No clear shutter opening was found. '}The gate needs to light up brightly: take the lens off, point the open back at a window or a white screen, and fire in the middle of the recording, not in the first or last half second.</div>
      <button class="btn block" data-act="again">Try another clip</button>`;
  }
  const g = r.resolved ? grade(r.err) : '';
  const zl = st.orientation === 'vertical' ? ['Top', 'Center', 'Bottom'] : ['Left', 'Center', 'Right'];
  return `
    <div class="readout">
      <div><div class="label">Open frames</div><div class="v num">${r.openFrames}</div></div>
      <div><div class="label">Speed</div><div class="v num">${r.resolved ? formatSpeed(r.ms / 1000) : '&lt;1 fr'}</div></div>
      <div><div class="label">Error</div><div class="v num ${g}">${r.resolved ? formatStops(r.err) : '—'}</div></div>
    </div>
    <div class="muted small">File plays at ${Math.round(r.fileFps)} fps${r.slowed ? ` (slowed down): each frame is 1/${st.fps} s of real time` : ''}.</div>
    ${r.uneven ? '<div class="notice">The light reached only part of the gate (lens on or a lamp in view), so timing comes from the bright area and capping can\'t be judged. For a capping check, remove the lens and point the gate at an even, bright light.</div>' : r.capping
      ? '<div class="notice red"><b>Capping suspected.</b> One side of the gate received much less light than the other, so the curtains are closing the slit as they travel.</div>'
      : '<div class="badge ok">No capping detected</div>'}
    ${!r.resolved ? '<div class="notice">This speed is faster than the clip can time. The result is a capping check only.</div>' : ''}
    ${r.truncated ? `<div class="notice">Only the first ${MAX_FRAMES} frames were read. Trim the clip around the shutter firing for a complete result.</div>` : ''}
    <div class="zones">
      ${zl.map((l, i) => `<div class="panel" style="padding:10px;text-align:center"><div class="label">${l}</div><div class="num" style="font-size:20px">${r.integ[i].toFixed(1)}</div><div class="muted small">frames of light</div></div>`).join('')}
    </div>
    <div class="scope"><canvas id="sm-chart" style="height:120px"></canvas></div>
    ${r.thumbs ? `<div><span class="label">Filmstrip</span><div class="filmstrip" style="margin-top:8px">
      ${r.thumbs.map((t) => `<figure class="${r.openSet.has(t.k) ? 'open' : ''}"><img src="${t.src}" alt="Frame ${t.k}"><figcaption>${((t.k - r.first) * r.frameMs).toFixed(1)} ms</figcaption></figure>`).join('')}
    </div></div>` : ''}
    <div class="grid2">
      <button class="btn" data-act="again">New clip</button>
      <button class="btn primary" data-act="save">Save ${esc(st.speed)}</button>
    </div>`;
}

function drawChart(canvas, r) {
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.clientWidth; const H = canvas.clientHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const a = Math.max(0, r.first - 10); const b = Math.min(r.n - 1, r.last + 10);
  const x = (k) => ((k - a) / Math.max(1, b - a)) * (W - 8) + 4;
  const y = (v) => H - 14 - Math.max(0, v / r.peakDelta) * (H - 24);
  const colors = ['#8c8c88', '#ffffff', '#d7192f'];
  r.deltas.forEach((d, z) => {
    g.strokeStyle = colors[z]; g.lineWidth = z === 1 ? 1.75 : 1.25; g.beginPath();
    for (let k = a; k <= b; k++) { if (k === a) g.moveTo(x(k), y(d[k])); else g.lineTo(x(k), y(d[k])); }
    g.stroke();
  });
  g.fillStyle = '#6d6d68'; g.font = '10px Helvetica Neue, Arial';
  g.fillText('LUMINANCE BY ZONE · GREY / WHITE / RED', 6, H - 2);
}
