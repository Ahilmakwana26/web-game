import { BLOCKS, HALF, EDGE, PITCH, KERB, blockCentre, roadLine, rng, smooth, clamp } from '../core/shared.js';
import { rgb } from '../core/geo.js';

const R = rng(20261);
/** Block type: 0 plaza/commercial, 1 park, 2 parking, 3 residential */
export const TYPES = [];
const CX = 3.6, CZ = 3.4;
for (let i = 0; i < BLOCKS; i++) for (let j = 0; j < BLOCKS; j++) {
  const d = Math.hypot(i - CX, j - CZ); let t = 0;
  if (d > 3.1 && j < 6 && R() < .8) t = 3; if (d > 1.2 && R() < .09) t = 1; if (d > 1 && t === 0 && R() < .1) t = 2;
  if (i === 4 && j === 5) t = 1; if (i === 2 && j === 6) t = 2; if (i === 3 && j === 5) t = 0;
  TYPES.push(t);
}
export const typeAt = (i, j) => TYPES[i * BLOCKS + j];

const NEON = [0xff2d78, 0x18e0ff, 0xffb01f, 0x8a3dff, 0x2dff8f, 0xff4a22].map(rgb);
const TINT = { glass: [0x9db7c9, 0x88a7a4, 0xb6a58c, 0x7f93b8, 0xc4ccd4], stone: [0xd9ccb4, 0xc7b199, 0xb9bdc0, 0xe4dccb, 0xa89a8a, 0xd3b8a2], brick: [0xb5614a, 0x9b5a45, 0xc08a68, 0x8d6a5c, 0xcfae8c], stucco: [0xf3e3cf, 0xf6c9b8, 0xbfe0d8, 0xf5e6a8, 0xd8c9ea, 0xffffff, 0xf0b9a0], roof: [0xa4553a, 0x8c4530, 0x6d6f73, 0xb06a48] };

/* Hand-made blocks from the downloaded sets: [model, x, z, quarter turns]. Nearest commercial blocks to the centre get them in order; '-' stays procedural. */
const BLOCKSETS = [
  [['b_tower', 0, 0, 0]], '-', [['b_D_ModernOffice_5', -12.8, -12.8, 0], ['b_D_ModernOffice_1_B', 17.6, 18.8, 0]], [['b_D_Flatiron_1', 0, 0, 0]], '-', [['b_D_ModernOffice_4', 0, 0, 0]],
  [['b_D_ClassicOffice_1', -11.4, 15, 0], ['b_D_BrownstoneOffice_1', 0, -21, 2], ['b_D_ModernOffice_1', 19.4, 16.6, 1]], [['b_B_FlatFacade_1', -15.4, 20, 0], ['b_B_FlatFacade_9', 15.4, 20, 0], ['b_B_FlatFacade_2', -15.4, -20, 2], ['b_B_FlatFacade_6', 15.4, -20, 2]], '-',
  [['b_D_ModernOffice_5_B', -12.8, 12.8, 0], ['b_B_FlatFacade_3', 20.6, 20, 0], ['b_B_FlatFacade_5', -20.6, -20, 2], ['b_B_FlatFacade_9_C', 6.4, -20, 2]], [['b_B_Lowrise_1', -15.5, -15.5, 0], ['b_B_Lowrise_1_B', 15.5, -15.5, 0], ['b_B_Lowrise_1_C', -15.5, 15.5, 0], ['b_D_Residential_2', 15.1, 15.1, 0]], '-',
  [['b_D_Residential_3', -12.4, -12.4, 0], ['b_B_FlatFacade_5', 20.4, -20, 1], ['b_B_FlatFacade_3', 20.4, 2, 1], ['b_B_FlatFacade_2', -16.4, 20, 0]], [['b_B_FlatFacade_9_C', -15.4, 20, 0], ['b_B_FlatFacade_5', 11, 20, 0], ['b_B_FlatFacade_1', 15.4, -20, 2], ['b_B_FlatFacade_3', -11, -20, 2]], [['b_D_Brutal_1', 0, -11, 0], ['b_B_FlatFacade_6', -15.4, 20, 0], ['b_B_FlatFacade_9', 15.4, 20, 0]],
  '-', [['b_D_Residential_4', 12.4, 12.4, 0], ['b_B_FlatFacade_1', -15.4, -20, 2], ['b_B_FlatFacade_5', -20.4, 6, 3]], [['b_B_Lowrise_1_C', 15.5, 15.5, 0], ['b_B_Lowrise_1', -15.5, 15.5, 0], ['b_B_FlatFacade_9', -15.4, -20, 2], ['b_B_FlatFacade_6', 15.4, -20, 2]],
];
const SETAT = new Map(), GAS = [];
{ const l = []; for (let i = 0; i < BLOCKS; i++) for (let j = 0; j < BLOCKS; j++) if (typeAt(i, j) === 0) l.push([i, j, Math.hypot(i - CX, j - CZ)]); l.sort((a, b) => a[2] - b[2]); l.forEach(([i, j], n) => { const s = BLOCKSETS[n]; if (s && s !== '-') SETAT.set(i * BLOCKS + j, s); }); const g = l.slice(BLOCKSETS.length).sort((a, b) => b[1] - a[1])[0]; if (g) { GAS.push(g[0], g[1]); SETAT.set(g[0] * BLOCKS + g[1], [['gas', 0, 0, 0]]); } }

