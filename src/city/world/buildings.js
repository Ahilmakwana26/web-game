import { BatchedMesh, BufferGeometry, BufferAttribute, MeshStandardMaterial, Matrix4, Vector3, Box3 } from 'three';
import { cityMaterial, KERB, rng } from '../core/shared.js';
import { quantStats } from '../core/geo.js';
import { facadeTextures } from './textures.js';

class Facade {
  constructor() { this.p = []; this.n = []; this.u = []; this.d = []; this.t = []; this.i = []; }
  quad(a, b, c, d, n, uv, layer, kind, seed, tint) {
    const o = this.p.length / 3; this.p.push(...a, ...b, ...c, ...d); for (let k = 0; k < 4; k++) { this.n.push(...n); this.d.push(layer, kind, seed, 0); this.t.push(...tint); } this.u.push(...uv); this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  box(cx, cz, w, d, y0, y1, { layer = 7, tint, seed = 0, kind = 0, top = true, topTint, bay = 4, floor = 3.5, faces = 15 }) {
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, bw = Math.max(1, Math.round(w / bay)), bd = Math.max(1, Math.round(d / bay)), v0 = layer === 7 ? y0 / floor : Math.round(y0 / floor), v1 = layer === 7 ? y1 / floor : v0 + Math.max(1, Math.round((y1 - y0) / floor)), T = tint;
    if (faces & 1) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], [0, v0, bw, v0, bw, v1, 0, v1], layer, kind, seed, T);
    if (faces & 2) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], [0, v0, bw, v0, bw, v1, 0, v1], layer, kind, seed + 1, T);
    if (faces & 4) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], [0, v0, bd, v0, bd, v1, 0, v1], layer, kind, seed + 2, T);
    if (faces & 8) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], [0, v0, bd, v0, bd, v1, 0, v1], layer, kind, seed + 3, T);
    if (top) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], [0, 0, w / 4, 0, w / 4, d / 4, 0, d / 4], 7, kind, seed, topTint ?? T);
  }
  build() {
    const n = this.p.length / 3; let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < n * 3; i++) { mn[i % 3] = Math.min(mn[i % 3], this.p[i]); mx[i % 3] = Math.max(mx[i % 3], this.p[i]); }
    const c = mn.map((a, k) => (a + mx[k]) / 2), s = Math.max(...mn.map((a, k) => (mx[k] - a) / 2)), P = new Int16Array(n * 4), N = new Int8Array(n * 4);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { P[i * 4 + k] = Math.round((this.p[i * 3 + k] - c[k]) / s * 32767); N[i * 4 + k] = this.n[i * 3 + k] * 127; }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(P, 4, true)); g.setAttribute('normal', new BufferAttribute(N, 4, true)); g.setAttribute('aUv', new BufferAttribute(new Int16Array(this.u.map(v => Math.round(v * 64))), 2)); g.setAttribute('aDat', new BufferAttribute(new Uint8Array(this.d), 4)); g.setAttribute('aTint', new BufferAttribute(new Uint8Array(this.t.map((v, i) => Math.sqrt(Math.min(1, v)) * 255)), 3, true)); g.setIndex(this.i);
    quantStats.raw += n * 56; quantStats.packed += n * 24;
    return { g, m: new Matrix4().makeTranslation(...c).multiply(new Matrix4().makeScale(s, s, s)), box: new Box3(new Vector3(...mn), new Vector3(...mx)) };
  }
}

