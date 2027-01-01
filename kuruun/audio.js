// 音はすべてその場で合成する：転がり、金属の当たり、段ごとの合図。
export class Sound {
  constructor() { this.on = true; this.c = null; }
  start() {
    if (this.c) { this.c.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = (this.c = new AC()), T = c.currentTime;
    this.master = c.createGain(); this.master.gain.value = this.on ? 0.9 : 0;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; this.master.connect(comp).connect(c.destination);
    // 大空間の響き
    const len = c.sampleRate * 3.2, ir = c.createBuffer(2, len, c.sampleRate);
    for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); let lp = 0; for (let i = 0; i < len; i++) { const t = i / c.sampleRate, a = 0.12 + 0.75 * Math.exp(-t * 1.6); lp += a * (Math.random() * 2 - 1 - lp); d[i] = lp * Math.exp(-t * 2.1); } }
    const rev = c.createConvolver(); rev.buffer = ir; this.wet = c.createGain(); this.wet.gain.value = 0.42; this.wet.connect(rev).connect(this.master);
    this.dry = c.createGain(); this.dry.connect(this.master); this.dry.connect(this.wet);
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), nd = nb.getChannelData(0); let b = 0; for (let i = 0; i < nd.length; i++) { const w = Math.random() * 2 - 1; b = 0.86 * b + 0.14 * w; nd[i] = w * 0.45 + b * 1.6; } this.noise = nb;
    const src = c.createBufferSource(); src.buffer = nb; src.loop = true; src.start(T); this.src = src;
    const band = (type, f, q) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; const g = c.createGain(); g.gain.value = 0; src.connect(n).connect(g).connect(this.dry); return { n, g }; };
    this.dish = band('bandpass', 500, 1.1); this.low = band('lowpass', 130, 0.8); this.rail = band('bandpass', 2300, 5); this.rail2 = band('bandpass', 3900, 9); this.air = band('highpass', 1400, 0.4);
    // 静かなホールの空気音
    const am = c.createBiquadFilter(); am.type = 'lowpass'; am.frequency.value = 190; const ag = c.createGain(); ag.gain.value = 0.05; src.connect(am).connect(ag).connect(this.master);
  }
  set(on) { this.on = on; if (this.c) this.master.gain.setTargetAtTime(on ? 0.9 : 0, this.c.currentTime, 0.05); }
  roll(kind, v, rate, cam) {
    if (!this.c) return; const t = this.c.currentTime, s = Math.min(1.3, v / 24), k = 0.045, near = Math.min(1, 6 / Math.max(3, cam)), S = (p, x, tc = k) => p.setTargetAtTime(x, t, tc), rt = Math.pow(rate, 0.6);
    const D = kind === 1 || kind === 3, R = kind === 2;
    S(this.dish.g.gain, D ? near * 0.5 * Math.pow(s, 0.9) : 0); S(this.dish.n.frequency, (240 + 900 * s) * rt); S(this.low.g.gain, D ? near * 0.95 * Math.pow(s, 0.7) : R ? near * 0.35 * s : 0); S(this.low.n.frequency, (80 + 150 * s) * rt);
    S(this.rail.g.gain, R ? near * 0.42 * s : 0); S(this.rail.n.frequency, (1300 + 1900 * s) * rt); S(this.rail2.g.gain, R ? near * 0.26 * s * s : 0); S(this.rail2.n.frequency, (2500 + 2700 * s) * rt);
    S(this.air.g.gain, 0.05 * s * s * near, 0.1);
  }
  quiet() { if (this.c) for (const b of [this.dish, this.low, this.rail, this.rail2, this.air]) b.g.gain.setTargetAtTime(0, this.c.currentTime, 0.08); }
  shoot() { if (!this.c) return; const t = this.c.currentTime; this.burst(t, 0.07, 0.4, 700, 0.8); this.note(196, t, 0.14, 0.12, 'sine'); }
  hit(v, kind, rate = 1, near = 1) {
    if (!this.c) return; const c = this.c, t = c.currentTime; if (t - (this.lh || 0) < 0.018) return; this.lh = t; const a = Math.min(1, Math.pow(v / 15, 1.1)) * near; if (a < 0.02) return;
    const M = { 1: [[410, 0.32, 0.5], [1130, 0.16, 0.5], [2690, 0.09, 0.4], [4720, 0.05, 0.3]], 3: [[620, 0.16, 0.4], [1910, 0.2, 0.55], [3370, 0.14, 0.45], [5480, 0.08, 0.3]], 2: [[1240, 0.12, 0.28], [2870, 0.16, 0.4], [4630, 0.1, 0.35], [7100, 0.05, 0.25]], 4: [[1720, 0.3, 0.5], [2910, 0.22, 0.4], [4980, 0.12, 0.3]], 5: [[3150, 0.05, 0.5], [5230, 0.04, 0.5], [8100, 0.03, 0.4]], 6: [[3650, 0.06, 0.5], [6120, 0.05, 0.4], [9300, 0.03, 0.3]] }[kind] || [];
    const sc = Math.pow(rate, 0.35) * (0.97 + Math.random() * 0.06);
    for (const [f, d, g] of M) { const o = c.createOscillator(), e = c.createGain(); o.frequency.value = f * sc; e.gain.setValueAtTime(a * g * 0.5, t); e.gain.exponentialRampToValueAtTime(0.0002, t + d / Math.sqrt(rate) + 0.02); o.connect(e).connect(this.dry); o.start(t); o.stop(t + d / Math.sqrt(rate) + 0.05); }
    this.burst(t, 0.018, a * 0.55, 2600 * sc, 0.8);
  }
  burst(t, d, a, f, q) { const c = this.c, s = c.createBufferSource(), n = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; n.type = 'bandpass'; n.frequency.value = f; n.Q.value = q; g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(0.0003, t + d); s.connect(n).connect(g).connect(this.dry); s.start(t, Math.random() * 1.8, d + 0.05); }
  note(f, t, d, a, type = 'triangle') { const c = this.c, o = c.createOscillator(), e = c.createGain(); o.type = type; o.frequency.value = f; e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(a, t + 0.012); e.gain.exponentialRampToValueAtTime(0.0004, t + d); o.connect(e).connect(this.dry); o.start(t); o.stop(t + d + 0.05); }
  drum(t, a = 0.7, f = 92) { const c = this.c, o = c.createOscillator(), e = c.createGain(); o.frequency.setValueAtTime(f * 1.7, t); o.frequency.exponentialRampToValueAtTime(f * 0.62, t + 0.22); e.gain.setValueAtTime(a, t); e.gain.exponentialRampToValueAtTime(0.0005, t + 0.75); o.connect(e).connect(this.dry); o.start(t); o.stop(t + 0.8); this.burst(t, 0.05, a * 0.35, 420, 0.7); }
  enter(k) { if (!this.c) return; const t = this.c.currentTime; this.drum(t, 0.75, 96 - k * 5); }
  pass(k) { if (!this.c) return; const g = k ? 1 : 0.45, t = this.c.currentTime, r = 293.66 * Math.pow(2, [0, 2, 5, 7, 9][k] / 12); [1, 1.4983, 2, 2.9966].forEach((m, i) => { this.note(r * m, t + i * 0.055, 1.5, 0.13 * g); this.note(r * m * 2.003, t + i * 0.055, 0.7, 0.05 * g, 'sine'); }); if (k) this.drum(t, 0.5, 120); }
  lose() { if (!this.c) return; const t = this.c.currentTime; [196, 185, 146.8].forEach((f, i) => this.note(f, t + i * 0.16, 1.1, 0.13)); }
  win() {
    if (!this.c) return; const t = this.c.currentTime, b = 293.66;
    for (let i = 0; i < 4; i++) this.drum(t + i * 0.16, 0.7, 88 + i * 9);
    const n = [0, 4, 7, 12, 16, 19, 24]; n.forEach((s, i) => this.note(b * Math.pow(2, s / 12), t + 0.62 + i * 0.085, 1.6, 0.13));
    [[0, 7, 12, 16], [5, 9, 12, 17], [7, 11, 14, 19], [0, 7, 12, 16, 24]].forEach((ch, j) => { this.drum(t + 1.4 + j * 0.72, 0.6, 84); ch.forEach((s) => { this.note(b * Math.pow(2, s / 12), t + 1.4 + j * 0.72, j === 3 ? 4 : 0.95, 0.085, 'triangle'); this.note((b / 2) * Math.pow(2, s / 12), t + 1.4 + j * 0.72, j === 3 ? 4 : 0.95, 0.045, 'sawtooth'); }); });
  }
  pour(dt) { if (!this.c) return; const n = Math.min(5, Math.floor(dt * 130 + Math.random())); for (let i = 0; i < n; i++) this.hit(2.5 + Math.random() * 6, 5, 0.8 + Math.random() * 0.5, 0.5); }
}
