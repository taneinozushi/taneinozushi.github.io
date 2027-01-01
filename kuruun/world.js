// 見た目：巨大なコンクリートの吹き抜け、5枚の皿、レール、鏡面の球。
import { BALL, CAGE, COL_R, HALL_R, HALL_H, RODS, FIL } from './sim.js';

export const STAGES = [
  { kanji: '一', name: '白磁', css: '#f3efe6', led: [1.0, 0.95, 0.85] },
  { kanji: '二', name: '瑠璃', css: '#3f74ff', led: [0.12, 0.32, 1.0] },
  { kanji: '三', name: '翡翠', css: '#19b67f', led: [0.05, 0.9, 0.5] },
  { kanji: '四', name: '朱漆', css: '#ec3323', led: [1.0, 0.1, 0.05] },
  { kanji: '五', name: '黄金', css: '#f2b929', led: [1.0, 0.66, 0.12] },
];
export const MAXB = 12; // 皿1枚の影と映り込みに使う弾の上限
export const MAXI = 160; // 同時に描く弾の上限
export const LEDGES = [9, 27, 45, 63, 81];

export function buildWorld(THREE, renderer, L, q) {
  const scene = new THREE.Scene();
  const fogCol = new THREE.Color(0.2, 0.19, 0.185);
  scene.fog = new THREE.FogExp2(fogCol, 0.0055);
  scene.background = fogCol;
  const C = (r, g, b) => new THREE.Color(r, g, b);
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const insideOnly = []; // 中から見るときだけ描くもの
  const far = (o) => { o.traverse((m) => m.layers.set(1)); return o; }; // 球の映り込みでは省く細部

  // 皿ごとに「上にいる弾」と「まわりの景色」を持つ
  const mkGroup = () => ({ uB: { value: Array.from({ length: MAXB }, () => new THREE.Vector4(0, -999, 0, BALL)) }, uBN: { value: 0 }, uCube: { value: null }, uRefl: { value: 1 } });
  let GU = mkGroup();
  const U = {
    uTime: { value: 0 },
    uParty: { value: 0 },
    uCut: { value: new THREE.Vector3(1, 0, 0) },
    uHaze: { value: 0.0055 },
  };

  /* ---------- 下ごしらえ ---------- */
  function grid(nu, nv, fn, closed) {
    // fn(u, v) → [x, y, z]
    const pos = [], idx = [], cu = closed ? nu : nu + 1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i < cu; i++) pos.push(...fn(i / nu, j / nv));
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * cu + i, b = j * cu + ((i + 1) % cu), c = a + cu, d = b + cu;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  function merge(list) {
    const pos = [], nor = [], idx = [];
    for (const g of list) {
      const o = pos.length / 3, p = g.attributes.position.array, n = g.attributes.normal.array;
      for (let i = 0; i < p.length; i++) { pos.push(p[i]); nor.push(n[i]); }
      const ix = g.index ? g.index.array : [...Array(p.length / 3).keys()];
      for (let i = 0; i < ix.length; i++) idx.push(ix[i] + o);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    return g;
  }
  const add = (geo, mat, { cast = false, recv = false, detail = false } = {}) => {
    const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = recv; if (detail) m.layers.set(1); scene.add(m); return m;
  };
  function beam(a, b, r0, r1 = r0, seg = 8) {
    const d = V3().subVectors(b, a), g = new THREE.CylinderGeometry(r1, r0, d.length(), seg, 1);
    g.applyMatrix4(new THREE.Matrix4().compose(V3().addVectors(a, b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d.normalize()), V3(1, 1, 1)));
    return g;
  }
  const canvasTex = (w, h, draw, o = {}) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = q.aniso; Object.assign(t, o); return t;
  };
  let sd = 5; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const noiseTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 2600; k++) {
      const r = 1 + rnd() * rnd() * 34, x = rnd() * w, y = rnd() * h, v = rnd() < 0.5 ? 0 : 255;
      g.fillStyle = `rgba(${v},${v},${v},${0.035 + 0.05 * rnd()})`;
      for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { if (x + ox + r < 0 || x + ox - r > w || y + oy + r < 0 || y + oy - r > h) continue; g.beginPath(); g.arc(x + ox, y + oy, r, 0, 7); g.fill(); }
    }
  });

  /* ---------- 材質 ---------- */
  const steel = new THREE.MeshStandardMaterial({ color: C(0.72, 0.73, 0.75), metalness: 1, roughness: 0.2, envMapIntensity: 1.25 });
  const gun = new THREE.MeshStandardMaterial({ color: C(0.2, 0.205, 0.215), metalness: 0.9, roughness: 0.38 });
  const paint = new THREE.MeshStandardMaterial({ color: C(0.075, 0.075, 0.08), metalness: 0.3, roughness: 0.42 });
  const gold = new THREE.MeshStandardMaterial({ color: C(1.0, 0.7, 0.27), metalness: 1, roughness: 0.18, envMapIntensity: 1.3 });
  const mats = { steel, gun, paint, gold };

  /* ---------- 吹き抜け（光は焼き込み式の計算） ---------- */
  const bakedGLSL = `
    uniform float uTime, uParty, uHaze; uniform vec3 uCut;
    const float SLOTS = 8.0;
    float slotDist(vec3 p, float r){ float a = atan(p.z,p.x)/6.2831853*SLOTS; return abs(fract(a+0.5)-0.5)/SLOTS*6.2831853*r; }
    vec3 hallLight(vec3 p){
      vec3 e = vec3(0.62,0.72,0.9)*(0.10 + 1.25*exp(-(${HALL_H.toFixed(1)}-p.y)/26.0));
      vec3 warm = mix(vec3(1.0,0.80,0.58), vec3(1.0,0.62,0.16)*1.5, uParty);
      float sd = slotDist(p, length(p.xz));
      e += warm*0.75*exp(-sd/3.2)*smoothstep(0.0,6.0,p.y);
      float a = atan(p.z,p.x)/6.2831853*96.0;
      float sc = 0.62+0.38*cos((a)*6.2831853);
      ${LEDGES.map((y) => `{ float d = ${y.toFixed(1)}-0.9-p.y; if(d>0.0){ float s = mix(sc,1.0,clamp(d/7.0,0.0,1.0)); e += warm*1.5*s*exp(-d/3.4)*(1.0-exp(-d*3.0)); } }`).join('\n')}
      e += warm*0.16;
      return e;
    }
    vec3 fogMix(vec3 c, vec3 p){ float d = length(p-cameraPosition)*uHaze; return mix(c, vec3(${fogCol.r},${fogCol.g},${fogCol.b})*(1.0+0.9*uParty*vec3(1.0,0.6,0.2)), 1.0-exp(-d*d)); }`;
  const baked = (body, extra = {}) => new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uParty: U.uParty, uCut: U.uCut, uHaze: U.uHaze, uN: { value: noiseTex }, ...extra.uniforms },
    side: extra.side || THREE.FrontSide,
    vertexShader: `varying vec3 vP; varying vec3 vN; void main(){ vec4 w = modelMatrix * ${extra.inst ? 'instanceMatrix *' : ''} vec4(position,1.0); vP = w.xyz; vN = normalize(mat3(modelMatrix) * ${extra.inst ? 'mat3(instanceMatrix) *' : ''} normal); gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec3 vP; varying vec3 vN; uniform sampler2D uN; ${bakedGLSL} void main(){ ${extra.cut ? 'if(uCut.z>0.5 && dot(vP.xz,uCut.xy)>-6.0) discard;' : ''} vec3 col; ${body} gl_FragColor = vec4(fogMix(col, vP),1.0); }`,
  });
  const wallMat = baked(`
    float th = atan(vP.z,vP.x)/6.2831853;
    vec2 uv = vec2(th*48.0, (vP.y+4.5)/4.5);
    vec2 id = floor(uv), f = fract(uv), m = vec2(f.x*6.02, f.y*4.5);
    float px = max(fwidth(vP.y), length(fwidth(vP.xz)))*0.8;
    float h1 = fract(sin(dot(id,vec2(12.98,78.23)))*43758.5);
    float n = texture2D(uN, vec2(th*30.0, vP.y*0.1)).r*0.6 + texture2D(uN, vec2(th*96.0, vP.y*0.33)).r*0.4;
    float alb = 0.36*(0.90+0.2*h1)*(0.55+0.9*n);
    vec2 ed = min(m, vec2(6.02,4.5)-m);
    float line = 1.0-smoothstep(0.03,0.03+px+0.03,min(ed.x,ed.y));
    alb *= 1.0-0.62*line*min(1.0,0.10/px);
    vec2 t = abs(m-vec2(3.01,2.25))-vec2(1.55,1.12);
    float hole = 1.0-smoothstep(0.11,0.13+px,length(t));
    alb *= 1.0-0.7*hole*min(1.0,0.2/px);
    col = alb*hallLight(vP);
    float sd = slotDist(vP, ${HALL_R.toFixed(1)});
    float seg = step(0.12, fract(vP.y/18.0));
    float on = (1.0-smoothstep(0.34,0.36+px,sd))*seg*step(2.0,vP.y);
    vec3 lamp = mix(vec3(1.0,0.86,0.66)*7.0, vec3(1.0,0.62,0.15)*(9.0+4.0*sin(uTime*9.0-vP.y*0.35)), uParty);
    col = mix(col, lamp, on);`, { side: THREE.BackSide });
  add(new THREE.CylinderGeometry(HALL_R, HALL_R, HALL_H + 4, 96, 1, true).translate(0, HALL_H / 2 - 2, 0), wallMat);

  // 天窓
  const ceil = baked(`
    float r = length(vP.xz);
    float px = fwidth(r)+0.02;
    float ang = atan(vP.z,vP.x);
    float win = 1.0-smoothstep(15.0,15.0+px,r);
    vec2 g = abs(fract(vP.xz/5.0+0.5)-0.5)*5.0;
    float bar = 1.0-smoothstep(0.16,0.16+px,min(g.x,g.y));
    float ring = smoothstep(21.0-px,21.0,r)*(1.0-smoothstep(21.7,21.7+px,r)) + smoothstep(32.0-px,32.0,r)*(1.0-smoothstep(32.6,32.6+px,r));
    vec3 sky = mix(vec3(0.80,0.92,1.12)*10.0, vec3(1.25,0.85,0.35)*11.0, uParty);
    float n = texture2D(uN, vP.xz*0.05).r;
    vec3 conc = vec3(0.10)*(0.5+n) + vec3(0.5,0.6,0.75)*0.35*exp(-max(0.0,r-15.0)/5.0);
    col = mix(conc, sky*(1.0-0.93*bar), win);
    col = mix(col, mix(vec3(1.0,0.88,0.7)*6.0, vec3(1.0,0.6,0.15)*10.0, uParty), ring);`);
  add(new THREE.CircleGeometry(HALL_R, 96).rotateX(Math.PI / 2).translate(0, HALL_H, 0), ceil);

  // 回廊・手すり・扉・人影
  {
    const parts = [], rails = [];
    for (const y of LEDGES) {
      parts.push(new THREE.LatheGeometry([[HALL_R, -0.9], [HALL_R - 0.6, -0.9], [HALL_R - 3.2, -0.45], [HALL_R - 3.2, 0], [HALL_R, 0]].map((p) => new THREE.Vector2(p[0], p[1] + y)), 96));
      for (const h of [0.55, 1.1]) rails.push(new THREE.TorusGeometry(HALL_R - 3.1, 0.035, 5, 128).rotateX(Math.PI / 2).translate(0, y + h, 0));
    }
    add(merge(parts), baked(`vec3 n = normalize(vN); if(!gl_FrontFacing) n=-n; float nz = texture2D(uN, vec2(atan(vP.z,vP.x)*6.0, vP.y*0.4+length(vP.xz)*0.2)).r;
      col = 0.33*(0.6+0.8*nz)*hallLight(vP+vec3(0.0,-1.2*step(n.y,-0.2),0.0))*(0.55+0.45*max(0.0,n.y)); if(n.y<-0.2) col*=0.7;`, { side: THREE.DoubleSide, cut: true }));
    insideOnly.push(far(add(merge(rails), steel)));
    const N = 120, posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 5).translate(0, 0.55, 0), steel, N * LEDGES.length), m4 = new THREE.Matrix4();
    let k = 0;
    for (const y of LEDGES) for (let i = 0; i < N; i++) { const a = (i / N) * 6.28318; posts.setMatrixAt(k++, m4.makeTranslation((HALL_R - 3.1) * Math.cos(a), y, (HALL_R - 3.1) * Math.sin(a))); }
    insideOnly.push(far(posts)); scene.add(posts);
    const door = new THREE.InstancedMesh(new THREE.BoxGeometry(1.3, 2.3, 0.3).translate(0, 1.15, 0), baked(`col = vec3(0.05,0.045,0.04)*hallLight(vP)*2.0 + vec3(1.0,0.75,0.45)*1.2*smoothstep(0.35,0.0,fract((vP.y)/9.0)*9.0-0.15);`, { inst: true, cut: true }), 8 * LEDGES.length);
    k = 0; const up = V3(0, 1, 0), qt = new THREE.Quaternion();
    for (const y of LEDGES) for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * 6.28318; qt.setFromAxisAngle(up, -a + Math.PI / 2); door.setMatrixAt(k++, m4.compose(V3((HALL_R - 0.1) * Math.cos(a), y, (HALL_R - 0.1) * Math.sin(a)), qt, V3(1, 1, 1))); }
    far(door); scene.add(door);
    // 見物人
    const body = new THREE.LatheGeometry([[0, 0], [0.16, 0], [0.17, 0.8], [0.25, 1.0], [0.24, 1.35], [0.09, 1.46], [0.08, 1.5], [0.12, 1.58], [0.12, 1.7], [0.07, 1.79], [0, 1.8]].map((p) => new THREE.Vector2(...p)), 10);
    const ppl = new THREE.InstancedMesh(body, baked(`float n=texture2D(uN, floor(vP.xz)*0.137).r; vec3 cl = vP.y-floor(vP.y/9.0)*9.0>1.48 ? vec3(0.42,0.27,0.2) : mix(vec3(0.05,0.055,0.07),vec3(0.3,0.27,0.24),step(0.5,n)); col = cl*hallLight(vP)*(0.6+0.5*max(0.0,vN.y+0.4))*1.5;`, { inst: true, cut: true }), 110);
    for (let i = 0; i < 110; i++) { const a = rnd() * 6.28318, y = LEDGES[(rnd() * 5) | 0], r = HALL_R - 2.75 + rnd() * 0.3, s = 0.92 + rnd() * 0.14; ppl.setMatrixAt(i, m4.compose(V3(r * Math.cos(a), y, r * Math.sin(a)), qt.identity(), V3(s, s, s))); }
    far(ppl); scene.add(ppl);
  }

  // 床と球だまりの縁
  const floorMat = new THREE.MeshStandardMaterial({ color: C(0.115, 0.112, 0.108), roughness: 0.42, metalness: 0, roughnessMap: noiseTex });
  {
    const g = new THREE.RingGeometry(L.heapR + 0.9, HALL_R, 96, 1).rotateX(-Math.PI / 2);
    const uv = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 9, p.getZ(i) / 9);
    add(g.translate(0, -0.4, 0), floorMat, { recv: true });
    add(new THREE.LatheGeometry([[L.heapR, -3], [L.heapR, 0.35], [L.heapR + 0.15, 0.5], [L.heapR + 0.8, 0.5], [L.heapR + 0.95, 0.35], [L.heapR + 0.95, -0.4]].map((v) => new THREE.Vector2(...v)), 96), gold, { recv: true });
    add(new THREE.CircleGeometry(L.heapR, 48).rotateX(-Math.PI / 2).translate(0, -1.6, 0), new THREE.MeshBasicMaterial({ color: 0x050505 }));
  }
  // 球の山
  const mkPearl = (lo) => {
    const m = new THREE.MeshStandardMaterial({ color: C(0.82, 0.82, 0.83), metalness: 1, roughness: 0.07, envMapIntensity: 1.15 });
    m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `outgoingLight *= mix(${lo.toFixed(2)}, 1.0, smoothstep(-0.55, 0.75, inverseTransformDirection(normal, viewMatrix).y));\n#include <opaque_fragment>`); };
    m.customProgramCacheKey = () => 'pearl' + lo; return m;
  };
  const pearl = mkPearl(0.12), pearlAir = mkPearl(0.6);
  const heapHi = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(BALL, q.heapDetail), pearl, L.heap.length);
  const heapLo = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(BALL, 1), pearl, L.heap.length);
  for (const h of [heapHi, heapLo]) {
    h.geometry.computeVertexNormals();
    const p = h.geometry.attributes.position, n = h.geometry.attributes.normal; for (let i = 0; i < p.count; i++) n.setXYZ(i, p.getX(i) / BALL, p.getY(i) / BALL, p.getZ(i) / BALL);
    const m = new THREE.Matrix4(); L.heap.forEach((c, i) => h.setMatrixAt(i, m.makeTranslation(c[0], c[1], c[2])));
    h.computeBoundingSphere(); h.layers.set(3); scene.add(h);
  }

  /* ---------- 皿 ---------- */
  const lineTile = (draw) => canvasTex(512, 512, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.strokeStyle = g.fillStyle = '#fff'; g.lineCap = 'round'; draw(g, w, h); });
  const pats = [
    // 白磁：呉須の蓮弁
    lineTile((g, w, h) => {
      const petal = (x, s, lw) => { g.lineWidth = lw; g.beginPath(); g.moveTo(x - 128 * s, h * 0.98); g.bezierCurveTo(x - 128 * s, h * 0.45, x - 50 * s, h * 0.28, x, h * (0.5 - 0.42 * s)); g.bezierCurveTo(x + 50 * s, h * 0.28, x + 128 * s, h * 0.45, x + 128 * s, h * 0.98); g.stroke(); };
      for (const x of [-128, 128, 384, 640]) { petal(x, 0.94, 11); petal(x, 0.72, 5); g.beginPath(); g.ellipse(x, h * 0.62, 17, 60, 0, 0, 7); g.fill(); }
      for (const x of [0, 256, 512]) { g.beginPath(); g.arc(x, h * 0.13, 15, 0, 7); g.fill(); g.lineWidth = 4; g.beginPath(); g.moveTo(x, h * 0.18); g.lineTo(x, h * 0.4); g.stroke(); }
    }),
    // 瑠璃：青海波
    lineTile((g, w, h) => {
      const R = 128;
      for (let j = -1; j <= 9; j++) for (let i = -1; i <= 4; i++) {
        const x = i * R * 2 + (j & 1 ? R : 0), y = j * R * 0.5 + 64;
        g.fillStyle = '#000'; g.beginPath(); g.arc(x, y, R, Math.PI, 0); g.fill();
        g.lineWidth = 9; for (const r of [R - 6, R * 0.7, R * 0.42, R * 0.16]) { g.beginPath(); g.arc(x, y, r, Math.PI, 0); g.stroke(); }
      }
    }),
    // 翡翠：七宝
    lineTile((g, w, h) => {
      g.lineWidth = 9; const R = 128;
      for (let j = -1; j <= 5; j++) for (let i = -1; i <= 5; i++) { g.beginPath(); g.arc(i * R, j * R, R * 0.707 * 1.0, 0, 7); if ((i + j) % 2 === 0) { g.stroke(); g.beginPath(); g.arc(i * R, j * R, 13, 0, 7); g.fill(); } }
      for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) if ((i + j) % 2) { g.beginPath(); g.arc(i * R, j * R, R * 0.707, 0, 7); g.stroke(); }
    }),
    // 朱漆：麻の葉
    lineTile((g, w, h) => {
      g.lineWidth = 8; const a = w / 2, b = h / 4; const P = (x, y) => [x * a / 2, y * b / 3 * 1];
      const ln = (p, q2) => { g.beginPath(); g.moveTo(...p); g.lineTo(...q2); g.stroke(); };
      for (let j = -1; j < 5; j++) for (let i = -1; i < 5; i++) {
        const ox = (i * 2 + (j & 1)) * 1, oy = j * 3;
        const c = P(ox, oy), l = P(ox - 1, oy + 3), r = P(ox + 1, oy + 3), n = P(ox + 2, oy);
        const g1 = P(ox, oy + 2), g2 = P(ox + 1, oy + 1);
        ln(c, l); ln(c, r); ln(c, n);
        for (const k of [c, l, r]) ln(g1, k); for (const k of [c, r, n]) ln(g2, k);
      }
    }),
    // 黄金：亀甲
    lineTile((g, w, h) => {
      const s = w / 3, hh = h / 4;
      for (let j = -1; j < 5; j++) for (let i = -1; i < 5; i++) {
        const cx = (i + (j & 1 ? 0.5 : 0)) * s, cy = j * hh;
        for (const [k, lw] of [[1, 10], [0.62, 6]]) { g.lineWidth = lw; g.beginPath(); for (let v = 0; v <= 6; v++) { const x = cx + [0, 0.5, 0.5, 0, -0.5, -0.5, 0][v] * s * k, y = cy + [-0.667, -0.333, 0.333, 0.667, 0.333, -0.333, -0.667][v] * hh * k; v ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
        g.beginPath(); g.arc(cx, cy, 11, 0, 7); g.fill();
      }
    }),
  ];
  const looks = [
    { base: C(0.74, 0.715, 0.66), inlay: C(0.03, 0.09, 0.42), im: 0, rough: 0.13, metal: 0, rep: 22 },
    { base: C(0.008, 0.035, 0.34), inlay: C(1.0, 0.7, 0.27), im: 1, rough: 0.1, metal: 0, rep: 18 },
    { base: C(0.008, 0.21, 0.125), inlay: C(1.0, 0.72, 0.3), im: 1, rough: 0.1, metal: 0, rep: 20 },
    { base: C(0.5, 0.016, 0.008), inlay: C(1.0, 0.68, 0.24), im: 1, rough: 0.09, metal: 0, rep: 20 },
    { base: C(1.0, 0.66, 0.21), inlay: C(0.36, 0.02, 0.01), im: 0, rough: 0.2, metal: 1, rep: 24 },
    { base: C(1.0, 0.68, 0.23), inlay: C(1.0, 0.8, 0.45), im: 1, rough: 0.12, metal: 1, rep: 12 },
  ];
  const ballGLSL = `
    uniform vec4 uB[${MAXB}]; uniform int uBN; uniform samplerCube uCube; uniform float uRefl;
    float ballAO(vec3 P, vec3 N){ float a = 1.0; for(int i=0;i<${MAXB};i++){ if(i>=uBN) break; vec3 d = uB[i].xyz-P; float l2 = dot(d,d); if(l2>16.0) continue; float l = sqrt(l2); float c = clamp(dot(N,d)/l*0.85+0.15,0.0,1.0); a *= 1.0-c*min(1.0, uB[i].w*uB[i].w/l2); } return a; }
    vec4 ballMirror(vec3 P, vec3 R, float soft){ vec4 o = vec4(0.0); float tm = 1e5; for(int i=0;i<${MAXB};i++){ if(i>=uBN) break; vec3 c = uB[i].xyz-P; float b = dot(c,R); if(b<0.0) continue; float d2 = dot(c,c)-b*b; float r = uB[i].w; float w = r*soft*b+0.012; float m = 1.0-smoothstep(r-w,r+w*0.6,sqrt(d2)); if(m<=0.0||b>tm) continue; float h = sqrt(max(0.0,r*r-min(d2,r*r))); vec3 n = normalize(R*(b-h)-c); vec3 r2 = reflect(R,n); o = vec4(textureLod(uCube, r2, 2.0).rgb*0.8, m); tm = b; } return o; }`;
  const inj = (mat, uniforms, frag) => {
    const gu = GU;
    const key = JSON.stringify(frag); mat.customProgramCacheKey = () => key; // 同じ土台の材質どうしでシェーダーが混ざらないように
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uB: gu.uB, uBN: gu.uBN, uCube: gu.uCube, uRefl: gu.uRefl }, uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vLP;').replace('#include <project_vertex>', '#include <project_vertex>\nvLP = position; vWP = (modelMatrix*vec4(transformed,1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP; varying vec3 vLP; ${ballGLSL} ${frag.head || ''}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${frag.color || ''}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${frag.rough || ''}`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${frag.metal || ''}`)
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${frag.phys || ''}`)
        .replace('#include <opaque_fragment>', `{
          vec3 wN = inverseTransformDirection(normal, viewMatrix), wV = normalize(cameraPosition-vWP), wR = reflect(-wV, wN);
          float ao = ballAO(vWP, wN); ${frag.ao || ''}
          vec4 bm = ballMirror(vWP, wR, roughnessFactor*1.6); float fr = 0.045+0.955*pow(1.0-max(0.0,dot(wN,wV)),5.0);
          vec3 F = max(vec3(fr), material.specularColor);
          outgoingLight = mix(outgoingLight, outgoingLight*mix(0.86, 0.12, metalnessFactor) + bm.rgb*F, bm.a*uRefl) * ao;
        }\n#include <opaque_fragment>`);
    };
    return mat;
  };

  const dishes = [];
  L.dishes.forEach((D, k) => {
    const gu = (GU = mkGroup());
    const look = looks[k], grp = new THREE.Group(); grp.position.set(D.cx, D.cy, D.cz); scene.add(grp);
    const NU = 144, NV = 46, R = D.R;
    const pos = [], nor = [], idx = [];
    for (let j = 0; j <= NV; j++) for (let i = 0; i < NU; i++) {
      const f = j / NV, r = R * (f < 0.8 ? f * 1.07 : 0.856 + (f - 0.8) * 0.72), a = (i / NU) * Math.PI * 2, x = r * Math.cos(a), z = r * Math.sin(a);
      const h = D.eval(x, z), l = Math.hypot(D.gx, 1, D.gz);
      pos.push(x, h, z); nor.push(-D.gx / l, 1 / l, -D.gz / l);
    }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * NU + i, b = j * NU + ((i + 1) % NU), c = a + NU, d = b + NU; idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
    const holes = Array.from({ length: 7 }, (_, i) => (D.ring[i] ? new THREE.Vector2(D.ring[i].x, D.ring[i].z) : new THREE.Vector2(999, 999)));
    const mat = inj(new THREE.MeshStandardMaterial({ color: look.base, roughness: look.rough, metalness: look.metal, envMapIntensity: 1.1 }), {
      uHoles: { value: holes }, uPat: { value: pats[Math.min(k, 4)] }, uInlay: { value: look.inlay }, uBase: { value: look.base }, uBm: { value: look.metal }, uDim: { value: new THREE.Vector4(R, D.cup ? -5 : D.rh, look.rep, look.im) }, uHr: { value: D.hole },
    }, {
      head: `uniform vec2 uHoles[7]; uniform sampler2D uPat; uniform vec3 uInlay, uBase; uniform float uBm; uniform vec4 uDim; uniform float uHr;
        float gMask, gHole; float ln(float r, float c, float w, float px){ return (1.0-smoothstep(w,w+px,abs(r-c)))*min(1.0,(2.0*w)/px+0.15); }`,
      color: `{
        float r = length(vLP.xz), px = fwidth(r)+0.004; gHole = 1.0;
        for(int i=0;i<7;i++){ float d = distance(vLP.xz, uHoles[i]); if(d<uHr+0.1) discard; gHole = min(gHole, smoothstep(uHr-0.1, uHr+1.7, d)*0.45+0.55); }
        float a = atan(vLP.z,vLP.x)/6.2831853; float v = (r/uDim.x-0.56)/0.36;
        vec2 uv = vec2(a*uDim.z, v*1.6); vec2 dx = vec2(dFdx(vLP.x*1.0),dFdy(vLP.x*1.0));
        vec2 gx = dFdx(vLP.xz), gy = dFdy(vLP.xz); vec2 er = vLP.xz/max(r,0.01), et = vec2(-er.y,er.x);
        float su = uDim.z/(6.2831853*max(r,0.01)), sv = 1.6/(0.36*uDim.x);
        float m = textureGrad(uPat, uv, vec2(dot(gx,et)*su,dot(gx,er)*sv), vec2(dot(gy,et)*su,dot(gy,er)*sv)).r;
        m *= smoothstep(0.0,0.01,v)*(1.0-smoothstep(0.99,1.0,v));
        float w = 0.05;
        m = max(m, ln(r,uDim.x*0.55,w,px)); m = max(m, ln(r,uDim.x*0.535,w*0.4,px)); m = max(m, ln(r,uDim.x*0.93,w,px)); m = max(m, ln(r,uDim.x*0.945,w*0.4,px));
        m = max(m, ln(r,max(uDim.y-1.5,0.0),w*0.5,px));
        gMask = clamp(m,0.0,1.0); diffuseColor.rgb = mix(diffuseColor.rgb, uInlay, gMask);
      }`,
      rough: 'roughnessFactor = mix(roughnessFactor, 0.24, gMask);',
      metal: 'metalnessFactor = mix(metalnessFactor, uDim.w, gMask);',
      phys: 'material.diffuseColor = uBase*(1.0-uBm)*(1.0-gMask)+uInlay*(1.0-uDim.w)*gMask; material.specularColor = mix(mix(vec3(0.045),uBase,uBm), mix(vec3(0.045),uInlay,uDim.w), gMask);',
      ao: 'ao *= gHole; ao *= mix(1.0, 0.75, smoothstep(0.86,1.0,length(vLP.xz)/uDim.x));',
    });
    const top = new THREE.Mesh(g, mat); top.receiveShadow = true; grp.add(top);

    // 裏側・縁・受け
    const under = grid(96, 12, (u, v) => { const r = R * v * 1.0, a = -u * Math.PI * 2, x = r * Math.cos(a), z = r * Math.sin(a); return [x, D.eval(x * 0.995, z * 0.995) - 0.42 - 0.25 * (1 - v), z]; }, true);
    const um = new THREE.Mesh(under, inj(new THREE.MeshStandardMaterial({ color: C(0.16, 0.16, 0.17), metalness: 0.7, roughness: 0.4, side: THREE.DoubleSide }), { uHoles: { value: holes }, uHr: { value: D.hole } }, { head: 'uniform vec2 uHoles[7]; uniform float uHr;', color: 'for(int i=0;i<7;i++) if(distance(vLP.xz,uHoles[i])<uHr+0.05) discard; diffuseColor.rgb *= 0.75+0.5*step(0.5,fract(atan(vLP.z,vLP.x)*7.639));' }));
    um.castShadow = true; grp.add(um);
    const hR = D.eval(R, 0), hs = (a) => D.eval(R * Math.cos(a), R * Math.sin(a));
    const rim = grid(128, 10, (u, v) => { const a = u * Math.PI * 2, p = v * Math.PI * 2, r = R + 0.12 + 0.2 * Math.cos(p); return [r * Math.cos(a), hR - 0.02 + 0.2 * Math.sin(p), r * Math.sin(a)]; }, true);
    const rm = new THREE.Mesh(rim, k === 4 || k === 5 ? steel : gold); rm.castShadow = true; rm.receiveShadow = true; grp.add(rm);
    const led = new THREE.MeshBasicMaterial({ color: C(...(STAGES[k] || STAGES[4]).led) });
    const lm = new THREE.Mesh(new THREE.TorusGeometry(R + 0.16, 0.07, 5, 128).rotateX(Math.PI / 2).translate(0, hR - 0.42, 0), led); grp.add(lm);

    // 穴の金具
    const cw = [], cl = [], tubes = [];
    const glows = [];
    D.ring.forEach((h) => {
      const a0 = D.hole, prof = [[a0 + 0.36, -0.02], [a0 + 0.34, 0.02], [a0 + 0.2, 0.03], [a0 + 0.1, 0.0], [a0 + 0.035, -0.06], [a0, -0.16], [a0, -0.55], [a0, -1.05]];
      const f = (u, v) => { const a = -u * Math.PI * 2, i = Math.min(prof.length - 2, Math.floor(v * (prof.length - 1))), t = v * (prof.length - 1) - i, rr = prof[i][0] + (prof[i + 1][0] - prof[i][0]) * t, y = prof[i][1] + (prof[i + 1][1] - prof[i][1]) * t, x = h.x + rr * Math.cos(a), z = h.z + rr * Math.sin(a); return [x, D.eval(h.x + Math.max(rr, a0) * Math.cos(a), h.z + Math.max(rr, a0) * Math.sin(a)) + y, z]; };
      (h.win ? cw : cl).push(grid(40, prof.length - 1, f, true));
      if (h.win) {
        // 当たり穴は金色の金具と「当」の字だけで示す
      }
    });
    const colMat = (m) => inj(m.clone(), {}, {});
    if (cw.length) { const m = new THREE.Mesh(merge(cw), colMat(gold)); m.material.side = THREE.DoubleSide; grp.add(m); }
    if (cl.length) { const m = new THREE.Mesh(merge(cl), colMat(steel)); m.material.side = THREE.DoubleSide; m.material.color.setRGB(0.55, 0.56, 0.58); grp.add(m); }

    // 銘：当 / 外
    if (!D.cup) D.ring.forEach((h) => {
      const t = canvasTex(256, 256, (g2, w) => { g2.clearRect(0, 0, w, w); g2.fillStyle = '#fff'; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.font = `900 ${h.win ? 190 : 150}px "Dela Gothic One","Hiragino Sans","Noto Sans CJK JP","Noto Sans JP",sans-serif`; g2.fillText(h.win ? '当' : '外', w / 2, w / 2 + 8); });
      const s = h.win ? 0.68 : 0.5, a = h.ang, rc = D.rh + 1.98, n = 14, gg = new THREE.PlaneGeometry(2, 2, n, n), p = gg.attributes.position;
      for (let i = 0; i < p.count; i++) { const px = p.getX(i) * s, py = p.getY(i) * s, r = rc - py, x = r * Math.cos(a) + px * Math.sin(a), z = r * Math.sin(a) - px * Math.cos(a); p.setXYZ(i, x, D.eval(x, z) + 0.035, z); }
      gg.computeVertexNormals();
      const lose = k === 0 ? C(0.03, 0.09, 0.42) : k === 4 ? C(0.36, 0.02, 0.01) : C(1.0, 0.7, 0.27);
      const m = new THREE.Mesh(gg, inj(new THREE.MeshStandardMaterial({ map: t, transparent: true, color: h.win ? (k === 3 ? C(1, 0.85, 0.55) : C(0.85, 0.04, 0.02)) : lose, metalness: !h.win && k > 0 && k < 4 ? 1 : 0, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide }), {}, {}));
      m.receiveShadow = true; m.layers.set(1); grp.add(m);
    });
    dishes.push({ D, gu, grp, led, ledCol: led.color.clone(), glows, glowCol: glows.map((m) => m.color.clone()) });
  });

  /* ---------- レール ---------- */
  function rodGeo(T, step, seg, from = 0) {
    const list = [];
    for (const ph of RODS) {
      const c = Math.cos(ph), s = Math.sin(ph), n = Math.floor((T.n - 1 - from) / step);
      list.push(grid(seg, n, (u, v) => {
        const i = Math.min(T.n - 1, from + Math.round(v * n) * step), a = u * Math.PI * 2, p = T.p[i], d = T.d[i], b = T.b[i], rc = T.rc[i];
        const x = rc * c + CAGE * Math.cos(a), y = rc * s + CAGE * Math.sin(a);
        return [p[0] + d[0] * x + b[0] * y, p[1] + d[1] * x + b[1] * y, p[2] + d[2] * x + b[2] * y];
      }, true));
    }
    return merge(list);
  }
  const hoopGeo = (() => {
    // 上が開いた C 形のつなぎ金具
    const A = 2.25;
    return grid(22, 6, (u, v) => { const a = -A + 2 * A * u, p = v * Math.PI * 2, r = 0.7 + 0.06 * Math.cos(p); return [r * Math.cos(a), r * Math.sin(a), 0.09 * Math.sin(p)]; }, false);
  })();
  function hoops(T, gap, mat, from = 2.4) {
    const n = Math.floor((T.L - from - 0.4) / gap) + 1, m = new THREE.InstancedMesh(hoopGeo, mat, n), M = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const s = from + i * gap, p = T.at(s, 'p'), d = V3(...T.at(s, 'd')).normalize(), t = V3(...T.at(s, 't')).normalize(), b = V3().crossVectors(t, d), k = (T.at2 ? 1 : 1);
      M.makeBasis(d.multiplyScalar(k), b, t); M.setPosition(p[0], p[1], p[2]); m.setMatrixAt(i, M);
    }
    m.computeBoundingSphere(); m.castShadow = true; scene.add(m); return m;
  }
  L.tracks.forEach((T, k) => {
    add(rodGeo(T, k === 3 ? 1 : 2, q.rodSeg), k === 5 ? gold : steel, { cast: true, recv: true });
    const c = k < 5 ? STAGES[k].led : STAGES[4].led;
    hoops(T, 1.7, new THREE.MeshStandardMaterial({ color: k === 0 ? C(0.8, 0.78, 0.74) : C(0.02 + c[0] * 0.75, 0.02 + c[1] * 0.6, 0.02 + c[2] * 0.6), roughness: 0.28, metalness: 0.1 }), k ? 2.4 : 0.3);
  });
  {
    const rods = [];
    L.chutes.forEach((T) => { rods.push(rodGeo(T, 3, 5)); hoops(T, 2.6, gun).layers.set(1); });
    add(merge(rods), gun, { cast: true });
  }

  /* ---------- 中央の管と支え ---------- */
  const y0 = 6.5, y1 = 92;
  {
    const list = [];
    const inlets = L.chutes.map((T) => T.p[T.n - 1][1]), near = (y) => inlets.some((v) => Math.abs(v - y) < 1.5);
    for (let y = y0; y <= y1; y += 4.275) if (!near(y)) list.push(new THREE.TorusGeometry(COL_R + 0.12, 0.13, 6, 40).rotateX(Math.PI / 2).translate(0, y, 0));
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.28318 + 0.2; list.push(new THREE.BoxGeometry(0.16, y1 - y0, 0.16).translate((COL_R + 0.2) * Math.cos(a), (y0 + y1) / 2, (COL_R + 0.2) * Math.sin(a))); }
    list.push(new THREE.LatheGeometry([[COL_R + 0.02, y0 + 0.8], [COL_R + 0.02, y0 - 0.7], [COL_R + 0.5, y0 - 1.0], [COL_R + 0.55, y0 - 0.9], [COL_R + 0.3, y0 + 0.8]].map((v) => new THREE.Vector2(...v)), 40));
    add(merge(list), steel, { cast: true });
    // 吊り柱
    const mast = [], wires = [];
    for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.28318 + 0.9; mast.push(beam(V3(3.3 * Math.cos(a), y0, 3.3 * Math.sin(a)), V3(3.3 * Math.cos(a), 94, 3.3 * Math.sin(a)), 0.22, 0.22, 10)); const b = a; mast.push(beam(V3(3.3 * Math.cos(b), y0 + 0.2, 3.3 * Math.sin(b)), V3(17.5 * Math.cos(b), -0.4, 17.5 * Math.sin(b)), 0.25, 0.32, 10)); }
    L.dishes.slice(0, 5).forEach((D) => {
      const n = V3(Math.cos(D.ang), 0, Math.sin(D.ang)), t = V3(-n.z, 0, n.x), hR = D.eval(D.R, 0) + D.cy - 0.55, c = V3(D.cx, 0, D.cz);
      const low = Math.min(...L.chutes.filter((T) => T.from === D.id).map((T) => T.p[T.n - 1][1])) - 2.1;
      const rim = (a) => c.clone().addScaledVector(n, -D.R * Math.cos(a)).addScaledVector(t, D.R * Math.sin(a)).setY(hR);
      for (const s of [-1, 1]) {
        mast.push(beam(n.clone().multiplyScalar(1.2).addScaledVector(t, 2.7 * s).setY(hR), rim(0.42 * s), 0.3, 0.24, 10));
        mast.push(beam(n.clone().multiplyScalar(0.6).addScaledVector(t, 3.0 * s).setY(low), rim(1.55 * s), 0.2, 0.16, 10));
        mast.push(beam(n.clone().multiplyScalar(0.2).addScaledVector(t, 3.0 * s).setY(hR + 9), rim(0.72 * s), 0.06, 0.06, 6));
      }
      mast.push(new THREE.TorusGeometry(3.05, 0.34, 8, 40).rotateX(Math.PI / 2).translate(0, hR, 0), new THREE.TorusGeometry(3.05, 0.22, 8, 40).rotateX(Math.PI / 2).translate(0, low, 0));
    });
      // 発射口
    { const T0 = L.tracks[0], p = V3(...T0.at(0, 'p')), t = V3(...T0.at(0, 't')).normalize(), g = new THREE.LatheGeometry([[0.62, 0.9], [0.95, 1.0], [1.05, 0.8], [1.05, 0.2], [0.9, 0], [0.95, -2.2], [0.75, -2.7], [0, -2.8]].map((v) => new THREE.Vector2(...v)), 36); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), t)); g.translate(p.x, p.y, p.z); const m = add(g, gold, { cast: true }); m.material = gold.clone(); m.material.side = THREE.DoubleSide; mast.push(beam(V3(p.x / Math.hypot(p.x, p.z) * 3.3, p.y - 1.6, p.z / Math.hypot(p.x, p.z) * 3.3), p.clone().addScaledVector(t, -1.4), 0.24, 0.18, 8)); }
    // 受け皿の台座
    const cu = L.dishes[5];
    mast.push(new THREE.CylinderGeometry(1.1, 2.4, 2.3, 40).translate(cu.cx, 0.55, cu.cz), new THREE.CylinderGeometry(3.4, 3.7, 0.5, 48).translate(cu.cx, -0.2, cu.cz));
    // レールの支え：壁へ張ったロッド（弾やカメラの通り道をふさぐものは付けない）
    const clear = (a, b, T, s0) => {
      const w = V3(), D2 = (p, d, h) => (w.x - p[0] + d[0] * h) ** 2 + (w.y - p[1] + d[1] * h) ** 2 + (w.z - p[2] + d[2] * h) ** 2;
      for (let k = 0; k <= 60; k++) {
        w.lerpVectors(a, b, k / 60);
        for (const D of L.dishes) { const r = Math.hypot(w.x - D.cx, w.z - D.cz); if (r < D.R + 0.6 && w.y > D.cy - 1.5 && w.y < D.cy + 8.5) return false; }
        for (const Q of [...L.tracks, ...L.chutes]) for (let i = 0; i < Q.n; i += 3) { if (Q === T && Math.abs(i * Q.ds - s0) < 2.5 && k > 54) continue; if (D2(Q.p[i], Q.d[i], 0) < 1 || D2(Q.p[i], Q.d[i], 1.3) < 1) return false; }
      }
      return true;
    };
    L.tracks.forEach((T) => {
      for (let s = 7; s < T.L - 5; s += 8.5) {
        const p = V3(...T.at(s, 'p')).addScaledVector(V3(...T.at(s, 'd')), 0.72), r = Math.hypot(p.x, p.z);
        if (r < 13) { const e = V3(p.x / r * 3.3, p.y - 1.2, p.z / r * 3.3); if (clear(e, p, T, s)) mast.push(beam(e, p, 0.09, 0.06, 6)); } else {
          for (const dy of [5, -5]) { const e = V3(p.x / r * HALL_R, p.y + dy, p.z / r * HALL_R); if (clear(e, p, T, s)) wires.push(beam(e, p, 0.045, 0.045, 5)); }
        }
      }
    });
    add(merge(mast), paint, { cast: true, recv: true });
    insideOnly.push(far(add(merge(wires), paint)));
  }
  const glass = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uParty: U.uParty, uTime: U.uTime },
    vertexShader: 'varying vec3 vP,vN; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vP=w.xyz; vN=normal; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: `varying vec3 vP,vN; uniform float uParty,uTime; void main(){ vec3 V=normalize(cameraPosition-vP); float f=pow(1.0-abs(dot(V,normalize(vN))),3.0); float s=smoothstep(0.9,1.0,abs(sin(atan(vP.z,vP.x)*3.0+0.8))); vec3 c=mix(vec3(0.75,0.85,0.95),vec3(1.5,0.95,0.3),uParty); gl_FragColor=vec4(c*(0.5+s),0.035+0.5*f+0.10*s*(1.0-f)); }`,
  });
  const tube = add(new THREE.CylinderGeometry(COL_R + 0.02, COL_R + 0.02, y1 - y0, 48, 1, true).translate(0, (y0 + y1) / 2, 0), glass); tube.renderOrder = 5;

  // 天窓からの光の筋と、漂う塵
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(14.5, 19, HALL_H, 48, 1, true).translate(0, HALL_H / 2, 0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide, uniforms: { uParty: U.uParty },
    vertexShader: 'varying vec3 vP,vN; void main(){ vP=position; vN=normal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP,vN; uniform float uParty; void main(){ vec3 V=normalize(cameraPosition-vP); float f=pow(abs(dot(normalize(V.xz+1e-4),normalize(vN.xz))),2.0); float a=0.055*f*smoothstep(0.0,${HALL_H.toFixed(1)},vP.y); gl_FragColor=vec4(mix(vec3(0.75,0.88,1.0),vec3(1.2,0.75,0.25),uParty)*a,1.0); }`,
  }));
  shaft.layers.set(1); shaft.renderOrder = 6; scene.add(shaft);
  const dustN = q.dust, dp = new Float32Array(dustN * 3); for (let i = 0; i < dp.length; i++) dp[i] = Math.random() * 40;
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const dust = new THREE.Points(dg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, uH: { value: 800 } },
    vertexShader: `uniform float uTime,uH; varying float vA; void main(){ vec3 p = position + vec3(sin(uTime*0.3+position.y),-uTime*0.35,cos(uTime*0.27+position.x)); p = cameraPosition + mod(p-cameraPosition,40.0)-20.0; vec4 m=viewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*m; float d=-m.z; vA=smoothstep(20.0,9.0,d)*smoothstep(0.6,2.5,d); gl_PointSize=max(1.0,uH*0.035/max(d,0.3)); }`,
    fragmentShader: `varying float vA; void main(){ vec2 c=gl_PointCoord-0.5; float a=smoothstep(0.5,0.0,length(c)); gl_FragColor=vec4(vec3(1.0,0.95,0.88)*a*a*vA*0.35,1.0); }`,
  }));
  dust.frustumCulled = false; dust.layers.set(1); dust.renderOrder = 7; scene.add(dust); insideOnly.push(dust);

  /* ---------- 光 ---------- */
  const key = new THREE.DirectionalLight(C(1.0, 0.96, 0.9), 2.6);
  key.castShadow = true; key.shadow.mapSize.set(q.shadow, q.shadow);
  Object.assign(key.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 0.5, far: 46 });
  key.shadow.bias = -0.0006; key.shadow.normalBias = 0.04; key.shadow.radius = 3;
  scene.add(key, key.target);
  const KD = V3(0.34, 1, 0.22).normalize();
  const hemi = new THREE.HemisphereLight(C(0.8, 0.88, 1.0), C(0.5, 0.42, 0.34), 0.35); scene.add(hemi);
  function aimLight(p) {
    const s = 34 / q.shadow; // 影のちらつき防止にテクセル単位で動かす
    key.target.position.set(Math.round(p.x / s) * s, Math.round(p.y / s) * s, Math.round(p.z / s) * s);
    key.position.copy(key.target.position).addScaledVector(KD, 13);
  }

  /* ---------- 球 ---------- */
  const glyph = (() => {
    // 刻印「五」と細かな擦り傷 → 法線と粗さ
    const n = 512, mk = (draw, blur) => { const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, n, n); if (blur) g.filter = `blur(${blur}px)`; draw(g); return g.getImageData(0, 0, n, n).data; };
    const a = mk((g) => {
      g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 11; g.beginPath(); g.arc(256, 256, 214, 0, 7); g.stroke(); g.lineWidth = 5; g.beginPath(); g.arc(256, 256, 188, 0, 7); g.stroke();
      const R = (x, y, w, h) => g.fillRect(x, y, w, h); // 「五」を線で刻む
      R(148, 142, 216, 28); R(168, 236, 172, 26); R(132, 352, 248, 30);
      g.lineWidth = 28; g.beginPath(); g.moveTo(250, 160); g.lineTo(212, 360); g.moveTo(326, 250); g.lineTo(312, 360); g.stroke();
      for (let i = 0; i < 40; i++) { const t = (i / 40) * 6.283; g.beginPath(); g.arc(256 + 201 * Math.cos(t), 256 + 201 * Math.sin(t), 2.4, 0, 7); g.fill(); }
    }, 1.2);
    const s = mk((g) => { for (let i = 0; i < 150; i++) { g.strokeStyle = `rgba(255,255,255,${0.15 + rnd() * 0.5})`; g.lineWidth = 0.7 + rnd() * 1.1; const x = rnd() * n, y = rnd() * n, t = rnd() * 6.28, l = 20 + rnd() * 150, b = (rnd() - 0.5) * 60; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(t) * l / 2 - Math.sin(t) * b, y + Math.sin(t) * l / 2 + Math.cos(t) * b, x + Math.cos(t) * l, y + Math.sin(t) * l); g.stroke(); } }, 0.4);
    const o = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const at = (d, i, j) => d[(((y + j + n) % n) * n + ((x + i + n) % n)) * 4], i = (y * n + x) * 4;
      o[i] = 128 + (at(a, 1, 0) - at(a, -1, 0)) * 0.45; o[i + 1] = 128 + (at(a, 0, 1) - at(a, 0, -1)) * 0.45; o[i + 2] = at(a, 0, 0); o[i + 3] = at(s, 0, 0);
    }
    const t = new THREE.DataTexture(o, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = q.aniso; t.needsUpdate = true; return t;
  })();
  const ballGeo = new THREE.SphereGeometry(BALL, q.ballSeg, q.ballSeg * 0.66 | 0);
  // 弾はまとめて描く。景色（皿の上／レールの途中）ごとに1組ずつ
  const makeBalls = () => {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uCube: { value: null }, uG: { value: glyph }, uCC: { value: V3() }, uFar: { value: 14 } },
      vertexShader: `attribute vec4 aPl; attribute vec2 aO; varying vec3 vP,vN,vL,vC,vX,vY,vZ; varying vec4 vPl; varying vec2 vO;
        void main(){ mat4 m=modelMatrix*instanceMatrix; vec4 w=m*vec4(position,1.0); vP=w.xyz; vL=normal; vX=m[0].xyz; vY=m[1].xyz; vZ=m[2].xyz; vN=normalize(mat3(m)*normal); vC=m[3].xyz; vPl=aPl; vO=aO; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `
        varying vec3 vP,vN,vL,vC,vX,vY,vZ; varying vec4 vPl; varying vec2 vO; uniform samplerCube uCube; uniform sampler2D uG; uniform vec3 uCC; uniform float uFar;
        void main(){
          vec3 N=normalize(vN), V=normalize(cameraPosition-vP), o=normalize(vL), a=abs(o); vec3 dn=vec3(0.0); float ro=0.0,cav=0.0;
          float px=clamp((fwidth(vP.x)+fwidth(vP.y)+fwidth(vP.z))*1.1/${BALL.toFixed(2)},0.0005,0.3);
          vec2 uv=o.xy*0.62; if(a.x>a.y&&a.x>a.z) uv=o.yz*0.62+0.3; else if(a.y>a.z) uv=o.zx*0.62+0.6;
          float s=textureGrad(uG,uv,vec2(px*0.62,0.0),vec2(0.0,px*0.62)).a; ro+=s*0.24; cav+=s*0.3; ro+=textureLod(uG,uv*0.37+0.2,5.0).a*0.10;
          bool zf=a.z>=a.x; float top=zf?a.z:a.x, sg=sign(zf?o.z:o.x), keep=vO.y; // 速く回っている間は刻印を薄くする
          if(top>0.72&&keep>0.02){ vec2 e=(zf?o.xy:vec2(-o.z,o.y))*vec2(sg,-1.0)/1.36+0.5; vec4 t=textureGrad(uG,e,vec2(px*0.73,0.0),vec2(0.0,px*0.73)); vec2 g=(t.xy-0.50196)*2.0; vec3 ob=zf?vec3(g.x*sg,-g.y,0.0):vec3(0.0,-g.y,-g.x*sg); dn-=(vX*ob.x+vY*ob.y+vZ*ob.z)*0.8*keep; cav+=t.z*keep; ro+=t.z*0.14*keep; }
          N=normalize(N+dn); vec3 R=reflect(-V,N);
          // 映り込み：皿の面に当たる向きは、当たった場所の景色を引く
          float t=uFar, dd=dot(R,vPl.xyz); if(vO.x>0.5&&dd<-0.001) t=min(t*2.5,max(0.0,(-vPl.w-dot(vP,vPl.xyz))/dd));
          vec3 dir=normalize(vP+R*t-uCC); vec3 env=textureLod(uCube,dir,0.35+ro*7.0).rgb; env=mix(env,textureLod(uCube,dir,4.5).rgb,0.07);
          float f=pow(1.0-max(0.0,dot(N,V)),5.0); vec3 c=env*mix(vec3(0.79,0.785,0.79),vec3(1.0),f)*(1.0-0.35*cav);
          if(vO.x>0.5){ float d=clamp((dot(vP,vPl.xyz)+vPl.w)/0.5,0.0,1.0); c*=mix(0.32,1.0,smoothstep(0.0,0.42,d)); }
          gl_FragColor=vec4(c,1.0);
        }`,
    });
    const g = ballGeo.clone(), pl = new THREE.InstancedBufferAttribute(new Float32Array(MAXI * 4), 4), on = new THREE.InstancedBufferAttribute(new Float32Array(MAXI * 2), 2); g.setAttribute('aPl', pl); g.setAttribute('aO', on);
    const m = new THREE.InstancedMesh(g, mat, MAXI); m.count = 0; m.frustumCulled = false; m.castShadow = true; m.layers.set(2); scene.add(m); return { m, pl, on, u: mat.uniforms };
  };
  const ballSets = Array.from({ length: L.dishes.length + 1 }, makeBalls); // 最後の1組はレールや管の途中

  /* ---------- 出玉の滝（大当たり） ---------- */
  const RN = q.rain, rain = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(BALL, 3), pearlAir, RN);
  { const p = rain.geometry.attributes.position, n = rain.geometry.attributes.normal; for (let i = 0; i < p.count; i++) n.setXYZ(i, p.getX(i) / BALL, p.getY(i) / BALL, p.getZ(i) / BALL); }
  rain.frustumCulled = false; rain.visible = false; rain.layers.set(1); scene.add(rain);
  const rs = Array.from({ length: RN }, () => ({ on: false }));
  let rainT = 0; const rm4 = new THREE.Matrix4();
  function rainReset() { rainT = 0; rain.visible = false; rs.forEach((b, i) => { b.on = false; b.at = (i / RN) * 5.2 + Math.random() * 0.2; rm4.makeTranslation(0, -50, 0); rain.setMatrixAt(i, rm4); }); rain.instanceMatrix.needsUpdate = true; }
  rainReset();
  function rainStep(dt) {
    rain.visible = true; rainT += dt; const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
    for (let i = 0; i < RN; i++) {
      const b = rs[i];
      if (!b.on) { if (rainT < b.at) continue; b.on = true; const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * (COL_R - 0.6); b.x = r * Math.cos(a); b.z = r * Math.sin(a); b.y = 66 + Math.random() * 8; b.vx = b.vz = 0; b.vy = -34; }
      for (let k = 0; k < n; k++) {
        b.vy -= 70 * h; if (b.y > 6.5 && b.vy < -38) b.vy = -38;
        b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
        const r = Math.hypot(b.x, b.z), g = 3.4 - 0.17 * r - 0.5 * (r / 15.5) ** 2;
        if (r < 15 && b.y < g && b.vy < 0) { const a = Math.random() * 6.28; b.y = g; b.vy *= -(0.3 + 0.35 * Math.random()); const s = Math.abs(b.vy) * 0.55; b.vx = b.vx * 0.75 + Math.cos(a) * s + (b.x / (r + 0.1)) * 1.6; b.vz = b.vz * 0.75 + Math.sin(a) * s + (b.z / (r + 0.1)) * 1.6; if (Math.abs(b.vy) < 2.5) { b.vy = 0; b.vx *= 0.8; b.vz *= 0.8; } }
        if (r > 15 && b.y < 1) { b.vx *= -0.4; b.vz *= -0.4; b.x *= 14.9 / r; b.z *= 14.9 / r; }
      }
      rm4.makeTranslation(b.x, b.y, b.z); rain.setMatrixAt(i, rm4);
    }
    rain.instanceMatrix.needsUpdate = true;
  }

  const setInside = (on) => insideOnly.forEach((m) => (m.visible = on));
  // 遠くから見るほど霞を薄くする
  const setHaze = (d) => { const h = Math.min(0.0055, 0.24 / Math.max(d, 1)); U.uHaze.value = h; scene.fog.density = h; };

  return { setInside, setHaze, scene, U, dishes, ballSets, key, aimLight, dust, tube, glass, heapHi, heapLo, mats, rain, rainReset, rainStep, pearl, hemi };
}
