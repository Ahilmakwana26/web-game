import { BufferGeometry, BufferAttribute, InstancedMesh, InstancedBufferAttribute, Matrix4, Vector3, Matrix3, MeshStandardMaterial, Box3, DynamicDrawUsage, Sphere } from 'three';
import { cityMaterial, U } from './shared.js';

export const quantStats = { raw: 0, packed: 0 };
const enc = v => Math.round(Math.sqrt(v < 0 ? 0 : v > 1 ? 1 : v) * 255);
export const rgb = hex => [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255].map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
const I4 = new Matrix4();

/** A quantized model: int16 positions need `dequant` applied after the object matrix. */
function model(p, n, c, m, idx, scale, center, t) {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(p, 4, true)); g.setAttribute('normal', new BufferAttribute(n, 4, true));
  g.setAttribute('aCol', new BufferAttribute(c, 4, true)); g.setAttribute('aPbr', new BufferAttribute(m, 4, false)); if (t) g.setAttribute('aTex', new BufferAttribute(t, 4, false)); g.setIndex(new BufferAttribute(idx, 1));
  const nV = p.length / 4; quantStats.raw += nV * 52; quantStats.packed += nV * (t ? 28 : 20);
  g.boundingSphere = new Sphere(new Vector3(), 1.8);
  return { geo: g, dequant: new Matrix4().makeTranslation(...center).multiply(new Matrix4().makeScale(scale, scale, scale)), scale, center };
}

/** Procedural solid-model builder. Everything it makes shares one material, so whole objects are one draw. */
export class Solid {
  constructor() { this.v = []; this.i = []; }
  add(geo, { color = 0x888888, paint = 0, rough = .7, metal = 0, kind = 0, at, rot, scale, m } = {}) {
    const M = m ? m.clone() : new Matrix4(); if (rot) M.makeRotationFromEuler({ isEuler: true, x: rot[0], y: rot[1], z: rot[2], order: 'YXZ' }); if (scale) M.scale(new Vector3(...scale)); if (at) M.setPosition(...at);
    const N = new Matrix3().getNormalMatrix(M), p = geo.attributes.position, n = geo.attributes.normal, base = this.v.length / 13, a = new Vector3(), b = new Vector3(), c = Array.isArray(color) ? color : rgb(color);
    for (let i = 0; i < p.count; i++) { a.fromBufferAttribute(p, i).applyMatrix4(M); b.fromBufferAttribute(n, i).applyMatrix3(N).normalize(); this.v.push(a.x, a.y, a.z, b.x, b.y, b.z, c[0], c[1], c[2], paint, rough, metal, kind); }
    const flip = M.determinant() < 0, ix = geo.index, cnt = ix ? ix.count : p.count;
    for (let i = 0; i < cnt; i += 3) { const q = [0, 1, 2].map(k => base + (ix ? ix.getX(i + k) : i + k)); this.i.push(q[0], q[flip ? 2 : 1], q[flip ? 1 : 2]); }
    return this;
  }
  build() {
    const v = this.v, n = v.length / 13, mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (let i = 0; i < v.length; i += 13) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], v[i + k]); mx[k] = Math.max(mx[k], v[i + k]); }
    const c = mn.map((a, k) => (a + mx[k]) / 2), s = Math.max(...mn.map((a, k) => (mx[k] - a) / 2)), P = new Int16Array(n * 4), N = new Int8Array(n * 4), C = new Uint8Array(n * 4), M = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) { const o = i * 13; for (let k = 0; k < 3; k++) { P[i * 4 + k] = Math.round((v[o + k] - c[k]) / s * 32767); N[i * 4 + k] = Math.round(v[o + 3 + k] * 127); C[i * 4 + k] = enc(v[o + 6 + k]); } C[i * 4 + 3] = v[o + 9] * 255; M[i * 4] = v[o + 10] * 255; M[i * 4 + 1] = v[o + 11] * 255; M[i * 4 + 2] = v[o + 12]; }
    const r = model(P, N, C, M, n < 65536 ? new Uint16Array(this.i) : new Uint32Array(this.i), s, c); r.min = mn; r.max = mx; return r;
  }
}

