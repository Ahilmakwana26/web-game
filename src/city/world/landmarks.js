import { Matrix4, Vector3, Box3, DoubleSide } from 'three';
import { Impostor, REPAINT } from './impostor.js';
import { Scatter, Batch, objectMaterial, TEX } from '../core/geo.js';
import { groundHeight as heightOf } from './plan.js';

const A = new Matrix4(), B = new Matrix4(), LIT = [1, 1, 1, 0], WHEEL = [0, 0, 0, 1], CAB = [0, 0, 0, .5];
const lodModel = (pack, name) => pack[name].lods.map(l => ({ ...l, min: pack[name].min, max: pack[name].max }));

/** Downloaded buildings, the gas station and the turning ferris wheel. */
export class Landmarks {
  constructor(plan, pack, scene, renderer) {
    this.mat = objectMaterial({ key: 'sets', masked: true, fp: REPAINT, surface: 'if(vDrv>.01&&vM.w>.5){ diffuseColor.rgb=repaint(diffuseColor.rgb/max(vPt,vec3(.05)),vec4(vPt,vDrv)); } diffuseColor.rgb=min(diffuseColor.rgb*1.7,vec3(.9)); if(vFx.w>.8) glow_*=.55*pow(.5+.5*cos(6.283*(length(vP.xy)*.9-uTime*.22+vec3(0.,.36,.68))),vec3(1.6)); else if(vFx.w>.3) glow_*=.22;' }); this.mat.side = DoubleSide; this.sets = []; this.time = 0;
    for (const [name, items] of Object.entries(plan.sets)) { const l = lodModel(pack, name); this.sets.push(new Scatter(l.map((model, i) => ({ model, dist: pack[name].dist?.[i] ?? (i === l.length - 1 ? 1300 : 90) })), this.mat, items, scene, false, true)); if (pack[name].far) this.sets[this.sets.length - 1].imp = new Impostor(renderer, l[0], { map: TEX.value, cap: items.length, scene, house: true }); const m = l[0]; for (const it of items) { const q = Math.abs(Math.sin(it.rot)) > .5, r = [0, 2].map(k => Math.max(-m.min[k], m.max[k])), [rx, rz] = q ? [r[1], r[0]] : r; it.box = new Box3(new Vector3(it.x - rx, it.y - .5, it.z - rz), new Vector3(it.x + rx, it.y + m.max[1] + .5, it.z + rz)); } }
    const F = plan.ferris; if (F) {
      F.y = heightOf(F.x, F.z) - .25; const base = lodModel(pack, 'ferris_base'), wheel = lodModel(pack, 'ferris_wheel'), cab = lodModel(pack, 'ferris_cabin'); this.F = F; F.axle = pack.ferris_base.axle; F.hang = pack.ferris_wheel.hang;
      this.sets.push(new Scatter([{ model: base[0], dist: 130 }, { model: base[1], dist: 1300 }], this.mat, [{ x: F.x, y: F.y, z: F.z }], scene)); this.wheel = wheel.map(m => new Batch(m, this.mat, 1, scene, { cast: false })); this.cabin = cab.map(m => new Batch(m, this.mat, F.hang.length, scene, { cast: false })); this.box = { min: new Vector3(F.x - 18, F.y, F.z - 6), max: new Vector3(F.x + 18, F.y + 40, F.z + 6) };
    }
  }
  update(dt, culler, cam, k) {
    this.time += dt; for (const s of this.sets) { s.update(culler, cam, k); s.imp?.update(s, culler, cam, k, 1300); } const F = this.F; if (!F) return; for (const b of [...this.wheel, ...this.cabin]) b.reset();
    if (culler.test(this.box)) { const l = Math.hypot(cam.x - F.x, cam.z - F.z) < 120 * k ? 0 : 1, a = this.time * .09, c = Math.cos(a), s = Math.sin(a), y = F.y + F.axle; this.wheel[l].push(A.makeTranslation(F.x, y, F.z).multiply(B.makeRotationZ(a)), LIT, WHEEL); F.hang.forEach(([u, v], i) => this.cabin[l].push(A.makeTranslation(F.x + u * c - v * s, y + u * s + v * c, F.z).multiply(B.makeRotationZ(Math.sin(this.time * .7 + i * 2) * .03)), LIT, CAB)); }
    for (const b of [...this.wheel, ...this.cabin]) b.flush();
  }
}
