import { BoxGeometry, CylinderGeometry, TorusGeometry, BufferGeometry, BufferAttribute, Matrix4, Vector3, LatheGeometry, Vector2, SphereGeometry } from 'three';
import { Solid } from '../core/geo.js';

const B = (w, h, d) => new BoxGeometry(w, h, d), C = (a, b, h, s = 16) => new CylinderGeometry(a, b, h, s);
const CARBON = { color: 0x17191c, rough: .32, metal: .25 }, DARK = { color: 0x0b0c0e, rough: .6 }, PAINT = { color: 0xffffff, paint: 1, rough: .28, metal: .35 }, CHROME = { color: 0xc8ccd2, rough: .15, metal: .9 };

/** Lathe tyre + spoked rim, centred on the hub, outer face +x. style: 0 five-spoke 1 mesh 2 deep dish 3 turbine */
export function wheel(r, w, style = 0, lo = false) {
  const s = new Solid(), seg = lo ? 10 : 26, Y = [0, 0, -Math.PI / 2], ri = r * .72, h = w / 2, V = (a, b) => new Vector2(a, b);
  s.add(new LatheGeometry([V(ri, -h), V(r * .95, -h), V(r, -h * .7), V(r, h * .7), V(r * .95, h), V(ri, h)], seg), { color: 0x101113, rough: .92, rot: Y }); const rim = { color: 0xffffff, paint: 1, rough: .22, metal: .85 };
  s.add(new LatheGeometry([V(ri * .99, -h), V(ri * .9, -h * .5), V(ri * .9, h * .55), V(ri * 1.03, h * 1.02)], seg), { ...rim, rot: Y }); s.add(new LatheGeometry([V(ri * 1.03, h * 1.02), V(ri * .9, h * .55), V(ri * .9, -h * .5)], seg), { ...rim, rot: Y });
  if (lo) return s.add(C(ri * .9, ri * .9, .02, 8), { color: 0x44474b, metal: .7, rough: .4, rot: Y, at: [h * .5, 0, 0] }).build();
  const d = style === 2 ? -.02 : h * .62; s.add(C(ri * .62, ri * .62, .03, 24), { color: 0x6b6e72, metal: .9, rough: .35, rot: Y, at: [-h * .1, 0, 0] }).add(C(.055, .07, .07, 12), { ...rim, rot: Y, at: [d + .01, 0, 0] });
  const n = [5, 12, 6, 14][style]; for (let i = 0; i < n; i++) { const a = i / n * 6.283; for (const q of style === 1 ? [-.28, .28] : style === 0 ? [-.09, .09] : [style === 3 ? .5 : 0]) { const m = new Matrix4().makeRotationX(a).multiply(new Matrix4().makeTranslation(d - .01, ri * .5, 0)).multiply(new Matrix4().makeRotationX(q)); s.add(B(.035, ri * .95, style === 1 || style === 3 ? .022 : style === 2 ? .06 : .036), { ...rim, m }); } }
  return s.build();
}

