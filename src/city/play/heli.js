import { Matrix4, Vector3, Quaternion, Euler, Mesh, CylinderGeometry, PlaneGeometry, ShaderMaterial, AdditiveBlending, DoubleSide } from 'three';
import { Batch, objectMaterial } from '../core/geo.js';
import { U, wrapAngle, clamp } from '../core/shared.js';
import { groundHeight } from '../world/plan.js';

const M = new Matrix4(), P = new Matrix4(), Q = new Quaternion(), E = new Euler(), ONE = new Vector3(1, 1, 1), UP = new Vector3(0, 1, 0), D = new Vector3(), LIT = [1, 1, 1, 0], ALT = 34;
/** Police helicopter: joins at three stars, circles the suspect and keeps a searchlight on them. */
export class Heli {
  constructor(pack, boxes, scene) {
    const mat = objectMaterial({ key: 'heli', surface: 'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.012,.025,.075),step(.12,diffuseColor.r-diffuseColor.g)); glow_+=diffuseColor.rgb*uNight*.3; if(vP.y<-.35&&vP.z<-.9) glow_+=vec3(1.,.05,.03)*uNight*step(.75,fract(uTime*1.3))*3.;' }); this.roofs = boxes.filter(b => b.h > 18);
    this.pack = pack; this.pos = new Vector3(0, -99, 0); this.vel = new Vector3(); this.yaw = 0; this.on = false; this.spin = 0; this.sees = false; this.parts = ['heli', 'heli_rotor', 'heli_tail'].map(n => new Batch({ ...pack[n].lods[0] }, mat, 1, scene, { cast: false })); this.aim = new Vector3();
    const glow = (fs, g) => { const m = new Mesh(g, new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, uniforms: { k: { value: 0 } }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `uniform float k; varying vec2 v; void main(){ ${fs} }` })); m.visible = false; m.frustumCulled = false; scene.add(m); return m; };
    this.beam = glow('gl_FragColor=vec4(vec3(.75,.85,1.)*k*(.02+.16*v.y*v.y),1.);', new CylinderGeometry(.35, 5.5, 1, 32, 1, true).translate(0, -.5, 0)); this.pool = glow('float d=length(v-.5)*2.; gl_FragColor=vec4(vec3(.75,.85,1.)*k*smoothstep(1.,.55,d)*.5,1.);', new PlaneGeometry(13, 13).rotateX(-Math.PI / 2));
  }
  /** Height needed to clear every roof near the current position and a second ahead. */
  clear() { const p = this.pos, v = this.vel; let h = 0; for (const b of this.roofs) for (const k of [0, .9]) if (Math.abs(p.x + v.x * k - b.x) < b.w / 2 + 11 && Math.abs(p.z + v.z * k - b.z) < b.d / 2 + 11) h = Math.max(h, b.h + 9); return h; }
  update(dt, stars, t, time) {
    const want = stars >= 3, p = this.pos; if (want && !this.on) { this.on = true; const a = Math.random() * 6.28; p.set(t.x + Math.cos(a) * 260, 90, t.z + Math.sin(a) * 260); this.vel.set(0, 0, 0); this.aim.set(t.x, t.y, t.z); }
    if (!this.on) { this.sees = false; return; } const orbit = time * .22; D.set(t.x + t.vx * .8 + Math.cos(orbit) * 24 - p.x, Math.max(t.y + ALT, this.clear()) + (want ? 0 : 30) - p.y, t.z + t.vz * .8 + Math.sin(orbit) * 24 - p.z); if (!want) { D.x = p.x - t.x || 1; D.z = p.z - t.z; D.setLength(40).setY(8); if (Math.hypot(p.x - t.x, p.z - t.z) > 320) { this.on = false; return; } }
    const l = Math.hypot(D.x, D.z), rise = D.y; D.multiplyScalar(Math.min(1.1, 38 / Math.max(1, l))); D.y = clamp(rise * 1.6, -12, 34); if (rise > 14) { D.x *= .3; D.z *= .3; } this.vel.lerp(D, 1 - Math.exp(-dt * 1.5)); p.addScaledVector(this.vel, dt); const face = Math.atan2(t.x - p.x, t.z - p.z); this.yaw += wrapAngle((want ? face : Math.atan2(this.vel.x, this.vel.z)) - this.yaw) * Math.min(1, dt * 1.4);
    this.spin += dt * 34; this.dist = p.distanceTo(D.set(t.x, t.y, t.z)); this.sees = want && this.dist < 78; this.aim.lerp(D, 1 - Math.exp(-dt * 2.6));
  }
  draw(cam) {
    for (const b of this.parts) b.reset(); const n = U.uNight.value, lit = this.on && this.sees && n > .15; this.beam.visible = this.pool.visible = lit;
    if (this.on && this.pos.distanceTo(cam) < 520) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw), f = this.vel.x * s + this.vel.z * c, r = this.vel.x * c - this.vel.z * s, fx = [0, 1, 1, 0]; M.compose(this.pos, Q.setFromEuler(E.set(clamp(f * .009, -.3, .3), this.yaw, clamp(-r * .011, -.35, .35), 'YXZ')), ONE); this.parts[0].push(M, LIT, fx); const a = this.pack.heli_rotor.at, b = this.pack.heli_tail.at; this.parts[1].push(P.makeRotationY(this.spin).setPosition(...a).premultiply(M), LIT, fx); this.parts[2].push(P.makeRotationX(this.spin * 1.7).setPosition(...b).premultiply(M), LIT, fx); }
    for (const b of this.parts) b.flush(); if (!lit) return; const g = groundHeight(this.aim.x, this.aim.z) + .12; D.set(this.aim.x, g, this.aim.z).sub(this.pos); const L = D.length(); this.beam.position.copy(this.pos).setY(this.pos.y + .6); this.beam.scale.set(1, L, 1); this.beam.quaternion.setFromUnitVectors(UP, D.normalize().negate()); this.pool.position.set(this.aim.x, g, this.aim.z); this.beam.material.uniforms.k.value = this.pool.material.uniforms.k.value = n;
  }
}