export async function loadPack(url) {
  let buf = await (await fetch(url)).arrayBuffer(); if (new Uint8Array(buf, 0, 2).join() === '31,139') buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); const dv = new DataView(buf); if (dv.getUint32(0, true) !== 0x4b415051) throw new Error(`${url} is missing or damaged: run the pages in /tools (bake, fleet, ground)`);
  const hl = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl))), at = 8 + hl, out = {};
  const get = (T, [o, n]) => new T(buf, at + o, n);
  for (const [name, m] of Object.entries(head.models)) out[name] = { ...m, lods: m.lods.map(l => model(get(Int16Array, l.p), get(Int8Array, l.n), get(Uint8Array, l.c), get(Uint8Array, l.m), get(l.wide ? Uint32Array : Uint16Array, l.i), m.scale, m.center, l.t && get(Int16Array, l.t))) };
  if (head.trees) out.trees = Object.fromEntries(Object.entries(head.trees).map(([k, m]) => [k, { ...m, lods: m.lods.map(l => ({ ...model(get(Int16Array, l.p), get(Int8Array, l.n), get(Uint8Array, l.c), get(Uint8Array, l.m), get(l.wide ? Uint32Array : Uint16Array, l.i), m.scale, m.center, get(Int16Array, l.t)), min: m.min, max: m.max })) }]));
  const c = head.crowd; if (c) out.crowd = { ...c, pos: get(Int16Array, c.pos), nrm: get(Int8Array, c.nrm), col: get(Uint8Array, c.col), idx: get(Uint16Array, c.idx) };
  if (head.people) out.people = head.people.map(c => ({ ...c, pos: get(Int16Array, c.pos), nrm: get(Int8Array, c.nrm), col: get(Uint8Array, c.col), tex: get(Int16Array, c.tex), idx: get(Uint16Array, c.idx), far: c.far && get(Uint16Array, c.far) }));
  return out;
}

/* Emissive "kind" codes: 1 head 2 tail 3 amber 4 always 5 neon-at-night 6 lamp bulb 7 lit windows in dark texels 10-12 signal z r/y/g 13-15 signal x r/y/g 16 siren red 17 siren blue */
export const TEX = { value: null }, DET = { value: null };
const TEX_FP = 'precision highp sampler2DArray; uniform sampler2DArray uTex, uDet; flat varying vec4 vTl; varying vec2 vTu;';
/* Fake car interior: the view ray is followed through the glass to two seats, a driver and the windows on the far side (car space, metres). */
const CABIN = `float ell(vec3 o,vec3 d,vec3 c,vec3 r){ o=(o-c)/r; d/=r; float b=dot(o,d),a=dot(d,d),h=b*b-a*(dot(o,o)-1.); return h<0.?1e9:(-b-sqrt(h))/a; }
  vec4 cabin(vec3 p,vec3 d,float hy,float hz,float drv){ vec3 col=vec3(.012); float t=1e9,k,lit=0.; vec3 w=(sign(d)*vec3(.78,9.,1.6)-(p-vec3(0.,0.,hz-.3)))/(d+sign(d)*1e-4); float tx=min(abs(w.x),abs(w.z)); float ey=p.y+d.y*tx-hy; float open=smoothstep(-.24,-.18,ey)*smoothstep(.3,.24,ey); col=mix(vec3(.016,.015,.014),vec3(.14,.155,.165),open); lit=open;
    for(int i=0;i<2;i++){ float x=i==0?.37:-.37; k=ell(p,d,vec3(x,hy-.02,hz-.24),vec3(.13,.11,.06)); if(k>0.&&k<t){ t=k; col=vec3(.028,.026,.025); lit=0.; } k=ell(p,d,vec3(x,hy-.5,hz-.26),vec3(.25,.4,.1)); if(k>0.&&k<t){ t=k; col=vec3(.03,.028,.027); lit=0.; } }
    if(drv>.5){ k=ell(p,d,vec3(.37,hy,hz),vec3(.088,.125,.105)); if(k>0.&&k<t){ t=k; vec3 q=p+d*k; col=q.y>hy+.045||q.z<hz-.03?vec3(.022,.015,.01):vec3(.17,.1,.07); lit=.3; } k=ell(p,d,vec3(.37,hy-.42,hz-.05),vec3(.23,.29,.14)); if(k>0.&&k<t){ t=k; col=vec3(.07,.085,.11); lit=.3; } }
    return vec4(col,lit); }`;
