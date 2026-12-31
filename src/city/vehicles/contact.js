import { WebGLRenderTarget, OrthographicCamera, ShaderMaterial, Scene, Mesh, PlaneGeometry, InstancedBufferGeometry, InstancedBufferAttribute, Matrix4, Vector3, DynamicDrawUsage, NoBlending, MeshBasicMaterial, Quaternion, Vector2, HalfFloatType } from 'three';
import { groundNormal } from '../world/plan.js';

/** Shader decals: soft analytic contact shadow for traffic/pedestrians, plus additive neon for NPC cars. */
export class ContactDecals {
  constructor(scene, cap = 160) {
    const g = this.g = new InstancedBufferGeometry(), p = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2); g.index = p.index; g.setAttribute('position', p.attributes.position); this.a = new InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(DynamicDrawUsage); this.b = new InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(DynamicDrawUsage); this.c = new InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(DynamicDrawUsage); g.setAttribute('a', this.a); g.setAttribute('b', this.b); g.setAttribute('c', this.c); this.cap = cap; this.n = 0;
    this.mesh = new Mesh(g, new ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, premultipliedAlpha: true, blending: 5, blendSrc: 201, blendDst: 205, blendEquation: 100,
      vertexShader: 'attribute vec4 a,b; attribute vec3 c; varying vec2 vP; varying vec3 vH,vC; void main(){ vec2 e=b.xy+1.1; vP=position.xz*e; vH=b.xyz; vC=c; float s=sin(a.w),k=cos(a.w); vec3 w=vec3(vP.x*k+vP.y*s,.035,-vP.x*s+vP.y*k)+a.xyz; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }',
      fragmentShader: 'varying vec2 vP; varying vec3 vH,vC; void main(){ vec2 q=abs(vP)-vH.xy+.28; float d=length(max(q,0.))+min(max(q.x,q.y),0.); float s=smoothstep(.62,-.28,d)*vH.z; float g=exp(-max(d,0.)*2.6)*smoothstep(1.35,.6,d); gl_FragColor=vec4(vC*g,s); }' }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  add(x, y, z, yaw, hw, hl, k = .8, glow) { if (this.n >= this.cap) return; const i = this.n++; this.a.array.set([x, y, z, yaw], i * 4); this.b.array.set([hw, hl, k, 0], i * 4); if (glow) this.c.array.set(glow, i * 3); else this.c.array.fill(0, i * 3, i * 3 + 3); }
  end() { this.g.instanceCount = this.n; this.a.needsUpdate = this.b.needsUpdate = this.c.needsUpdate = true; }
}

/**
 * True contact shadow for the player car: an orthographic camera under the car renders how close each part
 * is to the ground, two blur passes soften it. It reacts to ride height, body roll, jumps and body-kit parts.
 */
export class ContactShadow {
  constructor(renderer, scene, w = 1.6, l = 3) {
    this.r = renderer; this.w = w; this.l = l; const o = { depthBuffer: true }; this.rt = new WebGLRenderTarget(128, 256, o); this.tmp = new WebGLRenderTarget(128, 256, { depthBuffer: false }); this.cam = new OrthographicCamera(-w, w, l, -l, 0, 1.1); this.scene = new Scene(); this.dummy = [];
    this.mat = new ShaderMaterial({ side: 2, vertexShader: 'varying float d; void main(){ vec4 p=vec4(position,1.);\n#ifdef USE_INSTANCING\n p=instanceMatrix*p;\n#endif\n gl_Position=projectionMatrix*modelViewMatrix*p; d=gl_Position.z*.5+.5; }', fragmentShader: 'varying float d; void main(){ float k=1.-clamp(d,0.,1.); gl_FragColor=vec4(vec3(k*k*.96),1.); }' });
    this.blur = new ShaderMaterial({ uniforms: { t: { value: null }, o: { value: new Vector2() } }, depthTest: false, depthWrite: false, blending: NoBlending, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'uniform sampler2D t; uniform vec2 o; varying vec2 v; void main(){ float s=texture2D(t,v).r*.2; for(float i=1.;i<5.;i++){ float w=.2*(1.-i*.2)*1.0; s+=(texture2D(t,v+o*i).r+texture2D(t,v-o*i).r)*w; } gl_FragColor=vec4(vec3(s),1.); }' });
    this.fs = new Scene(); this.quad = new Mesh(new PlaneGeometry(2, 2), this.blur); this.quad.frustumCulled = false; this.fs.add(this.quad); this.fc = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.plane = new Mesh(new PlaneGeometry(w * 2, l * 2).rotateX(-Math.PI / 2), new ShaderMaterial({ uniforms: { t: { value: this.rt.texture } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform sampler2D t; varying vec2 v; void main(){ float s=texture2D(t,vec2(v.x,1.-v.y)).r; vec2 e=smoothstep(vec2(0.),vec2(.06,.04),v)*smoothstep(vec2(0.),vec2(.06,.04),1.-v); gl_FragColor=vec4(0.,0.,0.,min(1.,s*1.15)*e.x*e.y*.93); }' })); this.plane.renderOrder = 6; this.plane.frustumCulled = false; scene.add(this.plane); this.n = new Vector3(); this.q = new Quaternion(); this.frame = 0;
  }
  update(meshes, x, y, z, yaw, visible) {
    this.plane.visible = visible; if (!visible) return; groundNormal(x, z, this.n); if (this.n.y < .8) this.n.set(0, 1, 0); this.q.setFromUnitVectors(UP, this.n); this.plane.position.set(x, y + .03, z); this.plane.quaternion.setFromAxisAngle(UP, yaw).premultiply(this.q); if (this.frame++ & 1) return;
    const c = this.cam; c.position.set(x, y - .02, z); c.up.set(Math.sin(yaw), 0, Math.cos(yaw)); c.lookAt(x, y + 5, z); c.updateMatrixWorld(); const r = this.r, prev = r.getRenderTarget(), auto = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; this.scene.overrideMaterial = this.mat;
    const par = meshes.map(m => m.parent); meshes.forEach(m => this.scene.add(m)); r.setRenderTarget(this.rt); r.setClearColor(0, 1); r.clear(); r.render(this.scene, c); meshes.forEach((m, i) => par[i].add(m)); r.setClearColor(0, 0);
    const u = this.blur.uniforms; for (const k of [1, 2]) { u.t.value = this.rt.texture; u.o.value.set(k / 128, 0); r.setRenderTarget(this.tmp); r.render(this.fs, this.fc); u.t.value = this.tmp.texture; u.o.value.set(0, k / 256); r.setRenderTarget(this.rt); r.render(this.fs, this.fc); } r.setRenderTarget(prev); r.shadowMap.autoUpdate = auto;
  }
}
const UP = new Vector3(0, 1, 0);