function geometry(b, lod, signs) {
  const f = new Facade(), { x, z, tint, seed } = b, R = rng(seed * 77 + 5), dark = tint.map(v => v * .5), roof = [.2, .2, .21], trim = tint.map(v => Math.min(1, v * 1.15 + .03));
  if (b.house) {
    const h = b.h + KERB, s = b.face; f.box(x, z, b.w, b.d, KERB, h, { layer: 7, tint, topTint: roof });
    const win = (cx, cy, w, hh, side) => { const zz = z + side * (b.d / 2 + .03), n = [0, 0, side], a = side > 0 ? -1 : 1; f.quad([cx + a * w / 2, cy, zz], [cx - a * w / 2, cy, zz], [cx - a * w / 2, cy + hh, zz], [cx + a * w / 2, cy + hh, zz], n, [0, 0, 1, 0, 1, 1, 0, 1], 4, 0, seed + (cx | 0), trim); };
    for (const side of [-1, 1]) for (let fl = 0; fl < (b.h > 5 ? 2 : 1); fl++) for (const o of [-.3, .02, .32]) if (!(side === s && fl === 0 && o > .3 && b.garage)) win(x + o * b.w, KERB + .3 + fl * 3, 2.6, 2.6, side);
    if (b.garage) { const zz = z + s * (b.d / 2 + .04), a = s > 0 ? -1 : 1, cx = x + .32 * b.w; f.quad([cx + a * 1.5, KERB, zz], [cx - a * 1.5, KERB, zz], [cx - a * 1.5, 2.6, zz], [cx + a * 1.5, 2.6, zz], [0, 0, s], [0, 0, .6, 0, .6, .6, 0, .6], 7, 0, 0, [.75, .74, .7]); }
    if (b.flat) { f.box(x, z, b.w + .8, b.d + .8, h, h + .35, { tint: trim, topTint: roof }); }
    else { const e = .7, x0 = x - b.w / 2 - e, x1 = x + b.w / 2 + e, z0 = z - b.d / 2 - e, z1 = z + b.d / 2 + e, y = h, t = h + 2.4, in_ = b.d / 2, r0 = x0 + in_, r1 = x1 - in_, T = b.roofTint, k = 1 / Math.hypot(2.4, in_ + e), ny = (in_ + e) * k, nz = 2.4 * k;
      f.quad([x0, y, z1], [x1, y, z1], [r1, t, z], [r0, t, z], [0, ny, nz], [0, 0, 3, 0, 2, 2, 1, 2], 7, 3, 0, T); f.quad([x1, y, z0], [x0, y, z0], [r0, t, z], [r1, t, z], [0, ny, -nz], [0, 0, 3, 0, 2, 2, 1, 2], 7, 3, 0, T); f.quad([x1, y, z1], [x1, y, z0], [r1, t, z], [r1, t, z], [nz, ny, 0], [0, 0, 3, 0, 1.5, 2, 1.5, 2], 7, 3, 0, T); f.quad([x0, y, z0], [x0, y, z1], [r0, t, z], [r0, t, z], [-nz, ny, 0], [0, 0, 3, 0, 1.5, 2, 1.5, 2], 7, 3, 0, T); f.box(x, z, b.w + 1.2, b.d + 1.2, h - .15, h, { tint: trim }); }
    if (!lod) { f.box(x - .1 * b.w, z + s * (b.d / 2 + 1), 3, 2, 2.75, 2.95, { tint: trim }); for (const q of [-1.35, 1.35]) f.box(x - .1 * b.w + q, z + s * (b.d / 2 + 1.8), .16, .16, KERB, 2.75, { tint: trim }); }
    return f.build();
  }
  b.parts.forEach((p, k) => {
    f.box(x, z, p.w, p.d, p.y0, p.y1, { layer: p.layer, tint: p.layer === 6 ? trim : tint, seed: seed + k * 7, floor: p.layer === 6 ? 4.5 : 3.5, topTint: roof });
    if (lod) return; const edge = (w, d, y, t, h, T) => { f.box(x, z + d / 2, w + t * 2, t * 2, y, y + h, { tint: T }); f.box(x, z - d / 2, w + t * 2, t * 2, y, y + h, { tint: T }); f.box(x + w / 2, z, t * 2, d - t * 2, y, y + h, { tint: T }); f.box(x - w / 2, z, t * 2, d - t * 2, y, y + h, { tint: T }); };
    edge(p.w, p.d, p.y1 - (k ? .1 : .35), k ? .22 : .4, k ? 1 : .45, k ? trim : dark);
    if (k && b.balcony) for (let y = p.y0 + 3.5; y < p.y1 - 1; y += 3.5) for (const s of [-1, 1]) for (let q = -p.w / 2 + 2; q < p.w / 2 - 1; q += p.w / Math.round(p.w / 4)) { f.box(x + q, z + s * (p.d / 2 + .6), 3, 1.2, y - .12, y + .05, { tint: trim }); f.box(x + q, z + s * (p.d / 2 + 1.15), 3, .06, y + .05, y + 1, { tint: [.35, .42, .46], top: false }); }
    if (k && b.style === 1 && b.layer > 1) for (const s of [-1, 1]) { f.box(x + s * p.w / 2, z + p.d / 2, 1.3, 1.3, p.y0, p.y1 + .6, { tint: trim }); f.box(x + s * p.w / 2, z - p.d / 2, 1.3, 1.3, p.y0, p.y1 + .6, { tint: trim }); }
    if (k && b.style === 2 && b.layer > 1) for (let y = p.y0 + 7; y < p.y1 - 2; y += 10.5) edge(p.w, p.d, y - .15, .25, .35, trim);
  });
  const H = b.h; if (!lod) for (const r of b.roof) f.box(x + r.x * b.topW / b.w, z + r.z * b.topD / b.d, r.w, r.d, H, H + r.h, { tint: [.45, .46, .47] });
  if (b.antenna) { f.box(x, z, .5, .5, H, H + b.antenna, { tint: [.5, .5, .5] }); f.box(x, z, .8, .8, H + b.antenna, H + b.antenna + .8, { tint: [1, .05, .05], kind: 1 }); }
  if (b.crown) { const t = .12; for (const [ox, oz, w, d] of [[0, b.topD / 2 + .3, b.topW + .6, t], [0, -b.topD / 2 - .3, b.topW + .6, t], [b.topW / 2 + .3, 0, t, b.topD + .6], [-b.topW / 2 - .3, 0, t, b.topD + .6]]) f.box(x + ox, z + oz, w, d, H + .1, H + .5, { tint: b.neon, kind: 1 }); }
  for (const s of signs ?? []) {
    const { nx, nz } = s, len = nx ? b.d : b.w, fx = x + nx * (b.w / 2 + .45), fz = z + nz * (b.d / 2 + .45), tx = nz, tz = -nx, u = s.cell % 4, v = 3 - (s.cell >> 2);
    const pan = (px, pz, tx, tz, n, w, y0, y1, uu) => f.quad([px - tx * w / 2, y0, pz - tz * w / 2], [px + tx * w / 2, y0, pz + tz * w / 2], [px + tx * w / 2, y1, pz + tz * w / 2], [px - tx * w / 2, y1, pz - tz * w / 2], n, uu, 8, 2, 0, s.c);
    const uv = [u, v + .24, u + 1, v + .24, u + 1, v + .76, u, v + .76]; pan(fx + nx * .06, fz + nz * .06, tx, tz, [nx, 0, nz], Math.min(9, len * .5), 3.9, 6.3, uv);
    if (!lod) f.box(fx - nx * .1, fz - nz * .1, nx ? .24 : Math.min(9, len * .5) + .2, nx ? Math.min(9, len * .5) + .2 : .24, 3.8, 6.4, { tint: [.03, .03, .035] });
    if (s.blade) { const y = 8, q = len * .5 - 1.6, bx = x + nx * (b.w / 2 + 1.1) + tx * q, bz = z + nz * (b.d / 2 + 1.1) + tz * q; for (const e of [-1, 1]) f.box(bx + tx * e * .18 - nx * 0, bz + tz * e * .18, nx ? 1.7 : .1, nx ? .1 : 1.7, y, y + 6, { tint: s.c, kind: e > 0 ? 1 : 1 }); f.box(bx, bz, nx ? 1.9 : .3, nx ? .3 : 1.9, y - .15, y + 6.15, { tint: [.04, .04, .05] }); }
    if (!lod && !s.blade) f.box(x + nx * (b.w / 2 + .8), z + nz * (b.d / 2 + .8), nx ? 1.5 : len * .8, nx ? len * .8 : 1.5, 3.35, 3.5, { tint: s.c.map(v => v * .5 + .05) });
  }
  return f.build();
}