export function objectMaterial(extra = {}) {
  return cityMaterial(new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1 }), {
    key: extra.key ?? 'object', uniforms: { uTex: TEX, uDet: DET, ...extra.uniforms },
    vp: `attribute vec4 aCol,aPbr,iPaint,iFx,aTex; flat varying vec4 vTl; varying vec2 vTu; varying vec4 vC,vM; varying vec4 vFx; varying vec3 vP; varying vec3 vLP; flat varying vec3 vLC; flat varying float vDrv; flat varying vec3 vPt; ${extra.vp ?? ''}`,
    begin: `vC=aCol; vC.rgb*=vC.rgb; vC.rgb=mix(vC.rgb,vC.rgb*iPaint.rgb,aCol.a); vM=vec4(aPbr.xy/255.,aPbr.z,aCol.a); vFx=iFx; vP=position; vTu=aTex.xy*(8./32767.); vTl=aTex; vDrv=iPaint.w; vPt=iPaint.rgb; vLP=position; vLC=vec3(0.);
#ifdef USE_INSTANCING
 if(aPbr.z>8.5&&aPbr.z<9.5){ mat3 I3=mat3(instanceMatrix); float is=length(I3[0]); vLP=position*is; vLC=transpose(I3)*(cameraPosition-instanceMatrix[3].xyz)/is; }
#endif
 ${extra.begin ?? ''}`,
    fp: `${TEX_FP} varying vec4 vC,vM; varying vec4 vFx; varying vec3 vP; varying vec3 vLP; flat varying vec3 vLC; flat varying float vDrv; flat varying vec3 vPt; ${CABIN} uniform vec4 uSignal; uniform float uSiren; ${extra.fp ?? ''}`,
    surface: `diffuseColor.rgb=vC.rgb; float lum_=1.; vec3 det_=vec3(.5,.5,1.); float detK=0.; vec2 tDx=dFdx(vTu), tDy=dFdy(vTu); if(vTl.z>.5){ vec4 tx=texture(uTex,vec3(vTu,vTl.z-1.)); ${extra.masked ? 'if(tx.a<.5) discard;' : 'tx.rgb=mix(vec3(.42),tx.rgb,tx.a);'} lum_=dot(tx.rgb,vec3(.3,.6,.1)); diffuseColor.rgb*=tx.rgb; } roughnessFactor=vM.x; metalnessFactor=vM.y; if(vTl.z>.5){ detK=smoothstep(70.,35.,length(vViewPosition)); if(detK>0.){ det_=textureGrad(uDet,vec3(vTu,vTl.z-1.),tDx,tDy).rgb; roughnessFactor*=mix(1.,det_.b,detK); } } roughnessFactor=mix(roughnessFactor,roughnessFactor*.6,uWet*step(.5,vWN.y));
      int kd=int(vM.z+.5); if(kd>0){ vec3 b=diffuseColor.rgb;
        if(kd==1) glow_=vec3(1.,.95,.85)*(vFx.y*5.+.25); else if(kd==2) glow_=vec3(1.,.03,.03)*(vFx.x*6.+vFx.y*1.2+.06); else if(kd==3) glow_=vec3(1.,.4,.02)*(.06+vFx.w*4.*step(.5,fract(uTime*1.5)));
        else if(kd==4) glow_=b*2.; else if(kd==5) glow_=b*uNight*2.4; else if(kd==6) glow_=vec3(1.,.74,.42)*uNight*9.; else if(kd==7){ float w=smoothstep(.075,.02,lum_)*step(abs(vWN.y),.5); vec2 id=floor(vec2(vW.x+vW.z,vW.y-.4)/vec2(3.1,3.5)); float r=fract(sin(dot(id,vec2(12.98,78.23)))*43758.5); roughnessFactor=mix(roughnessFactor,.12,w); glow_=mix(vec3(1.,.62,.3),vec3(.75,.88,1.),step(.7,fract(r*31.)))*w*step(r,.42)*(.35+r)*uNight; }
        else if(kd==8){ float w=smoothstep(.34,.14,lum_)*step(abs(vWN.y),.5); vec2 id=floor(vec2(vW.x+vW.z,vW.y-.4)/vec2(3.3,3.6)); float r=fract(sin(dot(id,vec2(12.98,78.23)))*43758.5); roughnessFactor=mix(roughnessFactor,.1,w); metalnessFactor=mix(metalnessFactor,.55,w); diffuseColor.rgb*=1.+w*.5; glow_=mix(vec3(1.,.66,.36),vec3(.75,.88,1.),step(.6,fract(r*31.)))*w*step(r,.3)*(.3+r)*.8*uNight; }
        else if(kd==9){ vec4 cb=cabin(vLP,normalize(vLP-vLC),vM.y*1.5,vM.x*5.-2.5,vDrv); diffuseColor.rgb=cb.rgb; roughnessFactor=.05; metalnessFactor=0.; glow_=cb.rgb*cb.a*.35*(1.-uNight); }
        else if(kd==16) glow_=vec3(1.,.02,.02)*vFx.z*12.*step(.5,fract(uTime*2.7)); else if(kd==17) glow_=vec3(.05,.15,1.)*vFx.z*14.*step(.5,fract(uTime*2.7+.5));
        else if(kd>=10){ diffuseColor.rgb*=.22; int k=kd-10; float ax=k>2?uSignal.w:uSignal.z; if(k>2)k-=3; glow_=b*(int(ax+.5)==k?6.:.04); } }
      ${extra.surface ?? ''}`,
    bump: `if(detK>0.){ vec2 q=(det_.rg-.5)*2.*detK; if(dot(q,q)>.0004){ vec3 p1=dFdx(-vViewPosition), p2=dFdy(-vViewPosition), a=cross(p2,normal), b=cross(normal,p1); vec3 T=a*tDx.x+b*tDy.x, B=a*tDx.y+b*tDy.y; float m=1./sqrt(max(max(dot(T,T),dot(B,B)),1e-12)); normal=normalize(normal*sqrt(max(.05,1.-dot(q,q)))+T*m*q.x+B*m*q.y); } }
      ${extra.bump ?? ''}`, glow: extra.glow,
  });
}

