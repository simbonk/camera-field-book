// Mode B: ephemeral slow-motion video analyser. The clip never leaves RAM and its
// object URL is revoked as soon as the analysis finishes.
import { SLOWMO_SPEEDS, speedToSeconds, formatSpeed, stopError, formatStops, grade } from '../analysis.js';
import { esc, $, $$, icon, toast } from '../ui.js';

const PRESETS = [
  { id: 'iphone-240', label: 'iPhone 1080p · 240 fps', fps: 240 },
  { id: 'iphone-120', label: 'iPhone 4K · 120 fps', fps: 120 },
  { id: 'android-240', label: 'Android · 240 fps', fps: 240 },
  { id: 'android-480', label: 'Android · 480 fps', fps: 480 },
  { id: 'android-960', label: 'Android · 960 fps', fps: 960 },
  { id: 'custom', label: 'Custom FPS', fps: 240 },
];
const MAX_FRAMES = 2400;
const st = { preset: 'iphone-240', fps: 240, stretched: false, playFps: 30, speed: '1/250', orientation: null };

export function renderSlowmo(root, ctx, onSaved) {
  const { session: s, profile: p } = ctx;
  if (!st.orientation) st.orientation = p.shutterOrientation || 'horizontal';
  let busy = null;
  let result = null;
  let cancelled = false;

  const render = () => {
    const frameMs = 1000 / st.fps;
    root.innerHTML = `
      <div class="panel">
        <span class="label">Capture</span>
        <ol class="steps" style="margin-top:12px">
          <li>Open the camera back and remove the lens.</li>
          <li>Point the open film gate at a bright, even light: a window, overcast sky, or a second phone's white screen.</li>
          <li>In your phone's Camera app, choose Slo-Mo and record while firing the shutter at the speed below.</li>
          <li>Come back here and choose the clip. Trim it to a few seconds first for a faster result.</li>
        </ol>
      </div>
      <div class="stack section">
        <label class="field"><span class="label">Phone / frame rate</span>
          <select class="input" data-f="preset">${PRESETS.map((x) => `<option value="${x.id}" ${st.preset === x.id ? 'selected' : ''}>${x.label}</option>`).join('')}</select>
        </label>
        ${st.preset === 'custom' ? `
        <label class="field"><span class="label">Capture FPS</span><input class="input num" data-f="fps" inputmode="numeric" value="${st.fps}"></label>` : ''}
        <div class="field"><span class="label">Clip timing</span>
          <div class="seg">
            <button data-stretch="0" aria-pressed="${!st.stretched}">Real-time file</button>
            <button data-stretch="1" aria-pressed="${st.stretched}">Slowed-down file</button>
          </div>
          <p class="muted small">Pick "slowed-down" if the saved clip plays back slow everywhere (common on Android 480/960 fps).</p>
        </div>
        ${st.stretched ? `<label class="field"><span class="label">File playback FPS</span><input class="input num" data-f="playFps" inputmode="numeric" value="${st.playFps}"></label>` : ''}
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
      else if (k === 'fps' || k === 'playFps') st[k] = Math.max(1, parseFloat(el.value) || st[k]);
      else st[k] = el.value;
      result = null;
      render();
    }));
    $$('[data-stretch]', root).forEach((b) => b.addEventListener('click', () => { st.stretched = b.dataset.stretch === '1'; render(); }));
    stage();
  };

  const stage = () => {
    const el = $('#sm-stage', root);
    if (busy) {
      el.innerHTML = `
        <div class="panel stack">
          <div class="status-big">Reading frames · <span class="num" id="sm-pct">0%</span></div>
          <div class="meter"><i id="sm-bar"></i></div>
          <button class="btn block" data-act="cancel">Cancel</button>
        </div>`;
      $('[data-act="cancel"]', el).addEventListener('click', () => { cancelled = true; });
      return;
    }
    if (result) { el.innerHTML = resultHTML(result); bindResult(el); return; }
    el.innerHTML = `
      <label class="btn primary block">${icon('film')} Choose slow-mo clip
        <input type="file" accept="video/*" hidden data-act="file">
      </label>
      <p class="muted small" style="text-align:center">The video is analysed on this phone and discarded right away.</p>`;
    $('[data-act="file"]', el).addEventListener('change', (e) => { const f = e.target.files[0]; if (f) analyse(f); });
  };

  async function analyse(file) {
    cancelled = false;
    busy = true;
    stage();
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true; video.playsInline = true; video.preload = 'auto';
    video.src = url;
    try {
      await new Promise((res, rej) => { video.onloadeddata = res; video.onerror = () => rej(new Error('This video format could not be decoded by the browser.')); });
      const fileFps = st.stretched ? st.playFps : st.fps;
      let frames = Math.floor(video.duration * fileFps);
      let truncated = false;
      if (frames > MAX_FRAMES) { frames = MAX_FRAMES; truncated = true; }
      const cw = 48; const ch = 32;
      const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
      const g = cv.getContext('2d', { willReadFrequently: true });
      const zones = [[], [], []];
      for (let k = 0; k < frames; k++) {
        if (cancelled) throw new Error('cancelled');
        await seek(video, (k + 0.5) / fileFps);
        g.drawImage(video, 0, 0, cw, ch);
        const d = g.getImageData(0, 0, cw, ch).data;
        const sums = [0, 0, 0]; const cnt = [0, 0, 0];
        for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
          const i = (y * cw + x) * 4;
          const L = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
          const z = st.orientation === 'vertical' ? Math.min(2, Math.floor((y / ch) * 3)) : Math.min(2, Math.floor((x / cw) * 3));
          sums[z] += L; cnt[z]++;
        }
        for (let z = 0; z < 3; z++) zones[z].push(sums[z] / cnt[z]);
        if (k % 8 === 0) {
          const pct = Math.round((k / frames) * 100);
          const a = $('#sm-pct'); const b = $('#sm-bar');
          if (a) a.textContent = `${pct}%`; if (b) b.style.width = `${pct}%`;
        }
      }
      const r = evaluate(zones, st.fps, speedToSeconds(st.speed));
      r.truncated = truncated;
      if (r.found) r.thumbs = await thumbs(video, r.stripFrames, fileFps);
      result = r;
    } catch (e) {
      if (e.message !== 'cancelled') toast(e.message || 'Could not read the clip');
    } finally {
      video.removeAttribute('src'); video.load();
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

function seek(video, t) {
  return new Promise((res) => {
    const done = () => { video.removeEventListener('seeked', done); res(); };
    video.addEventListener('seeked', done);
    video.currentTime = Math.min(t, Math.max(0, video.duration - 0.0005));
  });
}

function median(a) { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)] || 0; }

export function evaluate(zones, fps, dialedS) {
  const n = zones[0].length;
  const base = zones.map(median);
  const deltas = zones.map((z, i) => z.map((v) => v - base[i]));
  const peakDelta = Math.max(...deltas.map((d) => Math.max(...d)));
  if (!(peakDelta > 10)) return { found: false, n };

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
      <div class="notice red">No flash of light found in this clip. Make sure the gate faces a bright, even light and the shutter fires during the recording.</div>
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
    ${r.capping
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
