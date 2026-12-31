import { Vector3, Quaternion, Matrix4 } from 'three';
import { clamp, wrapAngle } from '../core/shared.js';
import { groundHeight, groundNormal } from '../world/plan.js';

const v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), up = new Vector3(), fwd = new Vector3(), side = new Vector3(), F = new Vector3(), T = new Vector3(), P = new Vector3(), n = new Vector3(), qi = new Quaternion(), dq = new Quaternion(), ONE = new Vector3(1, 1, 1);
const G = 9.81, STEP = 1 / 120, GEARS = [3.4, 2.15, 1.55, 1.18, .94, .77];

/** 2D collider lookup (building footprints). */
export class Colliders {
  constructor(list) { this.map = new Map(); for (const c of list) for (let i = Math.floor((c.x0 - 6) / 30); i <= Math.floor((c.x1 + 6) / 30); i++) for (let j = Math.floor((c.z0 - 6) / 30); j <= Math.floor((c.z1 + 6) / 30); j++) { const k = i * 4096 + j; if (!this.map.has(k)) this.map.set(k, []); this.map.get(k).push(c); } }
  at(x, z) { return this.map.get(Math.floor(x / 30) * 4096 + Math.floor(z / 30)) ?? EMPTY; }
  /** Push a circle out of footprints. */
  circle(p, r) { let hit = false; for (const c of this.at(p.x, p.z)) { if (p.y > c.h) continue; const cx = clamp(p.x, c.x0, c.x1), cz = clamp(p.z, c.z0, c.z1), dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz); if (d < r) { hit = true; if (d > 1e-4) { p.x = cx + dx / d * r; p.z = cz + dz / d * r; } else { const o = [p.x - c.x0, c.x1 - p.x, p.z - c.z0, c.z1 - p.z], m = o.indexOf(Math.min(...o)); if (m === 0) p.x = c.x0 - r; else if (m === 1) p.x = c.x1 + r; else if (m === 2) p.z = c.z0 - r; else p.z = c.z1 + r; } } } return hit; }
  blocked(x0, z0, x1, z1) { const d = Math.hypot(x1 - x0, z1 - z0), s = Math.ceil(d / 4); for (let i = 1; i < s; i++) { const x = x0 + (x1 - x0) * i / s, z = z0 + (z1 - z0) * i / s; for (const c of this.at(x, z)) if (x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) return true; } return false; }
}
const EMPTY = [];
/** Oriented box vs oriented box in plan view. Returns push-out normal (towards a), depth and contact point. */
export function overlap(a, b) {
  const as = Math.sin(a.yaw), ac = Math.cos(a.yaw), bs = Math.sin(b.yaw), bc = Math.cos(b.yaw), dx = a.x - b.x, dz = a.z - b.z; if (dx * dx + dz * dz > (Math.hypot(a.hw, a.hl) + Math.hypot(b.hw, b.hl)) ** 2) return null; let best = 1e9, nx = 0, nz = 0;
  for (const [x, z] of [[as, ac], [ac, -as], [bs, bc], [bc, -bs]]) { const ra = a.hl * Math.abs(as * x + ac * z) + a.hw * Math.abs(ac * x - as * z), rb = b.hl * Math.abs(bs * x + bc * z) + b.hw * Math.abs(bc * x - bs * z), d = dx * x + dz * z, o = ra + rb - Math.abs(d); if (o <= 0) return null; if (o < best) { best = o; const s = d < 0 ? -1 : 1; nx = x * s; nz = z * s; } }
  let cx = 0, cz = 0, w = 0; const add = (o, s, c, q, qs, qc) => { for (const i of [-1, 1]) for (const j of [-1, 1]) { const x = o.x + s * o.hl * i + c * o.hw * j, z = o.z + c * o.hl * i - s * o.hw * j, ex = x - q.x, ez = z - q.z; if (Math.abs(ex * qs + ez * qc) < q.hl + .15 && Math.abs(ex * qc - ez * qs) < q.hw + .15) { cx += x; cz += z; w++; } } }; add(a, as, ac, b, bs, bc); add(b, bs, bc, a, as, ac);
  return { nx, nz, depth: best, x: w ? cx / w : (a.x + b.x) / 2, z: w ? cz / w : (a.z + b.z) / 2 };
}

/**
 * Raycast vehicle: rigid body on four independent spring/damper struts with anti-roll bars,
 * slip-curve tyres inside a friction circle, 6-speed gearbox, downforce and handbrake drifting.
 */
