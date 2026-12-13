// Microphone capture into a rolling buffer.
// Raw buffers live only in memory and are dropped as soon as a result exists.
// The buffer holds the quiet tail after the last click plus a long lead-in, so even at 1s both
// curtain clicks are kept if the trigger fires late on the second one.

const BUFFER_S = 5;
const TAIL_MS = 1000; // quiet recorded after the expected exposure, before stopping
const pct = (arr, p) => { const a = [...arr].sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(p * (a.length - 1)))] : 0; };

export class SensorRig {
  constructor() {
    this.ctx = null;
    this.stream = null;
    this.node = null;
    this.ring = null;
    this.write = 0;
    this.filled = 0;
    this.lastChunkAt = 0;
    this.listening = null;
    this.floor = 0.005;
    this.baseline = null;
    this.measuring = null;
    this.onLevel = null;
  }

  // Must be called directly from a user tap (iOS permission gating).
  async arm() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error('This browser has no Web Audio support.');
    try { this.ctx = new AC({ sampleRate: 48000 }); } catch { this.ctx = new AC(); }
    const resumeP = this.ctx.resume();

    const micP = navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
    });

    const [stream] = await Promise.all([micP, resumeP]);
    this.stream = stream;

    const sr = this.ctx.sampleRate;
    this.ring = new Float32Array(Math.round(sr * BUFFER_S));
    const src = this.ctx.createMediaStreamSource(stream);

    if (this.ctx.audioWorklet) {
      await this.ctx.audioWorklet.addModule(new URL('./capture-worklet.js', import.meta.url));
      this.node = new AudioWorkletNode(this.ctx, 'capture-processor');
      this.node.port.onmessage = (e) => this._push(e.data);
      src.connect(this.node);
      // Keep the graph pulling without making noise.
      const mute = this.ctx.createGain();
      mute.gain.value = 0;
      this.node.connect(mute).connect(this.ctx.destination);
    } else {
      this.node = this.ctx.createScriptProcessor(1024, 1, 1);
      this.node.onaudioprocess = (e) => this._push(new Float32Array(e.inputBuffer.getChannelData(0)));
      src.connect(this.node);
      this.node.connect(this.ctx.destination);
    }
    return { sampleRate: sr };
  }

  _push(chunk) {
    const ring = this.ring;
    if (!ring) return; // a late chunk after disarm
    let peak = 0;
    for (let i = 0; i < chunk.length; i++) {
      ring[this.write] = chunk[i];
      this.write = (this.write + 1) % ring.length;
      const v = Math.abs(chunk[i]);
      if (v > peak) peak = v;
    }
    this.filled = Math.min(ring.length, this.filled + chunk.length);
    this.lastChunkAt = performance.now();
    if (this.onLevel) this.onLevel(peak);

    if (this.measuring) this.measuring.push(peak);
    const L = this.listening;
    if (!L) {
      if (this.baseline == null) this.floor = this.floor * 0.97 + peak * 0.03;
      return;
    }
    if (!L.triggeredAt) {
      // The room was measured in silence before GO, so the floor stays fixed: a click can't
      // raise it, and a quiet first curtain still crosses it.
      if (peak > this.threshold()) {
        L.triggeredAt = performance.now();
        L.triggerWrite = this.write;
        if (L.onTrigger) L.onTrigger();
      }
    } else if (performance.now() - L.triggeredAt >= L.postMs) {
      this.listening = null;
      L.resolve(this.snapshot(L));
    }
  }

  threshold() { return Math.max((this.baseline ?? this.floor) * 5, 0.02); }

  // Record the room in silence for `ms` and keep its loudness as the noise floor.
  measureBaseline(ms = 1000) {
    this.measuring = [];
    return new Promise((resolve) => setTimeout(() => {
      const peaks = this.measuring || [];
      this.measuring = null;
      this.baseline = Math.max(0.002, pct(peaks, 0.9));
      this.floor = this.baseline;
      resolve({ floor: this.baseline, max: peaks.length ? Math.max(...peaks) : 0 });
    }, ms));
  }

  // Wait for a shutter click, then keep recording the exposure plus a quiet tail before freezing.
  listen(expectedS, onTrigger) {
    this.cancel();
    const postMs = expectedS * 1000 * 1.5 + TAIL_MS;
    return new Promise((resolve) => { this.listening = { postMs, resolve, onTrigger }; });
  }

  cancel() {
    if (this.listening) { this.listening.resolve(null); this.listening = null; }
  }

  captureNow() {
    const L = this.listening;
    this.listening = null;
    const snap = this.snapshot(L);
    if (L) L.resolve(snap);
    return snap;
  }

  snapshot(L) {
    const ring = this.ring;
    const n = ring.length;
    const out = new Float32Array(n);
    out.set(ring.subarray(this.write));
    out.set(ring.subarray(0, this.write), n - this.write);
    // Where the trigger chunk ended, counted in the unrolled buffer (the click is just before it).
    let triggerMs = null;
    if (L && L.triggerWrite != null) {
      const fromEnd = (this.write - L.triggerWrite + n) % n;
      triggerMs = ((n - fromEnd) * 1000) / this.ctx.sampleRate;
    }
    // Only the part of the buffer that was actually recorded counts.
    const emptyMs = ((n - this.filled) * 1000) / this.ctx.sampleRate;
    return { samples: out, sampleRate: this.ctx.sampleRate, motion: [], triggerMs, baseline: this.baseline, emptyMs };
  }

  disarm() {
    this.cancel();
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    if (this.node) { try { this.node.disconnect(); } catch {} }
    if (this.ctx) this.ctx.close().catch(() => {});
    this.ctx = this.stream = this.node = this.ring = null;
    this.baseline = null; this.measuring = null; this.filled = 0; this.write = 0;
  }

  get armed() { return !!this.ctx; }
}