export function facadeMaterial() {
  const T = facadeTextures();
  return cityMaterial(new MeshStandardMaterial({ roughness: 1, metalness: 1 }), {
    key: 'facade', uniforms: { tFac: { value: T.color }, tFnr: { value: T.nr } },
    vp: 'attribute vec2 aUv; attribute vec4 aDat; attribute vec3 aTint; varying vec2 vF; varying vec3 vT; flat varying vec3 vD;', begin: 'vF=aUv/64.; vT=aTint*aTint; vD=aDat.xyz;',
    fp: `precision highp sampler2DArray; uniform sampler2DArray tFac,tFnr; varying vec2 vF; varying vec3 vT; flat varying vec3 vD;
      float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      // one-tap interior mapping: a box room behind every window
      vec3 room(vec2 f, vec3 d, float r){ vec3 p=vec3(f,0.); d/=vec3(4.,3.5,5.); vec3 t=(step(vec3(0.),d)-p)/(d+vec3(1e-5)); t.z=1./max(d.z,1e-4); float k=min(t.x,min(t.y,t.z)); vec3 q=p+d*k;
        vec3 wall=mix(vec3(.75,.62,.48),vec3(.55,.62,.7),fract(r*7.3)); vec3 c=t.z<=k+1e-4?wall*(.75+.25*step(.45,q.y))*(q.y<.42&&abs(q.x-.5)<.33?.4:1.):t.y<=k+1e-4?(d.y>0.?vec3(.95):vec3(.34,.24,.17)):wall*.8;
        float l=length((q-vec3(.5,.96,.5))*vec3(1.,1.,1.2)); return c*(.25+1.1/(1.+l*l*5.)); }`,
    surface: `vec4 fc=texture(tFac,vec3(vF*.25,vD.x)); vec4 fn=texture(tFnr,vec3(vF*.25,vD.x)); int fk=int(vD.y+.5); float gl=fn.a; aoMul=fc.a;
      diffuseColor.rgb=fc.rgb*vT; roughnessFactor=fn.b; metalnessFactor=0.;
      if(fk==1){ diffuseColor.rgb=vT*.5; glow_=vT*(.25+uNight*5.); } else if(fk==2){ glow_=fc.r*vT*(.5+uNight*5.); diffuseColor.rgb=vec3(.02)+fc.r*vT*.4; }
      else if(fk==3){ float r=fract(vF.y*3.5); diffuseColor.rgb*=.62+.5*r; }
      else if(gl>.04){ vec2 id=floor(vF); float r=h12(id+vD.z*3.7+vD.x*19.); bool cw=vD.x<1.5;
        float px=max(fwidth(vF.x),fwidth(vF.y)); vec3 gt=cw?(vT*.6+.22)*vec3(.62,.66,.68):vec3(.16,.19,.21); diffuseColor.rgb=mix(diffuseColor.rgb,gt,gl); metalnessFactor=gl*(cw?.92:.75); roughnessFactor=mix(roughnessFactor,.05+.05*fract(r*13.),gl);
        float shop=step(5.5,vD.x)*step(vD.x,6.5); float occ=shop>.5?.95:(cw?.36:.42); float on=step(r,occ)*(.55+.45*uNight);
        vec3 tone=mix(vec3(1.,.66,.34),vec3(.8,.92,1.),step(.68,fract(r*31.)))*(.5+fract(r*17.)*.8);
        if(px<.25){ vec3 V=normalize(vW-cameraPosition), n=normalize(vWN), t=normalize(cross(vec3(0.,1.,0.),n)); vec3 rm=room(fract(vF),vec3(dot(V,t),V.y,max(-dot(V,n),.02)),r); float blind=step(.62,fract(r*5.7))*step(fract(r*3.1)*.7+.15,fract(vF.y)); rm=mix(rm,vec3(.85,.8,.7)*.6,blind*(1.-shop)); glow_=rm*tone*gl*(on*mix(.05,1.25+shop*.8,uNight)+.012); }
        else glow_=mix(tone*on,vec3(1.,.74,.45)*occ*.6,smoothstep(.4,1.4,px))*gl*.42*mix(.04,1.,uNight); }`,
    bump: `{ vec2 nn=(fn.rg-.5)*2.; if(fk!=2){ vec3 wn=normalize(vWN); vec3 t=abs(wn.y)>.9?vec3(1.,0.,0.):normalize(cross(vec3(0.,1.,0.),wn)); vec3 b=cross(wn,t); float fade=1./(1.+dot(fwidth(vF),vec2(1.))*3.); wn=normalize(wn+(t*nn.x+b*nn.y)*.7*fade);
        if(gl>.5){ vec2 id=floor(vF*2.); wn=normalize(wn+(t*(h12(id)-.5)+b*(h12(id+9.)-.5))*.035); } normal=normalize((viewMatrix*vec4(wn,0.)).xyz); } }`,
  });
}

