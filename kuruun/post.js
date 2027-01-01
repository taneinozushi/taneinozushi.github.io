// 映像の仕上げ：モーションブラー＋被写界深度 → 光のにじみ → 色調
export class Post {
  constructor(THREE, renderer, q) {
    this.T = THREE; this.r = renderer; this.q = q;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.tri = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)));
    this.tri.frustumCulled = false;
    const vs = 'varying vec2 vUv; void main(){ vUv = position.xy*0.5+0.5; gl_Position = vec4(position.xy,0.0,1.0); }';
    const mk = (uniforms, fs, o) => new THREE.ShaderMaterial({ uniforms, vertexShader: vs, fragmentShader: `varying vec2 vUv;\n${fs}`, depthTest: false, depthWrite: false, ...o });
    const u = (v) => ({ value: v });
    this.mb = mk({ tC: u(null), tD: u(null), iVP: u(new THREE.Matrix4()), pVP: u(new THREE.Matrix4()), uB: u(new THREE.Vector4(0, -999, 0, 0.5)), uBP: u(new THREE.Vector3()), uK: u(0.5), uFocus: u(5), uDof: u(0), uRes: u(new THREE.Vector2()), uF: u(0), uCam: u(new THREE.Vector3()) }, `
      uniform sampler2D tC,tD; uniform mat4 iVP,pVP; uniform vec4 uB; uniform vec3 uBP,uCam; uniform float uK,uFocus,uDof,uF; uniform vec2 uRes;
      vec3 wpos(vec2 uv){ vec4 h = iVP*vec4(vec3(uv,texture2D(tD,uv).x)*2.0-1.0,1.0); return h.xyz/h.w; }
      float coc(float d){ return clamp(abs(d-uFocus)/max(d,0.2)*uDof, 0.0, 1.0); }
      void main(){
        vec3 w = wpos(vUv); float isB = step(distance(w,uB.xyz), uB.w*1.05); float d = distance(w,uCam);
        vec3 q = w + isB*(uBP-uB.xyz); vec4 p = pVP*vec4(q,1.0);
        vec2 v = p.w>0.05 ? (vUv-(p.xy/p.w*0.5+0.5))*uK : vec2(0.0);
        float vl = length(v); v *= min(1.0, 0.075/max(vl,1e-5));
        float c = isB>0.5 ? 0.0 : coc(d); float R = c*0.013;
        vec4 o = vec4(texture2D(tC,vUv).rgb,1.0); float amt = 0.0;
        float n = fract(52.9829189*fract(dot(gl_FragCoord.xy+uF*5.588238,vec2(0.06711056,0.00583715))));
        if(length(v*uRes)>0.7 || R*uRes.y>0.7){
          const int N = ${q.taps}; amt = isB>0.5 ? clamp((length(v*uRes)-2.0)*0.2,0.0,1.0) : clamp(max(length(v*uRes),R*uRes.y)*0.4-0.2,0.0,1.0);
          for(int i=0;i<N;i++){
            float t = (float(i)+n)/float(N), a = 6.2831853*(t*2.618034*float(N)*0.382+n);
            vec2 uv = vUv + v*(t-0.5) + vec2(cos(a),sin(a)*uRes.x/uRes.y)*R*sqrt(t)*vec2(uRes.y/uRes.x,uRes.y/uRes.x);
            uv = clamp(uv, vec2(0.001), vec2(0.999));
            vec3 s = wpos(uv); float sb = step(distance(s,uB.xyz), uB.w*1.05), sd = distance(s,uCam);
            float k = mix(1.0-sb, sb, isB); // 弾の輪郭をにじませない
            if(sd < d-0.6) k *= mix(clamp(coc(sd)*3.0,0.0,1.0),1.0,step(0.004,length(v)));
            o += vec4(min(texture2D(tC,uv).rgb,vec3(24.0)),1.0)*k;
          }
        }
        gl_FragColor = vec4(o.rgb/o.a,amt);
      }`);
    this.down = mk({ t: u(null), px: u(new THREE.Vector2()), first: u(0) }, `
      uniform sampler2D t; uniform vec2 px; uniform float first;
      vec3 S(float x,float y){ vec3 c = min(texture2D(t,vUv+vec2(x,y)*px).rgb,vec3(30.0)); return first>0.5 ? c/(1.0+max(c.r,max(c.g,c.b))*0.25) : c; }
      void main(){ vec3 c = S(0.,0.)*4.0+S(-1.,-1.)+S(1.,-1.)+S(-1.,1.)+S(1.,1.)+ (S(-2.,0.)+S(2.,0.)+S(0.,-2.)+S(0.,2.))*0.5; c/=10.0;
        if(first>0.5){ c /= max(0.05,1.0-0.25*max(c.r,max(c.g,c.b))); float l=max(c.r,max(c.g,c.b)); c *= smoothstep(1.0,2.6,l); }
        gl_FragColor=vec4(c,1.0); }`);
    this.up = mk({ t: u(null), px: u(new THREE.Vector2()), k: u(1) }, `
      uniform sampler2D t; uniform vec2 px; uniform float k; vec3 S(float x,float y){ return texture2D(t,vUv+vec2(x,y)*px).rgb; }
      void main(){ vec3 c = S(0.,0.)*4.0+(S(-1.,0.)+S(1.,0.)+S(0.,-1.)+S(0.,1.))*2.0+S(-1.,-1.)+S(1.,-1.)+S(-1.,1.)+S(1.,1.); gl_FragColor=vec4(c/16.0*k,1.0); }`, { blending: THREE.AdditiveBlending, transparent: true });
    this.out = mk({ t: u(null), bl: u(null), uE: u(1), uF: u(0), uFlash: u(0), uPx: u(new THREE.Vector2()), uFade: u(1) }, `
      uniform sampler2D t,bl; uniform float uE,uF,uFlash,uFade; uniform vec2 uPx;
      vec3 aces(vec3 c){ c = mat3(0.59719,0.07600,0.02840,0.35458,0.90834,0.13383,0.04823,0.01566,0.83777)*c; c = (c*(c+0.0245786)-0.000090537)/(c*(0.983729*c+0.4329510)+0.238081); return clamp(mat3(1.60475,-0.10208,-0.00327,-0.53108,1.10813,-0.07276,-0.07367,-0.00605,1.07602)*c,0.0,1.0); }
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+uF)*43758.5453); }
      void main(){
        vec2 d = vUv-0.5; float r2 = dot(d,d);
        vec4 c0 = texture2D(t,vUv); vec3 c = vec3(texture2D(t,vUv-d*r2*0.003).r, c0.g, texture2D(t,vUv+d*r2*0.003).b);
        if(c0.a>0.02){ // ぶれた所だけ 3x3 でならして、散らし模様を消す
          vec3 s = vec3(0.0); float w = 0.0;
          for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec4 q = texture2D(t,vUv+vec2(float(x),float(y))*uPx); float k = 0.05+q.a; s += min(q.rgb,vec3(20.0))*k; w += k; }
          c = mix(c, s/w, c0.a);
        }
        c += texture2D(bl,vUv).rgb*0.11;
        c *= 1.0+vec3(2.2,1.6,0.8)*uFlash;
        c *= uE*(1.0-0.75*r2*smoothstep(0.0,0.6,r2+0.15));
        c = aces(c*1.45);
        c = mix(c*12.92, 1.055*pow(max(c,vec3(1e-5)),vec3(1.0/2.4))-0.055, step(0.0031308,c));
        c += (h(gl_FragCoord.xy)-0.5)*0.022;
        gl_FragColor = vec4(c*uFade,1.0);
      }`);
    this.prev = new THREE.Matrix4(); this.vp = new THREE.Matrix4(); this.has = false; this.f = 0;
  }
  setSize(w, h) {
    const T = this.T, o = { type: T.HalfFloatType, depthBuffer: false };
    [this.a, this.b, ...(this.ch || [])].forEach((t) => t && t.dispose());
    this.a = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, samples: this.q.msaa, depthBuffer: true });
    this.a.depthTexture = new T.DepthTexture(w, h, T.UnsignedIntType);
    this.b = new T.WebGLRenderTarget(w, h, o);
    this.ch = []; let x = w, y = h; for (let i = 0; i < 6; i++) { x = Math.max(2, x >> 1); y = Math.max(2, y >> 1); this.ch.push(new T.WebGLRenderTarget(x, y, o)); }
    this.w = w; this.h = h; this.has = false;
  }
  pass(m, target, clear = true) { this.tri.material = m; const r = this.r, ac = r.autoClear; r.autoClear = clear; r.setRenderTarget(target); r.render(this.tri, this.cam); r.autoClear = ac; }
  render(scene, cam, o) {
    const r = this.r, q = this.q; this.f = (this.f + 1) % 64;
    r.setRenderTarget(this.a); r.render(scene, cam);
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (!this.has || o.cut) { this.prev.copy(this.vp); this.has = true; }
    const m = this.mb.uniforms;
    m.tC.value = this.a.texture; m.tD.value = this.a.depthTexture; m.iVP.value.copy(this.vp).invert(); m.pVP.value.copy(this.prev);
    m.uB.value.set(o.ball.x, o.ball.y, o.ball.z, o.ballOn ? 0.5 : -1); m.uBP.value.copy(o.ballPrev); m.uK.value = o.blur; m.uFocus.value = o.focus; m.uDof.value = o.dof; m.uRes.value.set(this.w, this.h); m.uF.value = this.f; m.uCam.value.copy(cam.position);
    this.pass(this.mb, this.b); this.prev.copy(this.vp);
    let src = this.b;
    this.ch.forEach((t, i) => { const d = this.down.uniforms; d.t.value = src.texture; d.px.value.set(1 / src.width, 1 / src.height); d.first.value = i ? 0 : 1; this.pass(this.down, t); src = t; });
    for (let i = this.ch.length - 1; i > 0; i--) { const d = this.up.uniforms; d.t.value = this.ch[i].texture; d.px.value.set(1 / this.ch[i].width, 1 / this.ch[i].height); d.k.value = 0.9; this.pass(this.up, this.ch[i - 1], false); }
    const c = this.out.uniforms; c.t.value = this.b.texture; c.bl.value = this.ch[0].texture; c.uPx.value.set(1 / this.w, 1 / this.h); c.uE.value = o.exposure; c.uF.value = this.f; c.uFlash.value = o.flash; c.uFade.value = o.fade ?? 1;
    this.pass(this.out, null);
  }
}
