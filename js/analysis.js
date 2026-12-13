// Pure signal analysis for the dual-sensor shutter test. No DOM access here.

export const LIVE_SPEEDS = [
  { label: '1s', s: 1 },
  { label: '1/2', s: 1 / 2 },
  { label: '1/4', s: 1 / 4 },
  { label: '1/8', s: 1 / 8 },
  { label: '1/15', s: 1 / 15 },
  { label: '1/30', s: 1 / 30 },
  { label: '1/60', s: 1 / 60, reference: true },
];

export const SLOWMO_SPEEDS = ['1/15', '1/30', '1/60', '1/125', '1/250', '1/500', '1/1000', '1/2000', '1/4000', '1/8000'];

export function speedToSeconds(label) {
  const s = String(label).trim().replace(/s$/, '');
  if (s.includes('/')) {
    const [a, b] = s.split('/').map(Number);
    return a / b;
  }
  return Number(s);
}

// 0.0714 s -> "1/14", 0.9 s -> "0.9s"
export function formatSpeed(seconds) {
  if (!isFinite(seconds) || seconds <= 0) return '—';
  if (seconds >= 0.7) return `${seconds >= 10 ? seconds.toFixed(0) : seconds.toFixed(1)}s`;
  return `1/${Math.round(1 / seconds)}`;
}

export function stopError(measuredS, expectedS) {
  return Math.log2(measuredS / expectedS);
}

export function formatStops(e) {
  if (!isFinite(e)) return '—';
  const sign = e > 0.005 ? '+' : e < -0.005 ? '−' : '±';
  return `${sign}${Math.abs(e).toFixed(2)} EV`;
}

// Grade a stop error: within 1/3 stop is fine, within 2/3 is usable, beyond is a fail.
export function grade(e) {
  const a = Math.abs(e);
  if (a <= 0.34) return 'ok';
  if (a <= 0.67) return 'warn';
  return 'bad';
}

function percentile(arr, p) {
  const a = Array.from(arr).sort((x, y) => x - y);
  if (!a.length) return 0;
  return a[Math.min(a.length - 1, Math.max(0, Math.floor(p * (a.length - 1))))];
}

// Peak-hold envelope at 1 bin per `binMs` milliseconds.
export function envelope(samples, sampleRate, binMs = 1) {
  const per = Math.max(1, Math.round((sampleRate * binMs) / 1000));
  const n = Math.floor(samples.length / per);
  const env = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let m = 0;
    const o = i * per;
    for (let j = 0; j < per; j++) {
      const v = Math.abs(samples[o + j]);
      if (v > m) m = v;
    }
    env[i] = m;
  }
  return env;
}

// Find vibration window from accelerometer magnitudes. motion: [{t (s), g}]
export function motionWindow(motion) {
  if (!motion || motion.length < 8) return null;
  const g = motion.map((m) => m.g);
  const med = percentile(g, 0.5);
  const dev = g.map((v) => Math.abs(v - med));
  const mad = percentile(dev, 0.5);
  const th = Math.max(0.12, mad * 6 + 0.05);
  const idx = [];
  dev.forEach((d, i) => { if (d > th) idx.push(i); });
  if (!idx.length) return { found: false, threshold: th };
  return {
    found: true,
    start: motion[idx[0]].t,
    end: motion[idx[idx.length - 1]].t,
    hits: idx.map((i) => motion[i].t),
    threshold: th,
  };
}

/**
 * Analyse a captured buffer.
 * @returns {{env, binMs, startMs, endMs, measuredMs, snrDb, confidence, onsets, motion, notes}}
 */