const hub = (x, r, zf, zr) => ({ x, y: r, zf, zr, r });
/* mass kg, power kW-ish, top m/s, grip, steer rad, hz spring rate, drive = share on the rear axle. Size and hubs come from the baked model. */
export const SPECS = {
  sport: { name: 'Vesper GT', mass: 1320, power: 430, top: 74, grip: 1.42, steer: .58, hz: 2.0, half: [.98, 2.3], h: 1.2, drive: .75, cyl: 8 },
  sedan: { name: 'Illinois', mass: 1650, power: 200, top: 50, grip: 1.08, steer: .6, hz: 1.4, drive: .9, cyl: 8 },
  saloon: { name: 'Kiri', mass: 1300, power: 160, top: 50, grip: 1.14, steer: .62, hz: 1.6, drive: .1 },
  hatch: { name: 'Ace', mass: 1150, power: 135, top: 47, grip: 1.12, steer: .64, hz: 1.7, drive: .1 },
  compact: { name: 'Compact', mass: 820, power: 95, top: 41, grip: 1.1, steer: .7, hz: 1.9, drive: .9 },
  suv: { name: 'Urban', mass: 1700, power: 230, top: 49, grip: 1.06, steer: .58, hz: 1.45, drive: .5, cyl: 6 },
  pickup: { name: 'Conquer', mass: 1600, power: 210, top: 46, grip: 1.0, steer: .58, hz: 1.45, drive: .9, cyl: 6 },
  offroad: { name: 'Lightbody Lifted', mass: 1950, power: 330, top: 50, grip: 1.12, steer: .58, hz: 1.3, drive: .5, cyl: 8 },
  taxi: { name: 'Illinois Cab', mass: 1650, power: 200, top: 50, grip: 1.08, steer: .6, hz: 1.4, drive: .9, cyl: 8, livery: 1 },
  police: { name: 'Murphy Cruiser', mass: 1700, power: 380, top: 62, grip: 1.3, steer: .6, hz: 1.7, drive: .7, cyl: 8, livery: 1, cop: 1 },
  policesuv: { name: 'Urban Enforcer', mass: 2100, power: 420, top: 60, grip: 1.26, steer: .58, hz: 1.6, drive: .5, cyl: 8, livery: 1, cop: 1 },
  van: { name: 'Shvan', mass: 2100, power: 180, top: 42, grip: 1.0, steer: .58, hz: 1.4, drive: .9, cyl: 6 },
  ambulance: { name: 'Shvan Ambulance', mass: 2600, power: 260, top: 46, grip: 1.05, steer: .58, hz: 1.45, drive: .9, cyl: 8, livery: 1 },
  truck: { name: 'LCT 3000', mass: 3600, power: 240, top: 34, grip: .98, steer: .6, hz: 1.4, drive: 1, cyl: 6 },
  muscle: { name: 'Phoenix 455', mass: 1600, power: 400, top: 64, grip: 1.2, steer: .6, hz: 1.6, drive: 1, cyl: 8 },
  tuner: { name: 'JDM Sport', mass: 1480, power: 410, top: 68, grip: 1.38, steer: .6, hz: 1.9, drive: .55, cyl: 6 },
  cheetah: { name: 'Tornado V8', mass: 1500, power: 440, top: 74, grip: 1.4, steer: .58, hz: 1.9, drive: .85, cyl: 8 },
  super: { name: 'Saba V12', mass: 1450, power: 540, top: 82, grip: 1.46, steer: .58, hz: 2.0, drive: .8, cyl: 8 },
  duke: { name: 'Duke 69', mass: 1680, power: 390, top: 62, grip: 1.18, steer: .6, hz: 1.55, drive: 1, cyl: 8 },
  wagon: { name: 'Estate Wagon', mass: 1700, power: 170, top: 46, grip: 1.04, steer: .6, hz: 1.35, drive: .9, cyl: 6 },
  eighty: { name: 'Marquis 80', mass: 1720, power: 185, top: 47, grip: 1.04, steer: .6, hz: 1.3, drive: .9, cyl: 8 },
  elcamo: { name: 'El Camo', mass: 1600, power: 290, top: 55, grip: 1.1, steer: .6, hz: 1.5, drive: 1, cyl: 8 },
  boxtruck: { name: 'LCT Box', mass: 3900, power: 240, top: 33, grip: .97, steer: .6, hz: 1.35, drive: 1, cyl: 6 },
  stinger: { name: 'Mistral S', mass: 1280, power: 270, top: 63, grip: 1.36, steer: .6, hz: 1.9, drive: 1, cyl: 6 },
  lasley: { name: 'Pip 67', mass: 680, power: 72, top: 38, grip: 1.2, steer: .72, hz: 2.0, drive: 0 },
  duntov: { name: 'Marlin 57', mass: 1300, power: 250, top: 56, grip: 1.08, steer: .6, hz: 1.45, drive: 1, cyl: 8 },
  tozzo: { name: 'Hoshi RS', mass: 1390, power: 310, top: 62, grip: 1.34, steer: .62, hz: 1.95, drive: 1, cyl: 6 },
  riverside: { name: 'Regent 88', mass: 1450, power: 140, top: 44, grip: 1.02, steer: .6, hz: 1.3, drive: 0, cyl: 6 },
  bokaroo: { name: 'Dune 67', mass: 1650, power: 190, top: 41, grip: 1.08, steer: .64, hz: 1.45, drive: .5, cyl: 6 },
  armored: { name: 'Vaultline Carrier', mass: 5200, power: 340, top: 36, grip: .98, steer: .58, hz: 1.35, drive: 1, cyl: 8 },
  towtruck: { name: 'Harbor Tow', mass: 3300, power: 330, top: 40, grip: 1.02, steer: .6, hz: 1.4, drive: 1, cyl: 8 },
  rancher: { name: 'Mesa 50 Custom', mass: 1850, power: 310, top: 50, grip: 1.1, steer: .6, hz: 1.4, drive: .6, cyl: 8 },
  hotrod: { name: 'Rattler 33', mass: 1050, power: 380, top: 60, grip: 1.16, steer: .58, hz: 1.7, drive: 1, cyl: 8 },
  doutrive: { name: 'Coyote 78', mass: 1550, power: 210, top: 49, grip: 1.06, steer: .6, hz: 1.4, drive: 1, cyl: 8 },
  carter: { name: 'Belmont 98', mass: 1780, power: 280, top: 56, grip: 1.1, steer: .58, hz: 1.4, drive: 0, cyl: 8 },
  exterminator: { name: 'Brazen R', mass: 1520, power: 400, top: 67, grip: 1.32, steer: .6, hz: 1.8, drive: 1, cyl: 8 },
  tiara: { name: 'Hoshi 83', mass: 970, power: 150, top: 51, grip: 1.24, steer: .66, hz: 1.85, drive: 1 },
  bus: { name: 'Metro Bus', mass: 6500, power: 420, top: 30, grip: .95, steer: .6, hz: 1.2, half: [1.38, 3.4], h: 2.8, drive: 1, cz: 1.8, cyl: 6 },
};
/** Cars the player can own, with their showroom price. */
export const SHOWROOM = { sport: 0, compact: 5000, lasley: 6500, tiara: 9000, elcamo: 11000, bokaroo: 13000, duke: 14500, offroad: 16000, rancher: 17500, muscle: 19000, hotrod: 24000, tuner: 26000, tozzo: 28000, duntov: 34000, exterminator: 38000, stinger: 43000, cheetah: 48000, super: 75000 };
export function vehicleModels(pack) {
  const out = {}, def = (name, lods, wheels, h) => { const s = SPECS[name]; s.hub = h; s.cyl ??= 4; out[name] = { lods, wheels, hub: h, spec: s, dist: [24, 70, 420] }; }, lodOf = p => p.lods.map(l => ({ ...l, min: p.min, max: p.max }));
  def('sport', lodOf(pack.sport), pack.sport_wheel.lods.slice(0, 2), pack.sport.hub); def('bus', lodOf(pack.bus), null, hub(1.1, .45, 3.4, .1));
  for (const k in SPECS) if (!out[k]) { const m = pack[k]; SPECS[k].half = [(m.max[0] - m.min[0]) / 2 * .93, (m.max[2] - m.min[2]) / 2]; SPECS[k].h = m.max[1]; def(k, lodOf(m), pack[k + '_wheel'].lods, m.hub); }
  return out;
}

