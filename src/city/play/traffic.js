import { Matrix4, Vector3, Quaternion } from 'three';
import { Batch, rgb } from '../core/geo.js';
import { BLOCKS, HALF, KERB, PITCH, roadLine, rng, clamp, wrapAngle, U, RW, LANES } from '../core/shared.js';
import { groundHeight } from '../world/plan.js';
import { overlap } from '../vehicles/physics.js';
import { SPECS } from '../vehicles/models.js';

const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1], R = rng(77), Y = new Vector3(0, 1, 0), qa = new Quaternion(), ONE = new Vector3(1, 1, 1), p3 = new Vector3(), wm = new Matrix4(), tilt = new Quaternion(), AX = new Vector3();
const PAINTS = [0xf2f2f0, 0x0f1114, 0x7d8288, 0x2a3f66, 0x8c1c1a, 0xc9ccd0, 0x1f3d2c, 0xb8892e, 0x4a5560, 0xd9d2c0].map(rgb), LOUD = [0xff3b14, 0xffc400, 0x12a5e8, 0x8a2be2, 0x19c37d].map(rgb), GLOW = [[1.6, .1, 1.2], [.1, .9, 1.8], [.4, 1.7, .3], [1.7, .5, .1]];
/* kind, share of moving traffic, share of parked cars */
const MIX = [['sedan', 0.0675, 0.0507], ['saloon', 0.0742, 0.0676], ['hatch', 0.0675, 0.0676], ['compact', 0.0337, 0.0394], ['suv', 0.0742, 0.0676], ['eighty', 0.0472, 0.045], ['wagon', 0.0405, 0.0394], ['elcamo', 0.0236, 0.0282], ['duke', 0.0169, 0.0225], ['pickup', 0.0405, 0.0338], ['taxi', 0.054, 0.0113], ['van', 0.0304, 0.0169], ['boxtruck', 0.0169, 0.0056], ['truck', 0.0169, 0.0056], ['bus', 0.0169, 0.0], ['offroad', 0.0135, 0.0169], ['muscle', 0.0169, 0.0225], ['tuner', 0.0101, 0.0169], ['cheetah', 0.0067, 0.0056], ['super', 0.0034, 0.0056], ['ambulance', 0.0067, 0.0056], ['police', 0.0101, 0.0056], ['riverside', 0.06, 0.07], ['carter', 0.045, 0.05], ['tozzo', 0.02, 0.04], ['tiara', 0.03, 0.04], ['lasley', 0.025, 0.04], ['doutrive', 0.03, 0.04], ['bokaroo', 0.025, 0.03], ['rancher', 0.015, 0.03], ['stinger', 0.012, 0.02], ['exterminator', 0.012, 0.02], ['duntov', 0.008, 0.015], ['hotrod', 0.005, 0.01], ['towtruck', 0.015, 0.01], ['armored', 0.01, 0.005]];
const inside = (i, j) => i >= 0 && j >= 0 && i <= BLOCKS && j <= BLOCKS;
const edgeKey = (i, j, d) => i * 100 + j * 10 + d;
/** Shift a centre-line route into the right-hand lane, so nobody drives along the medians. */
export const keepRight = (r, o = LANES[0] + 1) => r.map((p, i) => { const dir = (a, b) => a && b ? [Math.sign(Math.round(b[0] - a[0])), Math.sign(Math.round(b[1] - a[1]))] : null, A = dir(r[i - 1], p), B = dir(p, r[i + 1]), D = A && B && (A[0] !== B[0] || A[1] !== B[1]) ? [A, B] : [B ?? A ?? [0, 0]]; return D.reduce(([x, z], d) => [x - d[1] * o, z + d[0] * o], p); });
export const nodeOf = (x, z) => [clamp(Math.round((x + HALF) / PITCH), 0, BLOCKS), clamp(Math.round((z + HALF) / PITCH), 0, BLOCKS)];
/** Grid route (Manhattan, longest leg first). */
export function route(x0, z0, x1, z1) { const [a, b] = nodeOf(x0, z0), [c, d] = nodeOf(x1, z1), out = [[roadLine(a), roadLine(b)]]; let i = a, j = b; while (i !== c || j !== d) { if (Math.abs(c - i) >= Math.abs(d - j)) i += Math.sign(c - i); else j += Math.sign(d - j); out.push([roadLine(i), roadLine(j)]); } return out; }