export function analyseCapture({ samples, sampleRate, motion = [], expectedS, triggerMs = null, baseline = null, emptyMs = 0 }) {
  const binMs = 1;
  // Shutter clicks are sharp and high-pitched; handling thumps, wind and room rumble are low.
  // A first-difference filter keeps the clicks and turns those down before anything is measured.
  const hp = new Float32Array(samples.length);
  for (let i = 1; i < samples.length; i++) hp[i] = samples[i] - samples[i - 1];
  const env = envelope(hp, sampleRate, binMs);
  const n = env.length;
  const expMs = expectedS * 1000;
  // Only look where the shutter can be: around the moment the app heard it, and never in the
  // part of the buffer that hadn't been recorded yet.
  const winLo = Math.max(Math.ceil(emptyMs / binMs) + 10, triggerMs != null ? Math.floor((triggerMs - expMs * 1.5 - 150) / binMs) : 0);
  const winHi = triggerMs != null ? Math.min(n, Math.ceil((triggerMs + expMs * 1.5 + 250) / binMs)) : n;
  const recorded = env.subarray(Math.ceil(emptyMs / binMs));
  // The quiet room measured before GO is the noise floor when there is one.
  const floor = Math.max(1e-5, baseline != null ? Math.min(baseline, percentile(recorded, 0.6)) : percentile(recorded, 0.3));
  const peak = percentile(env.subarray(Math.max(0, winLo), winHi), 1);
  const snrDb = 20 * Math.log10(peak / floor);

  // Onset novelty: rise above the recent mean.
  const look = 8;
  const nov = new Float32Array(n);
  for (let i = look; i < n; i++) {
    let s = 0;
    for (let j = i - look; j < i; j++) s += env[j];
    nov[i] = Math.max(0, env[i] - s / look);
  }
  const novPeak = percentile(nov, 1) || 1;
  const th = Math.max(floor * 3, novPeak * 0.12);
  const onsetGap = 5;
  let onsets = [];
  for (let i = Math.max(look + 1, winLo); i < Math.min(n - 1, winHi); i++) {
    if (nov[i] >= th && nov[i] >= nov[i - 1] && nov[i] >= nov[i + 1]) {
      const last = onsets[onsets.length - 1];
      if (last && i - last.i < onsetGap) {
        if (nov[i] > last.s) { last.i = i; last.s = nov[i]; }
      } else onsets.push({ i, s: nov[i] });
    }
  }

  // Sensor fusion: keep only onsets inside the vibration window.
  const notes = [];
  const mw = motionWindow(motion);
  let gated = false;
  if (mw && mw.found) {
    const lo = (mw.start - 0.25) * 1000;
    const hi = (mw.end + 0.25) * 1000 + expectedS * 1000;
    const inside = onsets.filter((o) => o.i * binMs >= lo && o.i * binMs <= hi);
    if (inside.length) { onsets = inside; gated = true; }
  }

  let startMs = null;
  let endMs = null;
  // Pick the pair of clicks that are both strong and a plausible exposure apart. Scoring by both
  // strengths together stops a loud click from being paired with noise.
  const minGap = Math.max(4, expMs * 0.35);
  const maxGap = expMs * 2.8 + 30;
  let best = null;
  const pairs = [];
  for (let a = 0; a < onsets.length; a++) {
    for (let b = a + 1; b < onsets.length; b++) {
      const gap = (onsets[b].i - onsets[a].i) * binMs;
      if (gap < minGap) continue;
      if (gap > maxGap) break;
      const score = Math.sqrt(onsets[a].s * onsets[b].s) / (1 + 0.6 * Math.abs(Math.log2(gap / expMs)));
      pairs.push({ a: onsets[a], b: onsets[b], score });
    }
  }
  // Among the strong pairs, the earliest wins: the second curtain is often followed by a
  // bounce, which would otherwise pair with it and pass for the exposure.
  if (pairs.length) {
    const top = Math.max(...pairs.map((p) => p.score));
    best = pairs.filter((p) => p.score >= top * 0.5).sort((p, q) => p.a.i - q.a.i || p.b.i - q.b.i)[0];
  }
  if (best) { startMs = best.a.i * binMs; endMs = best.b.i * binMs; }
  else if (onsets.length) {
    const maxS = Math.max(...onsets.map((o) => o.s));
    startMs = (onsets.find((o) => o.s >= maxS * 0.3) || onsets[0]).i * binMs;
  }

  // Refine the two chosen onsets to sample precision (~0.02 ms at 48 kHz).
  const refine = (ms) => {
    const a = Math.max(0, Math.floor(((ms - 4) * sampleRate) / 1000));
    const b = Math.min(samples.length, Math.floor(((ms + 4) * sampleRate) / 1000));
    let pk = 0;
    for (let i = a; i < b; i++) { const v = Math.abs(hp[i]); if (v > pk) pk = v; }
    for (let i = a; i < b; i++) if (Math.abs(hp[i]) >= pk * 0.35) return (i * 1000) / sampleRate;
    return ms;
  };
  if (startMs != null) startMs = refine(startMs);
  if (endMs != null) endMs = refine(endMs);

  let confidence = 'low';
  if (startMs != null && endMs != null) {
    if (snrDb >= 20 && gated) confidence = 'high';
    else if (snrDb >= 12) confidence = 'medium';
  }
  if (snrDb < 12) notes.push('Noisy room: the shutter barely rises above the background. Drag the cursors by hand or use Slow-Mo.');
  if (startMs == null || endMs == null) notes.push('Could not find two shutter clicks. Drag the cursors onto them.');

  // Fallback cursor positions so the user always has something to drag.
  if (startMs == null) startMs = triggerMs != null ? Math.max(0, Math.round(triggerMs - 30)) : Math.round(n * 0.3);
  if (endMs == null) endMs = Math.min(n - 1, Math.round(startMs + expMs));

  return {
    env, binMs, startMs, endMs, measuredMs: endMs - startMs, snrDb,
    confidence, gated, onsets: onsets.map((o) => o.i * binMs), motionWin: mw, notes,
  };
}

