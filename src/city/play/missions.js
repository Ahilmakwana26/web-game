import { Mesh, CylinderGeometry, ShaderMaterial, AdditiveBlending, Color, DoubleSide } from 'three';
import { roadLine, KERB, U, LANES, HALF } from '../core/shared.js';
import { groundHeight, warp } from '../world/plan.js';
import { route } from './traffic.js';

const N = (i, j) => [roadLine(i), roadLine(j)];
export const JOBS = [
  { id: 'sprint', type: 'race', name: 'Downtown Sprint', at: [roadLine(4) + LANES[1], 23], text: 'Hit every checkpoint before the clock runs out.', pay: 1800, time: 68, path: [N(4, 3), N(4, 2), N(3, 2), N(3, 4), N(5, 4), N(5, 6), N(4, 6), N(4, 5)] },
  { id: 'coast', type: 'race', name: 'Coastline Run', at: [roadLine(1) + 46, roadLine(8) - LANES[1]], text: 'Flat out along the beach road and back through town.', pay: 2600, time: 95, path: [N(3, 8), N(5, 8), N(7, 8), N(8, 7), N(8, 5), N(6, 5), N(6, 7), N(4, 7), N(2, 7), N(1, 8)] },
  { id: 'courier', type: 'drop', name: 'Fragile Courier', at: [roadLine(2) + LANES[1], roadLine(5) + 46], text: 'Deliver the parcel. Every hard hit costs you.', pay: 2200, time: 64, path: [N(7, 1)] },
  { id: 'hills', type: 'drop', name: 'Hillside Hand-off', at: [roadLine(6) + LANES[1], roadLine(1) + 46], text: 'Drive the package up the canyon road to the lookout behind the sign.', pay: 3200, time: 93, path: [warp([-104, -556])] },
  { id: 'freight', type: 'drop', name: 'Dockside Pickup', at: [roadLine(6), HALF + 72], text: 'Collect a crate from the quay and get it uptown in one piece.', pay: 2800, time: 78, path: [N(3, 1)] },
  { id: 'heat', type: 'heat', name: 'Shake the Heat', at: [roadLine(3) + 46, roadLine(6) - LANES[1]], text: 'Three stars, no rules. Lose the police.', pay: 4000 },
];
/** Glowing marker column. */
function beam(scene, color, r = 3.2, h = 5) { const m = new Mesh(new CylinderGeometry(r, r, h, 40, 1, true).translate(0, h / 2, 0), new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, uniforms: { c: { value: new Color(color) }, t: U.uTime }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform vec3 c; uniform float t; varying vec2 v; void main(){ float a=pow(clamp(1.-v.y,0.,1.),2.2)*(.75+.25*sin(v.y*26.-t*4.)); a+=smoothstep(.06,.0,v.y)*1.6; gl_FragColor=vec4(c*a*1.1,1.); }' })); m.renderOrder = 30; scene.add(m); return m; }
export class Missions {
  constructor(game) { this.g = game; this.marks = JOBS.map(j => { const b = beam(game.scene, j.type === 'heat' ? '#ff3355' : j.type === 'drop' ? '#33ddff' : '#ffc233'); b.position.set(j.at[0], groundHeight(...j.at), j.at[1]); return { j, b }; }); this.next = beam(game.scene, '#ffd23a', 5.5, 9); this.after = beam(game.scene, '#8a6a10', 4, 4); this.next.visible = this.after.visible = false; this.job = null; this.route = []; this.waypoint = null; this.rt = 0; }
  get target() { return this.job?.path ? this.job.path[this.i] : this.waypoint; }
  start(j) { this.job = j; this.i = 0; this.time = j.time ?? 0; this.total = 0; this.damage = 0; this.g.hud.toast(j.name, j.text); this.g.audio.blip(520); if (j.type === 'heat') { this.g.police.crime(3.3); } this.show(); }
  show() { const p = this.job?.path; this.next.visible = !!p; this.after.visible = !!p?.[this.i + 1]; if (p) { const [x, z] = p[this.i]; this.next.position.set(x, groundHeight(x, z), z); if (p[this.i + 1]) { const [a, b] = p[this.i + 1]; this.after.position.set(a, groundHeight(a, b), b); } } this.rt = 0; }
  end(ok, why) { const j = this.job; if (!j) return; this.job = null; this.next.visible = this.after.visible = false; if (ok) { const pay = Math.max(200, Math.round((j.pay + this.time * 25 - this.damage * 60) / 10) * 10); this.g.earn(pay); this.g.hud.toast('Passed', `${j.name}  +$${pay.toLocaleString()}`, 'win'); this.g.save.done[j.id] = Math.max(this.g.save.done[j.id] ?? 0, pay); this.g.store(); this.g.audio.cash(); } else { this.g.hud.toast('Failed', why, 'lose'); this.g.audio.fail(); } this.g.hud.objective(null); }
  evaded() { if (this.job?.type === 'heat') this.end(true); }
  hit(v) { if (this.job?.type === 'drop') this.damage += v * .5; }
  update(dt) {
    const g = this.g, P = g.focus; this.near = null; for (const { j, b } of this.marks) { b.visible = !this.job; if (!this.job && g.driving && Math.hypot(P.x - j.at[0], P.z - j.at[1]) < 4.5) this.near = j; }
    if (this.near) { g.hud.prompt(`<b>E</b> Start ${this.near.name}`); if (g.input.hit('KeyE')) this.start(this.near); }
    const j = this.job; if (j) { if (j.time) { this.time -= dt; if (this.time <= 0) return this.end(false, 'Out of time'); } if (!g.driving && j.type !== 'heat') { this.left = (this.left ?? 0) + dt; if (this.left > 15) return this.end(false, 'You left the vehicle'); } else this.left = 0;
      if (j.path) { const [x, z] = j.path[this.i], d = Math.hypot(P.x - x, P.z - z); if (d < (j.type === 'drop' ? 7 : 10)) { this.i++; g.audio.blip(700 + this.i * 60); if (this.i >= j.path.length) return this.end(true); this.show(); } }
      g.hud.objective(j.type === 'race' ? `Checkpoint <b>${this.i + 1}/${j.path.length}</b>` : j.type === 'drop' ? `Deliver the parcel · condition <b>${Math.max(0, 100 - this.damage * 1.5 | 0)}%</b>` : 'Lose the police', j.time ? this.time : null); }
    this.rt -= dt; if (this.rt <= 0) { this.rt = .5; const t = this.target; if (t) { const r = route(P.x, P.z, t[0], t[1]); if (r.length > 1 && (r[1][0] - r[0][0]) * (P.x - r[0][0]) + (r[1][1] - r[0][1]) * (P.z - r[0][1]) > 0) r.shift(); this.route = [[P.x, P.z], ...r, t]; if (!this.job && Math.hypot(P.x - t[0], P.z - t[1]) < 14) { this.waypoint = null; this.route = []; } } else this.route = []; }
  }
}