/** Every non-player vehicle: AI traffic, parked cars, police. Drawn instanced with LODs. */
export class Traffic {
  constructor(models, mat, scene, plan) {
    this.models = models; this.cars = []; this.hash = new Map(); this.t = 0; this.batches = {}; for (const [k, m] of Object.entries(models)) this.batches[k] = { body: m.lods.map((l, i) => i && l === m.lods[i - 1] ? null : new Batch(l, mat, 60, scene, { cast: i < 1 })), wheel: m.wheels?.map((l, i) => new Batch(l, mat, 240, scene, { cast: false })) };
    this.closed = new Set((plan.closed ?? []).flatMap(([i, j, d]) => [edgeKey(i, j, d), edgeKey(i + DX[d], j + DZ[d], d + 2 & 3)])); this.park = plan.parking.map(p => ({ ...p })); this.count = 48; for (const p of this.park) this.add(p.kind ?? this.pick(true), { mode: 'parked', x: p.x, z: p.z, y: p.y, yaw: p.rot, ...(p.siren ? { fx: [0, 0, 1, 0] } : {}) }); this.counts = [0, 0, 0];
  }
  pick(parked) { const r = R(); let acc = 0; for (const [k, a, b] of MIX) if ((acc += parked ? b : a) > r) return k; return 'sedan'; }
  add(kind, o) {
    const s = SPECS[kind], c = { kind, spec: s, x: 0, y: 0, z: 0, yaw: 0, v: 0, vx: 0, vz: 0, w: 0, spin: 0, steer: 0, hw: s.half[0], hl: s.half[1], cz: s.cz ?? 0, mode: 'ai', lane: R() < .5 ? 0 : 1, cruise: R.range(10, 15), m: new Matrix4(), paint: [...(s.livery || kind === 'bus' ? [1, 1, 1] : s.top > 60 ? R.pick(LOUD) : R.pick(PAINTS)), 0], rim: [.7, .7, .72, 0], fx: [0, 0, 0, 0], glow: kind === 'sport' || kind === 'tuner' ? R.pick(GLOW) : null, roll: 0, pitch: 0, wait: 0, ...o };
    this.cars.push(c); return c;
  }
  remove(c) { const i = this.cars.indexOf(c); if (i >= 0) this.cars.splice(i, 1); }
  /** Put a car on a random lane near the player but out of sight. */
  spawnAt(c, px, pz, near, far, fx, fz) {
    for (let t = 0; t < 14; t++) { const d = R.int(0, 3), i = R.int(0, BLOCKS), j = R.int(0, BLOCKS); if (!inside(i + DX[d], j + DZ[d])) continue; if (this.closed.has(edgeKey(i, j, d))) continue; const LANE = LANES[c.lane = R() < .5 ? 0 : 1], u = R.range(20, PITCH - 20), x = roadLine(i) + DX[d] * u - DZ[d] * LANE, z = roadLine(j) + DZ[d] * u + DX[d] * LANE, q = Math.hypot(x - px, z - pz), front = ((x - px) * fx + (z - pz) * fz) / q > .3; if (q < (front ? Math.max(near, 130) : near) || q > far || this.cars.some(o => o !== c && Math.hypot(o.x - x, o.z - z) < 11)) continue; c.i = i; c.j = j; c.d = d; c.u = u; c.turn = null; c.x = x; c.z = z; c.y = 0; c.yaw = Math.atan2(DX[d], DZ[d]); c.v = c.cruise * .7; c.mode = c.spec.cop ? c.mode : 'ai'; c.wait = 0; this.choose(c); return true; } return false;
  }
  choose(c) { const i = c.i + DX[c.d], j = c.j + DZ[c.d], open = d => inside(i + DX[d], j + DZ[d]) && !this.closed.has(edgeKey(i, j, d)), side = c.lane ? c.d + 1 & 3 : c.d + 3 & 3, opt = [c.d, c.d, side].filter(open), any = [c.d + 1 & 3, c.d + 3 & 3].filter(open); c.next = opt.length ? R.pick(opt) : any.length ? any[0] : (c.d + 2) & 3; } // right turns from the kerb lane, left turns from the inner one
  signal(axisX) { const s = this.t % 24, k = axisX ? (s + 12) % 24 : s; return k < 9 ? 2 : k < 11 ? 1 : 0; }
  /** Lane following with bezier turns. */
  drive(c, dt, player) {
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), axisX = (c.d & 1) === 0, LANE = LANES[c.lane]; let want = c.cruise, gap = 1e9; const stop = PITCH - RW - 4.7;
    if (!c.turn && c.u < stop + 1 && this.signal(axisX) !== 2 && !(this.signal(axisX) === 1 && stop - c.u < c.v * .8)) gap = Math.min(gap, stop - c.u - c.hl - c.cz + 1.6);
    const look = 6 + c.v * 1.5; for (const o of this.near(c.x, c.z)) { if (o === c) continue; const dx = o.x - c.x, dz = o.z - c.z, f = dx * fx + dz * fz; if (f < 0 || f > look + 8) continue; const s = Math.abs(dx * fz - dz * fx); if (s < c.hw + o.hw * (Math.abs(Math.cos(o.yaw - c.yaw)) > .7 ? 1 : 2.2) + .1) gap = Math.min(gap, f - c.hl - c.cz - o.hl - 1.6); }
    { const dx = player.x - c.x, dz = player.z - c.z, f = dx * fx + dz * fz, s = Math.abs(dx * fz - dz * fx); if (f > 0 && f < look + 6 && s < c.hw + player.hw + .3) { gap = Math.min(gap, f - c.hl - c.cz - player.hl - 1.5); if (gap < 1.5 && c.v < .5) c.horn = (c.horn ?? 0) + dt; } }
    if (c.turn) want = Math.min(want, c.next === c.d ? c.cruise : 6); else if (c.next !== c.d && c.u > stop - 14) want = Math.min(want, 7);
    want = Math.min(want, Math.max(0, gap) * .95); const a = clamp((want - c.v) * 2.2, -9, 3.2); c.v = Math.max(0, c.v + a * dt); c.fx[0] = a < -1 || c.v < .3 ? 1 : 0; c.pitch += (clamp(-a * .006, -.03, .03) - c.pitch) * dt * 6; const step = c.v * dt, py = c.yaw;
    if (!c.turn) { c.u += step; const X = roadLine(c.i), Z = roadLine(c.j); c.x += ((X + DX[c.d] * c.u - DZ[c.d] * LANE) - c.x) * Math.min(1, dt * 5); c.z += ((Z + DZ[c.d] * c.u + DX[c.d] * LANE) - c.z) * Math.min(1, dt * 5); if (DX[c.d]) c.x = X + DX[c.d] * c.u; else c.z = Z + DZ[c.d] * c.u; c.yaw += wrapAngle(Math.atan2(DX[c.d], DZ[c.d]) - c.yaw) * Math.min(1, dt * 6);
      if (c.u >= PITCH - RW) { const i = c.i + DX[c.d], j = c.j + DZ[c.d], n = c.next, cx = roadLine(i), cz = roadLine(j), a = [c.x, c.z], b = [cx + DX[n] * RW - DZ[n] * LANE, cz + DZ[n] * RW + DX[n] * LANE], m = n === c.d ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : (n + 2 & 3) === c.d ? [cx + DX[c.d] * 7, cz + DZ[c.d] * 7] : [DX[c.d] ? b[0] : a[0], DX[c.d] ? a[1] : b[1]]; c.turn = { a, b, m, t: 0, len: Math.hypot(m[0] - a[0], m[1] - a[1]) + Math.hypot(b[0] - m[0], b[1] - m[1]) }; c.fx[3] = 0; } else c.fx[3] = c.next !== c.d && c.u > 40 ? 1 : 0; }
    else { const q = c.turn; q.t += step / Math.max(6, q.len * .9); const t = Math.min(1, q.t), u = 1 - t; c.x = u * u * q.a[0] + 2 * u * t * q.m[0] + t * t * q.b[0]; c.z = u * u * q.a[1] + 2 * u * t * q.m[1] + t * t * q.b[1]; const tx = u * (q.m[0] - q.a[0]) + t * (q.b[0] - q.m[0]), tz = u * (q.m[1] - q.a[1]) + t * (q.b[1] - q.m[1]); if (Math.abs(tx) + Math.abs(tz) > .01) c.yaw = Math.atan2(tx, tz); if (t >= 1) { c.i += DX[c.d]; c.j += DZ[c.d]; c.d = c.next; c.u = RW; c.turn = null; this.choose(c); } }
    const yr = wrapAngle(c.yaw - py) / Math.max(dt, .001); c.steer += (clamp(yr * 2.6 / Math.max(2, c.v), -.5, .5) - c.steer) * Math.min(1, dt * 8); c.roll += (clamp(yr * c.v * .004, -.05, .05) - c.roll) * dt * 5; c.vx = Math.sin(c.yaw) * c.v; c.vz = Math.cos(c.yaw) * c.v; c.wait = c.v < .4 ? c.wait + dt : 0;
  }
  /** Knocked cars slide and spin as free 2D bodies. */
  slide(c, dt, col) {
    c.x += c.vx * dt; c.z += c.vz * dt; c.yaw += c.w * dt; const s = Math.hypot(c.vx, c.vz), fr = Math.max(0, s - 7.5 * dt) / Math.max(s, .001); c.vx *= fr; c.vz *= fr; c.w *= Math.exp(-dt * 1.6); c.roll += (clamp((c.vx * Math.cos(c.yaw) - c.vz * Math.sin(c.yaw)) * .012, -.12, .12) - c.roll) * dt * 7; c.v = c.vx * Math.sin(c.yaw) + c.vz * Math.cos(c.yaw);
    p3.set(c.x, c.y, c.z); if (col.circle(p3, 1.3)) { c.x = p3.x; c.z = p3.z; c.vx *= -.25; c.vz *= -.25; } c.fx[3] = 1; if (s < .2) { c.rest = (c.rest ?? 0) + dt; }
  }
  near(x, z) { const o = [], a = Math.floor(x / 40), b = Math.floor(z / 40); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const l = this.hash.get((a + i) * 1000 + b + j); if (l) o.push(...l); } return o; }
  update(dt, player, col, ctx) {
    this.t += dt; U.uSignal.value.z = this.signal(false); U.uSignal.value.w = this.signal(true); this.hash = new Map(); for (const c of this.cars) { const k = Math.floor(c.x / 40) * 1000 + Math.floor(c.z / 40); let l = this.hash.get(k); if (!l) this.hash.set(k, l = []); l.push(c); }
    let ai = 0; for (let n = this.cars.length - 1; n >= 0; n--) {
      const c = this.cars[n]; if (c.mode === 'held') continue; const d = Math.hypot(c.x - player.x, c.z - player.z);
      if (c.mode === 'ai') { ai++; if (d > 270 || c.wait > 30 && d > 90) { if (!this.spawnAt(c, player.x, player.z, 90, 250, player.fx, player.fz)) continue; } this.drive(c, dt, player); c.y = groundHeight(c.x, c.z) * (Math.abs(c.x) > HALF || Math.abs(c.z) > HALF ? 1 : 0); }
      else if (c.mode === 'free') { this.slide(c, dt, col); c.y += (groundHeight(c.x, c.z) - c.y) * Math.min(1, dt * 12); if (d > 230) { if (c.spec.cop) this.remove(c); else if (c.wasParked) { this.remove(c); } else c.mode = 'ai', this.spawnAt(c, player.x, player.z, 90, 250, player.fx, player.fz); } }
      else if (c.mode === 'cop') ctx.police(c, dt);
      c.spin += c.v / c.spec.hub.r * dt; c.fx[1] = c.mode === 'parked' ? 0 : U.uNight.value; if (c.mode !== 'parked' || !c.placed) { c.placed = true; qa.setFromAxisAngle(Y, c.yaw); if (Math.abs(c.roll) + Math.abs(c.pitch) > .001) { qa.multiply(tilt.setFromAxisAngle(AX.set(0, 0, 1), c.roll)).multiply(tilt.setFromAxisAngle(AX.set(1, 0, 0), c.pitch)); } c.m.compose(p3.set(c.x, c.y, c.z), qa, ONE); }
    }
    if (ai < this.count && this.cars.length < this.park.length + this.count + 24) { const c = this.add(this.pick(false), { x: 9999, z: 9999 }); if (!this.spawnAt(c, player.x, player.z, this.t < 1 ? 26 : 110, 250, this.t < 1 ? 0 : player.fx, this.t < 1 ? 0 : player.fz)) this.remove(c); }
  }
  /** Player vehicle against all others. */
  collide(veh, onHit) {
    if (veh.pos.y > 3) return; const b = veh.box(); for (const c of this.near(b.x, b.z)) { if (c.mode === 'held' || Math.abs(c.y - veh.pos.y) > 1.6) continue; const s = Math.sin(c.yaw), k = Math.cos(c.yaw), hit = overlap(veh.box(), { x: c.x + s * c.cz, z: c.z + k * c.cz, yaw: c.yaw, hw: c.hw, hl: c.hl }); if (!hit) continue; const o = { im: 1 / c.spec.mass, vx: c.vx, vz: c.vz, jx: 0, jz: 0 }, v = veh.hit(hit, o); c.x -= hit.nx * hit.depth * .5; c.z -= hit.nz * hit.depth * .5;
      if (v > 1) { if (c.mode !== 'cop') { if (c.mode === 'parked') { c.wasParked = true; c.vx = c.vz = 0; } if (c.mode !== 'free') c.w = 0; c.mode = 'free'; } c.vx += o.jx / c.spec.mass; c.vz += o.jz / c.spec.mass; const rx = hit.x - c.x, rz = hit.z - c.z; c.w = clamp(c.w + (rz * o.jx - rx * o.jz) / (c.spec.mass * 2.4), -4, 4); c.stun = .8; onHit(v, hit, c); } c.placed = false; }
  }
  draw(culler, cam, decals, k = 1) {
    for (const b of Object.values(this.batches)) { b.body.forEach(x => x?.reset()); b.wheel?.forEach(x => x.reset()); } this.counts.fill(0); const f = culler.frustum, bx = this.bx ??= { min: new Vector3(), max: new Vector3() };
    for (const c of this.cars) {
      if (c.hide) continue; const d = Math.hypot(c.x - cam.x, c.z - cam.z), D = this.models[c.kind].dist; if (d > D[2]) continue; const r = c.hl + 1; bx.min.set(c.x - r, c.y - .2, c.z - r); bx.max.set(c.x + r, c.y + c.spec.h + .3, c.z + r); if (!culler.test(bx)) continue; let l = d < D[0] * k ? 0 : d < D[1] * k ? 1 : 2; this.counts[l]++; const B = this.batches[c.kind]; let li = l; while (!B.body[li]) li--; c.paint[3] = c.mode === 'parked' ? 0 : 1; B.body[li].push(c.m, c.paint, c.fx);
      if (B.wheel && d < 170) { const h = c.spec.hub, w = B.wheel[l ? 1 : 0]; for (let i = 0; i < 4; i++) { const sx = i & 1 ? -1 : 1, front = i < 2; wm.makeRotationX(c.spin); if (sx < 0) wm.premultiply(TURN); if (front) wm.premultiply(ST.makeRotationY(c.steer)); wm.setPosition(h.x * sx, h.y, front ? h.zf : h.zr).premultiply(c.m); w.push(wm, c.rim, c.fx); } }
      if (d < 130 && !c.air) decals.add(c.x + Math.sin(c.yaw) * c.cz, c.y, c.z + Math.cos(c.yaw) * c.cz, c.yaw, c.hw, c.hl, .82, c.glow && U.uNight.value > .3 ? c.glow : null);
    }
    for (const b of Object.values(this.batches)) { b.body.forEach(x => x?.flush()); b.wheel?.forEach(x => x.flush()); }
  }
}
const TURN = new Matrix4().makeRotationY(Math.PI), ST = new Matrix4();
