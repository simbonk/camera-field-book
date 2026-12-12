import { esc, $, $$, icon, toast } from '../ui.js';
import { verdictOf } from '../tests.js';
import { formatSpeed } from '../analysis.js';
import { mountMeter } from './meter.js';

const SCENES = [
  { ev: 15, name: 'Bright sun', note: 'Hard shadows' },
  { ev: 14, name: 'Hazy sun', note: 'Soft shadows' },
  { ev: 13, name: 'Cloudy bright', note: 'No shadows' },
  { ev: 12, name: 'Open shade', note: 'Shade on a sunny day' },
  { ev: 10, name: 'Overcast dull', note: 'Heavy cloud' },
  { ev: 7.5, name: 'Indoor store', note: 'EV 7–8, bright retail' },
  { ev: 6, name: 'Home interior', note: 'Lamps, evening' },
  { ev: 4, name: 'Candle-lit', note: 'Dim room' },
];
const ISOS = [25, 50, 64, 100, 125, 160, 200, 400, 800, 1600, 3200];
const APERTURES = [1.4, 2, 2.8, 4, 5.6, 8, 11, 16, 22];
const SPEEDS = [1, 1 / 2, 1 / 4, 1 / 8, 1 / 15, 1 / 30, 1 / 60, 1 / 125, 1 / 250, 1 / 500, 1 / 1000, 1 / 2000, 1 / 4000, 1 / 8000];

const ev = { scene: 15, iso: 100, ap: 16, t: 1 / 125, driver: 'ap', camera: null };