/** Deterministic procedural city: every building, collider, light and prop comes from one seed. */
export function planCity(pack = {}) {
  const P = { sets: {}, buildings: [], colliders: [], boxes: [], lights: [], signs: [], landmarks: { arcade: [], ramen: [], zakkyo: [], capsule: [] }, props: { lamp: [], signal: [], bin: [], hydrant: [], bench: [], meter: [], cone: [], busstop: [], gantry: [], barrier: [], umbrella: [] }, palms: [], trees: [], bushes: [], ramps: [], parking: [], pickups: [] };
  const light = (x, y, z, r, c, k) => P.lights.push({ x, y, z, r, c: c.map(v => v * k) });
  const solid = (x, z, w, d, h) => { P.colliders.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, h }); P.boxes.push({ x, z, w, d, h }); };
  const landmarkBag = ['arcade', 'ramen', 'zakkyo', 'capsule', 'zakkyo', 'ramen', 'arcade', 'capsule', 'zakkyo', 'arcade', 'ramen'];

  function tower(x, z, w, d, h, core) {
    const glassy = h > 46 && R() < .72, tint = rgb(R.pick(glassy ? TINT.glass : h > 24 ? TINT.stone : R() < .5 ? TINT.brick : TINT.stucco));
    const layer = glassy ? (R() < .55 ? 0 : 1) : h > 24 ? (R() < .55 ? 2 : 5) : R() < .5 ? 3 : 4;
    const b = { x, z, w, d, h: 0, parts: [], layer, tint, neon: R.pick(NEON), seed: R.int(0, 255), shop: !glassy || R() < .5, balcony: layer === 5, sign: null, roof: [], style: R.int(0, 3) };
    const floors = n => Math.max(1, Math.round(n / 3.5)) * 3.5, base = 4.5; let y = 0, W = w, D = d, left = h;
    b.parts.push({ w, d, y0: 0, y1: base, layer: 6 }); y = base;
    const tiers = h > 90 ? R.int(2, 3) : h > 40 ? R.int(1, 2) : 1;
    for (let t = 0; t < tiers; t++) { const hh = floors((h - base) * (tiers === 1 ? 1 : t === 0 ? .5 : (1 - .5) / (tiers - 1))); b.parts.push({ w: W, d: D, y0: y, y1: y + hh, layer }); y += hh; if (t < tiers - 1) { W = Math.max(9, W * R.range(.66, .85)); D = Math.max(9, D * R.range(.66, .85)); } }
    b.h = y; b.topW = W; b.topD = D; for (const p of b.parts) P.boxes.push({ x, z, w: p.w, d: p.d, h: p.y1 });
    P.colliders.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, h: base + 4 });
    // rooftop clutter
    const n = R.int(1, 4); for (let i = 0; i < n; i++) b.roof.push({ x: R.range(-.32, .32) * W, z: R.range(-.32, .32) * D, w: R.range(1.6, 4.5), d: R.range(1.6, 4), h: R.range(1.2, 3.4) });
    b.antenna = h > 80 ? R.range(10, 26) : 0; b.crown = h > 60 && R() < .75;
    P.buildings.push(b); return b;
  }
  /** Put a downloaded block in place: draw list, colliders, baked-shadow boxes and light all follow the model outline. */
  function placeSet(set, cx, cz) {
    for (const [name, ox, oz, q] of set) {
      const m = pack[name]; if (!m) continue; const x = cx + ox, z = cz + oz, rot = q * Math.PI / 2, c = Math.round(Math.cos(rot)), s = Math.round(Math.sin(rot)); (P.sets[name] ??= []).push({ x, z, y: KERB, rot });
      for (const [x0, x1, z0, z1, h] of m.slabs) { const a = [x0 * c + z0 * s, x1 * c + z1 * s], b = [-x0 * s + z0 * c, -x1 * s + z1 * c], X0 = x + Math.min(...a), X1 = x + Math.max(...a), Z0 = z + Math.min(...b), Z1 = z + Math.max(...b), first = P.colliders.length; P.colliders.push({ x0: X0, x1: X1, z0: Z0, z1: Z1, h: h + 2, set: first }); P.boxes.push({ x: (X0 + X1) / 2, z: (Z0 + Z1) / 2, w: X1 - X0, d: Z1 - Z0, h, slab: true }); }
    }
    if (set[0][0] === 'gas') { P.gas = { x: cx - 5, z: cz + 12.7 }; P.boxes.push({ x: cx - 4.2, z: cz + 12.7, w: 21, d: 16, h: .5 }); for (const u of [-12, -4, 4]) light(cx + u, 5.6, cz + 12, 17, [.9, .95, 1], 1.5); light(cx - 6, 3.4, cz - 3, 14, [1, .3, .7], 1.3); }
    else for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const u of [-22, -8, 8, 22]) light(cx + nx * 32.4 + (nx ? 0 : u), 3.4, cz + nz * 32.4 + (nz ? 0 : u), 12, R() < .7 ? [1, .76, .46] : R.pick(NEON), 1.15);
    for (const [u, w] of [[-29, -29], [29, -29], [-29, 29], [29, 29]]) { const x = cx + u, z = cz + w; if (!P.colliders.some(c => x > c.x0 - 2 && x < c.x1 + 2 && z > c.z0 - 2 && z < c.z1 + 2)) P.trees.push({ x, z, s: .8 }); }
  }
  function shopLights(b, cx, cz) {
    // light + sign on the faces that look onto a street
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const edge = nx ? Math.abs((b.x - cx) * nx + b.w / 2 - 31) : Math.abs((b.z - cz) * nz + b.d / 2 - 31); if (edge > 5) continue;
      const len = nx ? b.d : b.w; const c = R() < .55 ? b.neon : [1, .78, .5];
      for (let s = -len / 2 + 4; s < len / 2 - 1; s += 9) light(b.x + nx * (b.w / 2 + 1.2) + (nx ? 0 : s), 3.4, b.z + nz * (b.d / 2 + 1.2) + (nz ? 0 : s), 13, c, 1.5);
      if (b.shop && R() < .85) P.signs.push({ b, nx, nz, cell: R.int(0, 15), blade: b.h > 14 && R() < .5, c });
    }
  }
  for (let i = 0; i < BLOCKS; i++) for (let j = 0; j < BLOCKS; j++) {
    const cx = blockCentre(i), cz = blockCentre(j), t = typeAt(i, j), core = clamp(1 - Math.hypot(i - CX, j - CZ) / 3.6, 0, 1);
    const set = SETAT.get(i * BLOCKS + j), keep = set && [P.buildings, P.colliders, P.boxes, P.lights, P.signs, P.trees, ...Object.values(P.landmarks)].map(l => [l, l.length]);
    if (t === 0) {
      const mark = core < .55 && landmarkBag.length && R() < .5;
      const cuts = core > .6 ? (R() < .35 ? [[0, 0, 58, 40]] : [[-15.5, -15.5, 29, 29], [15.5, -15.5, 29, 29], [-15.5, 15.5, 29, 29], [15.5, 15.5, 29, 29]]) : [[-20.6, -15.5, 19.5, 29], [0, -15.5, 19.5, 29], [20.6, -15.5, 19.5, 29], [-20.6, 15.5, 19.5, 29], [0, 15.5, 19.5, 29], [20.6, 15.5, 19.5, 29]];
      cuts.forEach(([ox, oz, lw, ld], k) => {
        if (mark && k > 2 && landmarkBag.length) {
          const kind = landmarkBag.pop(), x = cx + ox, z = cz + 23.5; P.landmarks[kind].push({ x, z, y: KERB, rot: 0 }); const S = { arcade: [13.4, 9.5, 12], ramen: [9, 8.6, 15], zakkyo: [10.2, 10.4, 48], capsule: [12.5, 12.4, 22] }[kind]; solid(x, z, ...S); light(x, 3.5, z + S[1] / 2 + 1.5, 17, R.pick(NEON), 2.6); return;
        }
        if (cuts.length > 1 && R() < .07) { for (let q = 0; q < 4; q++) P.trees.push({ x: cx + ox + R.range(-7, 7), z: cz + oz + R.range(-9, 9), s: R.range(.8, 1.1) }); return; }
        const w = lw - R.range(0, 3), d = ld - R.range(0, 5), h = core > .6 ? R.range(48, 128) + (R() < .2 ? 26 : 0) : core > .3 ? R.range(20, 58) : R.range(9, 26);
        const x = cx + ox + Math.sign(ox) * (lw - w) / 2, z = cz + oz + Math.sign(oz) * (ld - d) / 2; shopLights(tower(x, z, w, d, h, core), cx, cz);
      });
      if (set) { for (const [l, n] of keep) l.length = n; placeSet(set, cx, cz); }
    } else if (t === 3) {
      for (const ox of [-20.5, 0, 20.5]) for (const oz of [-15, 15]) {
        const w = R.range(10, 13.5), d = R.range(9, 12), two = R() < .55, x = cx + ox + R.range(-1, 1), z = cz + oz * 1.02, h = two ? 6.4 : 3.6;
        P.buildings.push({ house: true, x, z, w, d, h, tint: rgb(R.pick(TINT.stucco)), roofTint: rgb(R.pick(TINT.roof)), seed: R.int(0, 255), face: Math.sign(oz), garage: R() < .7, flat: R() < .3, parts: [{ w, d, y0: 0, y1: h, layer: 7 }], roof: [] });
        solid(x, z, w, d, h + 1.5); light(x, 2.6, z + Math.sign(oz) * (d / 2 + .8), 9, [1, .72, .42], 1.2);
        P.trees.push({ x: x + (R() < .5 ? -1 : 1) * 8.4, z: z + Math.sign(oz) * R.range(8, 10.5), s: R.range(.6, .95) }); for (let q = 0; q < 5; q++) P.bushes.push({ x: x - w / 2 + 1 + q * w / 5, z: z + Math.sign(oz) * (d / 2 + .9), s: R.range(.7, 1.1) });
        if (R() < .5) P.palms.push({ x: x + R.range(-6, 6), z: z - Math.sign(oz) * 9, s: R.range(.7, .9) });
      }
    } else if (t === 1) {
      for (let q = 0; q < 26; q++) { const x = R.range(-28, 28), z = R.range(-28, 28); if (Math.abs(x) < 3.4 || Math.abs(z) < 3.4 || Math.hypot(x, z) < 9) continue; P.trees.push({ x: cx + x, z: cz + z, s: R.range(.8, 1.35) }); }
      for (const [x, z, r] of [[5, 8, 0], [-5, 8, 0], [5, -8, Math.PI], [-5, -8, Math.PI]]) P.props.bench.push({ x: cx + x, z: cz + z, y: KERB, rot: r }); for (const s of [-1, 1]) for (const u of [-1, 1]) { P.props.lamp.push({ x: cx + 5 * s, z: cz + 5 * u, y: KERB, rot: s > 0 ? Math.PI : 0 }); light(cx + 4 * s, 6.5, cz + 5 * u, 19, [1, .68, .36], .95); }
      P.fountain ??= { x: cx, z: cz }; P.pickups.push({ x: cx + 14, z: cz + 2 });
    } else {
      for (let q = -24; q <= 24; q += 6) for (const s of [-1, 1]) { if (R() < .55) P.parking.push({ x: cx + s * 14, z: cz + q / 1, rot: s > 0 ? Math.PI / 2 : -Math.PI / 2 }); }
      P.ramps.push({ x: cx, z: cz - 6, rot: 0, w: 5, l: 8, h: 1.7 }); for (const s of [-1, 1]) { P.props.lamp.push({ x: cx + s * 26, z: cz, y: KERB, rot: s > 0 ? Math.PI : 0 }); light(cx + s * 24, 7, cz, 24, [1, .72, .42], 1.05); }
      for (let q = 0; q < 6; q++) P.props.cone.push({ x: cx - 4 + (q % 2) * 8, z: cz - 12 - q * 1.6, y: KERB }); P.pickups.push({ x: cx, z: cz + 20 });
    }
    // ---- street furniture around every block
    const palmy = j >= 6 || i === 4 || (i + j) % 3 === 0;
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const at = (s, o) => ({ x: cx + nx * o + (nx ? 0 : s), z: cz + nz * o + (nz ? 0 : s), y: KERB, rot: Math.atan2(nx, nz) });
      for (const s of [-15, 15]) { const p = at(s, 34.1); P.props.lamp.push({ ...p, rot: p.rot - Math.PI / 2 }); light(p.x + nx * 2.3, 7.4, p.z + nz * 2.3, 23, [1, .66, .34], 1.15); }
      for (const s of [-24, -7, 7, 24]) if (R() < (t === 3 ? .5 : .8)) { const p = at(s + R.range(-1, 1), 33.3); (palmy ? P.palms : P.trees).push({ x: p.x, z: p.z, s: palmy ? R.range(.85, 1.2) : R.range(.65, .9) }); }
      if (R() < .6) P.props.bin.push(at(R.range(-20, -17), 33.6)); if (R() < .35) P.props.hydrant.push(at(R.range(17.5, 21), 34)); if (R() < .4) P.props.bench.push(at(R.range(-3, 3), 32.4));
      if (t !== 3 && R() < .5) for (let q = 0; q < 3; q++) P.props.meter.push(at(9 + q * 2 + .4, 34.3)); if (t === 0 && R() < .18) P.props.busstop.push(at(0, 32.6));
      if (R() < .3) { const s = R.range(-12, 12), p = at(s, 41.6 - 1.15); P.parking.push({ x: p.x - nx * 4.5, z: p.z - nz * 4.5, rot: nx ? (nx > 0 ? 0 : Math.PI) : (nz > 0 ? -Math.PI / 2 : Math.PI / 2), street: true }); }
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.props.signal.push({ x: cx + sx * 34, z: cz + sz * 34, y: KERB });
  }
  // street-side parking sits on the kerb lane
  P.parking = P.parking.filter(p => !p.street || true).map(p => p.street ? snapKerb(p) : { ...p, y: KERB });
  // ---- beach promenade
  for (let x = -330; x <= 330; x += 13) P.palms.push({ x: x + R.range(-2, 2), z: EDGE + 8 + R.range(-1.5, 1.5), s: R.range(.9, 1.35), terrain: true });
  for (let x = -300; x <= 300; x += 15) P.props.umbrella.push({ x: x + R.range(-4, 4), z: EDGE + 26 + R.range(-6, 8), terrain: true, rot: R() * 6, paint: [...R.pick(NEON).map(v => Math.min(1, v + .15)), 0] });
  for (let x = -320; x <= 320; x += 32) { P.props.lamp.push({ x, z: EDGE + 4.5, rot: Math.PI / 2, terrain: true }); light(x, 7.4, EDGE + 2.6, 24, [1, .66, .34], 1.2); }
  for (const x of [-190, 60, 230]) P.ramps.push({ x, z: EDGE + 22, rot: Math.PI / 2, w: 6, l: 10, h: 2.4, terrain: true });
  if (pack.ferris_base) { const F = P.ferris = { x: -75, z: EDGE + 27 }; P.props.umbrella = P.props.umbrella.filter(p => Math.hypot(p.x - F.x, p.z - F.z) > 21); P.palms = P.palms.filter(p => Math.abs(p.x - F.x) > 15 || p.z < EDGE); P.colliders.push({ x0: F.x - 11.5, x1: F.x + 11.5, z0: F.z - 5.4, z1: F.z + 5.4, h: 6 }); for (const s of [-9, 0, 9]) light(F.x + s, 5, F.z - 7, 20, [1, .25, .75], 1.6); }
  // ---- countryside trees
  for (let q = 0; q < 520; q++) { const a = R() * Math.PI * 1.25 + Math.PI * .875, d = R.range(0, 1) ** .7 * 270 + 14, side = R.int(0, 2), u = R.range(-600, 600); const [x, z] = side === 0 ? [u, -EDGE - d] : side === 1 ? [EDGE + d, Math.min(300, u)] : [-EDGE - d, Math.min(300, u)]; (R() < .16 ? P.palms : P.trees).push({ x, z, s: R.range(.8, 1.5), terrain: true }); }
  for (const [x, z, r] of [[roadLine(4), 60, 0], [roadLine(2), -110, 0], [100, roadLine(6), Math.PI / 2]]) P.props.gantry.push({ x, z, y: 0, rot: r });
  return P;
}
function snapKerb(p) {
  const horiz = Math.abs(Math.cos(p.rot)) < .5, axis = horiz ? 'z' : 'x', line = Math.round((p[axis] + HALF) / PITCH) * PITCH - HALF; // nearest road
  const side = Math.sign(p[axis] - line) || 1; p[axis] = line + side * 5.75; p.y = 0; const i = Math.round((p[horiz ? 'x' : 'z'] + HALF) / PITCH - .5); p[horiz ? 'x' : 'z'] = i * PITCH - HALF + PITCH / 2 + clamp(p[horiz ? 'x' : 'z'] - (i * PITCH - HALF + PITCH / 2), -20, 20);
  p.rot = horiz ? (side > 0 ? Math.PI / 2 : -Math.PI / 2) : (side > 0 ? Math.PI : 0); return p;
}

