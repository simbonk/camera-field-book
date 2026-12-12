import { SensorRig } from '../sensors.js';
import {
  LIVE_SPEEDS, analyseCapture, formatSpeed, stopError, formatStops, grade, signature, synthCapture,
} from '../analysis.js';
import * as store from '../store.js';
import { esc, $, $$, icon, toast } from '../ui.js';
import { renderSlowmo } from './slowmo.js';

const state = { mode: 'live', speed: '1/15' };

export function renderShutter(root, ctx) {
  const { session: s } = ctx;
  if (ctx.baseline) state.mode = 'live';
  else if (ctx.mode === 'slowmo' || ctx.mode === 'live') state.mode = ctx.mode;
  let inner = null;

  const draw = () => {
    if (inner) { inner(); inner = null; }
    root.innerHTML = `
      ${ctx.baseline ? `
        <div class="panel redline small muted">Fire this known-good camera at each speed. Each saved result becomes the ghost trace for this model in future inspections.</div>` : `
      <div class="seg" role="group" aria-label="Test method">
        <button data-mode="live" aria-pressed="${state.mode === 'live'}">Microphone</button>
        <button data-mode="slowmo" aria-pressed="${state.mode === 'slowmo'}">Slow-mo video</button>
      </div>`}
      <div id="mode" style="margin-top:14px"></div>
      <div id="results" class="section"></div>`;
    $$('[data-mode]', root).forEach((b) => b.addEventListener('click', () => { state.mode = b.dataset.mode; draw(); }));
    const modeRoot = $('#mode', root);
    inner = state.mode === 'slowmo'
      ? renderSlowmo(modeRoot, ctx, renderResults)
      : renderLive(modeRoot, ctx, renderResults);
    renderResults();
  };

  const renderResults = () => {
    const el = $('#results', root);
    const tests = s.shutterTests || [];
    if (!tests.length) { el.innerHTML = ''; return; }
    el.innerHTML = `
      <span class="label">Saved results</span>
      <table class="tests">
        <tr><th>Dialed</th><th>Measured</th><th>Error</th><th></th></tr>
        ${tests.map((t, i) => `<tr>
          <td>${esc(t.dialedSpeed)}</td>
          <td>${esc(t.measuredSpeed || '—')} ${t.measuredMs ? `<span class="muted small">${t.measuredMs.toFixed(1)} ms</span>` : ''}</td>
          <td class="${isFinite(t.stopError) ? grade(t.stopError) : ''}">${isFinite(t.stopError) ? formatStops(t.stopError) : '—'}${t.cappingDetected ? ' <span class="badge bad">Cap</span>' : ''}
            <div class="muted small">${t.method === 'slowmo_video' ? 'Slow-mo' : 'Live'} · ${esc(t.confidence)}</div></td>
          <td style="text-align:right"><button class="iconbtn" data-del="${i}" aria-label="Delete result" style="width:44px;height:44px">${icon('trash')}</button></td>
        </tr>`).join('')}
      </table>`;
    $$('[data-del]', el).forEach((b) => b.addEventListener('click', () => {
      s.shutterTests.splice(Number(b.dataset.del), 1);
      ctx.save();
      renderResults();
    }));
  };

  draw();
  return () => { if (inner) inner(); };
}