/** Growable instanced draw with paint + fx attributes. */
export class Batch {
  constructor(m, material, cap, scene, { cast = true, receive = true } = {}) {
    const g = new BufferGeometry(); g.index = m.geo.index; for (const k in m.geo.attributes) g.setAttribute(k, m.geo.attributes[k]); g.boundingSphere = m.geo.boundingSphere;
    this.paint = new InstancedBufferAttribute(new Float32Array(cap * 4).fill(1), 4).setUsage(DynamicDrawUsage); this.fx = new InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(DynamicDrawUsage);
    g.setAttribute('iPaint', this.paint); g.setAttribute('iFx', this.fx);
    this.mesh = new InstancedMesh(g, material, cap); this.mesh.instanceMatrix.setUsage(DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.castShadow = cast; this.mesh.receiveShadow = receive; this.mesh.count = 0; this.mesh.visible = false;
    this.cap = cap; this.n = 0; this.dequant = m.dequant; this.tmp = new Matrix4(); scene.add(this.mesh);
  }
  reset() { this.n = 0; }
  push(matrix, paint, fx) { if (this.n >= this.cap) return; this.tmp.multiplyMatrices(matrix, this.dequant); this.raw(this.tmp.elements, paint, fx); }
  raw(e, paint, fx) { if (this.n >= this.cap) return; const i = this.n++; this.mesh.instanceMatrix.array.set(e, i * 16); if (paint) this.paint.array.set(paint, i * 4); if (fx) this.fx.array.set(fx, i * 4); }
  flush() {
    const m = this.mesh; m.count = this.n; m.visible = this.n > 0; if (!this.n) return;
    for (const [a, k] of [[m.instanceMatrix, 16], [this.paint, 4], [this.fx, 4]]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * k); a.needsUpdate = true; }
  }
}

