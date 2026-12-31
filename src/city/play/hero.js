import { AnimationMixer, LoopOnce, Vector3, Group, AnimationClip, QuaternionKeyframeTrack, Quaternion, Box3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { cityMaterial, clamp, wrapAngle } from '../core/shared.js';
import { groundHeight, SEA } from '../world/plan.js';

/** On-foot character: quantized skinned mesh with blended idle / walk / run / jump. */
export class Hero {
  async load(scene) {
    const g = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}assets/city/hero.glb`), m = g.scene; this.root = new Group(); this.root.add(m); scene.add(this.root); m.updateMatrixWorld(true); const b = new Box3().setFromObject(m), s = 1.78 / (b.max.y - b.min.y); m.scale.multiplyScalar(s); m.position.y = -b.min.y * s;
    m.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; if (!o.material.patched) { cityMaterial(o.material, { key: 'hero' }); o.material.patched = true; } } });
    this.mix = new AnimationMixer(m); const clips = Object.fromEntries(g.animations.map(c => [c.name, c])), walk = clips.walk, a = new Quaternion(), c = new Quaternion();
    clips.idle = new AnimationClip('idle', 2, walk.tracks.map(t => { if (t.ValueTypeName !== 'quaternion') return t.clone(); const i = t.createInterpolant(); a.fromArray(i.evaluate(0)); const x = a.clone(); c.fromArray(i.evaluate(walk.duration / 2)); x.slerp(c, .5); const v = x.toArray(); return new QuaternionKeyframeTrack(t.name, [0, 2], [...v, ...v]); }));
    this.act = {}; for (const k of ['idle', 'walk', 'run', 'jump']) this.act[k] = this.mix.clipAction(clips[k]); this.act.jump.setLoop(LoopOnce); this.act.jump.clampWhenFinished = true; this.act.jump.setDuration(.8); this.pos = new Vector3(); this.vel = new Vector3(); this.yaw = 0; this.ground = true; this.speed = 0; this.play('idle'); this.step = 0;
  }
  play(k) { if (this.cur === k) return; const n = this.act[k]; n.reset().fadeIn(.18).play(); if (this.cur) this.act[this.cur].fadeOut(.18); this.cur = k; }
  update(dt, inp, camYaw, col, traffic, audio) {
    const l = Math.hypot(inp.x, inp.y), run = inp.run, max = l > .1 ? (run ? 7 : 2.4) : 0, sx = Math.sin(camYaw), cz = Math.cos(camYaw), wx = (sx * inp.y - cz * inp.x) / (l || 1), wz = (cz * inp.y + sx * inp.x) / (l || 1), k = 1 - Math.exp(-dt * (this.ground ? 11 : 2)); this.vel.x += (wx * max - this.vel.x) * k; this.vel.z += (wz * max - this.vel.z) * k; this.vel.y -= 18 * dt; if (inp.jump && this.ground) { this.vel.y = 6.2; this.ground = false; this.cur = null; this.act.walk.fadeOut(.1); this.act.run.fadeOut(.1); this.act.idle.fadeOut(.1); this.play('jump'); }
    const p = this.pos; p.addScaledVector(this.vel, dt); col.circle(p, .36); for (const c of traffic.near(p.x, p.z)) { const s = Math.sin(c.yaw), q = Math.cos(c.yaw), dx = p.x - c.x - s * c.cz, dz = p.z - c.z - q * c.cz; let lz = dx * s + dz * q, lx = dx * q - dz * s; const ox = c.hw + .32 - Math.abs(lx), oz = c.hl + .32 - Math.abs(lz); if (ox > 0 && oz > 0 && p.y < c.y + c.spec.h) { if (ox < oz) lx += Math.sign(lx) * ox; else lz += Math.sign(lz) * oz; p.x = c.x + s * c.cz + lx * q + lz * s; p.z = c.z + q * c.cz - lx * s + lz * q; if (c.v > 5 && !this.hurt) { this.hurt = 1; this.vel.set(c.vx * .7, 4, c.vz * .7); this.onHurt?.(c.v * 1.6); } } } if (this.hurt) this.hurt = Math.max(0, this.hurt - dt);
    const g = groundHeight(p.x, p.z); if (p.y <= g) { p.y = g; this.vel.y = 0; this.ground = true; } else if (p.y > g + .3) this.ground = false; else if (this.vel.y <= 0) { p.y = g; this.ground = true; } if (p.y < SEA - .9) p.y = SEA - .9;
    const sp = this.speed = Math.hypot(this.vel.x, this.vel.z); if (l > .1) this.yaw += wrapAngle(Math.atan2(wx, wz) - this.yaw) * Math.min(1, dt * 11); if (this.ground) this.play(sp < .5 ? 'idle' : sp < 4 ? 'walk' : 'run'); this.act.walk.timeScale = clamp(sp / 1.6, .6, 1.8); this.act.run.timeScale = clamp(sp / 5.6, .7, 1.4); this.mix.update(dt); this.root.position.copy(p); this.root.rotation.y = this.yaw; this.step += sp * dt; if (this.step > (sp > 4 ? 1.7 : .78) && this.ground) { this.step = 0; audio.step(sp > 4); }
  }
}
