import { BoxGeometry, CylinderGeometry, SphereGeometry, ConeGeometry, TorusGeometry, Matrix4, Vector3, Quaternion, Mesh, Euler, IcosahedronGeometry } from 'three';
import { Solid, Scatter } from '../core/geo.js';
import { KERB, EDGE } from '../core/shared.js';
import { PIER, SEA } from './plan.js';

const B = (w, h, d) => new BoxGeometry(w, h, d), C = (a, b, h, s = 10) => new CylinderGeometry(a, b, h, s), STEEL = { color: 0x3b4146, rough: .5, metal: .6 };
const models = {
  lamp: lo => { const s = new Solid(); s.add(C(.07, .12, 7.4, lo ? 4 : 8), { ...STEEL, at: [0, 3.7, 0] }).add(B(2.4, .09, .09), { ...STEEL, at: [1.1, 7.45, 0] }).add(B(.85, .12, .3), { ...STEEL, at: [2.2, 7.4, 0] }).add(B(.7, .05, .22), { color: 0xffe2b0, kind: 6, at: [2.2, 7.32, 0] }); if (!lo) s.add(C(.2, .24, .5, 8), { ...STEEL, at: [0, .25, 0] }); return s; },
  signal: lo => { const s = new Solid(); s.add(C(.07, .1, 4.6, lo ? 4 : 8), { ...STEEL, at: [0, 2.3, 0] }).add(B(.42, 1.25, .42), { color: 0x14161a, rough: .5, at: [0, 4.5, 0] }); const col = [0xff2010, 0xffa010, 0x20ff60]; for (let k = 0; k < 3; k++) for (const d of [-1, 1]) { const y = 4.88 - k * .38, g = lo ? B(.24, .24, .04) : C(.13, .13, .05, 10); s.add(g, { color: col[k], kind: 10 + k, at: [0, y, d * .22], rot: lo ? null : [Math.PI / 2, 0, 0] }).add(g, { color: col[k], kind: 13 + k, at: [d * .22, y, 0], rot: lo ? [0, Math.PI / 2, 0] : [0, 0, Math.PI / 2] }); } return s; },
  bin: () => new Solid().add(C(.3, .26, .95, 10), { color: 0x2d4a3a, rough: .6, metal: .3, at: [0, .48, 0] }).add(C(.33, .33, .08, 10), { color: 0x1c2a24, at: [0, .98, 0] }),
  hydrant: () => new Solid().add(C(.13, .16, .6, 8), { color: 0xc8201a, rough: .4, at: [0, .3, 0] }).add(new SphereGeometry(.14, 8, 6), { color: 0xc8201a, rough: .4, at: [0, .62, 0] }).add(C(.07, .07, .42, 8), { color: 0xd8d0c0, rough: .4, at: [0, .42, 0], rot: [0, 0, Math.PI / 2] }),
  bench: () => { const s = new Solid(); for (let k = 0; k < 4; k++) s.add(B(1.8, .05, .1), { color: 0x7a4c28, at: [0, .46, -.18 + k * .13] }); for (let k = 0; k < 3; k++) s.add(B(1.8, .1, .04), { color: 0x7a4c28, at: [0, .6 + k * .14, -.26] }); for (const x of [-.75, .75]) s.add(B(.06, .46, .5), { ...STEEL, at: [x, .23, 0] }).add(B(.06, .5, .05), { ...STEEL, at: [x, .7, -.3] }); return s; },
  meter: () => new Solid().add(C(.03, .03, 1.1, 6), { ...STEEL, at: [0, .55, 0] }).add(B(.18, .3, .12), { color: 0x5a6670, metal: .6, rough: .35, at: [0, 1.22, 0] }),
  cone: () => new Solid().add(new ConeGeometry(.17, .68, 10), { color: 0xff5a10, rough: .6, at: [0, .36, 0] }).add(C(.105, .125, .1, 10), { color: 0xffffff, at: [0, .38, 0] }).add(B(.42, .04, .42), { color: 0x1c1c1c, at: [0, .02, 0] }),
  umbrella: () => new Solid().add(C(.03, .03, 2.3, 6), { color: 0xe8e8e8, at: [0, 1.15, 0] }).add(new ConeGeometry(1.5, .55, 8), { color: 0xffffff, paint: 1, at: [0, 2.3, 0] }).add(B(.7, .08, 1.9), { color: 0xffffff, paint: 1, at: [1.5, .32, 0], rot: [.12, 0, 0] }),
};
const DIST = { lamp: [45, 260], signal: [40, 220], bin: [70], hydrant: [60], bench: [80], meter: [55], cone: [70], umbrella: [200], busstop: [35, 200], gantry: [70, 420], container: [38, 500], dumpster: [28, 150], roadsign: [90, 700], arcade: [55, 520], ramen: [55, 520], zakkyo: [70, 700], capsule: [70, 700] };
export const BREAKABLE = { lamp: { r: .2, mass: 5 }, signal: { r: .2, mass: 5 }, bin: { r: .35, mass: 1 }, hydrant: { r: .25, mass: 2.5 }, bench: { r: .8, mass: 2 }, dumpster: { r: 1, mass: 2.8 }, meter: { r: .15, mass: 1 }, cone: { r: .25, mass: .3 }, umbrella: { r: .6, mass: .6 } };

