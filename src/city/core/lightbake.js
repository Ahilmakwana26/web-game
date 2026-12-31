import { WebGLRenderTarget, HalfFloatType, LinearFilter, NearestFilter, RGBAFormat, Scene, OrthographicCamera, Mesh, PlaneGeometry, ShaderMaterial,
  InstancedBufferGeometry, InstancedBufferAttribute, BoxGeometry, Vector2, Vector3, CustomBlending, AddEquation, OneFactor, NoBlending } from 'three';
import { REGION, U } from './shared.js';

const FS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const target = (size, filter = LinearFilter) => new WebGLRenderTarget(size, size, { type: HalfFloatType, format: RGBAFormat, minFilter: filter, magFilter: filter, depthBuffer: false });

/**
 * GPU light baking.
 *  1. height field of every building
 *  2. static lightmap: all street lamps + neon signs with ray-marched occlusion, and sky visibility (AO)
 *  3. sun shadow-height map, re-baked in thin slices as the sun moves, then cross-faded
 * ~700 lights end up costing one texture fetch per pixel at run time.
 */
export class LightBaker {
  constructor(renderer, boxes, lights) {
    this.r = renderer; this.cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadScene = new Scene(); this.quad = new Mesh(new PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.quadScene.add(this.quad);
    this.height = new WebGLRenderTarget(2048, 2048, { type: HalfFloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter });
    this.lamp = target(1024); this.sun = [target(1024), target(1024)]; this.front = 0; this.slice = -1; this.slices = 16; this.lastDir = new Vector3(0, -2, 0); this.lightCount = lights.length;
    this.bakeHeight(boxes); this.bakeLamps(lights);
    this.sunMat = new ShaderMaterial({
      uniforms: { h: { value: this.height.texture }, dir: { value: new Vector2() }, tan: { value: 1 } }, vertexShader: FS, depthTest: false, depthWrite: false,
      fragmentShader: `uniform sampler2D h; uniform vec2 dir; uniform float tan; varying vec2 vUv;
      void main(){ float m=-1.; float t=.4; 
        for(int i=0;i<88;i++){ vec2 p=vUv+dir*t/${REGION}.; if(p.x<0.||p.y<0.||p.x>1.||p.y>1.)break; m=max(m,texture2D(h,p).r-t*tan); t+=.5+t*.034; if(t*tan>190.)break; }
        gl_FragColor=vec4(m,0.,0.,1.); }`,
    });
    U.uLamp.value = this.lamp.texture; U.uSunA.value = this.sun[0].texture; U.uSunB.value = this.sun[1].texture;
  }
  draw(rt, mat, scene) {
    const r = this.r, prev = r.getRenderTarget(), auto = r.autoClear; r.autoClear = false; r.setRenderTarget(rt);
    if (scene) r.render(scene, this.cam); else { this.quad.material = mat; r.render(this.quadScene, this.cam); }
    r.setRenderTarget(prev); r.autoClear = auto;
  }
  clear(rt) { const r = this.r, prev = r.getRenderTarget(), a = r.getClearAlpha(); r.setRenderTarget(rt); r.setClearAlpha(0); r.clear(); r.setRenderTarget(prev); r.setClearAlpha(a); }
  bakeHeight(boxes) {
    const g = new InstancedBufferGeometry(), b = new BoxGeometry(1, 1, 1); g.index = b.index; g.attributes = { ...b.attributes }; g.instanceCount = boxes.length;
    const a = new Float32Array(boxes.length * 4), c = new Float32Array(boxes.length * 2);
    boxes.forEach((o, i) => { a.set([o.x, o.z, o.w, o.d], i * 4); c.set([o.h, o.rot ?? 0], i * 2); });
    g.setAttribute('box', new InstancedBufferAttribute(a, 4)); g.setAttribute('hr', new InstancedBufferAttribute(c, 2));
    const s = new Scene(), m = new Mesh(g, new ShaderMaterial({
      vertexShader: `attribute vec4 box; attribute vec2 hr; varying float vH; void main(){ vec2 p=position.xz*box.zw; float c=cos(hr.y),s=sin(hr.y); p=vec2(p.x*c+p.y*s,-p.x*s+p.y*c)+box.xy; vH=hr.x; gl_Position=vec4(p/${REGION / 2}.,1.-hr.x/150.,1.); }`,
      fragmentShader: 'varying float vH; void main(){ gl_FragColor=vec4(vH,0.,0.,1.); }', side: 2,
    }));
    m.frustumCulled = false; s.add(m); this.clear(this.height); this.draw(this.height, null, s); g.dispose();
  }
  bakeLamps(lights) {
    const g = new InstancedBufferGeometry(), p = new PlaneGeometry(2, 2); g.index = p.index; g.attributes = { ...p.attributes }; g.instanceCount = lights.length;
    const a = new Float32Array(lights.length * 4), c = new Float32Array(lights.length * 3);
    lights.forEach((l, i) => { a.set([l.x, l.y, l.z, l.r], i * 4); c.set(l.c, i * 3); });
    g.setAttribute('lp', new InstancedBufferAttribute(a, 4)); g.setAttribute('lc', new InstancedBufferAttribute(c, 3));
    const add = { blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneFactor, depthTest: false, depthWrite: false };
    const m = new Mesh(g, new ShaderMaterial({
      ...add, uniforms: { h: { value: this.height.texture } },
      vertexShader: `attribute vec4 lp; attribute vec3 lc; varying vec4 vL; varying vec3 vC; varying vec2 vP; void main(){ vL=lp; vC=lc; vP=lp.xz+position.xy*lp.w; gl_Position=vec4(vP/${REGION / 2}.,0.,1.); }`,
      fragmentShader: `uniform sampler2D h; varying vec4 vL; varying vec3 vC; varying vec2 vP;
      void main(){ vec2 d=vL.xz-vP; float r2=dot(d,d), D2=r2+vL.y*vL.y; float win=1.-r2/(vL.w*vL.w); if(win<=0.)discard;
        float vis=1.; for(int i=1;i<14;i++){ float t=float(i)/14.; float rayH=vL.y*t; if(texture2D(h,(vP+d*t)/${REGION}.+.5).r>rayH+.3){vis-=.34;} }
        gl_FragColor=vec4(vC*max(vis,0.)*win*win*vL.y*vL.y*vL.y/(D2*sqrt(D2)),0.); }`,
    }));
    m.frustumCulled = false; const s = new Scene(); s.add(m); this.clear(this.lamp); this.draw(this.lamp, null, s);
    this.draw(this.lamp, new ShaderMaterial({
      ...add, uniforms: { h: { value: this.height.texture } }, vertexShader: FS,
      fragmentShader: `uniform sampler2D h; varying vec2 vUv;
      void main(){ float o=0.; float h0=texture2D(h,vUv).r;
        for(int a=0;a<16;a++){ float an=float(a)*.3927+.1; vec2 dr=vec2(cos(an),sin(an)); float e=0.; float t=.7;
          for(int i=0;i<12;i++){ e=max(e,(texture2D(h,vUv+dr*t/${REGION}.).r-min(h0,.2))/t); t=t*1.38+.3; }
          float s=e/sqrt(1.+e*e); o+=1.-s; }
        gl_FragColor=vec4(0.,0.,0.,clamp(o/16.*1.12,.12,1.)); }`,
    }));
  }
  /** Re-bake sun shadows. `now` bakes everything at once (loading / time jump). */
  update(dir, dt, now) {
    if (this.slice < 0 && (now || this.lastDir.dot(dir) < .99996)) {
      this.lastDir.copy(dir); const l = Math.hypot(dir.x, dir.z) || 1e-3;
      this.sunMat.uniforms.dir.value.set(dir.x / l, dir.z / l); this.sunMat.uniforms.tan.value = Math.max(.1, dir.y / l); this.slice = 0;
      if (U.uSunMix.value !== this.front) U.uSunMix.value = this.front;
    }
    if (this.slice >= 0 && this.slice < this.slices) {
      const back = this.sun[1 - this.front], n = now ? this.slices : 1, H = 1024 / this.slices;
      back.scissorTest = true; back.scissor.set(0, Math.floor(this.slice * H), 1024, Math.ceil(n * H) + 1); this.draw(back, this.sunMat); this.slice += n;
      if (now) { this.front = 1 - this.front; U.uSunMix.value = this.front; this.slice = -1; }
    } else if (this.slice >= this.slices) {
      const to = 1 - this.front, m = U.uSunMix; m.value += Math.sign(to - m.value) * dt * 1.2;
      if ((to === 1 && m.value >= 1) || (to === 0 && m.value <= 0)) { m.value = to; this.front = to; this.slice = -1; }
    }
  }
}
