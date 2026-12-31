import { DataTexture, RGBAFormat, HalfFloatType, DataUtils, InstancedBufferGeometry, InstancedBufferAttribute, BufferAttribute, Mesh, MeshStandardMaterial, DynamicDrawUsage, NearestFilter, Vector3, DoubleSide } from 'three';
import { TEX } from '../core/geo.js';
import { cityMaterial, BLOCKS, KERB, blockCentre, rng, clamp } from '../core/shared.js';
import { groundHeight } from '../world/plan.js';
const R = rng(31), RING = 32.7;
const CL = [[.8, .12, .1], [.1, .25, .6], [.9, .85, .75], [.08, .08, .1], [.15, .4, .2], [.85, .5, .1], [.5, .2, .5], [.3, .5, .6]], PT = [[.08, .1, .2], [.05, .05, .06], [.35, .28, .2], [.25, .27, .3], [.12, .16, .3]];

/** One pedestrian model: an instanced mesh with real skeletal animation baked into a vertex texture. */
class Model {
  /** `share` = the full-detail sibling whose textures this distance version reuses. */
  constructor(c, scene, cap, share) {
    const N = c.verts, F = c.frames * c.clips, d = share ? null : new Uint16Array(N * F * 4), h = DataUtils.toHalfFloat; if (!share) for (let i = 0; i < N * F; i++) { d[i * 4] = h(c.pos[i * 4] / 32767 * c.range); d[i * 4 + 1] = h(c.pos[i * 4 + 1] / 32767 * c.range + 1); d[i * 4 + 2] = h(c.pos[i * 4 + 2] / 32767 * c.range); d[i * 4 + 3] = h(1); }
    const nt = share ? null : new Uint8Array(N * F * 4); if (!share) for (let i = 0; i < N * F * 4; i++) nt[i] = c.nrm[i] + 128; const T = this.T = share?.T ?? new DataTexture(d, N, F, RGBAFormat, HalfFloatType), TN = this.TN = share?.TN ?? new DataTexture(nt, N, F, RGBAFormat); for (const t of [T, TN]) { t.minFilter = t.magFilter = NearestFilter; t.needsUpdate = true; }
    const g = this.g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(new Int8Array(N * 4), 4)); g.setAttribute('normal', new BufferAttribute(new Int8Array(N * 4), 4, true)); g.setAttribute('aCol', new BufferAttribute(c.col, 4, true)); if (c.tex) g.setAttribute('aTex', new BufferAttribute(c.tex, 4)); g.setIndex(new BufferAttribute(share ? c.far : c.idx, 1)); if (!share && c.far) this.low = new Model(c, scene, cap, this);
    const at = (n, s) => { const a = new InstancedBufferAttribute(new Float32Array(cap * s), s).setUsage(DynamicDrawUsage); g.setAttribute(n, a); return a; }; this.iP = at('iP', 4); this.iA = at('iA', 4); this.iS = at('iS', 3); this.iT = at('iT', 3); this.n = 0; const tex = !!c.tex;
    const mat = cityMaterial(new MeshStandardMaterial({ roughness: .8, metalness: 0, side: DoubleSide }), { key: tex ? 'crowdtex' : 'crowd', uniforms: { tP: { value: T }, tNm: { value: TN }, uTex: TEX },
      vp: (tex ? 'attribute vec4 aTex; varying vec2 vTu; flat varying float vTl; ' : '') + 'precision highp sampler2D; attribute vec4 aCol,iP,iA; attribute vec3 iS,iT; uniform sampler2D tP,tNm; varying vec3 vC; mat3 ry(float a){ float s=sin(a),c=cos(a); return mat3(c,0.,-s,0.,1.,0.,s,0.,c); } mat3 rx(float a){ float s=sin(a),c=cos(a); return mat3(1.,0.,0.,0.,c,s,0.,-s,c); }',
      normal: `int f0=int(iA.x), f1=int(iA.y); mat3 M=ry(iP.w)*rx(iA.w); objectNormal=M*(texelFetch(tNm,ivec2(gl_VertexID,f0),0).xyz*2.-1.);`,
      begin: `transformed=iP.xyz+M*(mix(texelFetch(tP,ivec2(gl_VertexID,f0),0).xyz,texelFetch(tP,ivec2(gl_VertexID,f1),0).xyz,iA.z)); vC=aCol.rgb*aCol.rgb; float mk=aCol.a*255.; if(mk>150.) vC*=iT; else if(mk>50.) vC*=iS; else if(vC.r>vC.b*1.3) vC*=1.05-fract((iS.x+iT.y)*3.7)*.6;` + (tex ? 'vTu=aTex.xy*(8./32767.); vTl=aTex.z-1.;' : ''), fp: (tex ? 'precision highp sampler2DArray; uniform sampler2DArray uTex; varying vec2 vTu; flat varying float vTl; ' : '') + 'varying vec3 vC;', surface: 'diffuseColor.rgb=vC; metalnessFactor=0.;' + (tex ? ' { vec4 tx=texture(uTex,vec3(vTu,vTl)); if(tx.a<.5) discard; diffuseColor.rgb*=tx.rgb; }' : '') });
    this.mesh = new Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; scene.add(this.mesh);
  }
  flush() { this.g.instanceCount = this.n; this.mesh.visible = this.n > 0; for (const a of [this.iP, this.iA, this.iS, this.iT]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; } }
}
/** Pedestrians: several different people sharing one set of walk and run clips. */
export class Crowd {
  constructor(list, scene, cap = 60) {
    this.models = list.map(c => new Model(c, scene, cap)); this.cap = cap; this.F = list[0].frames; this.list = []; for (let i = 0; i < cap; i++) this.list.push({ model: this.models[i % 13 === 12 ? this.models.length - 1 : i % (this.models.length - 1)], x: 9999, z: 0, y: KERB, yaw: 0, ph: R() * 16, sp: R.range(1.1, 1.7), S: R.pick(CL), T: R.pick(PT), dir: R() < .5 ? 1 : -1, lane: R.range(-1, .9), rest: i % 4 === 1 ? R.int(2, 5) : 0, state: 0, tilt: 0, v: new Vector3(), hgt: R.range(.94, 1.05) });
  }
  /** People who stand their post (the police at a road block). */
  post(list) { for (const c of list) this.list.push({ model: this.models[this.models.length - 1], hold: true, home: [c.x, c.z, c.yaw], x: c.x, z: c.z, y: 0, yaw: c.yaw, ph: 4, sp: 0, S: CL[0], T: PT[0], dir: 1, lane: 0, state: 0, tilt: 0, v: new Vector3(), hgt: 1 }); }
  place(p, px, pz, first) { for (let t = 0; t < 10; t++) { const i = R.int(0, BLOCKS - 1), j = R.int(0, BLOCKS - 1), cx = blockCentre(i), cz = blockCentre(j); p.cx = cx; p.cz = cz; p.u = R() * RING * 8; p.state = 0; p.tilt = 0; this.pos(p); if (p.rest) p.yaw = p.want + p.dir * (p.rest === 4 ? .4 : 1.57); const d = Math.hypot(p.x - px, p.z - pz); if (d > (first ? 8 : 55) && d < 120) return; } p.x = 9999; }
  pos(p) { const r = RING + p.lane * .9, s = 2 * r, u = ((p.u % (4 * s)) + 4 * s) % (4 * s), e = Math.floor(u / s), f = u - e * s - r; const [x, z, yx, yz] = [[f, -r, 1, 0], [r, f, 0, 1], [-f, r, -1, 0], [-r, -f, 0, -1]][e]; p.x = p.cx + x; p.z = p.cz + z; p.want = Math.atan2(yx * p.dir, yz * p.dir); }
  /** Someone swings at (x, z): knock down whoever stands there. Returns how many. */
  strike(x, z, r, force) { let n = 0; for (const p of this.list) if (p.state < 2 && Math.hypot(p.x - x, p.z - z) < r) { const l = Math.hypot(p.x - x, p.z - z) || 1; p.state = 2; p.t = 0; p.v.set((p.x - x) / l * force * .5, 1.2, (p.z - z) / l * force * .5); n++; } if (n) this.scare(x, z, 16); return n; }
  /** Everybody near runs for it. */
  scare(x, z, r) { for (const p of this.list) if (p.state === 0 && !p.hold) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); if (d < r) { p.state = 1; p.fx = dx / (d || 1); p.fz = dz / (d || 1); p.t = 3 + d * .1; } } }
  update(dt, player, culler, cam, decals, onHit) {
    let shown = 0; for (const m of this.models) { m.n = 0; if (m.low) m.low.n = 0; } const fast = player.driving ? player.speed : 0; const first = !this.started; this.started = true;
    for (const p of this.list) {
      const dx = p.x - player.x, dz = p.z - player.z, d = Math.hypot(dx, dz); if (p.hold) { if (d > 135) { if (p.state) { p.x = p.home[0]; p.z = p.home[1]; p.yaw = p.home[2]; p.state = 0; p.tilt = 0; p.ph = 4; } continue; } } else if (d > 135) { this.place(p, player.x, player.z, first); continue; }
      if (p.state === 0) { if (p.hold || p.rest) p.ph += dt * [0, 0, 6.3, 4.4, 5.5, 6.5][p.rest || 5]; else { p.u += p.sp * p.dir * dt; this.pos(p); p.ph += dt * p.sp * 10.4; let a = p.want - p.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); p.yaw += a * Math.min(1, dt * 6); } if (fast > 5 && d < 14 && dx * player.vx + dz * player.vz > 0) { p.state = 1; const s = Math.sign(dx * player.vz - dz * player.vx) || 1, l = Math.hypot(player.vx, player.vz); p.fx = player.vz / l * s; p.fz = -player.vx / l * s; p.t = 2.2; } }
      else if (p.state === 1) { p.t -= dt; const q = { x: p.x + p.fx * 5.2 * dt, y: 0, z: p.z + p.fz * 5.2 * dt }; this.col?.circle(q, .4); p.x = q.x; p.z = q.z; p.ph += dt * 21; let a = Math.atan2(p.fx, p.fz) - p.yaw; p.yaw += Math.atan2(Math.sin(a), Math.cos(a)) * Math.min(1, dt * 10); if (p.t < 0 && d > 60 && !p.hold) this.place(p, player.x, player.z); }
      else { p.t += dt; p.v.y -= 12 * dt; p.x += p.v.x * dt; p.z += p.v.z * dt; p.y += p.v.y * dt; const g = groundHeight(p.x, p.z) + .12; if (p.y < g) { p.y = g; p.v.y = 0; p.v.x *= .9; p.v.z *= .9; }  if (p.t > 9 && d > 45 && !p.hold) this.place(p, player.x, player.z); }
      if (p.state < 2) { p.y = groundHeight(p.x, p.z); if (player.driving && fast > 3) { const s = Math.sin(player.yaw), c = Math.cos(player.yaw), lz = dx * s + dz * c, lx = dx * c - dz * s; if (Math.abs(lz) < player.hl + .3 && Math.abs(lx) < player.hw + .3) { p.state = 2; p.t = 0; p.v.set(player.vx * .8, 2 + fast * .14, player.vz * .8); onHit(fast); } } }
      if (d > 85) continue; const m = d > 17 && p.model.low || p.model, n = m.n; const V = this.tv ??= new Vector3(); if (!culler.frustum.containsPoint(V.set(p.x, p.y + 1, p.z)) && d > 4) continue; const down = p.state === 2, f = down ? Math.min(14.99, p.t * 9 + 2) : p.ph % 16, o = this.F * (down ? 6 : p.state === 1 ? 1 : p.hold ? 5 : p.rest), f0 = Math.floor(f) & 15; m.iP.array.set([p.x, p.y, p.z, p.yaw], n * 4); m.iA.array.set([o + f0, o + (f0 + 1 & 15), f - Math.floor(f), p.tilt], n * 4); m.iS.array.set(p.S, n * 3); m.iT.array.set(p.T, n * 3); m.n++; shown++; if (d < 45) decals.add(p.x, p.y, p.z, p.yaw, .28, .24, .55);
    }
    for (const m of this.models) { m.flush(); m.low?.flush(); } this.shown = shown;
  }
}
