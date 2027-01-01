// 5段クルーンの形と物理。
// どの端末でも同じ軌道になるように、四則演算と平方根だけで計算する（sin / cos も自前）。

export const PI = 3.141592653589793;
export function dsin(x) {
  const k = Math.round(x / PI);
  x -= k * PI;
  const y = x * x;
  let s = x * (1 + y * (-1 / 6 + y * (1 / 120 + y * (-1 / 5040 + y * (1 / 362880 + y * (-1 / 39916800 + y / 6227020800))))));
  return k % 2 ? -s : s;
}
export const dcos = (x) => dsin(x + PI / 2);
const rad = (d) => (d * PI) / 180;

export const BALL = 0.5; // 球の半径
export const G = 100; // 重力（見た目の速さはここで決まる）
export const DT = 1 / 1200;
export const REC = 5; // 何ステップごとに記録するか → 240Hz
export const HZ = 1200 / REC;
export const COL_R = 2.6; // 中央のガラス管の内径
export const HALL_R = 46;
export const HALL_H = 108;
export const CAGE = 0.05; // レールの線の半径
export const RODS = [rad(40), rad(-40), rad(115), rad(-115)];
export const FIL = 0.15; // 穴のふちの丸み
const CLR = 0.045; // レールと球のすき間

const DIP = 0.22; // 穴のまわりのくぼみ

/* ---------- 皿 ---------- */
const mulberry = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

class Dish {
  constructor(o) {
    Object.assign(this, o);
    this.uw = 0.86 * this.R; // 壁が立ち上がり始める半径
    this.aw = this.wall / ((this.R - this.uw) * (this.R - this.uw));
    this.ring = [];
    for (let i = 0; i < this.n; i++) {
      const a = this.ang + (i * 2 * PI) / this.n;
      this.ring.push({ x: this.rh * dcos(a), z: this.rh * dsin(a), ang: a, win: i === 0 });
    }
    this.h = 0; this.gx = 0; this.gz = 0;
  }
  // 高さと勾配
  eval(x, z) {
    const R = this.R, r2 = x * x + z * z, r = Math.sqrt(r2) + 1e-9;
    const u = r / R;
    let h, dr;
    if (this.cup) {
      h = R * (0.02 * u + 0.3 * u * u * u);
      dr = 0.02 + 0.9 * u * u;
      const w = 1.0, q = 1 / (1 + (r2 / (w * w)) * (r2 / (w * w)));
      h -= 0.75 * q; // 中央の受け
      dr += 0.75 * q * q * ((4 * r2 * r) / (w * w * w * w));
    } else {
      h = R * (this.s0 * u + this.s1 * u * u * u);
      dr = this.s0 + 3 * this.s1 * u * u;
      const w2 = this.bw * this.bw, q = 1 / (1 + r2 / w2);
      h += this.bh * q * q; // 中央の山
      dr -= this.bh * q * q * q * ((4 * r) / w2);
    }
    if (r > this.uw) {
      const d = r - this.uw;
      h += this.aw * d * d;
      dr += 2 * this.aw * d;
    }
    let gx = (dr * x) / r, gz = (dr * z) / r;
    for (let i = 0; i < this.ring.length; i++) {
      const c = this.ring[i], dx = x - c.x, dz = z - c.z, d2 = dx * dx + dz * dz;
      if (d2 > 36) continue;
      const w2 = 4, q = 1 / (1 + d2 / w2), q3 = q * q * q;
      // 穴に向かってわずかに落ち込む
      h -= DIP * q3;
      const g = (DIP * 6 * q3 * q) / w2;
      gx += g * dx; gz += g * dz;
    }
    this.h = h; this.gx = gx; this.gz = gz;
    return h;
  }
}

/* ---------- レール ---------- */
const V = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]),
  norm: (a) => { const l = V.len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
};
const DS = 0.2;