export class Vehicle {
  constructor(spec, x, z, yaw = 0) {
    this.spec = spec; this.pos = new Vector3(x, groundHeight(x, z), z); this.q = new Quaternion().setFromAxisAngle(v1.set(0, 1, 0), yaw); this.vel = new Vector3(); this.av = new Vector3(); this.m = new Matrix4(); this.acc = 0;
    this.tune = { ride: 0, stiff: 1, power: 1 }; this.steer = 0; this.gear = 0; this.rpm = 900; this.throttle = 0; this.speed = 0; this.slip = 0; this.drift = 0; this.air = 0; this.health = 100; this.impact = 0; this.flip = 0; this.brake = 0; this.shift = 0;
    const h = spec.hub; this.wheels = [[1, h.zf], [-1, h.zf], [1, h.zr], [-1, h.zr]].map(([s, z], i) => ({ x: h.x * s, z, front: i < 2, len: .3, prev: .3, F: 0, spin: 0, slip: 0, on: true, p: new Vector3(), m: new Matrix4() }));
    this.cz = spec.cz ?? 0; const { mass: M, half: [w, l], h: H } = spec; this.I = new Vector3(M * (l * l * 4 + H * H) / 12, M * (l * l * 4 + w * w * 4) / 12, M * (w * w * 4 + H * H) / 12 * 1.5); this.com = .46; this.updateMatrix();
  }
  get yaw() { v1.set(0, 0, 1).applyQuaternion(this.q); return Math.atan2(v1.x, v1.z); }
  place(x, z, yaw) { this.pos.set(x, groundHeight(x, z) + .1, z); this.q.setFromAxisAngle(v1.set(0, 1, 0), yaw); this.vel.set(0, 0, 0); this.av.set(0, 0, 0); this.flip = 0; for (const w of this.wheels) w.len = w.prev = .3; this.updateMatrix(); }
  update(dt, input) { this.acc = Math.min(this.acc + dt, .1); this.impact *= Math.exp(-dt * 8); while (this.acc >= STEP) { this.step(STEP, input); this.acc -= STEP; } this.updateMatrix(); }
  step(dt, inp) {
    const S = this.spec, M = S.mass, sp = this.speed, tn = this.tune; up.set(0, 1, 0).applyQuaternion(this.q); fwd.set(0, 0, 1).applyQuaternion(this.q); const vf = this.speed = this.vel.dot(fwd);
    const maxS = S.steer / (1 + Math.abs(vf) * .052), sideV = this.vel.dot(v1.set(1, 0, 0).applyQuaternion(this.q)), counter = Math.abs(vf) > 5 ? clamp(Math.atan2(sideV, Math.abs(vf)) * .75, -.5, .5) : 0; const want = inp.steer * maxS + counter * (vf > 0 ? 1 : 0); this.steer += clamp(want - this.steer, -dt * 3.4, dt * 3.4);
    let drive = 0, brake = 0; const th = inp.throttle; if (th > 0) { if (vf < -1) brake = th; else drive = th; } else if (th < 0) { if (vf > 1) brake = -th; else drive = th; } this.brake = brake; this.throttle = Math.abs(drive);
    // gearbox
    const wv = Math.abs(vf), ratio = GEARS[this.gear], per = 7600 / (S.top * GEARS.at(-1)); const rpm = wv * ratio * per; if (this.shift > 0) this.shift -= dt; else if (rpm > 7000 && this.gear < 5) { this.gear++; this.shift = .16; } else if (this.gear > 0 && rpm < 3300 && drive >= 0) { this.gear--; this.shift = .08; }
    const loose = this.wheels[2].on || this.wheels[3].on ? 0 : 1; const target = Math.max(950, Math.min(7700, rpm + (this.slip * 900 + loose * 3500) * Math.abs(drive) + (wv < 4 ? Math.abs(drive) * 2600 : 0))); this.rpm += (target - this.rpm) * Math.min(1, dt * 14);
    let force = drive * tn.power * Math.min(S.power * 1000 * .86 / Math.max(wv, 9), M * 8.2) * (this.shift > 0 ? .25 : 1); if (wv > S.top * (tn.power * .25 + .75)) force = 0; if (drive < 0) force *= wv > 13 ? 0 : .7; if (this.health <= 0) force *= .15;
    F.set(0, -M * G, 0); T.set(0, 0, 0); F.addScaledVector(this.vel, -(.36 * this.vel.length() + 14)); F.addScaledVector(up, -Math.min(vf * vf * .9, M * 5) * (this.air > .1 ? 0 : 1));
    const com = v3.copy(up).multiplyScalar(this.com).addScaledVector(fwd, this.cz).add(this.pos), K = M / 4 * (S.hz * 6.283 * Math.sqrt(tn.stiff)) ** 2, D = 2 * .42 * Math.sqrt(K * M / 4); let grounded = 0, slipMax = 0, dr = 0;
    for (let i = 0; i < 4; i++) {   // struts
      const w = this.wheels[i]; P.set(w.x, S.hub.r + .3 - tn.ride, w.z).applyQuaternion(this.q).add(this.pos); const gh = groundHeight(P.x, P.z), d = (P.y - gh) / Math.max(.3, up.y); w.prev = w.len; w.len = clamp(d - S.hub.r, .12, .46); w.on = d - S.hub.r < .46 && up.y > .2; w.pen = Math.max(0, .12 - (d - S.hub.r)); w.gh = gh; w.p.copy(P);
    }
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i]; if (!w.on) { w.F = 0; w.slip = 0; w.spin += (w.front ? vf : drive * 60) / S.hub.r * dt; continue; } grounded++; const o = this.wheels[i ^ 1];
      let N = M * G / 4 + K * (.3 - w.len) + D * clamp((w.prev - w.len) / dt, -4, 4) + (o.on ? K * .55 * (o.len - w.len) : 0) + w.pen * K * 3; N = w.F = clamp(N, 0, M * G * 2.6); groundNormal(w.p.x, w.p.z, n); if (n.y < .75) n.set(0, 1, 0);
      P.set(w.p.x, w.gh, w.p.z).sub(com); v1.crossVectors(this.av, P).add(this.vel); const a = w.front ? this.steer : 0; v2.copy(fwd).applyAxisAngle(up, a); v2.addScaledVector(n, -v2.dot(n)).normalize(); side.crossVectors(n, v2);
      const lv = v1.dot(v2), sv = v1.dot(side), mu = S.grip * (inp.handbrake && !w.front ? .5 : 1) * inp.surface, maxF = N * mu; let fx = force * (w.front ? 1 - S.drive : S.drive) / 2; fx -= Math.sign(lv) * Math.min(Math.abs(lv) * M * 2, brake * M * 3.3 * (w.front ? 1.2 : .8) + (inp.handbrake && !w.front ? M * (drive > .1 ? .5 : 2) : 0) + (drive === 0 ? M * .16 : 0));
      const al = Math.atan2(sv, Math.abs(lv) + 1.2); let fy = -Math.sin(1.45 * Math.atan(8.5 * al)) * maxF; const low = Math.abs(lv) < 2.5 ? 1 : 0; if (low) fy = clamp(-sv * M * 3.2, -maxF, maxF);
      const tot = Math.hypot(fx, fy); if (tot > maxF) { const k = maxF / tot; if (Math.abs(fx) > maxF * .9) slipMax = Math.max(slipMax, Math.min(1, (Math.abs(fx) - maxF * .9) / maxF)); fx *= k; fy *= k; }
      w.slip = clamp((Math.abs(al) - .16) * 3.2, 0, 1) * (Math.abs(lv) + Math.abs(sv) > 4 ? 1 : 0) + (inp.handbrake && !w.front && Math.abs(lv) > 5 ? .7 : 0) + (brake > .9 && Math.abs(lv) > 12 ? .35 : 0) + (!w.front && wv < 14 && drive > .8 && S.power * tn.power > 350 ? .55 : 0); if (!w.front) dr = Math.max(dr, Math.abs(al) * (Math.abs(lv) > 6 ? 1 : 0));
      v1.copy(v2).multiplyScalar(fx).addScaledVector(side, fy); F.add(v1); P.addScaledVector(up, .26); T.add(v2.crossVectors(P, v1)); v1.copy(n).multiplyScalar(N); F.add(v1); P.addScaledVector(up, -.26); T.add(v2.crossVectors(P, v1));
      w.spin += (inp.handbrake && !w.front ? 0 : lv + (!w.front ? slipMax * drive * 14 : 0)) / S.hub.r * dt;
    }
    // body shell touching the ground (roll-overs, nose dives)
    const [hw, hl] = S.half; let scrape = 0; for (let i = 0; i < 8; i++) { P.set(i & 1 ? hw : -hw, i & 2 ? S.h * .92 : .16, (i & 4 ? hl : -hl) + this.cz).applyQuaternion(this.q).add(this.pos); const pen = groundHeight(P.x, P.z) - P.y; if (pen > 0) { P.sub(com); v1.crossVectors(this.av, P).add(this.vel); const N = clamp(pen, 0, .3) * M * 160 - v1.y * M * 2.6; if (N > 0) { v2.set(-v1.x, 0, -v1.z); const l = v2.length(); v2.multiplyScalar(l > .01 ? Math.min(N * .45, l * M * 2) / l : 0); v2.y = N; F.add(v2); T.add(v1.crossVectors(P, v2)); scrape = 1; } } } this.scrape = scrape * wv;
    if (grounded > 2 && this.drift > .22 && drive > .3 && wv > 5) F.addScaledVector(this.vel, M * 5.2 * Math.min(1, this.drift * 1.6) / this.vel.length());
    this.air = grounded ? 0 : this.air + dt; this.slip = slipMax; this.drift = dr;
    if (grounded > 1) { const yr = this.av.dot(up), want = inp.handbrake ? yr : vf * Math.tan(this.steer) / (S.hub.zf - S.hub.zr); T.addScaledVector(up, (clamp(want, -2.4, 2.4) - yr) * this.I.y * (inp.handbrake ? 0 : 2.6)); if (inp.handbrake && wv > 5) T.addScaledVector(up, inp.steer * this.I.y * 1.7); } else { v1.set(inp.pitch ?? 0, 0, 0).applyQuaternion(this.q); T.addScaledVector(v1, this.I.x * 1.4); T.addScaledVector(this.av, -this.I.x * .5); }
    this.vel.addScaledVector(F, dt / M); if (grounded === 4 && Math.abs(vf) < .6 && !drive) this.vel.multiplyScalar(1 - dt * 5);
    qi.copy(this.q).invert(); T.applyQuaternion(qi).divide(this.I); T.applyQuaternion(this.q); this.av.addScaledVector(T, dt); this.av.multiplyScalar(1 - dt * (grounded ? .9 : .25)); const L = this.av.length(); if (L > 7) this.av.multiplyScalar(7 / L);
    if (L > 1e-5) { dq.setFromAxisAngle(v1.copy(this.av).divideScalar(L), Math.min(L, 7) * dt); const c0 = v2.set(0, this.com, this.cz).applyQuaternion(this.q); this.q.premultiply(dq).normalize(); this.pos.add(c0.sub(v1.set(0, this.com, this.cz).applyQuaternion(this.q))); } this.pos.addScaledVector(this.vel, dt);
    this.flip = up.y < .35 && this.vel.lengthSq() < 9 ? this.flip + dt : 0; if (this.flip > 1.6) { const y = this.yaw; this.place(this.pos.x, this.pos.z, y); this.pos.y += .5; }
  }
  updateMatrix() { this.m.compose(this.pos, this.q, ONE); const r = this.spec.hub.r; for (const w of this.wheels) { w.m.makeRotationX(w.spin); if (w.x < 0) w.m.premultiply(TURN); if (w.front) w.m.premultiply(MY.makeRotationY(this.steer)); w.m.setPosition(w.x * (this.track ?? 1), r + .3 - this.tune.ride - w.len, w.z).premultiply(this.m); } }
  box() { const y = this.yaw; return BX = { x: this.pos.x + Math.sin(y) * this.cz, z: this.pos.z + Math.cos(y) * this.cz, yaw: y, hw: this.spec.half[0], hl: this.spec.half[1] }; }
  /** Impulse response in plan view; other.im = inverse mass (0 = immovable). Returns closing speed. */
  hit(c, other = NONE, bounce = .22) {
    const im = 1 / this.spec.mass, ii = 1 / this.I.y, share = im / (im + other.im); this.pos.x += c.nx * c.depth * share; this.pos.z += c.nz * c.depth * share; const rx = c.x - this.pos.x, rz = c.z - this.pos.z, w = this.av.y, px = this.vel.x + w * rz - other.vx, pz = this.vel.z - w * rx - other.vz, vn = px * c.nx + pz * c.nz; if (vn >= 0) return 0;
    const rn = rz * c.nx - rx * c.nz, j = -(1 + bounce) * vn / (im + other.im + rn * rn * ii * .55), tx = -c.nz, tz = c.nx, vt = px * tx + pz * tz, jt = clamp(-vt / (im + other.im) * .5, -j * .32, j * .32), jx = c.nx * j + tx * jt, jz = c.nz * j + tz * jt;
    this.vel.x += jx * im; this.vel.z += jz * im; this.av.y += clamp((rz * jx - rx * jz) * ii * .55, -2.2, 2.2); other.jx = -jx; other.jz = -jz; const v = -vn; this.impact = Math.max(this.impact, v); if (v > 5) { this.health = Math.max(0, this.health - (v - 5) * .85 * (other.im ? .5 : 1)); const y = Math.min(1.2, v * .05); this.vel.y += y; this.av.addScaledVector(v1.set(c.nz, 0, -c.nx), -y * .5); } return v;
  }
  /** Building footprints. */
  collide(col) { let v = 0; const seen = this.pos; for (const [ox, oz] of [[0, 1], [0, -1]]) { const y = this.yaw, x = seen.x + Math.sin(y) * oz * this.spec.half[1], z = seen.z + Math.cos(y) * oz * this.spec.half[1]; for (const c of col.at(x, z)) { if (this.pos.y > c.h) continue; const k = overlap(this.box(), { x: (c.x0 + c.x1) / 2, z: (c.z0 + c.z1) / 2, yaw: 0, hw: (c.x1 - c.x0) / 2, hl: (c.z1 - c.z0) / 2 }); if (k) v = Math.max(v, this.hit(k)); } } return v; }
}
let BX; const NONE = { im: 0, vx: 0, vz: 0 }, TURN = new Matrix4().makeRotationY(Math.PI), MY = new Matrix4();
export { wrapAngle };