/* ------------------------------------------------------------------ body kit for the Vesper GT */
export const KIT = {
  spoiler: { label: 'Rear wing', opts: ['Stock', 'Ducktail', 'GT wing', 'Swan-neck double'], cost: [0, 900, 2600, 4200] },
  splitter: { label: 'Front splitter', opts: ['Stock', 'Lip', 'Race + canards'], cost: [0, 700, 1900] },
  skirts: { label: 'Side skirts', opts: ['Stock', 'Blades', 'Aero fins'], cost: [0, 800, 1700] },
  diffuser: { label: 'Diffuser', opts: ['Stock', 'Street', 'Race tunnel'], cost: [0, 900, 2100] },
  arches: { label: 'Wide arches', opts: ['Stock', 'Bolt-on wide body'], cost: [0, 3800] },
  hood: { label: 'Bonnet', opts: ['Stock', 'Ram scoop', 'Twin vents'], cost: [0, 1100, 1300] },
  roof: { label: 'Roof', opts: ['Stock', 'Roof snorkel', 'Shark fin'], cost: [0, 900, 750] },
  rims: { label: 'Wheels', opts: ['Factory', 'Mesh 12', 'Deep dish', 'Turbine'], cost: [0, 1200, 1600, 1500] },
};
export function buildKit(k, hb) {
  const s = new Solid(), plate = (w, h, d, at, o = CARBON, rot) => s.add(B(w, h, d), { ...o, at, rot }), both = f => { f(1); f(-1); };
  if (k.spoiler === 1) { plate(1.62, .035, .3, [0, .985, -2.08], PAINT, [.42, 0, 0]); plate(1.66, .025, .06, [0, 1.055, -2.2], CARBON, [.42, 0, 0]); }
  if (k.spoiler === 2 || k.spoiler === 3) { const y = k.spoiler === 2 ? 1.36 : 1.42; plate(1.86, .035, .34, [0, y, -2.12], CARBON, [.13, 0, 0]); plate(1.86, .02, .09, [0, y + .05, -2.29], CARBON, [.6, 0, 0]); both(x => { plate(.025, .26, .46, [x * .93, y - .03, -2.13], PAINT); plate(.035, y - .86, .16, [x * .5, (y + .86) / 2, -2.02], CARBON, [.12, 0, 0]); }); if (k.spoiler === 3) { plate(1.7, .03, .22, [0, y - .2, -2.2], CARBON, [.2, 0, 0]); } }
  if (k.splitter) { plate(1.84, .03, .42, [0, .105, 2.24]); plate(1.5, .02, .1, [0, .135, 2.44], PAINT); both(x => plate(.03, .1, .4, [x * .92, .15, 2.24])); if (k.splitter === 2) { both(x => { plate(.2, .018, .34, [x * .98, .36, 2.0], CARBON, [-.25, x * .2, x * .3]); plate(.17, .018, .3, [x * .98, .5, 1.98], CARBON, [-.25, x * .2, x * .3]); s.add(C(.012, .012, .3, 6), { ...CHROME, at: [x * .45, .24, 2.36], rot: [.35, 0, 0] }); }); } }
  if (k.skirts) both(x => { plate(.13, .035, 1.95, [x * 1.0, .125, .05]); plate(.03, .13, 1.75, [x * .985, .2, .05], PAINT); if (k.skirts === 2) { plate(.02, .3, .26, [x * 1.05, .26, -.78], CARBON, [.35, 0, 0]); plate(.02, .15, .2, [x * 1.05, .2, .92], CARBON); } });
  if (k.diffuser) { plate(1.5, .03, .55, [0, .17, -2.08], CARBON, [-.28, 0, 0]); const n = k.diffuser === 2 ? 7 : 5; for (let i = 0; i < n; i++) plate(.018, k.diffuser === 2 ? .24 : .15, .52, [-.66 + i * 1.32 / (n - 1), .2, -2.12], CARBON, [-.2, 0, 0]); if (k.diffuser === 2) s.add(B(.09, .05, .03), { color: 0xff1010, kind: 2, at: [0, .3, -2.3] }); }
  if (k.arches) both(x => { for (const z of [hb.zf, hb.zr]) { const g = new TorusGeometry(hb.r * 1.2, .062, 8, 22, Math.PI * .96); s.add(g, { ...PAINT, m: new Matrix4().makeTranslation(x * .955, hb.r + .005, z).multiply(new Matrix4().makeRotationY(Math.PI / 2)).multiply(new Matrix4().makeRotationZ(.06)).multiply(new Matrix4().makeScale(1, 1, 1.75)) }); for (let q = 0; q < 6; q++) { const a = .3 + q * .51; s.add(new SphereGeometry(.014, 6, 4), { ...CHROME, at: [x * 1.066, hb.r + Math.sin(a) * hb.r * 1.2, z + Math.cos(a) * hb.r * 1.2] }); } } });
  if (k.hood === 1) { plate(.52, .11, .62, [0, .84, 1.22], PAINT, [.12, 0, 0]); plate(.44, .07, .03, [0, .845, 1.54], DARK, [.12, 0, 0]); } if (k.hood === 2) both(x => { for (let i = 0; i < 4; i++) plate(.3, .016, .06, [x * .33, .795 - i * .012, 1.12 + i * .095], CARBON, [-.35, 0, 0]); });
  if (k.roof === 1) { plate(.4, .1, .56, [0, 1.21, -.12], PAINT, [-.04, 0, 0]); plate(.33, .065, .03, [0, 1.215, .165], DARK); } if (k.roof === 2) { plate(.022, .22, .8, [0, 1.13, -1.2], PAINT, [-.12, 0, 0]); }
  return s.v.length ? s.build() : null;
}