function resample(p, ds) {
  const S = [0];
  for (let i = 1; i < p.length; i++) S.push(S[i - 1] + V.len(V.sub(p[i], p[i - 1])));
  const L = S[S.length - 1], n = Math.max(4, Math.round(L / ds)), out = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const s = (L * i) / n;
    while (j < p.length - 2 && S[j + 1] < s) j++;
    const f = (s - S[j]) / (S[j + 1] - S[j] || 1);
    out.push(V.add(V.mul(p[j], 1 - f), V.mul(p[j + 1], f)));
  }
  return { p: out, ds: L / n, L };
}
function catmull(pts) {
  const P = [V.sub(V.mul(pts[0], 2), pts[1]), ...pts, V.sub(V.mul(pts[pts.length - 1], 2), pts[pts.length - 2])];
  const out = [];
  for (let i = 1; i < P.length - 2; i++) {
    const [a, b, c, d] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    const k = (u, v) => Math.sqrt(V.len(V.sub(u, v))) + 1e-6;
    const t1 = k(a, b), t2 = t1 + k(b, c), t3 = t2 + k(c, d);
    const mix = (u, v, ta, tb, t) => V.add(V.mul(u, (tb - t) / (tb - ta)), V.mul(v, (t - ta) / (tb - ta)));
    const N = 24;
    for (let j = 0; j < N; j++) {
      const t = t1 + ((t2 - t1) * j) / N;
      const A1 = mix(a, b, 0, t1, t), A2 = mix(b, c, t1, t2, t), A3 = mix(c, d, t2, t3, t);
      out.push(mix(mix(A1, A2, 0, t2, t), mix(A2, A3, t1, t3, t), t1, t2, t));
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

class Track {
  constructor(o) {
    Object.assign(this, { drag: 0.004, brake: 0.004, split: 0.7, funnel: false, v0: 6, smooth: 30 }, o);
    let r = resample(catmull(o.pts), DS), p = r.p;
    for (let k = 0; k < this.smooth; k++) {
      const q = p.map((v) => v);
      for (let i = 2; i < p.length - 2; i++) for (let c = 0; c < 1; c++) q[i] = V.add(V.mul(p[i], 0.5), V.mul(V.add(p[i - 1], p[i + 1]), 0.25));
      p = q;
    }
    r = resample(p, DS); p = r.p;
    const n = p.length;
    this.n = n; this.ds = r.ds; this.L = r.L; this.p = p;
    this.t = p.map((_, i) => V.norm(V.sub(p[Math.min(n - 1, i + 1)], p[Math.max(0, i - 1)])));
    if (o.endT) this.t[n - 1] = o.endT;
    // 速さの見積もり → 遠心力も含めた「下」の向き（バンク角）
    let v2 = this.v0 * this.v0, d = [];
    this.vexp = [];
    for (let i = 0; i < n; i++) {
      const a = Math.max(1, Math.min(n - 2, i));
      const k = V.mul(V.sub(this.t[a + 1], this.t[a - 1]), 1 / (2 * this.ds));
      const g = V.sub([0, -G, 0], V.mul(k, v2));
      d.push(V.sub(g, V.mul(this.t[i], V.dot(g, this.t[i]))));
      this.vexp.push(Math.sqrt(v2));
      if (i < n - 1) v2 = Math.max(16, v2 - (10 / 7) * G * (p[i + 1][1] - p[i][1]) - 2 * (i / n > this.split ? this.brake : this.drag) * v2 * this.ds);
    }
    for (let k = 0; k < 60; k++) {
      const q = d.slice();
      for (let i = 0; i < n; i++) q[i] = V.add(V.mul(d[i], 0.5), V.mul(V.add(d[Math.max(0, i - 1)], d[Math.min(n - 1, i + 1)]), 0.25));
      d = q;
    }
    this.d = []; this.b = [];
    for (let i = 0; i < n; i++) {
      const t = this.t[i];
      const e = V.norm(V.sub(d[i], V.mul(t, V.dot(d[i], t))));
      this.d.push(e); this.b.push(V.norm(V.cross(t, e)));
    }
    this.rc = p.map((_, i) => {
      const base = BALL + CAGE + CLR, s = i * this.ds;
      if (!this.funnel || s > 2) return base;
      const f = s / 2;
      return base + (this.funnel - BALL - CLR) * (1 - f) * (1 - f);
    });
  }
  at(s, key) {
    const u = Math.max(0, Math.min(this.n - 1.0001, s / this.ds)), i = u | 0, f = u - i, a = this[key][i], b = this[key][i + 1];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  }
}

/* ---------- 全体の配置 ---------- */
export function buildLayout() {
  const HOLE = 0.84;
  const spec = [
    { R: 10, n: 3, rh: 3.0, y: 73 },
    { R: 11, n: 4, rh: 3.3, y: 60 },
    { R: 12, n: 5, rh: 3.7, y: 46 },
    { R: 13, n: 6, rh: 4.1, y: 27 },
    { R: 15, n: 7, rh: 4.8, y: 13 },
  ];
  const STEP = rad(112), A0 = rad(-40);
  const dishes = spec.map((s, i) => {
    const crr = [0.03, 0.03, 0.03, 0.03, 0.03][i];
    const D = s.R + 4.6, ang = A0 + STEP * i;
    return new Dish({ ...s, aim: rad([0, 26, 0, 16, 34][i]), crr, id: i, D, ang, hole: HOLE, wall: 1.35, s0: 0.055, s1: 0.13, bh: 0.75, bw: s.rh * 0.62, cx: D * dcos(ang), cy: s.y, cz: D * dsin(ang) });
  });
  const ga = A0 + STEP * 5, gD = 24;
  const cup = new Dish({ id: 5, cup: true, R: 5, n: 0, rh: 0, y: 3.2, D: gD, ang: ga, hole: 0, wall: 0.35, cx: gD * dcos(ga), cy: 3.2, cz: gD * dsin(ga) });
  dishes.push(cup);

  // レールの終点（皿の外周に接線方向で入る）
  const entry = (d) => {
    const re = 0.92 * d.R, x = re * dcos(d.ang), z = re * dsin(d.ang);
    const y = d.cy + d.eval(x, z) + BALL + 0.5;
    const be = d.aim || 0; // 内側へ切り込む角度
    return { x: d.cx + x, y, z: d.cz + z, r: d.D + re, ang: d.ang, t: [-dsin(d.ang + be), 0, dcos(d.ang + be)] };
  };
  const tail = (d) => {
    // 皿の手前は接線に沿って壁を越える
    const e = entry(d), out = [], rho = d.aim ? 7.5 / d.aim : d.D + 0.92 * d.R;
    for (const back of [7.5, 5.6, 4, 2.6, 1.3, 0]) {
      const bend = (back * back) / (2 * rho);
      const rr = [dcos(d.ang), dsin(d.ang)];
      const x = e.x - e.t[0] * back - rr[0] * bend, z = e.z - e.t[2] * back - rr[1] * bend;
      const lx = x - d.cx, lz = z - d.cz, r = Math.sqrt(lx * lx + lz * lz), q = Math.min(1, d.R / r);
      let y = d.cy + d.eval(lx * q, lz * q) + 1.02 + 0.33 * Math.max(0, r - d.R - 0.3);
      if (back === 0) y = e.y;
      out.push([x, y, z]);
    }
    return out;
  };
  const cyl = (r, a, y) => [r * dcos(a), y, r * dsin(a)];
  const tracks = [];
  const dive = (d, i, dir, first) => {
    // 穴の真下：まっすぐ落ちてから dir の向きへ曲がる
    const h = d.ring[i], x = d.cx + h.x, z = d.cz + h.z, y = d.cy + d.eval(h.x, h.z);
    return { top: [x, y - 0.35, z], pts: [[x, y - 0.35, z], [x, y - 1.1, z], [x, y - 1.9, z], [x + dir[0] * 0.55, y - 2.75, z + dir[1] * 0.55], [x + dir[0] * first, y - 3.25, z + dir[1] * first]] };
  };

  // 0: 発射台 → 1段目
  {
    const d = dishes[0], e = entry(d), pts = [], a1 = d.ang, tl = tail(d);
    const yTop = tl[0][1] + 5.4, N = 6, a0 = a1 - rad(158);
    const aE = a1 - rad(26);
    for (let i = 0; i <= N; i++) {
      const f = i / N, a = a0 + (aE - a0) * f;
      const r = 7.4 + (e.r - 0.2 - 7.4) * f * f * (3 - 2 * f);
      const y = yTop + (tl[0][1] + 0.55 - yTop) * (0.12 * f + 0.88 * f * (1.25 - 0.25 * f));
      pts.push(cyl(r, a, y));
    }
    tracks.push(new Track({ id: 0, to: 0, pts: [...pts, ...tl], v0: 9, drag: 0.006, brake: 0.006, endT: e.t }));
  }
  // 1〜5: 各段の当たり穴 → 次の段
  for (let k = 0; k < 5; k++) {
    const d = dishes[k], nx = dishes[k + 1], e = entry(nx), tl = tail(nx);
    const h = d.ring[0], hx = d.cx + h.x, hz = d.cz + h.z, ra = Math.sqrt(hx * hx + hz * hz), aa = d.ang;
    const dir0 = V.norm([dcos(aa) * 0.75 - dsin(aa) * 0.66, 0, dsin(aa) * 0.75 + dcos(aa) * 0.66]);
    const dv = dive(d, 0, [dir0[0], dir0[2]], 1.9), pts = dv.pts, yA = pts[4][1];
    const aE = nx.ang - 7.5 / e.r - rad(9), yE = tl[0][1], rE = Math.sqrt(tl[0][0] * tl[0][0] + tl[0][2] * tl[0][2]);
    const path = (f) => {
      const a = aa + rad(9) + (aE - aa - rad(9)) * f;
      const m = f * f * (3 - 2 * f), r = ra + 2.6 + (rE - ra - 2.6) * (0.35 * f + 0.65 * m);
      return [r, a];
    };
    if (k === 0 || k === 4) {
      const y = (f) => yA - 0.5 + (yE + 0.5 - yA + 0.5) * f;
      for (const f of [0.08, 0.25, 0.42, 0.6, 0.78, 0.95]) { const [r, a] = path(f); pts.push(cyl(r, a, y(f))); }
    } else if (k === 1) {
      // らせん1回転半
      const [r1, a1] = path(0.3), c = cyl(r1, a1, 0);
      for (const f of [0.08, 0.2]) { const [r, a] = path(f); pts.push(cyl(r, a, yA - 0.5 - 2.2 * f)); }
      const rad0 = 3.6, fwd = [-dsin(a1), dcos(a1)], out = [dcos(a1), dsin(a1)];
      const cx = c[0] - out[0] * rad0, cz = c[2] - out[1] * rad0, y0 = yA - 1.3, turns = 1, drop = 2.6;
      for (let i = 0; i <= 8 * turns; i++) {
        const t = (i / 8) * 2 * PI;
        pts.push([cx + rad0 * (out[0] * dcos(t) + fwd[0] * dsin(t)), y0 - (drop * i) / (8 * turns), cz + rad0 * (out[1] * dcos(t) + fwd[1] * dsin(t))]);
      }
      const y1 = y0 - drop;
      for (const f of [0.46, 0.62, 0.8, 0.95]) { const [r, a] = path(f), g = (f - 0.3) / 0.7; pts.push(cyl(r, a, y1 - 0.4 + (yE + 0.5 - y1 + 0.4) * g)); }
    } else if (k === 2) {
      // 縦の宙返り
      const yL = yE + 1.0;
      for (const [f, y] of [[0.07, yA - 1.2], [0.17, yA - 4.0], [0.27, yL + 1.7], [0.36, yL + 0.25]]) { const [r, a] = path(f); pts.push(cyl(r, a, y)); }
      const [r1, a1] = path(0.47), c = cyl(r1, a1, 0), fwd = [-dsin(a1), dcos(a1)], out = [dcos(a1), dsin(a1)], q = 2.05;
      for (let i = 0; i <= 12; i++) {
        const t = (i / 12) * 2 * PI, side = -0.95 + 1.9 * (i / 12), adv = 0.15 * (i - 6) / 6;
        const f = q * dsin(t) + adv;
        pts.push([c[0] + fwd[0] * f + out[0] * side, yL + q * (1 - dcos(t)), c[2] + fwd[1] * f + out[1] * side]);
      }
      for (const [f, y] of [[0.6, yL + 0.1], [0.74, yL + 0.5], [0.9, yE + 0.75]]) { const [r, a] = path(f); pts.push(cyl(r, a, y)); }
    } else {
      // 落ちて、山を越える
      const [yB, yH] = [yE - 0.6, yE + 2.4];
      for (const [f, y] of [[0.07, yA - 1.1], [0.2, yA - 3.6], [0.32, yB + 0.1], [0.43, yB], [0.6, yH], [0.76, yH - 0.35], [0.93, yE + 0.75]]) { const [r, a] = path(f); pts.push(cyl(r, a, y)); }
    }
    tracks.push(new Track({ id: k + 1, to: k + 1, from: k, pts: [...pts, ...tl], funnel: HOLE, v0: 8, drag: [0.008, 0.01, 0.001, 0.004, 0.012][k], brake: [0.02, 0.03, 0.03, 0.04, 0.05][k], split: [0.5, 0.6, 0.62, 0.6, 0.5][k], endT: e.t, smooth: k === 2 ? 14 : 26 }));
  }
  // はずれ穴 → 中央の管
  const chutes = [];
  for (let k = 0; k < 5; k++) {
    const d = dishes[k];
    d.ring.forEach((h, i) => {
      if (h.win) { h.track = tracks[k + 1]; return; }
      const low = i > d.n / 2 ? 2.3 : 0; // 左右の対になる管は高さをずらす
      const x = d.cx + h.x, z = d.cz + h.z, r = Math.sqrt(x * x + z * z), ux = x / r, uz = z / r;
      const dv = dive(d, i, [-ux, -uz], 1.8), pts = dv.pts, y = pts[4][1];
      const r0 = r - 1.8, r1 = COL_R - 0.35, m = 4;
      for (let j = 1; j <= m; j++) { const q = r0 + ((r1 - r0) * j) / m; pts.push([ux * q, y - 0.42 * (r0 - q) - (low * j) / m, uz * q]); }
      h.track = new Track({ id: 100 + chutes.length, from: k, hole: i, lose: true, pts, funnel: HOLE, v0: 8, drag: 0.01, smooth: 8 });
      chutes.push(h.track);
    });
  }

  // 床の球の山
  const rnd = mulberry(77), heap = [];
  const HR = 15.5, s = 1.02;
  for (let j = -20; j <= 20; j++) for (let i = -20; i <= 20; i++) {
    const x = (i + (j & 1) * 0.5) * s + (rnd() - 0.5) * 0.12, z = j * s * 0.866 + (rnd() - 0.5) * 0.12, r = Math.sqrt(x * x + z * z);
    if (r > HR - 0.5) continue;
    heap.push([x, 2.6 - 0.17 * r + (rnd() - 0.5) * 0.34 - 0.5 * (r / HR) * (r / HR), z]);
  }
  return { dishes, tracks, chutes, heap, heapR: HR, gate: 0.5 };
}

/* ---------- 物理 ---------- */
export class Sim {
  constructor(L, seed, count = 1) {
    this.L = L; this.t = 0; this.stepN = 0;
    this.grid = L.grid || (L.grid = this.makeGrid(L.heap));
    this.rnd = mulberry(seed | 0); this.nextId = 0; this.balls = [];
    for (let i = 0; i < count; i++) this.spawn();
    this.events = [];
    this.finished = false;
  }
  // 弾を1発、発射口から出す
  spawn() {
    const L = this.L, rnd = this.rnd, tr = L.tracks[0], s = L.gate, p = tr.at(s, 'p'), d = tr.at(s, 'd'), off = CLR * 0.9, id = this.nextId++;
    const b = {
      id, st: 0, tr, dish: null, s, release: this.t, x: p[0] + d[0] * off, y: p[1] + d[1] * off, z: p[2] + d[2] * off,
      vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, qx: 0, qy: 0, qz: 0, qw: 1,
      kick: 8 + rnd() * 4, kind: 2, reached: 0, grip: 0.6 + rnd() * 0.8, mu: 1, rnd, ax: 0, az: 0, nz: 0, done: false, end: '', tEnd: 0, quiet: 0, tIn: 0, rec: [], cooldown: 0,
    };
    this.balls.push(b); return b;
  }
  makeGrid(h) {
    const g = new Map();
    h.forEach((p, i) => { const k = Math.floor(p[0]) * 1000 + Math.floor(p[2]); (g.get(k) || g.set(k, []).get(k)).push(i); });
    return g;
  }
  ev(b, type, v, extra) { this.events.push({ t: this.t, b: b.id, type, v, ...extra }); }

  contact(b, nx, ny, nz, pen, e, mu, crr, kind) {
    const vn = b.vx * nx + b.vy * ny + b.vz * nz;
    b.x += nx * pen; b.y += ny * pen; b.z += nz * pen;
    b.kind = kind;
    if (vn >= 0) return;
    const jn = -(1 + (vn < -1.5 ? e : 0)) * vn;
    b.vx += nx * jn; b.vy += ny * jn; b.vz += nz * jn;
    if (vn < -1.2 && this.t - b.cooldown > 0.02) { this.ev(b, 'hit', -vn, { kind }); b.cooldown = this.t; }
    const r = BALL;
    const n2 = b.vx * nx + b.vy * ny + b.vz * nz;
    // 接点のすべり速度
    let tx = b.vx - n2 * nx - r * (b.wy * nz - b.wz * ny);
    let ty = b.vy - n2 * ny - r * (b.wz * nx - b.wx * nz);
    let tz = b.vz - n2 * nz - r * (b.wx * ny - b.wy * nx);
    const tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
    if (tl > 1e-9) {
      const jt = Math.min(mu * jn, (tl * 2) / 7);
      tx /= tl; ty /= tl; tz /= tl;
      b.vx -= tx * jt; b.vy -= ty * jt; b.vz -= tz * jt;
      const k = jt / (0.4 * r);
      b.wx += (ny * tz - nz * ty) * k; b.wy += (nz * tx - nx * tz) * k; b.wz += (nx * ty - ny * tx) * k;
    }
    const wl = Math.sqrt(b.wx * b.wx + b.wy * b.wy + b.wz * b.wz);
    if (wl > 1e-9) {
      const f = Math.max(0, 1 - (crr * jn) / (0.4 * r) / wl);
      b.wx *= f; b.wy *= f; b.wz *= f;
    }
  }

  rail(b) {
    const T = b.tr;
    // いちばん近い中心線の点
    for (let k = 0; k < 2; k++) {
      const u = Math.max(0, Math.min(T.n - 1.0001, b.s / T.ds)), i = u | 0, f = u - i;
      const p = T.p[i], q = T.p[i + 1], t = T.t[i], w = T.t[i + 1];
      const dx = b.x - (p[0] + (q[0] - p[0]) * f), dy = b.y - (p[1] + (q[1] - p[1]) * f), dz = b.z - (p[2] + (q[2] - p[2]) * f);
      b.s += dx * (t[0] + (w[0] - t[0]) * f) + dy * (t[1] + (w[1] - t[1]) * f) + dz * (t[2] + (w[2] - t[2]) * f);
    }
    if (b.s >= T.L) return true;
    if (b.s < 0) b.s = 0;
    const u = Math.min(T.n - 1.0001, b.s / T.ds), i = u | 0, f = u - i;
    const L3 = (a, c) => a[c] + 0;
    const p = T.p[i], q = T.p[i + 1], d0 = T.d[i], d1 = T.d[i + 1], b0 = T.b[i], b1 = T.b[i + 1];
    const dX = d0[0] + (d1[0] - d0[0]) * f, dY = d0[1] + (d1[1] - d0[1]) * f, dZ = d0[2] + (d1[2] - d0[2]) * f;
    const bX = b0[0] + (b1[0] - b0[0]) * f, bY = b0[1] + (b1[1] - b0[1]) * f, bZ = b0[2] + (b1[2] - b0[2]) * f;
    const cx = p[0] + (q[0] - p[0]) * f, cy = p[1] + (q[1] - p[1]) * f, cz = p[2] + (q[2] - p[2]) * f;
    const rc = T.rc[i] + (T.rc[i + 1] - T.rc[i]) * f;
    for (let k = 0; k < 5; k++) {
      const c = ROD_C[k] * rc, s = ROD_S[k] * rc;
      const ex = b.x - cx - c * dX - s * bX, ey = b.y - cy - c * dY - s * bY, ez = b.z - cz - c * dZ - s * bZ;
      const l = Math.sqrt(ex * ex + ey * ey + ez * ez), pen = BALL + CAGE - l;
      if (pen > 0) this.contact(b, ex / l, ey / l, ez / l, pen, 0.25, 0.3, 0.0015, 2);
    }
    const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz), k = Math.max(0, 1 - (b.s > T.split * T.L ? T.brake * b.grip : T.drag) * sp * DT);
    b.vx *= k; b.vy *= k; b.vz *= k;
    return false;
  }

  plate(b, D) {
    const x = b.x - D.cx, y = b.y - D.cy, z = b.z - D.cz, r = Math.sqrt(x * x + z * z);
    if (r > D.R + 0.25) return 'out';
    let qx = x, qz = z, lam = 0;
    for (let k = 0; k < 4; k++) {
      const h = D.eval(qx, qz);
      lam = y - h;
      const nx = x + lam * D.gx, nz = z + lam * D.gz;
      qx += (nx - qx) * 0.8; qz += (nz - qz) * 0.8;
    }
    D.eval(qx, qz); lam = y - D.h;
    const il = 1 / Math.sqrt(1 + D.gx * D.gx + D.gz * D.gz);
    let nx = -D.gx * il, ny = il, nz = -D.gz * il;
    const dist = Math.sqrt((x - qx) * (x - qx) + (z - qz) * (z - qz) + lam * lam), d1 = lam < 0 ? -dist : dist;
    let sdf = d1, kind = 1;
    for (let i = 0; i < D.ring.length; i++) {
      const h = D.ring[i], dx = x - h.x, dz = z - h.z, rho2 = dx * dx + dz * dz;
      if (rho2 > 2.6) continue;
      const rho = Math.sqrt(rho2) + 1e-9;
      if (lam < -0.55 && rho < D.hole + 0.1) { b.fall = h; return 'hole'; }
      const B = D.hole - rho + FIL, A = d1 + FIL;
      if (B > 0) {
        const mx = -dx / rho, mz = -dz / rho;
        if (A > 0) {
          const l = Math.sqrt(A * A + B * B);
          sdf = l - FIL;
          nx = (A * nx + B * mx) / l; ny = (A * ny) / l; nz = (A * nz + B * mz) / l;
          const m = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz); nx *= m; ny *= m; nz *= m;
        } else { sdf = B - FIL; nx = mx; ny = 0; nz = mz; }
        kind = 3;
        if (this.t - (b.lipT || -9) > 0.12 && sdf < BALL) { this.ev(b, 'lip', Math.sqrt(b.vx * b.vx + b.vz * b.vz), { win: h.win }); }
        if (sdf < BALL) b.lipT = this.t;
      }
      break;
    }
    const pen = BALL - sdf;
    if (pen > 0) this.contact(b, nx, ny, nz, pen, D.cup ? 0.2 : 0.42, 0.22, D.cup ? 0.012 + 0.06 * Math.min(1, (b.vx * b.vx + b.vz * b.vz) / 9) : D.crr * b.mu * (0.25 + 0.75 * Math.min(1, (b.vx * b.vx + b.vz * b.vz) / 16)), kind);
    return '';
  }

  step() {
    const L = this.L;
    for (const b of this.balls) {
      if (b.done) continue;
      if (this.t < b.release) { b.kind = 2; continue; }
      if (b.kick) { const t = b.tr.at(b.s, 't'); b.vx = t[0] * b.kick; b.vy = t[1] * b.kick; b.vz = t[2] * b.kick; b.kick = 0; this.ev(b, 'go', 1); }
      b.vy -= G * DT;
      b.x += b.vx * DT; b.y += b.vy * DT; b.z += b.vz * DT;
      b.kind = 0;
      if (b.st === 0) {
        const T = b.tr;
        if (T.to !== undefined && b.s > T.L - 2.2) this.plate(b, L.dishes[T.to]);
        if (this.rail(b)) {
          if (T.lose) { b.st = 2; this.ev(b, 'column', 1, { from: T.from }); }
          else { b.st = 1; b.dish = L.dishes[T.to]; b.mu = 0.78 + b.rnd() * 0.5; b.tIn = this.t; b.reached = T.to; this.ev(b, 'enter', T.to, { v: T.to, sp: Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz) }); }
        }
      } else if (b.st === 1) {
        // 皿のわずかなうねりと振動
        if (this.t > b.nz) { b.nz = this.t + 0.08; b.ax = (b.rnd() - 0.5) * 1.6; b.az = (b.rnd() - 0.5) * 1.6; }
        b.vx += b.ax * DT; b.vz += b.az * DT;
        const r = this.plate(b, b.dish);
        if (r === 'hole') {
          const h = b.fall;
          b.st = 0; b.grip = 0.6 + b.rnd() * 0.8; b.tr = h.track; b.s = Math.max(0, h.track.p[0][1] - b.y);
          this.ev(b, 'drop', b.dish.id, { win: h.win, hole: b.dish.ring.indexOf(h) });
        } else if (r === 'out') { b.st = 4; this.ev(b, 'over', b.dish.id); }
        else if (b.dish.cup) {
          const sp = Math.abs(b.vx) + Math.abs(b.vy) + Math.abs(b.vz);
          b.quiet = sp < 0.6 ? b.quiet + DT : 0;
          if (b.quiet > 0.25) this.finish(b, 'win');
        }
        if (this.t - b.tIn > 40) this.finish(b, 'stuck');
      } else if (b.st === 2) {
        const r = Math.sqrt(b.x * b.x + b.z * b.z), pen = r + BALL - COL_R;
        if (b.y > 6.5 && pen > 0) this.contact(b, -b.x / r, 0, -b.z / r, pen, 0.5, 0.15, 0.002, 4);
        const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz), k = Math.max(0, 1 - 0.05 * sp * DT);
        b.vx *= k; b.vy *= k; b.vz *= k;
        if (b.y < 5) {
          const i0 = Math.floor(b.x), j0 = Math.floor(b.z);
          for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) {
            const c = this.grid.get(i * 1000 + j);
            if (c) for (const m of c) {
              const h = L.heap[m], dx = b.x - h[0], dy = b.y - h[1], dz = b.z - h[2], l2 = dx * dx + dy * dy + dz * dz;
              if (l2 < 4 * BALL * BALL) { const l = Math.sqrt(l2); this.contact(b, dx / l, dy / l, dz / l, 2 * BALL - l, 0.45, 0.2, 0.03, 5); }
            }
          }
          if (r > L.heapR - 0.5) this.contact(b, -b.x / r, 0, -b.z / r, r - L.heapR + 0.5, 0.4, 0.2, 0.01, 5);
          const q = Math.abs(b.vx) + Math.abs(b.vy) + Math.abs(b.vz);
          b.quiet = q < 0.9 ? b.quiet + DT : 0;
          b.pit = (b.pit || 0) + DT;
          if (b.quiet > 0.15 || b.pit > 4 || b.y < -3) this.finish(b, 'lose');
        }
      } else if (b.st === 4) { if (b.y < b.dish.cy - 12) this.finish(b, 'over'); }
    }
    // 球どうし
    const B = this.balls;
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
      const a = B[i], c = B[j];
      if (a.done && c.done) continue;
      const dx = c.x - a.x, dy = c.y - a.y, dz = c.z - a.z, l2 = dx * dx + dy * dy + dz * dz;
      if (l2 >= 1 || l2 < 1e-9) continue;
      if (this.t < a.release || this.t < c.release) continue;
      const l = Math.sqrt(l2), nx = dx / l, ny = dy / l, nz = dz / l, pen = 1 - l;
      const vn = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny + (c.vz - a.vz) * nz;
      const wa = a.done ? 0 : c.done ? 1 : 0.5, wc = 1 - wa;
      a.x -= nx * pen * wa; a.y -= ny * pen * wa; a.z -= nz * pen * wa;
      c.x += nx * pen * wc; c.y += ny * pen * wc; c.z += nz * pen * wc;
      if (vn < 0) {
        const J = -1.85 * vn;
        a.vx -= nx * J * wa; a.vy -= ny * J * wa; a.vz -= nz * J * wa;
        c.vx += nx * J * wc; c.vy += ny * J * wc; c.vz += nz * J * wc;
        if (vn < -1 && this.t - a.cooldown > 0.02) { this.ev(a, 'hit', -vn, { kind: 6 }); a.cooldown = this.t; }
      }
    }
    // 回転
    for (const b of B) {
      if (b.done) continue;
      const hx = b.wx * DT * 0.5, hy = b.wy * DT * 0.5, hz = b.wz * DT * 0.5;
      const { qx, qy, qz, qw } = b;
      let x = qx + hx * qw + hy * qz - hz * qy, y = qy + hy * qw + hz * qx - hx * qz, z = qz + hz * qw + hx * qy - hy * qx, w = qw - hx * qx - hy * qy - hz * qz;
      const m = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
      b.qx = x * m; b.qy = y * m; b.qz = z * m; b.qw = w * m;
    }
    this.t += DT; this.stepN++;
  }
  finish(b, how) { b.done = true; b.end = how; b.tEnd = this.t; this.ev(b, 'end', how); if (this.balls.every((q) => q.done)) this.finished = true; }
  record() { for (const b of this.balls) b.rec.push(b.x, b.y, b.z, b.qx, b.qy, b.qz, b.qw, b.kind); }
  // ms ミリ秒ぶんだけ計算を進める
  run(ms, maxT = 200, rec = true) {
    const t0 = performance.now();
    while (!this.finished && this.t < maxT) {
      if (rec && this.stepN % REC === 0) this.record();
      this.step();
      if ((this.stepN & 255) === 0 && performance.now() - t0 > ms) return false;
    }
    if (rec) this.record();
    return true;
  }
}
// 5本目は計算上だけの押さえ（真上のすき間に球がかみ込まないように）
const ROD_C = [...RODS, PI].map(dcos), ROD_S = [...RODS, PI].map(dsin);
export const STRIDE = 8;
