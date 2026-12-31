import { WebGLRenderer, Scene, PerspectiveCamera, PCFShadowMap, NoToneMapping, Matrix4, Vector3, Color } from 'three';
import { U, KERB, roadLine, clamp } from './core/shared.js';
import { Sky } from './core/sky.js';
import { Post } from './core/post.js';
import { Culler } from './core/occlusion.js';
import { LightBaker } from './core/lightbake.js';
import { Effects } from './core/fx.js';
import { loadPack, objectMaterial, Batch, quantStats, TEX, DET } from './core/geo.js';
import { loadCityTextures } from './core/citytex.js';
import { Landmarks } from './world/landmarks.js';
import { Heli } from './play/heli.js';
import { planCity, groundHeight, setRamps, paved, SEA, BOUND } from './world/plan.js';
import { Buildings } from './world/buildings.js';
import { Ground } from './world/ground.js';
import { Trees } from './world/trees.js';
import { Props } from './world/props.js';
import { vehicleModels, buildKit, wheel, SPECS, SHOWROOM } from './vehicles/models.js';
import { Vehicle, Colliders } from './vehicles/physics.js';
import { ContactDecals, ContactShadow } from './vehicles/contact.js';
import { Traffic } from './play/traffic.js';
import { Police } from './play/police.js';
import { Crowd } from './play/peds.js';
import { Hero } from './play/hero.js';
import { Input } from './play/input.js';
import { Sound } from './play/audio.js';
import { Missions } from './play/missions.js';
import { Rig } from './play/camera.js';
import { Hud } from './ui/hud.js';
import { Garage, freshCar } from './ui/garage.js';

const KEY = 'palm-quarter-v1', SPAWN = [2 - 4, 150, Math.PI], sleep = () => new Promise(r => setTimeout(r));
const FINISH = [[.2, .1, 0], [.26, .55, 1], [.48, .35, 0], [.85, .02, 0], [.06, 1, 0]];
const v = new Vector3();

export class Game {
  constructor(canvas, ui) {
    this.canvas = canvas; const r = this.r = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap; r.info.autoReset = false; r.toneMapping = NoToneMapping; r.setClearColor(0, 0);
    // `flat` varyings are constant per triangle here; first-vertex order spares ANGLE/D3D11 a geometry-shader pass (a third of the frame on an iGPU)
    { const e = r.getContext().getExtension('WEBGL_provoking_vertex'); e?.provokingVertexWEBGL(e.FIRST_VERTEX_CONVENTION_WEBGL); }
    this.scene = new Scene(); this.camera = new PerspectiveCamera(58, 1, .15, 2600); this.save = this.restore(); this.hud = new Hud(ui, this); this.garage = new Garage(ui, this); this.input = new Input(canvas); this.audio = new Sound(); this.cam = new Rig(this.camera);
    this.opt = { contact: true, occ: true, lod: true }; this.fps = 60; this.time = 0; this.health = 100; this.driving = true; this.glowOn = this.save.car.glowMode > 0; this.state = 'boot'; this.quant = quantStats; this.budget = { t: 0, n: 0, warm: 3 };
  }
  restore() { let s = {}; try { s = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* first run or storage blocked */ } const cars = { sport: freshCar(s.cars?.sport ?? s.car) }; for (const k in SHOWROOM) if (s.cars?.[k]) cars[k] = freshCar(s.cars[k]); return { cash: s.cash ?? 25000, done: s.done ?? {}, cars, active: cars[s.active] ? s.active : 'sport', get car() { return this.cars[this.active]; } }; }
  store() { try { localStorage.setItem(KEY, JSON.stringify(this.save)); } catch { /* storage blocked */ } }
  earn(n) { this.save.cash += n; this.store(); }

