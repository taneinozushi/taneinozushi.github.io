// 落ち着いて見渡すためのカメラ。傾き・急旋回・弾と一緒の回転は一切しない。
// いちばん先まで進んでいる弾の段を上から見下ろし、段が変わるときだけゆっくり移る。
const RAD = Math.PI / 180;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mix = (a, b, t) => a + (b - a) * t;
export const ease = (t) => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };

// 方位・仰角・距離から、カメラの位置と上方向を出す
export function place(o) {
  const ca = Math.cos(o.az), sa = Math.sin(o.az), ce = Math.cos(o.el), se = Math.sin(o.el);
  const up = [-se * ca, ce, -se * sa], l = [o.c[0] + up[0] * o.lift, o.c[1] + up[1] * o.lift, o.c[2] + up[2] * o.lift];
  return { c: [l[0] + ce * ca * o.dist, l[1] + se * o.dist, l[2] + ce * sa * o.dist], l, up };
}
export function blendShot(a, b, w) {
  if (w <= 0) return a; if (w >= 1) return b;
  return { c: a.c.map((v, i) => mix(v, b.c[i], w)), az: mix(a.az, b.az, w), el: mix(a.el, b.el, w), dist: Math.exp(mix(Math.log(a.dist), Math.log(b.dist), w)), lift: mix(a.lift, b.lift, w), fov: mix(a.fov, b.fov, w), clip: mix(a.clip, b.clip, w) };
}

// 指定した点がすべて画面の枠 [左右, 下, 上] に収まる距離を求める
function fit(pts, c, az, el, view, box) {
  const o = { c, az, el, dist: 20, lift: 0, fov: view.fov, clip: 999 }, tv = Math.tan((view.fov * RAD) / 2), th = tv * view.aspect;
  const span = () => {
    const p = place(o), ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el), f = [-ce * ca, -se, -ce * sa], r = [sa, 0, -ca];
    let x = 0, y0 = 9, y1 = -9;
    for (const q of pts) { const d = [q[0] - p.c[0], q[1] - p.c[1], q[2] - p.c[2]], z = Math.max(0.01, d[0] * f[0] + d[1] * f[1] + d[2] * f[2]); x = Math.max(x, Math.abs(d[0] * r[0] + d[2] * r[2]) / z / th); const y = (d[0] * p.up[0] + d[1] * p.up[1] + d[2] * p.up[2]) / z / tv; y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return [x, y0, y1];
  };
  for (let k = 0; k < 14; k++) {
    const [x, y0, y1] = span(), s = Math.max(x / box[0], (y1 - y0) / (box[2] - box[1]));
    o.dist = clamp(o.dist * mix(1, s, 0.9), 3, 600);
    const m = span(); o.lift += ((m[1] + m[2]) / 2 - (box[1] + box[2]) / 2) * tv * o.dist;
  }
  return o;
}
const disc = (x, y, z, r, n = 20) => Array.from({ length: n }, (_, i) => [x + r * Math.cos((i / n) * 6.2832), y, z + r * Math.sin((i / n) * 6.2832)]);

export const NEAR = 0.56; // 「近く」で写す範囲（皿の半径に対する割合）
// 画面の形ごとに、各段の構図を一度だけ計算しておく
export function makeShots(L, aspect) {
  const tall = aspect < 0.8, wide = aspect > 1.25, v = { aspect, fov: tall ? 52 : 40 }, box = tall ? [0.95, -0.62, 0.72] : [0.94, -0.74, 0.84], mid = tall ? [0.95, -0.56, 0.66] : box;
  const AZ = [60, 65, 80, 50, 60, 62], D = L.dishes, rim = (d, k = 1) => disc(d.cx, d.cy + d.eval(d.R, 0), d.cz, d.R * k), cut = (o, c) => ({ ...o, clip: c }); // 皿を隠す手前の物は描かない
  const set = (el, az, k0) => ({ dish: D.map((d, k) => cut(fit(rim(d, k === 5 ? Math.max(k0, 0.8) : k0), [d.cx, d.cy + 1.4, d.cz], az ?? AZ[k] * RAD, el, v, k === 5 ? [0.72, -0.5, 0.6] : box), d.R * 0.8 + (k ? 9 : 16))) });
  return {
    aspect,
    over: set(55 * RAD, null, 1.03),
    top: set(88 * RAD, 62 * RAD, 1.03),
    near: set(46 * RAD, null, NEAR),
    pay: fit([...rim(D[5]), ...disc(0, 0, 0, 15.5), [0, tall ? 16 : 9, 0]], [D[5].cx * 0.5, 3, D[5].cz * 0.5], 118 * RAD, 27 * RAD, v, mid),
    whole: fit([...D.flatMap((d) => rim(d)), [0, 90, 0], ...disc(0, 0, 0, 17)], [0, 44, 0], 60 * RAD, (wide ? 20 : 24) * RAD, { aspect, fov: tall ? 40 : 34 }, tall ? [0.96, -0.6, 0.76] : [0.92, -0.86, 0.94]),
  };
}
// 点 q が画面からはみ出さないために、どれだけ引けばよいか
export function roomFor(o, aspect, q) {
  const tv = Math.tan((o.fov * RAD) / 2), th = tv * aspect;
  for (let m = 1; m < 2.2; m *= 1.06) { const p = place({ ...o, dist: o.dist * m, lift: o.lift * m }), f = [0, 1, 2].map((c) => (p.l[c] - p.c[c]) / (o.dist * m)), d = q.map((v, c) => v - p.c[c]), z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2]; if (z > 1 && Math.abs(d[0] * Math.sin(o.az) - d[2] * Math.cos(o.az)) / z / th < 0.9 && Math.abs((d[0] * p.up[0] + d[1] * p.up[1] + d[2] * p.up[2]) / z / tv) < 0.8) return m; }
  return 2.2;
}
