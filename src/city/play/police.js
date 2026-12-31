import { clamp, wrapAngle } from '../core/shared.js';
import { groundHeight } from '../world/plan.js';
import { overlap } from '../vehicles/physics.js';
import { route, keepRight } from './traffic.js';

/** Wanted level + pursuit AI. */
export class Police {
  constructor(game) { this.g = game; this.heat = 0; this.stars = 0; this.hidden = 0; this.bust = 0; this.units = []; this.cool = 0; this.heli = null; }
  crime(h) { this.heat = Math.min(5.4, this.heat + h); const s = Math.min(5, Math.floor(this.heat)); if (s > this.stars) { this.stars = s; this.g.hud.stars(s); this.g.audio.blip(300, .2); } this.hidden = 0; }
  clear() { this.heat = this.stars = this.hidden = this.bust = 0; this.g.hud.stars(0); this.g.hud.busting(0); this.g.hud.evading(0); for (const u of this.units) { u.mode = 'free'; u.fx[2] = 0; } this.units.length = 0; }
  update(dt) {
    const g = this.g, T = g.traffic, P = g.focus; this.units = this.units.filter(u => T.cars.includes(u)); this.cool -= dt; this.heli?.update(dt, this.stars, P, g.time); if (!this.stars) { this.heat = Math.max(0, this.heat - dt * .02); return; }
    if (this.units.length < Math.min(6, 1 + this.stars) && this.cool <= 0) { const c = T.add(this.stars > 2 && Math.random() < .45 ? 'policesuv' : 'police', { mode: 'cop', fx: [0, 1, 1, 0], path: null, think: 0, stuck: 0 }); if (T.spawnAt(c, P.x, P.z, 70, 200, P.fx, P.fz)) { c.mode = 'cop'; this.units.push(c); } else T.remove(c); this.cool = 2.2; }
    let seen = false, close = 1e9; for (const u of this.units) { const d = Math.hypot(u.x - P.x, u.z - P.z); close = Math.min(close, d); u.sees = d < 95 && !g.col.blocked(u.x, u.z, P.x, P.z); if (u.sees) seen = true; if (d > 330) { T.spawnAt(u, P.x, P.z, 90, 220, P.fx, P.fz); u.mode = 'cop'; u.path = null; } }
    this.sirenDist = close; this.hidden = seen ? 0 : this.hidden + dt * (this.heli?.sees ? .4 : 1); g.hud.evading(this.hidden > 1.5 ? this.hidden / 14 : 0); if (this.hidden > 14) { this.stars--; this.heat = this.stars + (this.stars ? .2 : 0); this.hidden = 5; g.hud.stars(this.stars); if (!this.stars) { this.clear(); g.hud.toast('Lost them', 'You are clean'); g.missions.evaded(); } }
    const slow = P.speed < 2.4, near = this.units.some(u => Math.hypot(u.x - P.x, u.z - P.z) < (g.driving ? 7 : 6) && Math.abs(u.v) < 7); this.bust = slow && near ? this.bust + dt : Math.max(0, this.bust - dt * 2); g.hud.busting(this.bust / 3.2); if (this.bust > 3.2) g.busted();
  }
  drive(c, dt) {
    const g = this.g, P = g.focus, d = Math.hypot(P.x - c.x, P.z - c.z); c.stun = Math.max(0, (c.stun ?? 0) - dt); c.think -= dt; if (c.think <= 0) { c.think = .4; if (c.sees || d < 26) c.path = null; else { const r = keepRight(route(c.x, c.z, P.x, P.z)); const [a, b] = r; c.path = b ? (Math.hypot(a[0] - c.x, a[1] - c.z) < 14 || (b[0] - a[0]) * (c.x - a[0]) + (b[1] - a[1]) * (c.z - a[1]) > 200 ? r.slice(1) : r) : null; } }
    let tx = P.x + P.vx * clamp(d / 40, 0, .9), tz = P.z + P.vz * clamp(d / 40, 0, .9); if (c.path?.length) { [tx, tz] = c.path[0]; if (Math.hypot(tx - c.x, tz - c.z) < 11) c.path.shift(); }
    let ang = wrapAngle(Math.atan2(tx - c.x, tz - c.z) - c.yaw); let top = 24 + this.stars * 4 + (d > 60 ? 8 : 0); if (!g.driving && d < 12) top = 0; else if (d < 45 && P.speed < 5) top = Math.min(top, 1.5 + Math.max(0, d - 6) * .5); /* box in, do not ram, a stopped suspect */ let want = Math.abs(ang) > 1 ? 9 : Math.abs(ang) > .45 ? 15 : top; if (c.path?.length > 1 && Math.hypot(tx - c.x, tz - c.z) < 24) want = Math.min(want, 14);
    for (const o of g.traffic.near(c.x, c.z)) { if (o === c) continue; const dx = o.x - c.x, dz = o.z - c.z, f = dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw), s = dx * Math.cos(c.yaw) - dz * Math.sin(c.yaw); if (f > 0 && f < 14 && Math.abs(s) < 2.6) ang += (s > 0 ? -.5 : .5) * (1 - f / 14); }
    if (c.rev > 0) { c.rev -= dt; want = -7; ang = -ang; } else { c.stuck = Math.abs(c.v) < 1.2 && want > 3 ? c.stuck + dt : 0; if (c.stuck > 1.4) { c.rev = 1.2; c.stuck = 0; } }
    c.steer += (clamp(ang * 1.5, -.55, .55) - c.steer) * Math.min(1, dt * 7); const k = c.stun > 0 ? 0 : 1; c.v += clamp((want - c.v) * 3, -14, 9) * dt * k; c.fx[0] = want < c.v - 1 ? 1 : 0; const yr = clamp(c.v * Math.tan(c.steer) / 2.8, -2.2, 2.2) * k; c.yaw += (yr + (c.w ?? 0)) * dt; c.w *= Math.exp(-dt * 4);
    const gx = Math.sin(c.yaw) * c.v, gz = Math.cos(c.yaw) * c.v, gr = 1 - Math.exp(-dt * (c.stun > 0 ? .8 : 6)); c.vx += (gx - c.vx) * gr; c.vz += (gz - c.vz) * gr; if (c.stun > 0) c.v = c.vx * Math.sin(c.yaw) + c.vz * Math.cos(c.yaw); c.x += c.vx * dt; c.z += c.vz * dt; c.roll += (clamp(yr * c.v * .006, -.09, .09) - c.roll) * dt * 6; c.y += (groundHeight(c.x, c.z) - c.y) * Math.min(1, dt * 14);
    for (const oz of [1.3, -1.3]) { const p = { x: c.x + Math.sin(c.yaw) * oz, y: c.y, z: c.z + Math.cos(c.yaw) * oz }, ox = p.x, qz = p.z; if (g.col.circle(p, 1.05)) { c.x += p.x - ox; c.z += p.z - qz; const l = Math.hypot(p.x - ox, p.z - qz) || 1, nx = (p.x - ox) / l, nz = (p.z - qz) / l, vn = c.vx * nx + c.vz * nz; if (vn < 0) { c.vx -= nx * vn * 1.2; c.vz -= nz * vn * 1.2; c.v *= .9; } } }
    for (const o of g.traffic.near(c.x, c.z)) { if (o === c || o.mode === 'held') continue; const h = overlap({ x: c.x, z: c.z, yaw: c.yaw, hw: c.hw, hl: c.hl }, { x: o.x, z: o.z, yaw: o.yaw, hw: o.hw, hl: o.hl }); if (h) { c.x += h.nx * h.depth * .5; c.z += h.nz * h.depth * .5; o.x -= h.nx * h.depth * .5; o.z -= h.nz * h.depth * .5; o.placed = false; if (o.mode === 'ai' && Math.abs(c.v) > 6) { o.mode = 'free'; o.vx += c.vx * .5; o.vz += c.vz * .5; o.w = .8; c.v *= .7; } } }
  }
}