  async load() {
    const s = this.scene, r = this.r, step = async (p, m) => { this.hud.progress(p, m); await sleep(); }; const post = this.post = new Post(r), size = () => { const w = innerWidth, h = innerHeight; r.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); post.resize(w, h); this.fx && (this.fx.pts.material.uniforms.h.value = h); }; size(); addEventListener('resize', size);
    this.sky = new Sky(r, s); await step(.08, 'Loading sky and models…'); const hero = this.hero = new Hero(), A = `${import.meta.env.BASE_URL}assets/city/`, [, base, fleet, tex, det, leaf] = await Promise.all([this.sky.load(), loadPack(A + 'models.pack'), loadPack(A + 'fleet.pack'), loadCityTextures(r, A + 'city.tex'), loadCityTextures(r, A + 'detail.tex', { srgb: false, aniso: 2 }), loadCityTextures(r, A + 'trees.tex', { compress: false }), hero.load(s)]), pack = { ...base, ...fleet }; TEX.value = tex; DET.value = det;
    await step(.35, 'Laying out streets…'); const plan = this.plan = planCity(pack), mat = this.mat = objectMaterial(); this.ground = new Ground(r, s, this.sky); await this.ground.build(); await step(.55, 'Raising buildings…'); this.buildings = new Buildings(plan, s); this.landmarks = new Landmarks(plan, pack, s, r); await step(.7, 'Planting palms…'); this.props = new Props(plan, pack, mat, s, groundHeight); setRamps(plan.ramps); this.trees = new Trees(r, plan, s, groundHeight, pack, leaf);
    await step(.8, 'Baking street lights…'); this.baker = new LightBaker(r, plan.boxes, plan.lights); this.culler = new Culler(this.buildings.occluders); this.col = new Colliders(plan.colliders); this.fx = new Effects(s); this.decals = new ContactDecals(s, 220);
    await step(.88, 'Waking the traffic…'); const models = this.models = vehicleModels(pack); this.traffic = new Traffic(models, mat, s, plan); this.crowd = new Crowd(pack.people, s); this.crowd.col = this.col; this.police = new Police(this); this.police.heli = new Heli(pack, plan.boxes, s); this.missions = new Missions(this);
    // hero car: own batches so paint finish, body kit and wheels can change live
    this.fin = { value: new Vector3() }; this.studio = { value: 0 }; const paint = this.carMat = objectMaterial({ key: 'herocar', uniforms: { uFin: this.fin, uStudio: this.studio }, fp: 'uniform vec3 uFin; uniform float uStudio; float h3(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }', surface: 'if(uStudio>.001){ vec3 sN=normalize(vWN), sR=reflect(normalize(vW-cameraPosition),sN); glow_+=uStudio*(diffuseColor.rgb*(.10+.42*max(0.,sN.y*.6+.4))+vec3(.55)*(1.-roughnessFactor*.6)*smoothstep(.62,.7,sR.y)*smoothstep(.95,.86,sR.y)*.35); } if(vM.w>.5&&vM.y<.8){ roughnessFactor=uFin.x; metalnessFactor=uFin.y; if(uFin.z>.5){ float fr=pow(1.-abs(dot(normalize(vWN),normalize(cameraPosition-vW))),2.); diffuseColor.rgb=mix(diffuseColor.rgb*1.25,diffuseColor.rgb*vec3(.55,.5,.75),fr); diffuseColor.rgb*=1.+.16*(h3(floor(vP*700.))-.5)/(1.+length(vViewPosition)*.35); } }' });
    this.hb = { body: null, wheel: null, kit: null }; this.contact = new ContactShadow(r, s); this.own = this.car = this.ownCar(...SPAWN); this.cam.yaw = SPAWN[2]; this.applyCar(); hero.root.visible = false; hero.onHurt = d => this.hurt(d); this.hud.drawMap(plan); this.fx.pts.material.uniforms.h.value = innerHeight;
    await step(.94, 'Compiling shaders…'); this.focusNow(); this.sky.update(0, this.own.pos, 0, true); this.baker.update(this.sky.lightDir, 0, true); this.frame(1 / 60); await step(1, 'Ready'); this.state = 'title'; this.last = performance.now(); requestAnimationFrame(this.loop);
    this.hud.ready(() => { this.state = 'play'; this.input.lock = true; this.audio.start().catch(e => console.warn('Audio unavailable', e)); this.canvas.requestPointerLock?.()?.catch?.(() => {}); this.hud.note('Your <b>' + this.own.spec.name + '</b> is ready. Hold <b>W</b> to go, tap <b>Space</b> in a corner to drift, press <b>G</b> to build it.', 9); });
  }
  ownCar(x, z, yaw) { const k = this.save.active, n = new Vehicle({ ...SPECS[k] }, x, z, yaw); n.kind = k; return n; }
  /** Apply the saved garage setup to the live car, swapping the car itself when another one was picked. */
  applyCar() {
    if (this.own.kind !== this.save.active) { const p = this.own, n = this.ownCar(p.pos.x, p.pos.z, p.yaw); if (this.car === p) this.car = n; this.own = n; } const own = this.save.active, c = this.save.car, o = this.own, k = own === 'sport' ? c.kit : { rims: c.kit.rims }, h = this.hb; o.tune.ride = c.ride; o.tune.stiff = c.stiff; o.tune.power = 1 + c.stage * .22; o.spec.grip = SPECS[own].grip + (k.spoiler > 1 ? .08 : 0) + (k.splitter ? .04 : 0) + (k.arches ?? 0) * .05 + (k.diffuser ? .03 : 0); o.track = k.arches ? 1.07 : 1; const key = own + JSON.stringify(k); this.fin.value.fromArray(FINISH[c.finish]); const col = new Color(c.paint), rim = new Color(c.rim); this.paint = [col.r, col.g, col.b, 0]; this.rim = [rim.r, rim.g, rim.b, 0]; this.glow = new Color(c.glow); this.kitCount = Object.values(k).filter(Boolean).length;
    if (key !== this.kitKey) { this.kitKey = key; for (const b of [h.body, h.kit, h.wheel]) if (b) { this.scene.remove(b.mesh); b.mesh.geometry.dispose(); } h.body = new Batch(this.models[own].lods[0], this.carMat, 1, this.scene); const kit = own === 'sport' ? buildKit(k, o.spec.hub) : null; h.kit = kit && new Batch(kit, this.carMat, 1, this.scene); h.wheel = new Batch(k.rims ? wheel(o.spec.hub.r + .01, k.arches ? .33 : .27, k.rims) : this.models[own].wheels[0], this.carMat, 4, this.scene); }
  }
  get playerBox() { const p = this.focus; return p; }
  focusNow() { const d = this.driving, c = this.car, h = this.hero, p = d ? c.pos : h.pos, vel = d ? c.vel : h.vel, yaw = d ? c.yaw : h.yaw; this.focus = { x: p.x, y: p.y, z: p.z, vx: vel.x, vz: vel.z, yaw, fx: Math.sin(yaw), fz: Math.cos(yaw), speed: d ? Math.abs(c.speed) : h.speed, driving: d, hw: d ? c.spec.half[0] : .4, hl: d ? c.spec.half[1] : .4 }; }
  hurt(d) { this.health = Math.max(0, this.health - d); this.post.mOut.uniforms.hurt.value = .8; this.healT = 6; if (this.health <= 0) this.respawn('Wasted', 'The clinic kept $500'); }
  busted() { this.respawn('Busted', 'Bail cost you $1,000', 1000); }
  respawn(t, m, cost = 500) { if (this.state !== 'play') return; this.state = 'down'; this.missions.end(false, t); this.hud.toast(t, m, 'lose'); this.audio.fail(); this.save.cash = Math.max(0, this.save.cash - cost); setTimeout(() => this.hud.black(true), 1600); setTimeout(() => { this.police.clear(); this.health = 100; this.toOwn(); this.own.place(...SPAWN); this.own.health = 100; this.cam.yaw = SPAWN[2]; this.hud.black(false); this.state = 'play'; this.store(); }, 2500); }
  toOwn() { if (this.ghost) { this.traffic.remove(this.ghost); this.ghost = null; } if (this.held) { this.held.mode = 'parked'; this.held.placed = false; this.held.wasParked = true; this.held = null; } this.car = this.own; this.driving = true; this.hero.root.visible = false; }
  park() { if (this.car === this.own) { this.ghost = this.traffic.add(this.save.active, { mode: 'held', hide: true }); this.syncGhost(); } else { const h = this.held; h.mode = 'parked'; h.placed = false; h.wasParked = true; h.v = h.vx = h.vz = 0; h.y = groundHeight(h.x, h.z); this.held = null; } }
  syncGhost() { const g = this.ghost, o = this.own; g.x = o.pos.x; g.y = o.pos.y; g.z = o.pos.z; g.yaw = o.yaw; }
  /** F: step out, or take the nearest car. */
  swap() {
    if (this.driving) { if (Math.abs(this.car.speed) > 6) return; const c = this.car, y = c.yaw, d = c.spec.half[0] + .7; this.hero.pos.set(c.pos.x + Math.cos(y) * d, c.pos.y, c.pos.z - Math.sin(y) * d); this.col.circle(this.hero.pos, .4); this.hero.vel.set(0, 0, 0); this.hero.yaw = y; this.hero.root.visible = true; this.driving = false; this.park(); this.audio.thud(); this.cam.free = 0; return; }
    const p = this.hero.pos; let best = null, bd = 4.2; for (const c of this.traffic.near(p.x, p.z)) { const s = Math.sin(c.yaw), k = Math.cos(c.yaw), dx = p.x - c.x - s * c.cz, dz = p.z - c.z - k * c.cz, d = Math.hypot(Math.max(0, Math.abs(dx * s + dz * k) - c.hl), Math.max(0, Math.abs(dx * k - dz * s) - c.hw)); if (d < bd - 1.6 && Math.abs(c.v) < 9) { bd = d + 1.6; best = c; } } if (!best) return; this.audio.thud();
    if (best === this.ghost) { this.toOwn(); return; } const ai = best.mode === 'ai' || best.mode === 'cop'; if (best.mode === 'cop') this.police.units = this.police.units.filter(u => u !== best); best.mode = 'held'; best.fx[2] = best.fx[3] = 0; this.held = best; const n = this.car = new Vehicle({ ...best.spec }, best.x, best.z, best.yaw); n.vel.set(best.vx, 0, best.vz); this.driving = true; this.hero.root.visible = false; if (ai) this.police.crime(1.05);
  }
  enterGarage() { if (!this.driving || this.car !== this.own) { const p = this.focus, near = Math.hypot(this.own.pos.x - p.x, this.own.pos.z - p.z) < 14; if (!near) return this.hud.note('Get back to your own car to use the garage. Press <b>Y</b> to have it delivered.'); if (!this.driving) this.toOwn(); else return; } if (this.police.stars) return this.hud.note('Lose the police before you open the garage.'); if (Math.abs(this.own.speed) > 4) return this.hud.note('Stop the car to open the garage.'); for (const m of this.missions.marks) m.visible = false; this.state = 'garage'; this.own.health = 100; this.garage.show(); document.body.classList.add('in-garage'); }
  leaveGarage() { this.garage.hide(); for (const m of this.missions.marks) m.visible = true; document.body.classList.remove('in-garage'); this.state = 'play'; this.cam.yaw = this.own.yaw; this.cam.free = 0; }
  deliver() { if (this.driving && this.car === this.own) { const o = this.own; o.place(Math.round((o.pos.x + 336) / 84) * 84 - 336 - 2, o.pos.z, Math.abs(o.yaw) > 1.57 ? Math.PI : 0); return; } if (this.driving) return this.hud.note('Step out first, then call your car.'); const f = this.focus, x = clamp(Math.round((f.x + 336) / 84) * 84 - 336, -336, 336) - 5, z = clamp(f.z, -330, 330) + 6; this.own.place(x, z, 0); this.own.health = 100; if (this.ghost) this.syncGhost(); this.hud.note('Your car is on the nearest avenue. Look for the <b>V</b> on the map.'); }
  pauseMenu(on) { this.state = on ? 'pause' : 'play'; if (!on) return this.hud.closePause(); document.exitPointerLock?.(); this.hud.openPause([[() => 'Resume', () => this.pauseMenu(false)], [() => `Sound: ${this.audio.vol ? 'on' : 'off'}`, () => this.audio.mute()], [() => `Bloom: ${this.post.bloom ? 'on' : 'off'}`, () => { this.post.bloom = !this.post.bloom; }], [() => `Resolution: ${this.fixed ? Math.round(this.fixed * 100) + '%' : 'automatic'}`, () => { const l = [0, 1, .8, .6]; this.fixed = l[(l.indexOf(this.fixed ?? 0) + 1) % 4]; this.post.setScale(this.fixed || .85); }], [() => 'Garage', () => { this.pauseMenu(false); this.enterGarage(); }], [() => 'Credits', () => this.hud.openCredits(() => this.pauseMenu(true))]]); }

  loop = now => { requestAnimationFrame(this.loop); const raw = (now - this.last) / 1000; this.last = now; if (raw > 0 && raw < .5) { this.fps += (1 / raw - this.fps) * .05; this.adapt(raw); } this.frame(Math.min(raw, .05)); };
  /** Dynamic resolution keeps the frame time in budget on integrated GPUs. */
  adapt(dt) { const b = this.budget; if (this.fixed) return; if (b.warm > 0) { b.warm -= dt; return; } b.t += dt; b.n++; if (b.t < 1) return; const f = b.n / b.t; b.t = b.n = 0; const s = this.post.scale; if (f < 50 && s > .55) this.post.setScale(Math.max(.55, s - .08)); else if (f > 58.5 && s < 1) { b.up = (b.up ?? 0) + 1; if (b.up > 5) { this.post.setScale(Math.min(1, s + .05)); b.up = 0; } } else b.up = 0; }

  frame(dt) {
    const I = this.input, st = this.state, car = this.car; I.poll(); const play = st === 'play', live = st !== 'pause'; if (!live) dt = 0; this.time += dt; U.uTime.value += dt;
    if (play) { if (I.hit('Escape') || I.hit('KeyM')) this.pauseMenu(true); if (I.hit('KeyF')) this.swap(); if (I.hit('KeyG')) this.enterGarage(); if (I.hit('KeyC') || I.hit('KeyV')) this.cam.mode = (this.cam.mode + 1) % 3; if (I.hit('KeyN')) this.glowOn = !this.glowOn; if (I.hit('KeyQ')) this.hud.note(this.audio.cycle(), 2.5); if (I.hit('KeyT')) { this.sky.time = [7, 12.5, 17.7, 22][(this.ti = ((this.ti ?? 2) + 1) % 4)]; this.jump = true; } if (I.hit('KeyR') || I.hit('KeyY')) this.deliver(); }
    else if (st === 'pause' && (I.hit('Escape') || I.hit('KeyM'))) this.pauseMenu(false); else if (st === 'garage' && (I.hit('Escape') || I.hit('KeyG'))) this.leaveGarage(); if (I.hit('KeyP') || I.hit('F1')) this.hud.toggleLab();
    const a = play ? I.axes() : { x: 0, y: 0 }, drive = this.driving; this.cam.look(play ? I.mx : 0, play ? I.my : 0);
    if (dt) this.simulate(dt, a, play, I);
    this.focusNow(); const P = this.focus; if (st === 'garage') this.cam.garage(this.own, dt, I); else if (st === 'title') { const c = this.own, y = c.yaw + 2.55 + Math.sin(this.time * .12) * .5; this.camera.position.set(c.pos.x + Math.sin(y) * 6.4, .85, c.pos.z + Math.cos(y) * 6.4); this.camera.lookAt(c.pos.x, 1.35, c.pos.z); this.camera.fov = 48; this.camera.updateProjectionMatrix(); } else this.cam.update(dt || .001, this);
    const cam = this.camera; cam.updateMatrixWorld(); const C = cam.position; v.set(P.x, P.y, P.z).lerp(C, .15); v.addScaledVector(D.set(0, 0, -1).applyQuaternion(cam.quaternion).setY(0), 14); v.y = P.y; this.sky.update(dt, v, 1 / 130, this.jump); this.baker.update(this.sky.lightDir, dt, this.jump); this.jump = false; const night = this.sky.night; U.uWet.value += ((night > .5 ? .8 : 0) - U.uWet.value) * Math.min(1, dt * .5 + (st === 'boot' ? 1 : 0));
    // culling + LOD selection
    const lk = this.opt.lod ? 1 : 2.4; this.culler.begin(cam); this.buildings.update(this.culler, C, lk); this.landmarks.update(dt, this.culler, C, lk); this.police.heli.draw(C); this.ground.update(this.culler); this.props.update(dt, this.culler, C, lk); this.trees.update(this.culler, C, lk, this.sky.day * (1 - night)); this.decals.begin(); this.traffic.draw(this.culler, C, this.decals, lk); this.crowd.update(dt, P, this.culler, C, this.decals, f => { this.police.crime(1.05); this.audio.thud(); this.cam.shake = .05; if (drive) this.own.impact = 3; }); if (!drive) this.decals.add(P.x, groundHeight(P.x, P.z), P.z, P.yaw, .3, .26, .6); this.decals.end();
    this.drawOwn(dt); this.fx.update(dt, .12 + this.sky.day * .75); const O = this.post.mOut.uniforms; O.exposure.value = this.sky.exposure; O.speed.value = drive && this.cam.mode < 2 ? clamp((P.speed - 28) / 40, 0, 1) * .8 : 0; O.hurt.value *= Math.exp(-dt * 2.2); O.grey.value += ((st === 'down' ? .85 : 0) - O.grey.value) * Math.min(1, dt * 3);
    this.r.info.reset(); this.post.render(this.scene, cam); if (st !== 'boot' && st !== 'title') { this.missionsTick(dt, play); this.hud.update(dt); }
    const kn = Math.abs(car.speed); this.audio.update({ rpm: car.rpm, load: car.throttle, driving: drive && (play || st === 'garage' || st === 'down'), cyl: car.spec.cyl, heli: live && this.police.heli.on ? clamp(1 - this.police.heli.dist / 190, 0, 1) * .9 : 0, slip: drive && live ? clamp(Math.max(...car.wheels.map(w => w.slip * (w.on ? 1 : 0))), 0, 1) * (kn > 3 ? 1 : .6) : 0, speed: drive && live ? kn : 0, ground: car.air === 0, sea: clamp((Math.max(P.z, -P.x) - 200) / 180, 0, 1), siren: this.police.stars && live ? clamp(1 - (this.police.sirenDist ?? 999) / 150, 0, 1) * .11 : 0, horn: play && drive && I.down('KeyH'), paused: !live }); I.end();
  }
  missionsTick(dt, play) { if (play && dt) { this.missions.update(dt); this.gas(); } }
  /** Pull up at the pumps for a repair. */
  gas() {
    const G = this.plan.gas, P = this.focus, c = this.car; if (!G || !this.driving || Math.hypot(P.x - G.x, P.z - G.z) > 11 || Math.abs(c.speed) > 3 || c.health > 97) return; if (this.police.stars) return this.hud.prompt('No service while the police are after you');
    const cost = Math.round((100 - c.health) * 6 / 10) * 10; this.hud.prompt(`<b>E</b> Repair for $${cost}`); if (!this.input.hit('KeyE')) return; if (this.save.cash < cost) { this.audio.fail(); return this.hud.note('Not enough cash for a repair.'); } this.save.cash -= cost; c.health = 100; this.audio.ratchet(); this.audio.cash(); this.hud.note('Good as new.', 3); this.store();
  }
  simulate(dt, a, play, I) {
    const car = this.car, T = this.traffic; this.focusNow();
    if (this.driving) {
      const off = !paved(car.pos.x, car.pos.z), wet = U.uWet.value; car.update(dt, { steer: a.x * -1, throttle: play ? a.y : 0, handbrake: (play && I.down('Space')) || this.state !== 'play' && this.state !== 'down', surface: (off ? .74 : 1) * (1 - wet * .1), pitch: a.y * .8 });
      const v0 = car.collide(this.col); if (v0 > 2) this.bump(v0, null); T.collide(car, (s, h, c) => { this.bump(c.mode === 'cop' ? s * .7 : s, h, c); if (s > 3 && Math.abs(car.speed) > 6) this.police.crime(c.mode === 'cop' ? .5 : c.wasParked ? .12 : .3); });
      const b = car.box(); for (const o of [car.spec.half[1] * .8, 0, -car.spec.half[1] * .8]) this.props.near(b.x + Math.sin(b.yaw) * o, b.z + Math.cos(b.yaw) * o, car.spec.half[0] + .15, (p, s) => { if (car.pos.y > (p.y ?? 0) + 1.4 || Math.hypot(car.vel.x, car.vel.z) < 1.2) return; this.props.knock(p, car.vel.x, car.vel.z); car.vel.multiplyScalar(1 - Math.min(.35, s.mass * 45 / car.spec.mass)); this.audio.crash(3 + s.mass * 2); this.cam.shake = Math.max(this.cam.shake, .02 * s.mass); if (s.mass > 2) { this.fx.sparks(p.x, .5, p.z, 14); this.police.crime(.12); } });
      if (this.held) { const h = this.held; h.x = car.pos.x; h.y = car.pos.y; h.z = car.pos.z; h.yaw = car.yaw; h.v = car.speed; h.vx = car.vel.x; h.vz = car.vel.z; h.m.copy(car.m); h.steer = car.steer; h.fx[0] = car.brake > 0 ? 1 : 0; h.air = car.air > 0; }
      if (car.pos.y < SEA - .4) { this.hud.note('Your car was pulled out of the water.'); const P = car.pos, west = -P.x > P.z; car.place(west ? -336 : clamp(P.x, -330, 330), west ? clamp(P.z, -330, 330) : 336, west ? 0 : Math.PI / 2); car.health = Math.max(20, car.health - 30); }
      // tyre smoke, dust and skid marks
      car.wheels.forEach((w, i) => { const e = w.m.elements, r = car.spec.hub.r, s = w.on ? w.slip : 0; if (s > .3 && Math.random() < dt * 42 * s) { if (off) this.fx.dust(e[12], e[13] - r, e[14]); else this.fx.smoke(e[12], e[13] - r, e[14], Math.min(1, s)); } else if (off && w.on && Math.abs(car.speed) > 7 && Math.random() < dt * 16) this.fx.dust(e[12], e[13] - r, e[14]); this.fx.mark(i, e[12], w.gh ?? 0, e[14], off ? 0 : Math.min(.62, s * .55), car.yaw); }); if (car.scrape > 4 && Math.random() < .4) this.fx.sparks(car.pos.x, car.pos.y + .1, car.pos.z, 3); if (car.health < 35 && Math.random() < dt * (car.health < 12 ? 26 : 9)) { v.set(0, .9, car.spec.half[1] * .75).applyQuaternion(car.q).add(car.pos); this.fx.spawn(v.x, v.y, v.z, 0, 1.6, 0, .4, 1.4, 1.5, .1, .1, .1, .5); }
      if (car.health <= 0 && !this.dead) { this.dead = true; this.hud.note(car === this.own ? 'Engine is finished. Press <b>Y</b> on foot to get a repaired one.' : 'This one is done. Find another car.'); } if (car.health > 0) this.dead = false;
    } else { this.hero.update(dt, { ...a, run: I.down('ShiftLeft', 'ShiftRight'), jump: play && I.hit('Space') }, this.cam.yaw, this.col, T, this.audio); this.own.update(dt, { steer: 0, throttle: 0, handbrake: true, surface: 1 }); if (this.ghost) this.syncGhost(); const p = this.hero.pos, near = play && T.near(p.x, p.z).some(c => Math.hypot(c.x - p.x, c.z - p.z) < c.hl + 1.8 && Math.abs(c.v) < 9); if (near) this.hud.prompt('<b>F</b> Get in'); }
    { const p = this.driving ? car.pos : this.hero.pos, vv = this.driving ? car.vel : this.hero.vel; for (const k of ['x', 'z']) if (Math.abs(p[k]) > BOUND) { p[k] = Math.sign(p[k]) * BOUND; vv[k] = 0; } }
    this.healT = (this.healT ?? 0) - dt; if (this.healT < 0 && this.health < 100) this.health = Math.min(100, this.health + dt * 5); this.focusNow(); T.update(dt, this.focus, this.col, { police: (c, d) => this.police.drive(c, d) }); this.police.update(dt); for (const c of T.cars) if (c.horn > 1.6) { c.horn = -4; if (Math.hypot(c.x - this.focus.x, c.z - this.focus.z) < 30) this.audio.tone(392, 392, .5, .07, 'sawtooth'); }
  }
  bump(s, h) { if (s < 1.5) return; if (performance.now() - (this.lastBump ?? 0) > 130) { this.lastBump = performance.now(); this.audio.crash(s); } this.cam.shake = Math.max(this.cam.shake, Math.min(.35, s * .014)); this.missions.hit(s > 4 ? s : 0); if (s > 4) { const p = this.car.pos, f = h ?? { x: p.x + Math.sin(this.car.yaw) * 2, z: p.z + Math.cos(this.car.yaw) * 2 }; this.fx.sparks(f.x, p.y + .5, f.z, Math.min(30, s * 2)); } if (s > 13) this.hurt((s - 13) * 1.7); }
  drawOwn(dt) {
    this.studio.value += ((this.state === 'garage' ? .25 + U.uNight.value * .75 : 0) - this.studio.value) * Math.min(1, dt * 5);
    const o = this.own, h = this.hb, act = this.driving && this.car === o, n = U.uNight.value, P = this.focus, far = Math.hypot(o.pos.x - this.camera.position.x, o.pos.z - this.camera.position.z), show = far < 260, fx = [act && o.brake > 0 ? 1 : 0, act ? Math.max(n, .0) : 0, 0, 0], hood = act && this.cam.mode === 2 && this.state === 'play'; for (const b of [h.body, h.kit, h.wheel]) b?.reset();
    if (show) { h.body.push(o.m, this.paint, fx); h.kit?.push(o.m, this.paint, fx); for (const w of o.wheels) h.wheel.push(w.m, this.rim, fx); } for (const b of [h.body, h.kit, h.wheel]) b?.flush(); if (hood) h.body.mesh.visible = true;
    const g = groundHeight(o.pos.x, o.pos.z), air = o.pos.y - g; this.contact.update([h.body.mesh, h.wheel.mesh, ...(h.kit ? [h.kit.mesh] : [])], o.pos.x, g, o.pos.z, o.yaw, this.opt.contact && show && far < 60 && air < 1);
    const c = this.save.car, t = this.time, k = c.glowMode === 2 ? .55 + .45 * Math.sin(t * 3.2) : c.glowMode === 4 ? .35 + 1.1 * Math.exp(-((t * 1.75) % 1) * 5) : 1, G = U.uGlowCol.value; if (c.glowMode === 3) G.setHSL(t * .12 % 1, 1, .5); else G.copy(this.glow); G.multiplyScalar(this.glowOn && c.glowMode && show ? k * (.35 + n * 2.1) * 1.5 : 0); U.uGlowPos.value.set(o.pos.x, o.pos.y + .06, o.pos.z); const y = o.yaw; U.uGlowDir.value.set(Math.sin(y), Math.cos(y)); U.uGlowHalf.value.set(o.spec.half[0] * .8, o.spec.half[1] * .85);
    const a = this.driving; const q = this.car; U.uHeadOn.value = a ? n * 1.5 : 0; v.set(0, .72, q.spec.half[1] + (q.cz ?? 0) - .1).applyQuaternion(q.q).add(q.pos); U.uHeadPos.value.copy(v); U.uHeadDir.value.set(0, -.075, 1).normalize().applyQuaternion(q.q);
  }
}
const D = new Vector3();