// ---------------- Mode A: microphone test, one firing per run ----------------
function renderLive(root, ctx, onSaved) {
  const { session: s } = ctx;
  const rig = new SensorRig();
  let phase = 'idle'; // idle | arming | listening | result
  let timers = [];
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };
  let result = null;
  let ghost = null;
  let showGhost = true;
  let manual = false;
  let view = null;
  let errorMsg = '';
  let alive = true;

  const speeds = LIVE_SPEEDS;
  const expectedS = () => speeds.find((x) => x.label === state.speed)?.s || 1 / 15;
  const doneFor = (label) => {
    const t = [...(s.shutterTests || [])].reverse().find((x) => x.dialedSpeed === label && x.method === 'sensor_fusion');
    return t ? grade(t.stopError) : null;
  };

  const render = () => {
    root.innerHTML = `
      <div class="label" style="margin-bottom:8px">Dialed speed</div>
      <div class="speeds">
        ${speeds.map((sp) => {
          const d = doneFor(sp.label);
          return `<button class="speed" data-speed="${sp.label}" aria-pressed="${state.speed === sp.label}">${sp.label}${sp.reference ? '<span class="ref">REF</span>' : ''}${d ? `<span class="done ${d}"></span>` : ''}</button>`;
        }).join('')}
      </div>
      <div id="stage" class="section stack"></div>`;
    $$('[data-speed]', root).forEach((b) => b.addEventListener('click', () => {
      state.speed = b.dataset.speed;
      $$('[data-speed]', root).forEach((x) => x.setAttribute('aria-pressed', x === b));
      if (phase === 'listening') stopListening();
      if (phase === 'result') { phase = 'idle'; result = null; }
      stage();
    }));
    stage();
  };

  const stage = () => {
    const el = $('#stage', root);
    if (!el) return;
    if (phase === 'idle' || phase === 'arming') {
      const ref = speeds.find((x) => x.label === state.speed)?.reference;
      el.innerHTML = `
        <div class="panel">
          <span class="label">Before you start</span>
          <ol class="steps" style="margin-top:12px">
            <li><b>Find a quiet spot.</b> No talking, music or traffic. The app listens for the shutter's two clicks.</li>
            <li><b>Set the camera to ${esc(state.speed)}.</b></li>
            <li><b>Wind the advance lever now</b> so the shutter is cocked. Don't fire yet.</li>
            <li><b>Hold the phone's bottom edge</b> (the microphone) a few centimetres from the camera. Don't rest the camera on the phone.</li>
          </ol>
          ${ref ? '<div class="notice">1/60s is close to the limit of sound timing. Use it as a reference against your baseline, not as a verdict.</div>' : ''}
        </div>
        ${errorMsg ? `<div class="notice red">${esc(errorMsg)}</div>` : ''}
        <button class="btn primary block" data-act="arm" ${phase === 'arming' ? 'disabled' : ''}>${icon('mic')} ${phase === 'arming' ? 'Starting microphone…' : `Ready · listen for ${esc(state.speed)}`}</button>
        <p class="muted small" style="text-align:center;margin:0">It records one firing, then stops by itself.</p>
        <div style="text-align:center"><button class="linkbtn" data-act="practice">Practice with a simulated shutter</button></div>`;
      $('[data-act="arm"]', el).addEventListener('click', arm);
      $('[data-act="practice"]', el).addEventListener('click', practice);
      return;
    }
    if (phase === 'listening') {
      el.innerHTML = `
        <div class="panel stack" style="text-align:center">
          <div class="status-big" id="lst">Hold still · getting ready</div>
          <div class="meter" aria-hidden="true"><i id="lvl"></i></div>
          <div class="muted small" id="lst-sub">Stay quiet for a second.</div>
        </div>
        <button class="btn block" data-act="stop">${icon('x')} Stop</button>`;
      $('[data-act="stop"]', el).addEventListener('click', () => { stopListening(); errorMsg = ''; stage(); });
      rig.onLevel = (pk) => {
        const lvl = $('#lvl');
        if (lvl) lvl.style.width = `${Math.min(100, Math.sqrt(pk) * 140)}%`;
      };
      // the rig ignores the first second (it needs that much buffer), so only say "fire" after it
      timers.push(setTimeout(() => {
        const st = $('#lst'); const sub = $('#lst-sub');
        if (st) { st.textContent = `● Fire the shutter now · ${state.speed}`; st.classList.add('live', 'pulse'); }
        if (sub) sub.textContent = 'Listening for one firing.';
      }, 1100));
      timers.push(setTimeout(() => {
        if (phase !== 'listening') return;
        stopListening();
        errorMsg = "Didn't hear a firing within 30 seconds, so the microphone was turned off. Cock the shutter and try again.";
        stage();
      }, 30000));
      listen();
      return;
    }
    if (phase === 'result' && result) {
      const exp = expectedS();
      const ms = result.endMs - result.startMs;
      const err = stopError(ms / 1000, exp);
      const g = grade(err);
      el.innerHTML = `
        <div class="scope"><canvas id="scope"></canvas></div>
        <div class="row" style="justify-content:space-between">
          <span class="muted small">Drag the white cursors onto the two clicks.</span>
          ${ghost ? `<button class="btn small" data-act="ghost" aria-pressed="${showGhost}">Ghost</button>` : ''}
        </div>
        <div class="readout">
          <div><div class="label">Measured</div><div class="v num" id="r-ms">${ms.toFixed(1)}<span class="small"> ms</span></div></div>
          <div><div class="label">Speed</div><div class="v num" id="r-sp">${formatSpeed(ms / 1000)}</div></div>
          <div><div class="label">Error</div><div class="v num ${g}" id="r-err">${formatStops(err)}</div></div>
        </div>
        <div class="row wrap" style="gap:6px">
          <span class="badge ${result.confidence === 'high' ? 'ok' : result.confidence === 'medium' ? 'warn' : 'bad'}">${manual ? 'Manual' : `${result.confidence} confidence`}</span>
          <span class="badge">SNR ${result.snrDb > 60 ? '>60' : result.snrDb.toFixed(0)} dB</span>
          ${result.practice ? '<span class="badge warn">Simulated</span>' : ''}
        </div>
        ${result.notes.map((n) => `<div class="notice">${esc(n)}</div>`).join('')}
        <div class="grid2">
          <button class="btn" data-act="retake">Retake</button>
          <button class="btn primary" data-act="save" ${result.practice ? 'disabled' : ''}>Save ${esc(state.speed)}</button>
        </div>`;
      $('[data-act="retake"]', el).addEventListener('click', () => { result = null; phase = 'idle'; stage(); });
      $('[data-act="save"]', el).addEventListener('click', save);
      $('[data-act="ghost"]', el)?.addEventListener('click', () => { showGhost = !showGhost; stage(); });
      setupScope();
    }
  };

  async function arm() {
    errorMsg = '';
    phase = 'arming';
    try {
      const p = rig.arm(); // synchronous part runs inside the tap
      stage();
      await p;
      if (!alive) { rig.disarm(); return; }
      if (phase !== 'arming') { rig.disarm(); return; } // stopped while starting
      phase = 'listening';
    } catch (e) {
      rig.disarm();
      phase = 'idle';
      errorMsg = e && e.name === 'NotAllowedError'
        ? 'Microphone permission was refused. Allow it in your browser settings for this site, or use Slow-mo video.'
        : `Could not start sensors: ${e.message || e}`;
    }
    stage();
  }

  function stopListening() {
    clearTimers();
    rig.onLevel = null;
    rig.disarm();
    if (phase === 'listening' || phase === 'arming') phase = 'idle';
  }

  async function listen() {
    const snap = await rig.listen(expectedS(), () => {
      const st = $('#lst'); const sub = $('#lst-sub');
      if (st) { st.textContent = 'Heard it · analysing'; st.classList.remove('pulse'); }
      if (sub) sub.textContent = '';
    });
    if (!snap || !alive || phase !== 'listening') return;
    clearTimers();
    rig.onLevel = null;
    rig.disarm(); // one firing per run: the mic is off before the next wind-on
    onSnapshot(snap);
  }

  async function onSnapshot(snap, practice = false) {
    const res = analyseCapture({ ...snap, expectedS: expectedS() });
    snap.samples = null; // drop raw audio: only the envelope is kept for display
    res.practice = practice;
    result = res;
    manual = false;
    phase = 'result';
    ghost = await store.getBaseline(s.cameraModelId, state.speed).catch(() => null);
    if (navigator.vibrate) navigator.vibrate([30, 60, 30]);
    stage();
  }

  function practice() {
    const c = synthCapture(expectedS(), { noise: 0.008 });
    onSnapshot({ ...c, motion: [] }, true);
  }

  async function save() {
    const exp = expectedS();
    const ms = result.endMs - result.startMs;
    const test = {
      method: 'sensor_fusion',
      dialedSpeed: state.speed,
      measuredMs: +ms.toFixed(2),
      measuredSpeed: formatSpeed(ms / 1000),
      stopError: +stopError(ms / 1000, exp).toFixed(2),
      cappingDetected: false,
      confidence: manual ? 'manual' : result.confidence,
      at: new Date().toISOString(),
    };
    s.shutterTests = s.shutterTests || [];
    s.shutterTests.push(test);
    if (ctx.baseline) {
      s.isBaselineReference = true;
      await store.putBaseline({
        modelId: s.cameraModelId, speed: state.speed, sessionId: s.sessionId, measuredMs: test.measuredMs,
        savedAt: test.at, signature: signature(result.env, result.startMs, Math.max(400, ms * 1.6 + 300)),
      });
    }
    await ctx.save();
    toast(`${state.speed} saved${ctx.baseline ? ' as baseline' : ''}`);
    onSaved();
    // Advance to the next untested speed for one-handed flow.
    const idx = speeds.findIndex((x) => x.label === state.speed);
    const next = speeds.slice(idx + 1).find((x) => !doneFor(x.label));
    if (next) state.speed = next.label;
    result = null;
    phase = 'idle';
    render();
  }

  // ----- Oscilloscope canvas with draggable cursors -----
  function setupScope() {
    const canvas = $('#scope', root);
    if (!canvas) return;
    const r = result;
    const n = r.env.length * r.binMs;
    const dur = r.endMs - r.startMs;
    const pad = Math.max(60, dur * 0.35);
    view = { from: Math.max(0, r.startMs - pad), to: Math.min(n, r.endMs + pad + 40) };
    const peak = Math.max(...r.env) || 1;

    const paint = () => {
      const dpr = window.devicePixelRatio || 1;
      const W = canvas.clientWidth; const H = canvas.clientHeight;
      canvas.width = W * dpr; canvas.height = H * dpr;
      const g = canvas.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      const x = (ms) => ((ms - view.from) / (view.to - view.from)) * W;
      const waveH = H - 40; const mid = 22 + waveH / 2 - 10;

      // Time grid
      const span = view.to - view.from;
      const step = span > 1500 ? 250 : span > 600 ? 100 : span > 250 ? 50 : 10;
      g.font = '10px Helvetica Neue, Arial'; g.fillStyle = '#6d6d68';
      for (let t = Math.ceil(view.from / step) * step; t < view.to; t += step) {
        const px = Math.round(x(t)) + 0.5;
        g.strokeStyle = '#1d1d1d'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(px, 16); g.lineTo(px, H - 22); g.stroke();
        g.fillText(`${Math.round(t - r.startMs)}`, px + 2, 11);
      }
      // Selection
      g.fillStyle = 'rgba(255,255,255,0.07)';
      g.fillRect(x(r.startMs), 16, x(r.endMs) - x(r.startMs), H - 38);

      // Ghost baseline
      if (ghost && showGhost && ghost.signature) {
        const sg = ghost.signature;
        const per = sg.spanMs / sg.bins.length;
        g.strokeStyle = 'rgba(240,168,28,0.75)'; g.lineWidth = 1.25; g.beginPath();
        sg.bins.forEach((v, k) => {
          const px = x(r.startMs - sg.offsetMs + k * per);
          const py = mid - Math.sqrt(v) * (waveH / 2 - 6);
          if (k) g.lineTo(px, py); else g.moveTo(px, py);
        });
        g.stroke();
        const gx = x(r.startMs + ghost.measuredMs);
        g.setLineDash([3, 3]); g.beginPath(); g.moveTo(gx, 16); g.lineTo(gx, H - 22); g.stroke(); g.setLineDash([]);
      }

      // Envelope
      g.strokeStyle = '#d9d9d5'; g.lineWidth = 1;
      g.beginPath();
      for (let px = 0; px < W; px++) {
        const a = Math.floor(view.from + (px / W) * span);
        const b = Math.max(a + 1, Math.floor(view.from + ((px + 1) / W) * span));
        let m = 0;
        for (let i = a; i < b && i < r.env.length; i++) if (r.env[i] > m) m = r.env[i];
        const h = Math.sqrt(m / peak) * (waveH / 2 - 6);
        g.moveTo(px + 0.5, mid - h); g.lineTo(px + 0.5, mid + h + 0.5);
      }
      g.stroke();

      // Vibration markers
      g.fillStyle = '#4a4a46'; g.fillRect(0, H - 20, W, 1);
      if (r.motionWin && r.motionWin.hits) {
        g.fillStyle = '#d7192f';
        r.motionWin.hits.forEach((t) => { const px = x(t * 1000); if (px >= 0 && px <= W) g.fillRect(px - 1.5, H - 18, 3, 12); });
      }
      g.fillStyle = '#6d6d68'; g.textAlign = 'right'; g.fillText('VIBRATION', W - 4, H - 4); g.textAlign = 'left';

      // Cursors
      [['S', r.startMs], ['E', r.endMs]].forEach(([lab, t]) => {
        const px = Math.round(x(t)) + 0.5;
        g.strokeStyle = '#ffffff'; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(px, 16); g.lineTo(px, H - 22); g.stroke();
        g.fillStyle = '#ffffff'; g.fillRect(px - 11, 16, 22, 18);
        g.fillStyle = '#000'; g.font = 'bold 11px Helvetica Neue, Arial'; g.fillText(lab, px - 4, 29);
      });
    };

    let drag = null;
    const toMs = (clientX) => {
      const rc = canvas.getBoundingClientRect();
      return view.from + ((clientX - rc.left) / rc.width) * (view.to - view.from);
    };
    canvas.addEventListener('pointerdown', (e) => {
      const t = toMs(e.clientX);
      drag = Math.abs(t - r.startMs) <= Math.abs(t - r.endMs) ? 'startMs' : 'endMs';
      canvas.setPointerCapture(e.pointerId);
      move(e);
    });
    const move = (e) => {
      if (!drag) return;
      let t = Math.max(view.from, Math.min(view.to, toMs(e.clientX)));
      if (drag === 'startMs') t = Math.min(t, r.endMs - 0.5); else t = Math.max(t, r.startMs + 0.5);
      r[drag] = t;
      manual = true;
      paint(); updateReadout();
    };
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', () => { drag = null; });
    canvas.addEventListener('pointercancel', () => { drag = null; });
    paint();
    window.addEventListener('resize', paint, { once: true });
  }

  function updateReadout() {
    const ms = result.endMs - result.startMs;
    const err = stopError(ms / 1000, expectedS());
    $('#r-ms').innerHTML = `${ms.toFixed(1)}<span class="small"> ms</span>`;
    $('#r-sp').textContent = formatSpeed(ms / 1000);
    const e = $('#r-err');
    e.textContent = formatStops(err);
    e.className = `v num ${grade(err)}`;
    const b = $('#stage .badge');
    if (b) { b.textContent = 'Manual'; b.className = 'badge warn'; }
  }

  render();
  return () => { alive = false; clearTimers(); rig.disarm(); };
}
