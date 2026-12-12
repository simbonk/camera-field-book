// Phone light meter: estimates scene EV (at ISO 100) from a sample photo's EXIF, or live from
// the rear camera on browsers that allow manual exposure control (Chrome on Android).
// Reflected, centre-weighted, and approximate: the calibration offset absorbs each phone's bias.
import { readExposureExif } from '../exif.js';
import { esc, $, $$, toast } from '../ui.js';
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
import { formatSpeed } from '../analysis.js';

const OFFSET_KEY = 'fb.meterOffset';
const PHONE_F = 1.8; // typical main-camera aperture; any error is absorbed by calibration
const getOffset = () => Number(localStorage.getItem(OFFSET_KEY)) || 0;
const setOffset = (v) => localStorage.setItem(OFFSET_KEY, String(Math.round(v * 10) / 10));

const toLinear = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };

// Centre-weighted mean linear luminance of a drawable.
function centreWeighted(source, w, h) {
  const S = 48;
  const cv = document.createElement('canvas'); cv.width = S; cv.height = S;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const side = Math.min(w, h);
  g.drawImage(source, (w - side) / 2, (h - side) / 2, side, side, 0, 0, S, S);
  const d = g.getImageData(0, 0, S, S).data;
  let sum = 0; let wsum = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (x - S / 2) / (S / 2); const dy = (y - S / 2) / (S / 2);
    const wt = Math.exp(-(dx * dx + dy * dy) * 2.2);
    const i = (y * S + x) * 4;
    const L = 0.2126 * toLinear(d[i]) + 0.7152 * toLinear(d[i + 1]) + 0.0722 * toLinear(d[i + 2]);
    sum += L * wt; wsum += wt;
  }
  return sum / wsum;
}