export function renderTools(root, ctx = {}) {
  let closeOverlay = null;
  let stopMeter = null;
  let measured = null;

  const inSession = ctx.session && !ctx.quick && !ctx.testMode;
  const toolsBase = ctx.quick ? '#/quick/tools' : ctx.session ? `#/s/${ctx.session.sessionId}/tools` : '#/quick/tools';
  const pill = (kind) => {
    const v = verdictOf(ctx.session, kind);
    if (v === 'na') return '<span class="vd">N/A</span>';
    return v ? `<span class="vd ${v === 'pass' ? 'ok' : 'bad'}">${v === 'pass' ? 'Pass' : 'Fail'}</span>` : '<span class="vd">Not run</span>';
  };
  const leaveSub = () => { if (stopMeter) { stopMeter(); stopMeter = null; } };

  const home = () => {
    leaveSub();
    root.innerHTML = `
      ${inSession ? `<a class="tool-tile" href="#/s/${ctx.session.sessionId}/test/shutter?back=tools">${icon('shutter')}<div class="grow"><h3>Shutter test</h3><div class="muted small">Time the shutter by sound or slow-mo</div></div>${pill('shutter')}</a>` : ''}
      ${inSession ? `<a class="tool-tile" href="#/s/${ctx.session.sessionId}/test/meter?back=tools">${icon('meter')}<div class="grow"><h3>Light meter test</h3><div class="muted small">Meter from a photo and compare the camera</div></div>${pill('meter')}</a>` : `<a class="tool-tile" href="${toolsBase}?open=meter">${icon('meter')}<div><h3>Light meter test</h3><div class="muted small">Meter from a photo and compare the camera</div></div></a>`}
      <button class="tool-tile" data-tool="light">${icon('sun')}<div><h3>Light table</h3><div class="muted small">Full-screen white for haze, fungus and capping checks</div></div></button>
      <a class="tool-tile" href="${toolsBase}?open=ev">${icon('ev')}<div><h3>EV reference</h3><div class="muted small">Sanity-check the camera's meter against known scenes</div></div></a>
      <button class="tool-tile" data-tool="loupe">${icon('loupe')}<div><h3>Inspection loupe</h3><div class="muted small">Rear camera at max zoom with contrast and invert</div></div></button>`;
    $$('[data-tool]', root).forEach((b) => b.addEventListener('click', () => {
      const t = b.dataset.tool;
      if (t === 'light') closeOverlay = lightTable();
      if (t === 'loupe') closeOverlay = loupe();
    }));
  };

  // Shared shell: header block (scene presets or the light meter) + exposure calculator.
  const evView = (mode) => {
    root.innerHTML = `
      <div id="ev-head"></div>
      <div id="ev-calc"></div>`;
    const head = $('#ev-head', root);
    const calcHost = $('#ev-calc', root);
    if (mode === 'meter') {
      measured = null;
      stopMeter = mountMeter(head, SCENES, (v) => {
        const first = measured == null;
        measured = v; calc(calcHost, mode);
        if (first) calcHost.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } else {
      const drawPresets = () => {
        head.innerHTML = `
          <div class="label" style="margin:4px 0 8px">Scene</div>
          <div class="pills" role="group" aria-label="Scene">
            ${SCENES.map((sc) => `<button data-scene="${sc.ev}" aria-pressed="${ev.scene === sc.ev}"><b>EV ${sc.ev === 7.5 ? '7–8' : sc.ev}</b><span>${esc(sc.name)}</span></button>`).join('')}
          </div>`;
        $$('[data-scene]', head).forEach((b) => b.addEventListener('click', () => {
          ev.scene = Number(b.dataset.scene);
          $$('[data-scene]', head).forEach((x) => x.setAttribute('aria-pressed', x === b));
          calc(calcHost, mode);
        }));
      };
      drawPresets();
    }
    calc(calcHost, mode);
  };

  // Linked exposure dials: ISO, aperture and shutter always multiply out to the reading.
  // Moving the aperture makes the shutter the solved value, and moving the shutter makes the aperture the solved one; ISO re-solves whichever is solved.
  const calc = (host, mode) => {
    const ev100 = mode === 'meter' ? measured : ev.scene;
    if (ev100 == null) {
      host.innerHTML = '<p class="muted small" style="text-align:center;margin-top:14px">Upload a photo or choose the light to see the settings.</p>';
      return;
    }
    const nearestIdx = (list, v) => list.reduce((bi, x, i) => (Math.abs(Math.log2(x / v)) < Math.abs(Math.log2(list[bi] / v)) ? i : bi), 0);
    const apLabel = (N) => `f/${N < 10 ? (Math.round(N * 10) / 10).toString() : Math.round(N)}`;
    const evAt = () => ev100 + Math.log2(ev.iso / 100);
    // exact values, kept continuous; the slider shows the nearest marked stop
    const solve = () => {
      const E = Math.pow(2, evAt());
      if (ev.driver === 'ap') ev.t = (ev.ap * ev.ap) / E;
      else ev.ap = Math.sqrt(ev.t * E);
    };
    solve();

    const dial = (key, label, list, fmt, idx) => `
      <div class="dial" data-dial="${key}">
        <div class="dial-head"><span class="label">${label}</span><span class="dial-tag"></span><b class="dial-v num"></b></div>
        <input type="range" min="0" max="${list.length - 1}" step="1" value="${idx}" data-k="${key}" aria-label="${label}">
        <div class="dial-scale">${list.map((v, i) => `<span style="left:${(i / (list.length - 1)) * 100}%">${i % (list.length > 10 ? 2 : 1) === 0 ? fmt(v) : ''}</span>`).join('')}</div>
      </div>`;

    host.innerHTML = `
      <div class="panel stack" style="margin-top:14px">
        <div class="setting-row">
          <div><div class="label">ISO</div><div class="sv num" id="o-iso"></div></div>
          <div><div class="label">Aperture</div><div class="sv num" id="o-ap"></div></div>
          <div><div class="label">Shutter</div><div class="sv num" id="o-t"></div></div>
        </div>
        <div class="muted small num" id="o-note" style="text-align:center"></div>
        ${dial('iso', 'Film ISO', ISOS, (v) => v, ISOS.indexOf(ev.iso))}
        ${dial('ap', 'Aperture', APERTURES, (v) => v, nearestIdx(APERTURES, ev.ap))}
        ${dial('t', 'Shutter', SPEEDS, (v) => formatSpeed(v).replace('1/', ''), nearestIdx(SPEEDS, ev.t))}
        <p class="muted small" style="margin:0">Slide any one and the others follow, so every combination shown is the same exposure. The value marked <b>set by meter</b> is the one being worked out.</p>
      </div>
      <div class="panel section">
        <span class="label">Compare with the camera</span>
        <p class="muted small" style="margin:6px 0 8px">Set the camera to the ISO and aperture above, and pick the shutter speed its meter asks for.</p>
        <select class="input" data-act="camera">
          <option value="">Not compared</option>
          ${SPEEDS.map((v) => `<option value="${v}" ${ev.camera === v ? 'selected' : ''}>${formatSpeed(v)}</option>`).join('')}
        </select>
        <div id="o-cmp"></div>
      </div>`;

    const update = (moved) => {
      solve();
      $('#o-iso', host).textContent = ev.iso;
      $('#o-ap', host).textContent = apLabel(ev.ap);
      $('#o-t', host).textContent = formatSpeed(ev.t);
      const tNear = SPEEDS[nearestIdx(SPEEDS, ev.t)]; const aNear = APERTURES[nearestIdx(APERTURES, ev.ap)];
      const out = ev.t > 1.5 || ev.t < 1 / 8000 || ev.ap < 1.2 || ev.ap > 32;
      $('#o-note', host).innerHTML = `EV ${evAt().toFixed(1)} at ISO ${ev.iso} · nearest on the dials: ${apLabel(aNear)} at ${formatSpeed(tNear)}`
        + (out ? '<div style="color:var(--amber);margin-top:4px">Outside the usual range. Change the ISO or the other setting.</div>' : '');
      const solvedKey = ev.driver === 'ap' ? 't' : 'ap';
      $$('.dial', host).forEach((d) => {
        const k = d.dataset.dial;
        d.classList.toggle('solved', k === solvedKey);
        $('.dial-tag', d).textContent = k === solvedKey ? 'set by meter' : '';
        $('.dial-v', d).textContent = k === 'iso' ? ev.iso : k === 'ap' ? apLabel(ev.ap) : formatSpeed(ev.t);
        if (k !== moved) {
          const inp = $('input', d);
          inp.value = k === 'iso' ? ISOS.indexOf(ev.iso) : k === 'ap' ? nearestIdx(APERTURES, ev.ap) : nearestIdx(SPEEDS, ev.t);
        }
      });
      const cmp = $('#o-cmp', host);
      if (ev.camera == null) { cmp.innerHTML = ''; return; }
      const diff = Math.log2(ev.camera / ev.t); // + means the camera gives more light
      const canSave = ctx.session && !ctx.quick && ctx.onTestSaved;
      cmp.innerHTML = `<div class="status-big ${Math.abs(diff) <= 1 ? '' : 'live'}" style="margin-top:10px">${Math.abs(diff) <= 0.4 ? 'Meter agrees' : `Camera ${diff > 0 ? 'over' : 'under'}exposes by ${Math.abs(diff).toFixed(1)} EV`}</div>
        <p class="muted small" style="text-align:center">${Math.abs(diff) <= 1 ? 'Within ±1 stop: the meter is sane.' : 'More than a stop out: suspect the meter, battery voltage or resistor ring.'}</p>
        ${canSave ? '<button class="btn primary block" data-act="save-reading">Save this reading</button>' : ''}`;
      $('[data-act="save-reading"]', cmp)?.addEventListener('click', async () => {
        const s = ctx.session;
        s.meterTests = s.meterTests || [];
        s.meterTests.push({ at: new Date().toISOString(), ev100: Math.round(ev100 * 10) / 10, iso: ev.iso, ap: ev.ap, phoneT: ev.t, cameraT: ev.camera, diff: +diff.toFixed(2) });
        await ctx.onTestSaved('meter');
        toast('Reading saved');
      });
    };

    $$('input[type="range"]', host).forEach((inp) => inp.addEventListener('input', () => {
      const k = inp.dataset.k; const i = Number(inp.value);
      if (k === 'iso') ev.iso = ISOS[i];
      else if (k === 'ap') { ev.ap = APERTURES[i]; ev.driver = 'ap'; }
      else { ev.t = SPEEDS[i]; ev.driver = 't'; }
      update(k);
    }));
    $('[data-act="camera"]', host).addEventListener('change', (e) => { ev.camera = e.target.value ? Number(e.target.value) : null; update(); });
    update();
  };

  home();
  if (ctx.open === 'light') closeOverlay = lightTable();
  else if (ctx.open === 'loupe') closeOverlay = loupe();
  else if (ctx.open === 'ev') evView('ref');
  else if (ctx.open === 'meter') evView('meter');
  return () => { leaveSub(); if (closeOverlay) closeOverlay(); };
}

async function wakeLock() {
  try { return await navigator.wakeLock?.request('screen'); } catch { return null; }
}

export function lightTable() {
  const el = document.createElement('div');
  el.className = 'fullscreen';
  el.innerHTML = '<button class="close-x" aria-label="Close light table">×</button><div class="hint-pill">Brightness to max · double-tap to close</div>';
  document.body.append(el);
  let lock = null;
  wakeLock().then((l) => { lock = l; });
  el.requestFullscreen?.().catch(() => {});
  const pill = $('.hint-pill', el);
  setTimeout(() => { pill.style.opacity = '0'; }, 2000);
  setTimeout(() => { pill.hidden = true; }, 2800);
  let last = 0;
  const close = () => {
    el.remove();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    lock?.release?.();
  };
  $('.close-x', el).addEventListener('click', (e) => { e.stopPropagation(); close(); });
  el.addEventListener('pointerup', () => {
    const now = Date.now();
    if (now - last < 400) close();
    last = now;
  });
  return close;
}

export function loupe() {
  const el = document.createElement('div');
  el.className = 'loupe';
  el.innerHTML = `
    <div class="vid"><video autoplay playsinline muted></video><canvas class="hidden"></canvas><div class="reticle"></div></div>
    <div class="bar">
      <button data-t="contrast" aria-pressed="false">Contrast</button>
      <button data-t="invert" aria-pressed="false">Invert</button>
      <button data-t="torch" aria-pressed="false">Light</button>
      <button data-t="freeze" aria-pressed="false">Freeze</button>
      <button data-t="close">Close</button>
    </div>`;
  document.body.append(el);
  const video = $('video', el); const canvas = $('canvas', el);
  const flags = { contrast: false, invert: false, torch: false, freeze: false };
  let stream = null; let track = null; let cssZoom = 1;
  function close() {
    stream?.getTracks().forEach((t) => t.stop());
    el.remove();
  }

  const applyFilter = () => {
    const f = `${flags.contrast ? 'contrast(1.9) grayscale(0.6) ' : ''}${flags.invert ? 'invert(1)' : ''}`.trim() || 'none';
    video.style.filter = f; canvas.style.filter = f;
    video.style.transform = canvas.style.transform = `scale(${cssZoom})`;
  };

  (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      video.srcObject = stream;
      track = stream.getVideoTracks()[0];
      const caps = track.getCapabilities ? track.getCapabilities() : {};
      if (caps.zoom) {
        await track.applyConstraints({ advanced: [{ zoom: caps.zoom.max }] }).catch(() => { cssZoom = 3; });
      } else cssZoom = 3;
      if (!caps.torch) $('[data-t="torch"]', el).disabled = true;
      applyFilter();
    } catch (e) {
      toast(e.name === 'NotAllowedError' ? 'Camera permission was refused' : 'No camera available');
      close();
    }
  })();

  $$('[data-t]', el).forEach((b) => b.addEventListener('click', async () => {
    const t = b.dataset.t;
    if (t === 'close') return close();
    flags[t] = !flags[t];
    b.setAttribute('aria-pressed', flags[t]);
    if (t === 'torch') await track?.applyConstraints({ advanced: [{ torch: flags.torch }] }).catch(() => toast('Light not supported'));
    if (t === 'freeze') {
      if (flags.freeze) {
        canvas.width = video.videoWidth; canvas.height = video.videoHeight;
        canvas.getContext('2d').drawImage(video, 0, 0);
        canvas.classList.remove('hidden');
      } else canvas.classList.add('hidden');
    }
    applyFilter();
  }));
  return close;
}
