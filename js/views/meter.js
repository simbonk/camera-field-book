// Phone light meter: estimates scene EV (at ISO 100) from an uploaded photo's EXIF exposure
// plus its centre-weighted brightness, or from a chosen scene when no photo works.
// Reflected, centre-weighted, and approximate: the calibration offset absorbs each phone's bias.
import { readExposureExif } from '../exif.js';
import { esc, $, $$, toast, icon } from '../ui.js';
import { formatSpeed } from '../analysis.js';

const OFFSET_KEY = 'fb.meterOffset';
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

  host.innerHTML = `
    <div class="panel stack">
      <div class="ev-big">
        <div class="label">Scene · EV at ISO 100</div>
        <div class="v num" id="m-ev">—</div>
        <div class="muted small" id="m-src">Point at the subject and take a reading</div>
      </div>
      <label class="btn primary block">${icon('download')} Upload a photo<input type="file" accept="image/*" hidden data-act="photo"></label>
      <p class="muted small" style="margin:0">Take the shot in your phone's Camera app first, then tap Upload and choose <b>Photo Library</b>. Skip <b>Take Photo</b>: iPhone strips the exposure data from those, so they can't be metered.</p>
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
          <p class="muted small">The reading is approximate: reflected, centre-weighted, about ±1 stop until calibrated. Good for catching a dead or badly-off meter, not a replacement for a handheld one.</p>
          <p class="muted small">Calibrate once per phone against a meter you trust, or use sunny 16: a sunlit scene with hard shadows is EV 15. The offset is saved on this phone.</p>
        </div>
      </details>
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
    if (e.target.value === '') return; msg('');
    raw = Number(e.target.value) - getOffset(); // a scene value is already absolute: cancel the phone offset
    source = `Estimated from scene · ${e.target.selectedOptions[0].textContent.replace(/^EV [^·]+· /, '')}`;
    show();
  });

  $$('[data-act="photo"]', host).forEach((inp) => inp.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    msg('');
    let url;
    try {
      const exif = readExposureExif(await file.arrayBuffer());
      if (!exif || !exif.ExposureTime || !exif.FNumber || !exif.ISO) {
        msg(/^image\.(jpe?g|heic)$/i.test(file.name)
          ? 'That photo came from <b>Take Photo</b>, which strips the exposure data. Take the shot in the Camera app, then upload it with <b>Photo Library</b>.'
          : 'This photo has no exposure data. Take a fresh shot in the Camera app and upload it with <b>Photo Library</b>, or choose the light from the list below.', true);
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
      msg('That image could not be read. Try another photo.', true);
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  }));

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
  return () => {};
}