// Compact envelope used for baselines and ghost overlays (relative to start cursor).
export function signature(env, startMs, spanMs = 1400, binMs = 1, outBins = 350) {
  const out = new Array(outBins).fill(0);
  const from = Math.max(0, Math.floor(startMs / binMs) - 50);
  const per = spanMs / outBins;
  let peak = 1e-6;
  for (let k = 0; k < outBins; k++) {
    let m = 0;
    const a = from + Math.floor(k * per);
    const b = from + Math.floor((k + 1) * per);
    for (let i = a; i < b && i < env.length; i++) if (env[i] > m) m = env[i];
    out[k] = m;
    if (m > peak) peak = m;
  }
  return { offsetMs: 50, spanMs, bins: out.map((v) => +(v / peak).toFixed(3)) };
}

// Synthetic shutter for the practice mode and for tests.
export function synthCapture(expectedS, { sampleRate = 48000, errStops = (Math.random() - 0.5) * 0.6, noise = 0.01, t0 = 2.0, firstAmp = 0.7, secondAmp = 0.55, bump = null } = {}) {
  const len = Math.round(sampleRate * 5);
  const samples = new Float32Array(len);
  for (let i = 0; i < len; i++) samples[i] = (Math.random() * 2 - 1) * noise;
  const actual = expectedS * Math.pow(2, errStops);
  const click = (t, amp, decay, freq = 0.9) => {
    const o = Math.round(t * sampleRate);
    for (let i = 0; i < sampleRate * 0.04 && o + i < len; i++) {
      samples[o + i] += amp * Math.exp(-i / (sampleRate * decay)) * Math.sin(i * freq) * (freq > 0.5 ? 0.6 + Math.random() * 0.4 : 1);
    }
  };
  if (bump) click(bump.t, bump.amp, 0.01, 0.02); // a low thud from handling
  click(t0, firstAmp, 0.004);
  click(t0 + actual, secondAmp, 0.004);
  click(t0 + actual + 0.035, 0.35, 0.006);
  const motion = [];
  for (let t = 0; t < 5; t += 1 / 60) {
    let g = 9.81 + (Math.random() - 0.5) * 0.02;
    if (Math.abs(t - t0) < 0.04 || Math.abs(t - (t0 + actual)) < 0.04) g += 0.8;
    motion.push({ t, g });
  }
  return { samples, sampleRate, motion, actualS: actual, t0 };
}
