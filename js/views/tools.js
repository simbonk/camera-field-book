import { esc, $, $$, icon, toast } from '../ui.js';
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

const ev = { scene: 15, iso: 100, ap: 16, solve: 'shutter', speed: 1 / 125, camera: null };

export function renderTools(root, ctx = {}) {
  let closeOverlay = null;
  let stopMeter = null;
  let measured = null;

  const leaveSub = () => { if (stopMeter) { stopMeter(); stopMeter = null; } };

  const home = () => {
    leaveSub();
    root.innerHTML = `
      <button class="tool-tile" data-tool="meter">${icon('meter')}<div><h3>Light meter</h3><div class="muted small">Meter the scene with your phone and get the settings to compare</div></div></button>
      <button class="tool-tile" data-tool="light">${icon('sun')}<div><h3>Light table</h3><div class="muted small">Full-screen white for haze, fungus and capping checks</div></div></button>
      <button class="tool-tile" data-tool="ev">${icon('ev')}<div><h3>EV reference</h3><div class="muted small">Sanity-check the camera's meter against known scenes</div></div></button>
      <button class="tool-tile" data-tool="loupe">${icon('loupe')}<div><h3>Inspection loupe</h3><div class="muted small">Rear camera at max zoom with contrast and invert</div></div></button>`;
    $$('[data-tool]', root).forEach((b) => b.addEventListener('click', () => {
      const t = b.dataset.tool;
      if (t === 'light') closeOverlay = lightTable();
      if (t === 'loupe') closeOverlay = loupe();
      if (t === 'ev') evView('ref');
      if (t === 'meter') evView('meter');
    }));
  };

  // Shared shell: header block (scene presets or the light meter) + exposure calculator.
  const evView = (mode) => {
    root.innerHTML = `
      <button class="linkbtn" data-act="back">← All tools</button>
      <div id="ev-head"></div>
      <div id="ev-calc"></div>`;
    $('[data-act="back"]', root).addEventListener('click', home);
    const head = $('#ev-head', root);
    const calcHost = $('#ev-calc', root);
    if (mode === 'meter') {
      measured = null;
      stopMeter = mountMeter(head, SCENES, (v) => { measured = v; calc(calcHost, mode); });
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

  const calc = (host, mode) => {
    const ev100 = mode === 'meter' ? measured : ev.scene;
    const solveSeg = `
      <div class="seg" style="margin-top:12px">
        <button data-solve="shutter" aria-pressed="${ev.solve === 'shutter'}">Solve shutter</button>
        <button data-solve="aperture" aria-pressed="${ev.solve === 'aperture'}">Solve aperture</button>
      </div>`;
    if (ev100 == null) {
      host.innerHTML = `${solveSeg}<p class="muted small" style="text-align:center">Take a reading to see the matching settings.</p>`;
      $$('[data-solve]', host).forEach((b) => b.addEventListener('click', () => { ev.solve = b.dataset.solve; ev.camera = null; calc(host, mode); }));
      return;
    }
    const evIso = ev100 + Math.log2(ev.iso / 100);
    let solved; let solvedLabel;
    if (ev.solve === 'shutter') {
      const t = (ev.ap * ev.ap) / Math.pow(2, evIso);
      solved = t; solvedLabel = formatSpeed(t);
    } else {
      const N = Math.sqrt(ev.speed * Math.pow(2, evIso));
      solved = N; solvedLabel = `f/${N < 10 ? N.toFixed(1) : N.toFixed(0)}`;
    }
    const nearest = ev.solve === 'shutter'
      ? SPEEDS.reduce((a, b) => (Math.abs(Math.log2(b / solved)) < Math.abs(Math.log2(a / solved)) ? b : a))
      : APERTURES.reduce((a, b) => (Math.abs(Math.log2(b / solved)) < Math.abs(Math.log2(a / solved)) ? b : a));
    const outOfRange = ev.solve === 'shutter' ? (solved > 1.5 || solved < 1 / 8000) : (solved < 1.2 || solved > 32);
    let diff = null;
    if (ev.camera != null) {
      diff = ev.solve === 'shutter' ? Math.log2(ev.camera / solved) : 2 * Math.log2(solved / ev.camera);
    }
    const stepper = (key, fmt) => `
      <div class="stepper">
        <button data-step="${key}" data-dir="-1" aria-label="Decrease">−</button>
        <div class="val"><div class="label">${key === 'iso' ? 'Film ISO' : key === 'ap' ? 'Aperture' : 'Shutter'}</div><div class="v">${fmt}</div></div>
        <button data-step="${key}" data-dir="1" aria-label="Increase">+</button>
      </div>`;

    host.innerHTML = `
      <div class="ev-big compact" style="margin-top:14px">
        <div class="label">${mode === 'meter' ? 'Suggested' : 'Expected'} ${ev.solve === 'shutter' ? 'shutter' : 'aperture'}</div>
        <div class="v">${solvedLabel}</div>
        <div class="muted small num">nearest marked: ${ev.solve === 'shutter' ? formatSpeed(nearest) : `f/${nearest}`} · EV ${evIso.toFixed(1)} at ISO ${ev.iso}</div>
        ${outOfRange ? '<div class="small" style="color:var(--amber);margin-top:6px">Outside the usual range. Change the aperture, shutter or ISO.</div>' : ''}
      </div>
      ${solveSeg}
      <div class="stack" style="margin-top:12px">
        ${stepper('iso', ev.iso)}
        ${ev.solve === 'shutter' ? stepper('ap', `f/${ev.ap}`) : stepper('speed', formatSpeed(ev.speed))}
      </div>
      <div class="panel section">
        <span class="label">The camera's meter suggests</span>
        <select class="input" data-act="camera" style="margin-top:8px">
          <option value="">Not compared</option>
          ${(ev.solve === 'shutter' ? SPEEDS.map((v) => [v, formatSpeed(v)]) : APERTURES.map((v) => [v, `f/${v}`]))
            .map(([v, l]) => `<option value="${v}" ${ev.camera === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
        ${diff != null ? `<div class="status-big ${Math.abs(diff) <= 1 ? '' : 'live'}" style="margin-top:10px">${Math.abs(diff) <= 0.4 ? 'Meter agrees' : `${diff > 0 ? 'Over' : 'Under'} by ${Math.abs(diff).toFixed(1)} EV`}</div>
        <p class="muted small" style="text-align:center">${Math.abs(diff) <= 1 ? 'Within ±1 stop: the meter is sane.' : 'More than a stop out: suspect the meter, battery voltage or resistor ring.'}</p>` : ''}
      </div>`;

    $$('[data-solve]', host).forEach((b) => b.addEventListener('click', () => { ev.solve = b.dataset.solve; ev.camera = null; calc(host, mode); }));
    $$('[data-step]', host).forEach((b) => b.addEventListener('click', () => {
      const key = b.dataset.step; const dir = Number(b.dataset.dir);
      const list = key === 'iso' ? ISOS : key === 'ap' ? APERTURES : SPEEDS;
      const i = list.indexOf(ev[key]);
      ev[key] = list[Math.max(0, Math.min(list.length - 1, i + dir))];
      calc(host, mode);
    }));
    $('[data-act="camera"]', host).addEventListener('change', (e) => { ev.camera = e.target.value ? Number(e.target.value) : null; calc(host, mode); });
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

function lightTable() {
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

function loupe() {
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