export class Props {
  constructor(plan, pack, mat, scene, heightAt) {
    this.sets = {}; this.loose = []; this.grid = new Map(); this.heightAt = heightAt; this.time = 0;
    for (const [k, list] of [...Object.entries(plan.props), ...Object.entries(plan.landmarks)]) {
      if (!list.length || !DIST[k]) continue; const src = models[k] ? [models[k](false).build(), ...(DIST[k][1] ? [models[k](true).build()] : [])] : pack[k].lods.map(l => ({ ...l, min: pack[k].min, max: pack[k].max }));
      for (const p of list) { if (p.terrain) p.y = heightAt(p.x, p.z); p.kind = k; } this.sets[k] = new Scatter(DIST[k].map((dist, i) => ({ model: src[Math.min(i, src.length - 1)], dist })), mat, list, scene, k !== 'gantry');
      if (BREAKABLE[k]) for (const p of list) { const key = this.key(p.x, p.z); if (!this.grid.has(key)) this.grid.set(key, []); this.grid.get(key).push(p); }
    }
    // one-off static set pieces
    const s = new Solid(); for (const r of plan.ramps) { r.base = r.terrain ? heightAt(r.x, r.z) - .1 : KERB; const a = Math.atan2(r.h, r.l), len = Math.hypot(r.l, r.h), m = new Matrix4().makeRotationY(r.rot).setPosition(r.x, r.base, r.z), add = (g, o, at, rx = 0) => s.add(g, { ...o, m: m.clone().multiply(new Matrix4().makeRotationX(rx).setPosition(...at)) }); add(B(r.w, .16, len), { color: 0xd8a520, rough: .55 }, [0, r.h / 2 - .06, 0], -a); for (const x of [-r.w / 2 + .5, 0, r.w / 2 - .5]) add(B(.5, .17, len * .98), { color: 0x17181a, rough: .7 }, [x, r.h / 2 - .055, 0], -a); add(B(r.w * .92, r.h * .9, .2), { color: 0x44484c }, [0, r.h * .45, r.l / 2 - .15]); add(B(.15, r.h * .55, r.l * .5), { color: 0x44484c }, [r.w / 2 - .1, r.h * .3, r.l * .22]); add(B(.15, r.h * .55, r.l * .5), { color: 0x44484c }, [-r.w / 2 + .1, r.h * .3, r.l * .22]); }
    const F = plan.fountain; if (F) { s.add(C(5, 5.2, .6, 28), { color: 0xcfc4b2, at: [F.x, KERB + .3, F.z] }).add(C(4.6, 4.6, .05, 28), { color: 0x0b3a44, rough: .05, at: [F.x, KERB + .6, F.z] }).add(C(.5, .8, 2, 14), { color: 0xcfc4b2, at: [F.x, 1.2, F.z] }).add(C(1.7, .5, .35, 20), { color: 0xcfc4b2, at: [F.x, 2.2, F.z] }); plan.colliders.push({ x0: F.x - 4.6, x1: F.x + 4.6, z0: F.z - 4.6, z1: F.z + 4.6, h: 1 }); }
    { const s = new Solid(); // pier: deck, planking, piles, railings; its own draw, so it costs nothing inland
      const { z, y, w, x0, x1, end, ew } = PIER, WOOD = { color: 0x8a7560, rough: .85 }, DARK = { color: 0x5d4e40, rough: .9 }, L = x0 - 14 - x1, cx = (x0 - 14 + x1) / 2; s.add(B(L, .3, w * 2), { ...WOOD, at: [cx, y - .15, z] }).add(B(x1 - end, .3, ew * 2), { ...WOOD, at: [(x1 + end) / 2, y - .15, z] }).add(B(14.2, .3, w * 2), { ...WOOD, m: new Matrix4().makeRotationZ(-Math.atan2(y, 14)).setPosition(x0 - 7, y / 2 - .15, z) });
      for (let x = x0 - 14; x > end; x -= 2.4) s.add(B(.07, .015, (x < x1 ? ew : w) * 2), { ...DARK, at: [x, y + .006, z] }); for (let x = x0 - 18; x > end; x -= 9) for (let u = -(x < x1 ? ew : w) + 1; u <= (x < x1 ? ew : w); u += x < x1 ? 8.6 : 7) s.add(C(.28, .3, 9, 7), { ...DARK, at: [x, y - 4.7, z + u] });
      const rail = (ax, az, bx, bz) => { const l = Math.hypot(bx - ax, bz - az), h = Math.abs(bx - ax) > Math.abs(bz - az); for (const q of [.55, 1.05]) s.add(B(h ? l : .09, .09, h ? .09 : l), { color: 0xe8e4da, rough: .6, at: [(ax + bx) / 2, y + q, (az + bz) / 2] }); const n = Math.round(l / 3); for (let k = 0; k <= n; k++) s.add(B(.12, 1.1, .12), { color: 0xe8e4da, rough: .6, at: [ax + (bx - ax) * k / n, y + .55, az + (bz - az) * k / n] }); };
      for (const q of [-1, 1]) { rail(x0 - 14, z + q * w, x1, z + q * w); rail(x1, z + q * w, x1, z + q * ew); rail(x1, z + q * ew, end, z + q * ew); } rail(end, z - ew, end, z + ew);
      for (const q of [-1, 1]) s.add(C(.16, .2, 6, 8), { color: 0xd8d2c4, at: [x0 - 6, 3.6, z + q * (w + .6)] }); s.add(B(.3, 1.5, w * 2 + 2), { color: 0x1d5f8a, rough: .5, at: [x0 - 6, 6.4, z] }); const T = { M: ['10001', '11011', '10101', '10001', '10001'], A: ['010', '101', '111', '101', '101'], R: ['110', '101', '110', '101', '101'], I: ['1', '1', '1', '1', '1'], S: ['111', '100', '111', '001', '111'], O: ['111', '101', '101', '101', '111'], L: ['100', '100', '100', '100', '111'], P: ['111', '101', '111', '100', '100'], E: ['111', '100', '110', '100', '111'], ' ': ['0', '0', '0', '0', '0'] }; let u = -7.6; for (const ch of 'MARISOL PIER') { const g = T[ch], n = g[0].length; for (let r = 0; r < 5; r++) for (let c = 0; c < n; c++) if (g[r][c] === '1') for (const e of [-1, 1]) s.add(B(.06, .22, .3), { color: 0xffe9b8, kind: 5, at: [x0 - 6 + e * .17, 6.85 - r * .22, z + e * -(u + c * .3)] }); u += (n + .9) * .3; }
      const set = this.sets.pier = new Scatter([{ model: s.build(), dist: 750 }], mat, [{ x: x1, z, y: 0, m: new Matrix4() }], scene, false); set.chunks[0].box.min.set(end - 2, -6, z - ew - 2); set.chunks[0].box.max.set(x0 + 1, 9, z + ew + 2);
    }
    // hillside sign
    const FONT = { P: ['111', '101', '111', '100', '100'], A: ['010', '101', '111', '101', '101'], L: ['100', '100', '100', '100', '111'], M: ['10001', '11011', '10101', '10001', '10001'], Q: ['0110', '1001', '1001', '1010', '0101'], U: ['101', '101', '101', '101', '111'], R: ['110', '101', '110', '101', '101'], T: ['111', '010', '010', '010', '010'], E: ['111', '100', '110', '100', '111'], ' ': ['00', '00', '00', '00', '00'] }; let x = -92; for (const ch of 'PALM QUARTER') { const g = FONT[ch], w = g[0].length; for (let r = 0; r < 5; r++) for (let c = 0; c < w; c++) if (g[r][c] === '1') { const X = x + c * 3.2, Y = heightAt(x + w * 1.6, -EDGE - 175); s.add(B(3.25, 3.25, .7), { color: 0xf4f1ea, at: [X, Y + 3.4 + (4 - r) * 3.2, -EDGE - 175] }); if (r === 4) s.add(B(.3, 7, .3), { color: 0x6a665e, at: [X, Y, -EDGE - 175.6] }); } x += (w + 1) * 3.2; }
    const sm = s.build(); this.sets.static = new Scatter([{ model: sm, dist: 1e4 }], mat, [{ x: 0, z: 0, y: 0 }], scene, false); this.sets.static.chunks[0].box.min.set(-800, -5, -800); this.sets.static.chunks[0].box.max.set(800, 200, 800);
  }
  key(x, z) { return (Math.floor(x / 12) + 100) * 1000 + Math.floor(z / 12) + 100; }
  /** Breakables near a point. */
  near(x, z, r, f) { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const l = this.grid.get(this.key(x + i * 12, z + j * 12)); if (l) for (const p of l) if (!p.down && Math.hypot(p.x - x, p.z - z) < r + BREAKABLE[p.kind].r) f(p, BREAKABLE[p.kind]); } }
  knock(p, vx, vz) { p.down = true; const h = Math.max(1, Math.hypot(vx, vz)), heavy = BREAKABLE[p.kind].mass > 3; p.dyn = { t: 0, v: new Vector3(vx * .75, heavy ? 1 : 2 + h * .16, vz * .75), pos: new Vector3(p.x, p.y, p.z), q: new Quaternion().setFromEuler(new Euler(0, p.rot ?? 0, 0)), ax: new Vector3(vz / h, 0, -vx / h), w: heavy ? 2.4 : 5 + h * .3, fall: 0 }; this.loose.push(p); }
  update(dt, culler, cam, k) {
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const p = this.loose[i], d = p.dyn; d.t += dt; if (d.t < 4) {
        d.v.y -= 14 * dt; d.pos.addScaledVector(d.v, dt); const g = this.heightAt(d.pos.x, d.pos.z) + (d.fall > 1.2 ? .15 : 0); if (d.pos.y < g) { d.pos.y = g; d.v.y = Math.abs(d.v.y) * .3; d.v.x *= .86; d.v.z *= .86; if (d.fall > 1.45) d.w *= .7; }
        const a = Math.min(d.w * dt, BREAKABLE[p.kind].mass > 3 ? Math.max(0, 1.5 - d.fall) : 9); d.fall += a; d.q.premultiply(new Quaternion().setFromAxisAngle(d.ax, a)); p.m.compose(d.pos, d.q, ONE); p.owner.refresh(p);
      } else if (d.t > 45 && Math.hypot(p.x - cam.x, p.z - cam.z) > 90) { p.m.makeRotationY(p.rot ?? 0).setPosition(p.x, p.y, p.z); p.owner.refresh(p); p.down = false; this.loose.splice(i, 1); }
    }
    for (const s of Object.values(this.sets)) s.update(culler, cam, k);
  }
}
const ONE = new Vector3(1, 1, 1);