// ------------------------------------------------------------------ terrain
const G = [], V = new Float32Array(65536);
{ const r = rng(99); for (let i = 0; i < 65536; i++) V[i] = r(); }
const vn = (x, z) => { const xi = Math.floor(x), zi = Math.floor(z), f = x - xi, g = z - zi, u = f * f * (3 - 2 * f), w = g * g * (3 - 2 * g), h = (a, b) => V[(a & 255) + (b & 255) * 256]; return (h(xi, zi) * (1 - u) + h(xi + 1, zi) * u) * (1 - w) + (h(xi, zi + 1) * (1 - u) + h(xi + 1, zi + 1) * u) * w; };
export const SEA = -1.5, BOUND = 700;
function rawTerrain(x, z) {
  const dx = Math.max(0, Math.abs(x) - EDGE - 5), dn = Math.max(0, -z - EDGE - 5), s = z - EDGE - 6, d = Math.hypot(dx, dn);
  const n = vn(x * .009 + 40, z * .009 + 40) * .62 + vn(x * .023, z * .023) * .28 + vn(x * .06, z * .06) * .1;
  const hills = smooth(4, 210, d) * (12 + n * 78) + smooth(0, 30, d) * (n - .3) * 5 + smooth(300, 430, d) * 60 * n;
  const south = smooth(-90, 30, s), h = hills * (1 - south) + .15 * smooth(0, 5, Math.max(d, s));
  return h - Math.max(0, s - 8) * .034 - smooth(70, 160, s) * 8;
}
const xs = []; for (let i = 42; i > 0; i--) xs.push(-EDGE - i * 10); for (let i = 0; i <= 68; i++) xs.push(-EDGE + i * EDGE * 2 / 68); for (let i = 1; i <= 42; i++) xs.push(EDGE + i * 10);
export const TERRAIN = { xs, n: xs.length, h: new Float32Array(xs.length ** 2) };
for (let j = 0; j < xs.length; j++) for (let i = 0; i < xs.length; i++) TERRAIN.h[j * xs.length + i] = Math.abs(xs[i]) < EDGE + .1 && Math.abs(xs[j]) < EDGE + .1 ? 0 : rawTerrain(xs[i], xs[j]);
const cell = v => { let f; if (v < -EDGE) f = (v + EDGE + 420) / 10; else if (v <= EDGE) f = 42 + (v + EDGE) / (EDGE * 2 / 68); else f = 110 + (v - EDGE) / 10; return clamp(f, 0, xs.length - 1.001); };
let RAMPS = []; export const setRamps = r => { RAMPS = r; };
/** Height of whatever a wheel or foot stands on. */
export function groundHeight(x, z) {
  let h; const ax = Math.abs(x), az = Math.abs(z);
  if (ax <= EDGE && az <= EDGE) { const u = ((x + HALF) % PITCH + PITCH) % PITCH, w = ((z + HALF) % PITCH + PITCH) % PITCH, e = Math.min(u - 7, 77 - u, w - 7, 77 - w); h = ax < HALF && az < HALF ? clamp(e / .12, 0, 1) * KERB : 0; }
  else { const f = cell(x), g = cell(z), i = f | 0, j = g | 0, u = f - i, w = g - j, H = TERRAIN.h, o = j * xs.length + i, n = xs.length; h = u + w < 1 ? H[o] + (H[o + 1] - H[o]) * u + (H[o + n] - H[o]) * w : H[o + n + 1] + (H[o + n] - H[o + n + 1]) * (1 - u) + (H[o + 1] - H[o + n + 1]) * (1 - w); }
  for (const r of RAMPS) { const dx = x - r.x, dz = z - r.z; if (dx * dx + dz * dz > 60) continue; const c = Math.cos(r.rot), s = Math.sin(r.rot), lx = dx * c - dz * s, lz = dx * s + dz * c; if (Math.abs(lx) < r.w / 2 && Math.abs(lz) < r.l / 2) h = Math.max(h, r.base + (lz / r.l + .5) * r.h); }
  return h;
}
export function groundNormal(x, z, out) { const e = .5; return out.set(groundHeight(x - e, z) - groundHeight(x + e, z), 2 * e, groundHeight(x, z - e) - groundHeight(x, z + e)).normalize(); }
