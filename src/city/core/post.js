import { WebGLRenderTarget, HalfFloatType, LinearFilter, Scene, OrthographicCamera, Mesh, PlaneGeometry, ShaderMaterial, Vector2, NoBlending } from 'three';
const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const mk = (uniforms, fragmentShader) => new ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader, depthTest: false, depthWrite: false, blending: NoBlending });
const rt = (o = {}) => new WebGLRenderTarget(4, 4, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, ...o });

/** Compact HDR pipeline: scene -> 4-level bloom -> ACES grade + FXAA + vignette in one pass. */
export class Post {
  constructor(renderer) {
    this.r = renderer; this.scene = new Scene(); this.cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new Mesh(new PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
    this.main = rt({ depthBuffer: true, samples: 4 }); this.down = [rt(), rt(), rt(), rt()]; this.up = [rt(), rt(), rt()]; this.bloom = true; this.scale = 1;
    this.mDown = mk({ t: { value: null }, px: { value: new Vector2() }, first: { value: 0 } }, `uniform sampler2D t; uniform vec2 px; uniform float first; varying vec2 vUv;
      vec3 s(vec2 o){ vec3 c=min(texture2D(t,vUv+o*px).rgb,vec3(24.)); if(first>.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.85,2.4,l); } return c; }
      void main(){ gl_FragColor=vec4((s(vec2(-1.))+s(vec2(1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.)))*.25,1.); }`);
    this.mUp = mk({ t: { value: null }, b: { value: null }, px: { value: new Vector2() } }, `uniform sampler2D t,b; uniform vec2 px; varying vec2 vUv;
      void main(){ vec3 c=texture2D(t,vUv).rgb*4.; c+=(texture2D(t,vUv+vec2(px.x,0.)).rgb+texture2D(t,vUv-vec2(px.x,0.)).rgb+texture2D(t,vUv+vec2(0.,px.y)).rgb+texture2D(t,vUv-vec2(0.,px.y)).rgb)*2.;
      c+=texture2D(t,vUv+px).rgb+texture2D(t,vUv-px).rgb+texture2D(t,vUv+vec2(px.x,-px.y)).rgb+texture2D(t,vUv+vec2(-px.x,px.y)).rgb; gl_FragColor=vec4(c/16.*.85+texture2D(b,vUv).rgb,1.); }`);
    this.mOut = mk({ t: { value: null }, b: { value: null }, px: { value: new Vector2() }, exposure: { value: 1 }, bloomK: { value: .3 }, speed: { value: 0 }, hurt: { value: 0 }, grey: { value: 0 } }, `uniform sampler2D t,b; uniform vec2 px; uniform float exposure,bloomK,speed,hurt,grey; varying vec2 vUv;
      vec3 aces(vec3 v){ v*=exposure; mat3 A=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); v=A*v; v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.432951)+.238081); return clamp(B*v,0.,1.); }
      vec3 g(vec2 u){ return aces(texture2D(t,u).rgb+texture2D(b,u).rgb*bloomK); }
      float L(vec3 c){ return dot(c,vec3(.3,.59,.11)); }
      void main(){ vec2 q=vUv-.5; vec3 m=g(vUv);
        vec3 nw=g(vUv+vec2(-.75,-.75)*px),ne=g(vUv+vec2(.75,-.75)*px),sw=g(vUv+vec2(-.75,.75)*px),se=g(vUv+vec2(.75,.75)*px);
        float lm=sqrt(L(m)),a=sqrt(L(nw)),b2=sqrt(L(ne)),c=sqrt(L(sw)),d=sqrt(L(se)); float mn=min(lm,min(min(a,b2),min(c,d))),mx=max(lm,max(max(a,b2),max(c,d)));
        if(mx-mn>max(.035,mx*.11)){ vec2 dir=vec2(-((a+b2)-(c+d)),(a+c)-(b2+d)); float r=1./(min(abs(dir.x),abs(dir.y))+max((a+b2+c+d)*.03,.008)); dir=clamp(dir*r,-6.,6.)*px;
          vec3 A=.5*(g(vUv+dir*-.1667)+g(vUv+dir*.1667)),B=A*.5+.25*(g(vUv+dir*-.5)+g(vUv+dir*.5)); float lb=sqrt(L(B)); m=(lb<mn||lb>mx)?A:B; }
        else m=clamp(m+(m*4.-nw-ne-sw-se)*.07,0.,1.);
        if(speed>.02){ vec2 o=q*speed*.035*dot(q,q)*4.; m=mix(m,(g(vUv-o)+g(vUv-o*2.)+g(vUv-o*3.)+m)*.25,smoothstep(.05,.3,dot(q,q))); }
        m=mix(vec3(L(m)),m,1.02*(1.-grey)); m=pow(m,vec3(.93))*vec3(1.012,1.,.975); m*=1.-dot(q,q)*.28; m=mix(m,vec3(.6,.02,.02),hurt*smoothstep(.1,.5,dot(q,q)));
        m=mix(m*12.92,1.055*pow(m,vec3(.41666))-.055,step(.0031308,m)); gl_FragColor=vec4(m+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.5)-.5)/255.,1.); }`);
  }
  resize(w, h) {
    this.w = w; this.h = h; const W = Math.max(2, Math.round(w * this.scale)), H = Math.max(2, Math.round(h * this.scale)); this.main.setSize(W, H);
    this.down.forEach((d, i) => d.setSize(Math.max(2, W >> i + 2), Math.max(2, H >> i + 2))); this.up.forEach((d, i) => d.setSize(Math.max(2, W >> i + 2), Math.max(2, H >> i + 2)));
  }
  /** 4x multisampling; the final pass still smooths what is left with FXAA. */
  get msaa() { return this.main.samples > 0; }
  set msaa(on) { if (on === this.msaa) return; this.main.samples = on ? 4 : 0; this.main.dispose(); }
  setScale(s) { if (Math.abs(s - this.scale) > .01) { this.scale = s; this.resize(this.w, this.h); } }
  pass(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }
  render(scene, camera) {
    const r = this.r; r.setRenderTarget(this.main); r.clear(); r.render(scene, camera); this.stats = { calls: r.info.render.calls, tris: r.info.render.triangles };
    let src = this.main;
    if (this.bloom) {
      const D = this.mDown.uniforms, P = this.mUp.uniforms;
      this.down.forEach((d, i) => { D.t.value = src.texture; D.px.value.set(1 / src.width, 1 / src.height); D.first.value = i ? 0 : 1; this.pass(this.mDown, d); src = d; });
      for (let i = 2; i >= 0; i--) { P.t.value = src.texture; P.b.value = this.down[i].texture; P.px.value.set(1 / src.width, 1 / src.height); this.pass(this.mUp, this.up[i]); src = this.up[i]; }
    }
    const O = this.mOut.uniforms; O.t.value = this.main.texture; O.b.value = this.up[0].texture; O.bloomK.value = this.bloom ? .32 : 0; O.px.value.set(1 / this.main.width, 1 / this.main.height); this.pass(this.mOut, null);
  }
}