/** All ~400 buildings live in one BatchedMesh: one material, one multi-draw, per-building LOD + culling. */
export class Buildings {
  constructor(plan, scene) {
    const list = plan.buildings, geos = list.map(b => { const s = plan.signs.filter(s => s.b === b); return [geometry(b, 0, s), geometry(b, 1, s)]; });
    let nv = 0, ni = 0; for (const g of geos.flat()) { nv += g.g.attributes.position.count; ni += g.g.index.count; }
    const m = this.mesh = new BatchedMesh(Math.max(1, list.length), Math.max(3, nv), Math.max(3, ni), facadeMaterial()); m.perObjectFrustumCulled = false; m.sortObjects = false; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true;
    this.items = list.map((b, i) => { const ids = geos[i].map(g => m.addGeometry(g.g)), id = m.addInstance(ids[0]), it = { id, ids, box: geos[i][0].box, m: geos[i].map(g => g.m), lod: 0, vis: true, x: b.x, z: b.z, r: Math.max(b.w, b.d) / 2 }; m.setMatrixAt(id, it.m[0]); return it; });
    geos.flat().forEach(g => g.g.dispose()); if (list.length) scene.add(m); this.verts = nv; this.lod = [0, 0];
    this.occluders = plan.boxes.filter(b => b.h > 6 && Math.max(b.w, b.d) > 9).map(b => b.slab ? { ...b, w: b.w - 1.6, d: b.d - 1.6, h: b.h * .86 } : b).map(b => ({ ...b, box: new Box3(new Vector3(b.x - b.w / 2, 0, b.z - b.d / 2), new Vector3(b.x + b.w / 2, b.h, b.z + b.d / 2)) }));
  }
  update(culler, cam, k) {
    if (!this.items.length) return; const m = this.mesh, near = (95 * k) ** 2; this.lod[0] = this.lod[1] = 0;
    for (const it of this.items) {
      const v = culler.test(it.box); if (v !== it.vis) { it.vis = v; m.setVisibleAt(it.id, v); } if (!v) continue;
      const d = (it.x - cam.x) ** 2 + (it.z - cam.z) ** 2, l = d > near * (it.lod ? .85 : 1) ? 1 : 0; if (l !== it.lod) { it.lod = l; m.setGeometryIdAt(it.id, it.ids[l]); m.setMatrixAt(it.id, it.m[l]); } this.lod[l]++;
    }
  }
}