/** Static scenery with chunked frustum/occlusion culling and distance LOD. `lods`: [{model, dist}] */
export class Scatter {
  constructor(lods, material, items, scene, cast = true, sorted = false) {
    this.sorted = sorted && []; this.near = new Float32Array(lods.length);
    this.items = items; this.dist = lods.map(l => l.dist * l.dist); this.batches = lods.map((l, i) => new Batch(l.model, material, Math.max(1, items.length), scene, { cast: cast && i === 0 }));
    this.chunks = new Map(); const r = Math.max(...lods[0].model.max.map(Math.abs), ...lods[0].model.min.map(Math.abs)) * 1.2, h = lods[0].model.max[1];
    for (const it of items) {
      it.m ??= new Matrix4().makeRotationY(it.rot ?? 0).setPosition(it.x, it.y ?? 0, it.z); it.e = lods.map(l => new Float32Array(new Matrix4().multiplyMatrices(it.m, l.model.dequant).elements)); it.paint ??= [1, 1, 1, 0]; it.fx = [0, 0, 0, 0]; it.owner = this; it.lods = lods;
      const k = `${Math.floor(it.x / 42)},${Math.floor(it.z / 42)}`; let c = this.chunks.get(k); if (!c) this.chunks.set(k, c = { box: new Box3(), items: [] }); c.items.push(it);
      c.box.expandByPoint(new Vector3(it.x - r, (it.y ?? 0) - .5, it.z - r)); c.box.expandByPoint(new Vector3(it.x + r, (it.y ?? 0) + h + .5, it.z + r));
    }
    this.chunks = [...this.chunks.values()];
  }
  refresh(it) { it.lods.forEach((l, i) => it.e[i].set(I4.multiplyMatrices(it.m, l.model.dequant).elements)); }
  update(culler, cam, k = 1) {
    if (this.sorted) return this.updateSorted(culler, cam, k);
    for (const b of this.batches) b.reset(); const far = this.dist[this.dist.length - 1] * k;
    for (const c of this.chunks) {
      const dx = Math.max(c.box.min.x - cam.x, 0, cam.x - c.box.max.x), dz = Math.max(c.box.min.z - cam.z, 0, cam.z - c.box.max.z); if (dx * dx + dz * dz > far || !culler.test(c.box)) continue;
      for (const it of c.items) { if (it.hidden) continue; const d = (it.x - cam.x) ** 2 + (it.z - cam.z) ** 2; for (let i = 0; i < this.dist.length; i++) if (d < this.dist[i] * k) { this.batches[i].raw(it.e[i], it.paint, it.fx); break; } }
    }
    for (const b of this.batches) b.flush();
  }
  /** Same, but nearest first (inside a batch and between batches), so hidden walls fail the depth test instead of being shaded. */
  updateSorted(culler, cam, k) {
    const L = this.sorted, far = this.dist[this.dist.length - 1] * k; L.length = 0; for (const b of this.batches) b.reset();
    for (const c of this.chunks) { const dx = Math.max(c.box.min.x - cam.x, 0, cam.x - c.box.max.x), dz = Math.max(c.box.min.z - cam.z, 0, cam.z - c.box.max.z); if (dx * dx + dz * dz > far) continue; for (const it of c.items) { it.d2 = (it.x - cam.x) ** 2 + (it.z - cam.z) ** 2; if (it.d2 < far && culler.test(it.box ?? c.box)) L.push(it); } }
    L.sort((a, b) => a.d2 - b.d2); this.near.fill(1e9); for (const it of L) for (let i = 0; i < this.dist.length; i++) if (it.d2 < this.dist[i] * k) { if (!this.batches[i].n) this.near[i] = it.d2; this.batches[i].raw(it.e[i], it.paint, it.fx); break; }
    this.batches.forEach((b, i) => { b.flush(); b.mesh.renderOrder = Math.min(.95, Math.sqrt(this.near[i]) / 1400); });
  }
}
