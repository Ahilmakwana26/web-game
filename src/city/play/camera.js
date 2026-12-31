import { Vector3 } from 'three';
import { clamp, wrapAngle, lerp } from '../core/shared.js';
import { groundHeight } from '../world/plan.js';
const T = new Vector3(), D = new Vector3(), F = new Vector3(), R = new Vector3();
/** Chase / far / bonnet camera with orbit look, speed FOV, wall avoidance and impact shake. */
export class Rig {
  constructor(cam) { this.c = cam; this.yaw = 0; this.pitch = .16; this.mode = 0; this.free = 0; this.shake = 0; this.orbit = 0; this.dist = 6; this.vy = 0; this.t = 0; }
  look(mx, my) { if (mx || my) { this.yaw -= mx * .0026; this.pitch = clamp(this.pitch + my * .0022, -.35, 1.2); this.free = 1.6; } }
  garage(car, dt, inp) { this.orbit += dt * .22 - inp.mx * .006; this.gp = clamp((this.gp ?? .24) + inp.my * .004, .03, 1.1); this.gz = clamp((this.gz ?? 5.6) + inp.wheel * .4, 3.6, 9); const p = car.pos, y = car.yaw + this.orbit + 2.4; D.set(p.x + Math.sin(y) * Math.cos(this.gp) * this.gz, p.y + .45 + Math.sin(this.gp) * this.gz, p.z + Math.cos(y) * Math.cos(this.gp) * this.gz); D.y = Math.max(D.y, groundHeight(D.x, D.z) + .25); this.c.position.lerp(D, 1 - Math.exp(-dt * 7)); F.set(Math.cos(y), 0, -Math.sin(y)); T.set(p.x, p.y + .55, p.z).addScaledVector(F, -1.15); this.c.lookAt(T); this.fov(46, dt); }
  fov(f, dt) { const c = this.c; c.fov += (f - c.fov) * Math.min(1, dt * 5); c.updateProjectionMatrix(); }
  update(dt, g) {
    this.t += dt; this.free -= dt; this.shake *= Math.exp(-dt * 6); const c = this.c, drive = g.driving, v = g.car, sp = drive ? Math.abs(v.speed) : 0; let back, high, tgt = T;
    if (drive) { const vy = v.vel.lengthSq() > 16 && v.speed > 0 ? Math.atan2(v.vel.x, v.vel.z) : v.yaw, want = g.input.down('KeyB') ? v.yaw + Math.PI : v.yaw + wrapAngle(vy - v.yaw) * .55; if (this.free < 0) { this.yaw += wrapAngle(want - this.yaw) * Math.min(1, dt * (g.input.down('KeyB') ? 14 : 3.4 + sp * .03)); this.pitch += (.15 - this.pitch) * Math.min(1, dt * 2); }
      const big = v.spec.h > 2 ? 1.45 : 1; if (this.mode === 2) { T.set(0, v.spec.h * .98, .35).applyQuaternion(v.q).add(v.pos); c.position.copy(T); F.set(Math.sin(this.free > 0 ? this.yaw : v.yaw), 0, Math.cos(this.free > 0 ? this.yaw : v.yaw)); if (this.free <= 0) F.set(0, -.03, 1).applyQuaternion(v.q); c.lookAt(T.add(F)); this.fov(74 + sp * .16, dt); return; } back = (this.mode ? 8.6 : 5.9) * big + sp * .012; high = (this.mode ? 1.7 : 1.15) * big; T.set(v.pos.x, v.pos.y + high, v.pos.z); this.fov(58 + Math.min(20, sp * .3), dt); }
    else { const h = g.hero.pos; back = [3.4, 5.2, .1][this.mode]; T.set(h.x, h.y + 1.45, h.z); R.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw)); T.addScaledVector(R, this.mode === 2 ? 0 : .45); this.fov(62, dt); }
    const cp = Math.cos(this.pitch), dx = -Math.sin(this.yaw) * cp, dz = -Math.cos(this.yaw) * cp, dy = Math.sin(this.pitch); let d = back; for (let s = .6; s < back; s += .5) { const x = tgt.x + dx * s, y = tgt.y + dy * s, z = tgt.z + dz * s; let hit = false; for (const k of g.col.at(x, z)) if (x > k.x0 - .3 && x < k.x1 + .3 && z > k.z0 - .3 && z < k.z1 + .3 && y < k.h) hit = true; if (hit) { d = Math.max(.8, s - .5); break; } } this.dist += (d - this.dist) * Math.min(1, dt * (d < this.dist ? 18 : 3.5));
    c.position.set(tgt.x + dx * this.dist, tgt.y + dy * this.dist, tgt.z + dz * this.dist); c.position.y = Math.max(c.position.y, groundHeight(c.position.x, c.position.z) + .35); const s = this.shake + (drive ? Math.max(0, sp - 40) * .0004 : 0); if (s > .001) { c.position.x += Math.sin(this.t * 61) * s; c.position.y += Math.sin(this.t * 73 + 1) * s; } F.set(-dx, -dy + .02, -dz); c.lookAt(R.copy(c.position).add(F));
  }
}
