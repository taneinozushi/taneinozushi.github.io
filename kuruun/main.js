import { buildLayout, Sim, DT, BALL } from './sim.js';
import { buildWorld, STAGES, MAXB, MAXI } from './world.js';
import { makeShots, place, blendShot, roomFor, ease, NEAR } from './cam.js';
import { Post } from './post.js';
import { Sound } from './audio.js';

const $ = (i) => document.getElementById(i);
const prog = (p, m) => { document.querySelector('#load i').style.setProperty('--p', p + '%'); if (m) $('msg').textContent = m; };
const next = () => new Promise((r) => setTimeout(r, 16));
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const dbg = (window.__croon = {});
const AUTO = 1.2; // 自動の間隔（秒）
const VIEWS = [['over', '俯瞰'], ['top', '真上'], ['near', '近く'], ['whole', '全体']];
const GAP = 0.17; // 発射口で弾どうしが重ならない最短の間隔

async function loadThree() {
  let err;
  for (const u of ['https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js', 'https://unpkg.com/three@0.170.0/build/three.module.min.js']) { try { return await import(u); } catch (e) { err = e; } }
  throw err;
}

async function boot() {
  prog(12, '組み立て中');
  const THREE = await loadThree();
  await document.fonts?.load('40px "Dela Gothic One"', '当外').catch(() => {});
  prog(40, '皿とレールを組み立て中'); await next();

  const cv = $('cv'), renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: 'high-performance', alpha: false });
  const phone = matchMedia('(pointer:coarse)').matches && Math.min(screen.width, screen.height) < 900;
  const q = phone
    ? { aniso: 4, shadow: 1024, heapDetail: 2, rodSeg: 5, dust: 220, ballSeg: 28, rain: 260, taps: 8, msaa: 4, cube: 192, dpr: 1.9, live: 90, shade: 9 }
    : { aniso: 8, shadow: 2048, heapDetail: 3, rodSeg: 6, dust: 500, ballSeg: 48, rain: 420, taps: 12, msaa: 4, cube: 320, dpr: 2, live: 150, shade: MAXB };
  Object.assign(q, dbg.q || {});
  q.aniso = Math.min(q.aniso, renderer.capabilities.getMaxAnisotropy());
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // 色の仕上げは post.js で行う
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;

  const L = buildLayout(), W = buildWorld(THREE, renderer, L, q), { scene, U, ballSets } = W;
  prog(65, '光を回しています'); await next();

  /* ---------- 映り込み：皿ごとに、まわりの景色を一度だけ撮っておく ---------- */
  const mkCube = (n) => { const rt = new THREE.WebGLCubeRenderTarget(n, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), c = new THREE.CubeCamera(0.22, 170, rt); c.children.forEach((k) => { k.layers.enable(1); k.layers.enable(3); }); return { rt, c }; };
  const still = mkCube(256), dummy = mkCube(4), pmrem = new THREE.PMREMGenerator(renderer), hazeIn = 0.0055;
  const shoot = (cube, x, y, z) => { cube.c.position.set(x, y, z); cube.c.updateMatrixWorld(true); W.aimLight(new THREE.Vector3(x, y, z)); renderer.shadowMap.needsUpdate = true; U.uCut.value.z = 0; U.uHaze.value = hazeIn; W.dust.visible = false; cube.c.update(renderer, scene); W.dust.visible = true; };
  W.dishes.forEach((d) => (d.gu.uCube.value = dummy.rt.texture)); W.heapHi.visible = false; W.heapLo.visible = true;
  for (let k = 0; k < 2; k++) { shoot(still, -31, 50, 12); const env = pmrem.fromCubemap(still.rt.texture); scene.environment?.dispose?.(); scene.environment = env.texture; await next(); }
  const cubes = L.dishes.map(() => mkCube(q.cube));
  for (let k = 0; k < cubes.length; k++) { const D = L.dishes[k]; shoot(cubes[k], D.cx, D.cy + 1.75, D.cz); prog(66 + k * 4); await next(); }
  cubes.forEach((c, k) => { W.dishes[k].gu.uCube.value = c.rt.texture; ballSets[k].u.uCube.value = c.rt.texture; ballSets[k].u.uCC.value.copy(c.c.position); });
  { const s = ballSets[cubes.length]; s.u.uCube.value = still.rt.texture; s.u.uCC.value.set(0, 0, 0); s.u.uFar.value = 1e4; }

  const post = new Post(THREE, renderer, q), cam = new THREE.PerspectiveCamera(60, 1, 0.09, 230); for (const i of [1, 2, 3]) cam.layers.enable(i);
  let dpr = Math.min(q.dpr, devicePixelRatio || 1), shots = null;
  function resize() {
    const w = Math.max(2, cv.clientWidth), h = Math.max(2, cv.clientHeight);
    renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); const s = renderer.getDrawingBufferSize(new THREE.Vector2()); post.setSize(s.x, s.y); cam.aspect = w / h; if (!shots || Math.abs(shots.aspect - cam.aspect) > 0.01) shots = makeShots(L, cam.aspect); W.dust.material.uniforms.uH.value = s.y;
  }
  new ResizeObserver(resize).observe(cv); resize();

  /* ---------- 進行 ---------- */
  const snd = new Sound(), sim = new Sim(L, (Math.random() * 2e9) | 0, 0);
  let queue = 0, auto = false, autoT = 0, gateT = 0, fired = 0, best = 0, wins = 0, view = -1, want = -1, wantT = 0, shot = null, from = null, fromK = 1, fromT = 1, zoomOut = 1, viewI = 0, payT = -1, party = 0, flash = 0, capT = 0, acc = 0, time = 0;
  const store = (() => { try { return JSON.parse(localStorage.getItem('croon5b') || 'null') || {}; } catch { return {}; } })(); fired = store.fired | 0; best = Math.min(5, store.best | 0); wins = store.wins | 0; viewI = VIEWS[store.cam | 0] ? store.cam | 0 : 0;
  const save = () => { try { localStorage.setItem('croon5b', JSON.stringify({ fired, best, wins, cam: viewI })); } catch {} };
  $('steps').innerHTML = STAGES.map((s) => `<li style="--c:${s.css}">${s.kanji}</li>`).join(''); const steps = [...$('steps').children];
  const hud = () => { $('rec').textContent = fired ? `発射 ${fired}発　最高 ${best ? STAGES[best - 1].kanji + '段突破' : '突破なし'}　大当り ${wins}回` : ''; };
  function caption(a, b, hold, color = '#fff') { const c = $('cap'); c.classList.remove('pop', 'show'); void c.offsetWidth; c.firstElementChild.textContent = a; c.firstElementChild.style.color = color; c.lastElementChild.textContent = b; c.classList.add('pop', 'show'); capT = hold; }
  // いまの構図から次の構図へ、時間をかけて移る
  const glide = (sec) => { if (shot) { from = shot; fromK = 0; fromT = sec; } };

  // 指で動かした向きや拡大を、いまの構図からなめらかに戻す
  const home = (sec) => { if (!shot) return; const y = Math.atan2(Math.sin(yaw), Math.cos(yaw)); from = { ...shot, az: shot.az + y, el: THREE.MathUtils.clamp(shot.el + pitch, 0.06, 1.55), dist: shot.dist * zoom }; fromK = 0; fromT = sec; yaw = pitch = 0; zoom = 1; };
  const label = () => { const n = VIEWS[viewI][1]; $('view').lastElementChild.textContent = n; $('view').setAttribute('aria-label', 'カメラを切り替える。いまは' + n); };

  const press = () => { snd.start(); queue++; document.body.classList.add('run'); };
  function event(e) {
    const b = sim.balls.find((x) => x.id === e.b); if (!b) return;
    const k = b.st === 1 ? b.dish.id : -1, near = view < 0 ? 0.35 : k === view || (k < 0 && view === 0) ? 0.8 : 0.22;
    if (e.type === 'hit') snd.hit(e.v, e.kind, 1, near); else if (e.type === 'lip') snd.hit(3 + e.v * 0.45, 3, 1, near);
    else if (e.type === 'enter') { b.stage = e.v; if (e.v > 0) snd.enter(Math.min(4, e.v)); if (e.v > 0 && e.v < 5 && e.v >= Math.max(1, view)) caption(`${STAGES[e.v].kanji}段目`, '', 1.5, STAGES[e.v].css); }
    else if (e.type === 'drop' && e.win) { b.stage = e.v + 1; snd.pass(e.v); if (e.v + 1 > best) { best = e.v + 1; save(); hud(); } }
    else if (e.type === 'drop') b.stage = -1;
    else if (e.type === 'end') { b.gone = e.v === 'win' ? 9 : 0.8; if (e.v === 'win') { wins++; save(); hud(); payT = 0; W.rainReset(); snd.win(); caption('大当り', '五段すべて突破', 6, '#ffd257'); flash = 0.25; } }
  }

  /* ---------- 操作 ---------- */
  let yaw = 0, pitch = 0, zoom = 1, tapT = 0, pinch = 0; const pts = new Map();
  cv.addEventListener('pointerdown', (e) => { const n = performance.now(); if (n - tapT < 300 && pts.size === 0) home(0.9); tapT = n; cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); });
  cv.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY;
    if (pts.size === 1) { yaw += dx * 0.0045; pitch = Math.max(-0.85, Math.min(0.75, pitch + dy * 0.004)); }
    else { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom = Math.max(0.3, Math.min(4, (zoom * pinch) / d)); pinch = d; }
  });
  const up = (e) => { pts.delete(e.pointerId); pinch = 0; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', (e) => { e.preventDefault(); zoom = Math.max(0.3, Math.min(4, zoom * Math.exp(e.deltaY * 0.001))); }, { passive: false });
  $('fire').onclick = press;
  $('auto').onclick = () => { snd.start(); auto = !auto; autoT = 0; $('auto').setAttribute('aria-pressed', auto); $('auto').innerHTML = auto ? '自動を<br>止める' : '自動'; if (auto) document.body.classList.add('run'); };
  $('view').onclick = () => { viewI = (viewI + 1) % VIEWS.length; if (view < 0 || (view === 6 && payT < 0)) { view = want = 0; document.body.classList.add('run'); } home(2.2); label(); save(); };
  label();
  addEventListener('keydown', (e) => { if (e.key === 'c') $('view').click(); if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); press(); } });
  document.addEventListener('visibilitychange', () => { if (snd.c) document.hidden ? snd.c.suspend() : snd.c.resume(); });
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); renderer.setAnimationLoop(null); snd.quiet(); caption('停止しました', 'ページを読み込み直してください', 1e9); });

  /* ---------- 弾を並べる ---------- */
  const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), ps = new THREE.Vector3(), sc = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), m1 = new THREE.Matrix4();
  function placeBalls() {
    const n = ballSets.map(() => 0), last = ballSets.length - 1; W.dishes.forEach((d) => (d.gu.uBN.value = 0));
    for (const b of sim.balls) {
      let set = last, on = 0, nx = 0, ny = 1, nz = 0, w = 0;
      for (let k = 0; k < L.dishes.length; k++) {
        const D = L.dishes[k], x = b.x - D.cx, z = b.z - D.cz, y = b.y - D.cy; if (x * x + z * z > D.R * D.R || y > 5 || y < -0.3) continue; set = k;
        let qx = x, qz = z; for (let j = 0; j < 3; j++) { D.eval(qx, qz); const l = y - D.h; qx += (x + l * D.gx - qx) * 0.8; qz += (z + l * D.gz - qz) * 0.8; }
        D.eval(qx, qz); const il = 1 / Math.hypot(D.gx, 1, D.gz); nx = -D.gx * il; ny = il; nz = -D.gz * il; const px = D.cx + qx, py = D.cy + D.h, pz = D.cz + qz, h = (b.x - px) * nx + (b.y - py) * ny + (b.z - pz) * nz; if (h > 0.42 && h < 3) { on = 1; w = -(nx * px + ny * py + nz * pz); }
        const g = W.dishes[k].gu; if (g.uBN.value < q.shade) g.uB.value[g.uBN.value++].set(b.x, b.y, b.z, BALL); break;
      }
      const s = ballSets[set], i = n[set]; if (i >= MAXI) continue; n[set]++;
      const f = b.done ? Math.min(1, Math.max(0.001, b.gone * 2)) : 1; ps.set(b.x, b.y, b.z); qt.set(b.qx, b.qy, b.qz, b.qw); sc.set(f, f, f); m4.compose(ps, qt, sc); s.m.setMatrixAt(i, m4);
      s.pl.setXYZW(i, nx, ny, nz, w); s.on.setXY(i, on, Math.max(0, 1 - Math.hypot(b.wx, b.wy, b.wz) / 34));
    }
    ballSets.forEach((s, k) => { s.m.count = n[k]; s.m.visible = n[k] > 0; if (n[k]) s.m.instanceMatrix.needsUpdate = s.pl.needsUpdate = s.on.needsUpdate = true; });
  }

  /* ---------- 毎フレーム ---------- */
  let lastT = 0, ms = 16, tune = 0;
  function frame(now, force) {
    const real = force ?? Math.min(0.05, Math.max(0.001, (now - lastT) / 1000)); lastT = now; time += real; U.uTime.value = time;
    if (force === undefined) { ms += (real * 1000 - ms) * 0.05; tune += real; if (tune > 2.5) { tune = 0; const min = phone ? 0.9 : 0.9; if (ms > 25 && dpr > min) { dpr = Math.max(min, dpr * 0.84); resize(); } } }
    // 発射：押した回数だけ順に出す
    if (auto) { autoT -= real; if (autoT <= 0) { autoT += AUTO; if (queue < 3) queue++; } }
    gateT -= real; if (queue > 0 && gateT <= 0 && sim.balls.length < q.live) { queue--; gateT = GAP; const b = sim.spawn(); b.stage = 0; fired++; snd.shoot(); hud(); if (fired % 10 === 0) save(); }
    // 物理
    acc += real; let guard = performance.now() + 24; while (acc >= DT) { acc -= DT; sim.step(); if (sim.events.length) { for (const e of sim.events) event(e); sim.events.length = 0; } if (sim.stepN % 120 === 0 && force === undefined && performance.now() > guard) { acc = 0; break; } }
    for (const b of sim.balls) if (b.done) b.gone = (b.gone ?? 0.6) - real; if (sim.balls.some((b) => b.done && b.gone <= 0)) sim.balls = sim.balls.filter((b) => !(b.done && b.gone <= 0));

    // いちばん先へ進んでいる弾の段を見る。戻るときは少し待つ
    let lead = null; for (const b of sim.balls) if (!b.done && b.stage >= 0 && (!lead || b.stage > lead.stage || (b.stage === lead.stage && b.id === leadId))) lead = b; leadId = lead ? lead.id : -1;
    let tgt = lead ? lead.stage : view; if (payT >= 0) { payT += real; tgt = payT < 0.6 ? 5 : 6; if (payT > 11) payT = -1; }
    if (tgt !== want) { want = tgt; wantT = tgt > view || payT >= 0 || view === 6 ? 0 : 3; } wantT -= real;
    if (want !== view && wantT <= 0) { glide(view < 0 ? 3 : want === 6 ? 4.4 : 3.8); view = want; }
    const occupied = [0, 0, 0, 0, 0, 0]; for (const b of sim.balls) if (!b.done && b.st === 1) occupied[b.dish.id]++;
    steps.forEach((e, i) => { const c = occupied[i] ? 'ok' : i === view ? 'on' : ''; if (e.className !== c) e.className = c; });

    // カメラ
    const vm = VIEWS[viewI][0], whole = view < 0 || vm === 'whole'; let o = view < 0 ? { ...shots.whole, az: shots.whole.az + (calm ? 0 : Math.sin(time * 0.05) * 0.35) } : whole ? shots.whole : view === 6 ? shots.pay : shots[vm].dish[view];
    if (fromK < 1) { fromK = Math.min(1, fromK + real / fromT); o = blendShot(from, o, ease(fromK)); } shot = o;
    let need = 1, up = 2.6, down = 0.9;
    if (!whole && view < 6 && lead) {
      if (vm === 'near') { const D = L.dishes[view], r = lead.st === 1 && lead.dish === D ? Math.hypot(lead.x - D.cx, lead.z - D.cz) : D.R; need = THREE.MathUtils.clamp((r + 1.2) / (D.R * NEAR), 1, 1 / NEAR); up = down = 0.7; } // 弾が真ん中へ寄るにつれて、ゆっくり近づく
      else if (lead.st === 0 || fromK < 1) need = roomFor(o, cam.aspect, [lead.x, lead.y, lead.z]);
    }
    zoomOut += (need - zoomOut) * (1 - Math.exp(-real * (need > zoomOut ? up : down)));
    const p = place({ ...o, az: o.az + yaw, el: THREE.MathUtils.clamp(o.el + pitch, 0.06, 1.55), dist: o.dist * zoomOut * zoom, lift: o.lift * zoomOut });
    v1.fromArray(p.c); v2.fromArray(p.l); v3.fromArray(p.up); m1.lookAt(v1, v2, v3); cam.position.copy(v1); cam.quaternion.setFromRotationMatrix(m1);
    const far = v1.distanceTo(v2); cam.fov = o.fov; cam.near = far - Math.min(o.clip, 900); if (cam.near < 0.5) cam.near = THREE.MathUtils.clamp(far * 0.06, 0.1, 9); cam.far = far + 190; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    // 吹き抜けの外から見るときは、手前側の壁・回廊を切り取って中を見せる
    const out = Math.hypot(v1.x, v1.z), inside = out < 36 && v1.y < 104; U.uCut.value.set(v1.x / (out || 1), v1.z / (out || 1), inside ? 0 : 1); W.setInside(inside); W.setHaze(far);

    // 大当たり
    if (payT >= 0 && payT < 9) { party = Math.min(1, party + real * 0.8); W.rainStep(Math.min(real, 0.034)); if (payT > 0.7 && payT < 7.5) snd.pour(real); } else party = Math.max(0, party - real * 0.6);
    if (payT < 0 && party <= 0 && W.rain.visible) W.rain.visible = false;
    U.uParty.value = party; flash = Math.max(0, flash - real);
    W.dishes.forEach((d, k) => { const w = Math.max(occupied[k] ? 1 : 0, party); d.k = (d.k || 0) + (w - (d.k || 0)) * Math.min(1, real * 4); d.led.color.copy(d.ledCol).multiplyScalar(0.7 + 3.2 * d.k); d.glows.forEach((m, i) => m.color.copy(d.glowCol[i]).multiplyScalar(0.45 + d.k * 0.75)); });
    placeBalls();
    // 音
    let rv = 0, rk = 0; for (const b of sim.balls) if (!b.done) { const v = Math.hypot(b.vx, b.vy, b.vz); if ((b.stage === view || (b.st === 0 && view === 0)) && v > rv) { rv = v; rk = b.kind; } } if (rv > 0.5) snd.roll(rk, rv, 1, 9); else snd.quiet();
    if (whole) v2.set(0, 46, 0); else if (view === 6) v2.set(6, 5, 12); else { const D = L.dishes[view], t = lead && lead.st === 0 && fromK < 1 ? 0.5 : 0; v2.set(D.cx, D.cy + 1, D.cz); if (t) v2.lerp(v3.set(lead.x, lead.y, lead.z), t); } W.aimLight(v2); renderer.shadowMap.needsUpdate = true;
    const low = cam.position.length() < 45; W.heapHi.visible = low; W.heapLo.visible = !low;
    post.render(scene, cam, { ball: v1, ballPrev: v1, ballOn: false, blur: calm ? 0 : Math.min(0.4, (0.3 / 60) / real), focus: 40, dof: 0, exposure: 1 + party * 0.12, flash: flash * 0.5 });
    if (capT > 0) { capT -= real; if (capT <= 0) $('cap').classList.remove('show'); }
  }
  let leadId = -1;
  Object.assign(dbg, { user(y, p2, z) { yaw = y; pitch = p2; zoom = z; }, sim, frame, W, L, renderer, cam, press, setDpr(v) { dpr = v; resize(); }, info: () => ({ n: sim.balls.length, queue, fired, best, wins, view, want, auto, cam: VIEWS[viewI][1] }) });
  W.rainReset(); renderer.setRenderTarget(post.a); W.rain.visible = true; ballSets.forEach((s) => (s.m.visible = true)); renderer.compile(scene, cam); W.rain.visible = false; // 途中で止まらないよう先に準備
  hud(); frame(0, 0.016); prog(100); await next(); $('load').classList.add('off'); setTimeout(() => $('load').remove(), 900);
  if (!dbg.manual) { lastT = performance.now(); renderer.setAnimationLoop((n) => frame(n)); }
  dbg.ready = true;
}
boot().catch((e) => { console.error(e); prog(100, 'この端末では3D表示を始められませんでした。ページを読み込み直してください。'); dbg.err = String((e && e.stack) || e); });
