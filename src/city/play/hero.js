import { AnimationMixer, LoopOnce, LoopRepeat, Vector3, Group, Box3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { cityMaterial, clamp, wrapAngle } from '../core/shared.js';
import { groundHeight, SEA } from '../world/plan.js';

/* Clips that play once, over whatever the legs were doing: [playback speed, start second, seconds until control returns, second the blow lands, reach, force] */
const MOVES = { jab: [1.5, .1, .5, .16, 1.5, 3.2], cross: [1.5, .15, .62, .24, 1.6, 4.2], kick: [1.45, .15, .75, .34, 1.8, 6], roll: [1.5, .1, .95], hit: [1, 0, .38], land: [1.7, .1, .32], wave: [1.2, .4, 2.6], dance: [1, 0, 6], dance2: [1, 0, 6], door: [2.6, .6, .8], fall: [1, 0, 99] };
const STRIKES = ['jab', 'cross', 'kick'], EMOTES = ['wave', 'dance', 'dance2'];

/** On-foot character: skinned mesh whose movement, fighting, swimming and idling clips are cross-faded by one small state machine. */
export class Hero {
  async load(scene) {
    const g = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}assets/city/hero.glb`), m = g.scene; this.root = new Group(); this.root.add(m); scene.add(this.root); m.updateMatrixWorld(true); const b = new Box3().setFromObject(m), s = 1.82 / (b.max.y - b.min.y); m.scale.multiplyScalar(s); m.position.y = -b.min.y * s;
    m.traverse(o => { if (!o.isMesh) return; o.castShadow = !/eyes|feet/i.test(o.material.name); o.receiveShadow = true; o.frustumCulled = false; if (!o.material.patched) { cityMaterial(o.material, { key: 'hero' }); o.material.patched = true; } });
    this.mix = new AnimationMixer(m); this.act = {}; for (const c of g.animations) { const a = this.act[c.name] = this.mix.clipAction(c), once = MOVES[c.name] && !c.name.startsWith('dance') || c.name === 'jump'; a.setLoop(once ? LoopOnce : LoopRepeat); a.clampWhenFinished = once; }
    this.pos = new Vector3(); this.vel = new Vector3(); this.yaw = 0; this.ground = true; this.speed = 0; this.step = 0; this.combo = 0; this.still = 0; this.lean = 0; this.play('idle3');
  }
  play(k, fade = .2, at = 0, rate = 1) { if (this.cur === k) return; const n = this.act[k]; n.reset(); n.time = at; n.timeScale = rate; n.fadeIn(fade).play(); if (this.cur) this.act[this.cur].fadeOut(fade); this.cur = k; }
  /** Start a one-off move; `done` runs when control comes back. */
  move(k, done) { const M = MOVES[k]; if (this.cur === k) { this.act[k].stop(); this.cur = null; } this.play(k, k === 'land' ? .08 : .12, M[1], M[0]); this.busy = { k, t: 0, end: M[2], hit: M[3], done }; }
  get swimming() { return this.wet; }
  /** `inp`: x, y, run, jump, hit, roll, sneak, emote */
  update(dt, inp, camYaw, col, traffic, audio) {
    const p = this.pos, B = this.busy, l = Math.hypot(inp.x, inp.y), g0 = groundHeight(p.x, p.z), wet = this.wet = g0 < SEA - 1.25 && p.y < SEA - .7, lock = B && !(EMOTES.includes(B.k) && l > .1) && B.k !== 'land'; if (B && EMOTES.includes(B.k) && l > .1) this.busy = null;
    const max = l > .1 && !lock ? (wet ? (inp.run ? 2.6 : 1.7) : inp.sneak ? 1.5 : inp.run ? 7.2 : 3.1) : 0, sx = Math.sin(camYaw), cz = Math.cos(camYaw), wx = (sx * inp.y - cz * inp.x) / (l || 1), wz = (cz * inp.y + sx * inp.x) / (l || 1), k = 1 - Math.exp(-dt * (this.ground ? 10 : 2));
    if (B?.k === 'roll') { this.vel.x = Math.sin(this.yaw) * 5; this.vel.z = Math.cos(this.yaw) * 5; } else { this.vel.x += (wx * max - this.vel.x) * k; this.vel.z += (wz * max - this.vel.z) * k; } this.vel.y -= 18 * dt;
    if (this.ground && !wet && !lock) {
      if (inp.jump) { this.vel.y = 6.2; this.ground = false; this.airT = 0; this.busy = null; this.play('jump', .08, .55, 1.6); }
      else if (inp.hit) { const s = STRIKES[this.combo++ % 3]; if (l > .1) this.yaw = Math.atan2(wx, wz); this.move(s); audio.swing?.(); }
      else if (inp.roll) { if (l > .1) this.yaw = Math.atan2(wx, wz); this.move('roll'); }
      else if (inp.emote) this.move(EMOTES[this.em = ((this.em ?? -1) + 1) % 3]);
    }
    p.addScaledVector(this.vel, dt); col.circle(p, .36);
    for (const c of traffic.near(p.x, p.z)) { const s = Math.sin(c.yaw), q = Math.cos(c.yaw), dx = p.x - c.x - s * c.cz, dz = p.z - c.z - q * c.cz; let lz = dx * s + dz * q, lx = dx * q - dz * s; const ox = c.hw + .32 - Math.abs(lx), oz = c.hl + .32 - Math.abs(lz); if (ox > 0 && oz > 0 && p.y < c.y + c.spec.h) { if (ox < oz) lx += Math.sign(lx) * ox; else lz += Math.sign(lz) * oz; p.x = c.x + s * c.cz + lx * q + lz * s; p.z = c.z + q * c.cz - lx * s + lz * q; if (c.v > 5 && !this.hurt) { this.hurt = 1; this.vel.set(c.vx * .7, 4, c.vz * .7); this.move('hit'); this.onHurt?.(c.v * 1.6); } } }
    if (this.hurt) this.hurt = Math.max(0, this.hurt - dt);
    const g = groundHeight(p.x, p.z), fell = this.vel.y; if (g < SEA - 1.25 && p.y < SEA - 1.05) { p.y += (SEA - 1.05 - p.y) * Math.min(1, dt * 6); this.vel.y = Math.max(0, this.vel.y); this.ground = true; }
    else if (p.y <= g) { p.y = g; this.vel.y = 0; if (!this.ground && fell < -4 && !this.busy) { this.move('land'); audio.step(true); } this.ground = true; } else if (p.y > g + .3) this.ground = false; else if (this.vel.y <= 0) { p.y = g; this.ground = true; }
    const sp = this.speed = Math.hypot(this.vel.x, this.vel.z); let turn = 0; if (l > .1 && !lock) { turn = wrapAngle(Math.atan2(wx, wz) - this.yaw); this.yaw += turn * Math.min(1, dt * 10); }
    if (this.busy) { const b = this.busy; b.t += dt; if (b.hit && b.t >= b.hit) { b.hit = 0; const M = MOVES[b.k]; this.onStrike?.(p.x + Math.sin(this.yaw) * .75, p.z + Math.cos(this.yaw) * .75, M[4] - .5, M[5], b.k); } if (b.t >= b.end || b.k === 'land' && sp > 2.5) { this.busy = null; b.done?.(); } }
    if (!this.busy) {
      this.still = sp < .4 && this.ground ? this.still + dt : 0; const A = this.act;
      if (wet) this.play(sp > .5 ? 'swim' : 'tread', .35); else if (!this.ground) { this.airT = (this.airT ?? 0) + dt; if (this.airT > .45 || this.cur !== 'jump') this.play('air', .25); }
      else if (inp.sneak) this.play(sp > .3 ? 'sneak' : 'crouch', .25); else this.play(sp < .4 ? (this.still % 26 > 21 ? 'idle' : this.still % 26 > 13 ? 'idle2' : 'idle3') : sp < 3.5 ? 'walk' : sp < 5.2 ? 'jog' : 'run', sp < .4 ? .28 : .2);
      A.walk.timeScale = clamp(sp / 1.55, .7, 2.1); A.jog.timeScale = clamp(sp / 3.6, .8, 1.4); A.run.timeScale = clamp(sp / 6.6, .8, 1.25); A.sneak.timeScale = clamp(sp / 1, .6, 1.6); A.swim.timeScale = clamp(sp / 1.6, .7, 1.6);
    }
    this.lean += (clamp(turn * sp * .06, -.16, .16) - this.lean) * Math.min(1, dt * 7); this.mix.update(dt); this.root.position.copy(p); this.root.rotation.set(0, this.yaw, -this.lean); this.step += sp * dt; if (!wet && this.step > (sp > 4 ? 1.75 : .78) && this.ground) { this.step = 0; audio.step(sp > 4); } else if (wet && this.step > 1.5) { this.step = 0; audio.paddle?.(); }
  }
}
