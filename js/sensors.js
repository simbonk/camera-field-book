// Microphone + accelerometer capture into a 2.5 s rolling buffer.
// Raw buffers live only in memory and are dropped as soon as a result exists.

const BUFFER_S = 2.5;

export class SensorRig {
  constructor() {
    this.ctx = null;
    this.stream = null;
    this.node = null;
    this.ring = null;
    this.write = 0;
    this.filled = 0;
    this.lastChunkAt = 0;
    this.motion = [];
    this.motionOk = false;
    this.listening = null;
    this.floor = 0.005;
    this.onLevel = null;
    this._onMotion = this._onMotion.bind(this);
  }

  // Must be called directly from a user tap (iOS permission gating).
  async arm() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error('This browser has no Web Audio support.');
    try { this.ctx = new AC({ sampleRate: 48000 }); } catch { this.ctx = new AC(); }
    const resumeP = this.ctx.resume();

    let motionP = Promise.resolve('granted');
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      motionP = DeviceMotionEvent.requestPermission().catch(() => 'denied');
    }
    const micP = navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
    });

    const [motionState, stream] = await Promise.all([motionP, micP, resumeP]).then(([m, s]) => [m, s]);
    this.stream = stream;
    this.motionOk = motionState === 'granted' && 'DeviceMotionEvent' in window;
    if (this.motionOk) window.addEventListener('devicemotion', this._onMotion);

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
    return { sampleRate: sr, motion: this.motionOk };
  }

  _onMotion(e) {
    const a = e.acceleration && e.acceleration.x != null ? e.acceleration : e.accelerationIncludingGravity;
    if (!a || a.x == null) return;
    const g = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
    this.motion.push({ at: performance.now(), g });
    const cutoff = performance.now() - BUFFER_S * 1000 - 500;
    while (this.motion.length && this.motion[0].at < cutoff) this.motion.shift();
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

    const L = this.listening;
    if (!L) {
      this.floor = this.floor * 0.97 + peak * 0.03;
      return;
    }
    if (!L.triggeredAt) {
      this.floor = this.floor * 0.98 + peak * 0.02;
      if (peak > Math.max(this.floor * 6, 0.03) && this.filled > this.ring.length * 0.4) {
        L.triggeredAt = performance.now();
        if (L.onTrigger) L.onTrigger();
      }
    } else if (performance.now() - L.triggeredAt >= L.postMs) {
      this.listening = null;
      L.resolve(this.snapshot());
    }
  }

  // Wait for a shutter click, then freeze the buffer once the expected exposure has passed.
  listen(expectedS, onTrigger) {
    this.cancel();
    const postMs = Math.min(BUFFER_S * 1000 - 600, expectedS * 1000 + 600);
    return new Promise((resolve) => { this.listening = { postMs, resolve, onTrigger }; });
  }

  cancel() {
    if (this.listening) { this.listening.resolve(null); this.listening = null; }
  }

  captureNow() {
    const L = this.listening;
    this.listening = null;
    const snap = this.snapshot();
    if (L) L.resolve(snap);
    return snap;
  }

  snapshot() {
    const ring = this.ring;
    const n = ring.length;
    const out = new Float32Array(n);
    out.set(ring.subarray(this.write));
    out.set(ring.subarray(0, this.write), n - this.write);
    const sr = this.ctx.sampleRate;
    const endAt = this.lastChunkAt;
    const startAt = endAt - (n / sr) * 1000;
    const motion = this.motion
      .filter((m) => m.at >= startAt && m.at <= endAt)
      .map((m) => ({ t: (m.at - startAt) / 1000, g: m.g }));
    return { samples: out, sampleRate: sr, motion, motionAvailable: this.motionOk };
  }

  disarm() {
    this.cancel();
    window.removeEventListener('devicemotion', this._onMotion);
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    if (this.node) { try { this.node.disconnect(); } catch {} }
    if (this.ctx) this.ctx.close().catch(() => {});
    this.ctx = this.stream = this.node = this.ring = null;
    this.motion = [];
  }

  get armed() { return !!this.ctx; }
}