export function mountMeter(host, scenes, onReading) {
  let raw = null; // uncalibrated EV100
  let source = '';
  let live = null;

  host.innerHTML = `
    <div class="panel stack">
      <div class="ev-big">
        <div class="label">Scene · EV at ISO 100</div>
        <div class="v num" id="m-ev">—</div>
        <div class="muted small" id="m-src">Point at the subject and take a reading</div>
      </div>
      <div class="meter-view hidden" id="m-view"><video playsinline muted autoplay></video><div class="spot"></div></div>
      ${IOS ? `
      <label class="btn primary block">From Photos<input type="file" accept="image/*" hidden data-act="photo"></label>
      <p class="muted small" style="margin:0">iPhone: take the shot in the Camera app, then pick it here. Safari removes the exposure data from photos taken inside a web page, but keeps it for photos in your library.</p>` : `
      <div class="grid2">
        <label class="btn primary">Photo<input type="file" accept="image/*" capture="environment" hidden data-act="photo"></label>
        <button class="btn" data-act="live" aria-pressed="false">Live</button>
      </div>
      <label class="linkbtn small" style="text-align:center">Or pick from your photos<input type="file" accept="image/*" hidden data-act="photo"></label>`}
      <div id="m-msg"></div>
      <label class="field"><span class="label">No photo? Pick the light</span>
        <select class="input" data-act="scene">
          <option value="">Choose the closest scene…</option>
          ${scenes.map((s) => `<option value="${s.ev}">EV ${s.ev === 7.5 ? '7–8' : s.ev} · ${esc(s.name)}</option>`).join('')}
        </select>
      </label>
      <details class="specs">
        <summary class="row"><span class="label grow">Calibration · <span id="m-off" class="num"></span></span><span class="muted small">Adjust</span></summary>
        <div class="stack" style="margin-top:10px">
          <div class="stepper">
            <button data-off="-1" aria-label="Lower offset">−</button>
            <div class="val"><div class="label">Offset</div><div class="v num" id="m-off2"></div></div>
            <button data-off="1" aria-label="Raise offset">+</button>
          </div>
          <label class="field"><span class="label">Or: this scene is known to be</span>
            <select class="input" data-act="known">
              <option value="">Choose…</option>
              ${scenes.map((s) => `<option value="${s.ev}">EV ${s.ev === 7.5 ? '7–8' : s.ev} · ${esc(s.name)}</option>`).join('')}
            </select>
          </label>
          <p class="muted small">Calibrate once per phone against a meter you trust, or use sunny 16: a sunlit scene with hard shadows is EV 15. The offset is saved on this phone.</p>
        </div>
      </details>
      <p class="muted small">Approximate: a reflected, centre-weighted phone reading, about ±1 stop until calibrated. Good for catching a dead or badly-off meter, not a replacement for a handheld one.</p>
    </div>`;

  const show = () => {
    const off = getOffset();
    $('#m-off', host).textContent = `${off >= 0 ? '+' : '−'}${Math.abs(off).toFixed(1)} EV`;
    $('#m-off2', host).textContent = `${off >= 0 ? '+' : '−'}${Math.abs(off).toFixed(1)}`;
    if (raw == null) return;
    const evv = raw + off;
    $('#m-ev', host).textContent = evv.toFixed(1);
    $('#m-src', host).textContent = source;
    onReading(Math.round(evv * 10) / 10);
  };
  const msg = (html, red) => { $('#m-msg', host).innerHTML = html ? `<div class="notice ${red ? 'red' : ''}">${html}</div>` : ''; };

  // ----- Sample photo (works on iOS and Android) -----
  $('[data-act="scene"]', host).addEventListener('change', (e) => {
    if (e.target.value === '') return;
    stopLive(); msg('');
    raw = Number(e.target.value) - getOffset(); // a scene value is already absolute: cancel the phone offset
    source = `Estimated from scene · ${e.target.selectedOptions[0].textContent.replace(/^EV [^·]+· /, '')}`;
    show();
  });

  $$('[data-act="photo"]', host).forEach((inp) => inp.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    stopLive();
    msg('');
    let url;
    try {
      const exif = readExposureExif(await file.arrayBuffer());
      if (!exif || !exif.ExposureTime || !exif.FNumber || !exif.ISO) {
        msg(IOS
          ? 'This photo carries no exposure data. Take the shot in the iPhone Camera app, then pick it with From Photos. Or choose the light from the list below.'
          : 'This photo carries no exposure data, so it cannot be metered. Try the camera button, a fresh photo from your library, or choose the light from the list below.', true);
        return;
      }
      url = URL.createObjectURL(file);
      const img = new Image();
      img.src = url;
      await img.decode();
      const L = centreWeighted(img, img.naturalWidth, img.naturalHeight);
      const tone = Math.max(-2, Math.min(2, Math.log2(Math.max(L, 1e-4) / 0.18)));
      raw = Math.log2((exif.FNumber * exif.FNumber) / exif.ExposureTime) - Math.log2(exif.ISO / 100) + tone;
      source = `Photo · f/${exif.FNumber.toFixed(1)} · ${formatSpeed(exif.ExposureTime)} · ISO ${Math.round(exif.ISO)}`;
      show();
    } catch {
      msg('That image could not be read. Try taking a new photo.', true);
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  }));

  // ----- Live meter (needs manual exposure control) -----
  async function startLive() {
    msg('');
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    } catch (err) {
      msg(err && err.name === 'NotAllowedError' ? 'Camera permission was refused.' : 'No camera available.', true);
      return;
    }
    const track = stream.getVideoTracks()[0];
    const caps = track.getCapabilities ? track.getCapabilities() : {};
    if (!(caps.exposureMode && caps.exposureMode.includes('manual') && caps.exposureTime)) {
      stream.getTracks().forEach((t) => t.stop());
      msg('This browser does not let web apps control camera exposure (iPhone Safari and most desktops), so live metering is not possible. Use Photo instead.');
      return;
    }
    const video = $('#m-view video', host);
    video.srcObject = stream;
    $('#m-view', host).classList.remove('hidden');
    $('[data-act="live"]', host)?.setAttribute('aria-pressed', 'true');

    const tMin = caps.exposureTime.min; const tMax = caps.exposureTime.max; // units of 100 µs
    const isoCaps = caps.iso || null;
    let iso = isoCaps ? Math.max(isoCaps.min, Math.min(isoCaps.max, 100)) : null;
    let t = Math.max(tMin, Math.min(tMax, 100)); // 10 ms
    const apply = () => track.applyConstraints({ advanced: [{ exposureMode: 'manual', exposureTime: t, ...(iso ? { iso } : {}) }] }).catch(() => {});
    await apply();
    let settle = 2; let ema = null;
    live = { stream, timer: setInterval(async () => {
      if (!video.videoWidth) return;
      if (settle > 0) { settle--; return; }
      const L = centreWeighted(video, video.videoWidth, video.videoHeight);
      const s = track.getSettings ? track.getSettings() : {};
      const tNow = s.exposureTime || t; const isoNow = s.iso || iso || 100;
      if ((L < 0.05 || L > 0.5)) {
        const want = t * (0.18 / Math.max(L, 0.005));
        const next = Math.max(tMin, Math.min(tMax, want));
        if (Math.abs(Math.log2(next / t)) > 0.2) { t = next; settle = 2; await apply(); return; }
        if (isoCaps && L < 0.05 && iso < isoCaps.max) { iso = Math.min(isoCaps.max, iso * 4); settle = 2; await apply(); return; }
      }
      const sec = tNow / 10000;
      const val = Math.log2((PHONE_F * PHONE_F) / sec) - Math.log2(isoNow / 100) + Math.log2(Math.max(L, 1e-4) / 0.18);
      ema = ema == null ? val : ema * 0.6 + val * 0.4;
      raw = ema;
      source = `Live · ${formatSpeed(sec)} · ISO ${Math.round(isoNow)}${(L < 0.03 || L > 0.7) ? ' · out of range' : ''}`;
      show();
    }, 350) };
  }
  function stopLive() {
    if (!live) return;
    clearInterval(live.timer);
    live.stream.getTracks().forEach((tr) => tr.stop());
    live = null;
    $('#m-view', host).classList.add('hidden');
    $('[data-act="live"]', host)?.setAttribute('aria-pressed', 'false');
  }
  $('[data-act="live"]', host)?.addEventListener('click', () => (live ? stopLive() : startLive()));

  // ----- Calibration -----
  host.querySelectorAll('[data-off]').forEach((b) => b.addEventListener('click', () => {
    setOffset(getOffset() + Number(b.dataset.off) / 3);
    show();
  }));
  $('[data-act="known"]', host).addEventListener('change', (e) => {
    if (!e.target.value) return;
    if (raw == null) { toast('Take a reading of that scene first'); e.target.value = ''; return; }
    setOffset(Number(e.target.value) - raw);
    e.target.value = '';
    toast('Calibrated');
    show();
  });

  show();
  return stopLive;
}
