import { BLOCKS, HALF, EDGE, PITCH, KERB, RW, MEDIAN, MEDIAN_END, AVE_X, AVE_Z, blockCentre, roadLine, rng, smooth, clamp } from '../core/shared.js';
import { Matrix4, Vector3 } from 'three';
import { rgb } from '../core/geo.js';

const R = rng(20261), NEON = [0xff2d78, 0x18e0ff, 0xffb01f, 0x8a3dff, 0x2dff8f, 0xff4a22].map(rgb);
/** Pale paints for the clapboard houses. */
const PASTEL = [0xffffff, 0xf4ead2, 0xcfe3e6, 0xf0d6c4, 0xd9e4c8, 0xe8dcf0, 0xf3e6a9, 0xc9d6e8].map(rgb), SHOPPAINT = [0xf0c46a, 0x7fbdb4, 0xd98a70, 0xe0a6a4, 0xf3dcb8, 0x9db6cf, 0xe6ddca, 0xf2ece0, 0xc9b48e].map(rgb), BOX = [0xb4553a, 0x3f6f9c, 0x4f7f58, 0xc9a03a, 0x8a8f96, 0x9c3a34].map(rgb);

/*
 * The city, north at the top and ocean on the left and bottom. One letter per block:
 *  M mansions   V villas      S shopping strip   L low-rise flats   D downtown towers   O offices
 *  B beachfront H houses      I industrial       G gas station      P park   C car park   T trailer park   F fire station
 */
const MAP = [
  'VMESSSHH',
  'VELSSLOI',
  'BLODDDLI',
  'BLDDDDOI',
  'BPODDDOI',
  'BHLOPLHF',
  'BHCHHHHG',
  'BBBLBBBT',
];
/** Ground type for the shader and the map: 0 paved, 1 park, 2 parking, 3 lawns */
export const TYPES = []; const KIND = { P: 1, C: 2, M: 3, E: 3, V: 3, H: 3, T: 3 };
const zone = (i, j) => MAP[j][i];
for (let i = 0; i < BLOCKS; i++) for (let j = 0; j < BLOCKS; j++) TYPES.push(KIND[zone(i, j)] ?? 0);
export const typeAt = (i, j) => TYPES[i * BLOCKS + j];
const AREA = { V: 'Bellmont Hills', M: 'Bellmont Hills', E: 'Bellmont Hills', S: 'Sunrise Strip', L: 'Midtown', D: 'Downtown', O: 'Downtown', B: 'Marisol Beach', H: 'South Quarter', I: 'East Yards', G: 'East Yards', F: 'East Yards', T: 'East Yards', P: 'Palm Park', C: 'South Quarter' };
export const areaAt = (x, z) => { if (PIER && x < -EDGE - 5 && Math.abs(z - PIER.z) < 32) return 'Marisol Pier'; if (inHarbor(x, z)) return 'Saltline Harbor'; if (z > EDGE + 6 && z >= -x) return 'South Beach'; if (x < -EDGE - 6 && -x > -z - 40) return 'Marisol Beach'; if (z < -EDGE) return 'Palm Hills'; if (x > EDGE) return 'Red Canyon Highway'; return AREA[zone(clamp((x + HALF) / PITCH | 0, 0, 7), clamp((z + HALF) / PITCH | 0, 0, 7))]; };

/* Downtown and office blocks are composed by hand: [model, x, z, quarter turns]. Fronts face +z, one turn faces +x. */
const DOWN = {
  '4,3': [['r_banktower', -9, -9, 0], ['r_tower7', 17, 21, 0]], '3,3': [['r_tower5', -11, -11, 0], ['r_tower9', 15, 17, 0]], '4,2': [['r_tower10', -7, -17, 2], ['r_tower4', -12, 18, 0], ['r_tower8', 18, 16, 0]], '3,2': [['r_tower2', -8, 17, 0], ['r_tower9', -15, -17, 2], ['r_tower8', 17, -17, 2]],
  '5,2': [['b_tower', 0, 0, 0]], '5,3': [['r_tower1', -11, -13, 0], ['r_tower3', 11, 19, 0]], '3,4': [['r_laloft', 0, 0, 0]], '4,4': [['r_tower6', -11, 16, 0], ['r_tower3', -10, -19, 2], ['r_tower7', 19, 5, 1]], '5,4': [['r_midrise', 0, 0, 0]], '2,3': [['b_D_ModernOffice_5', -12.8, -12.8, 0], ['b_D_ModernOffice_1_B', 17.6, 18.8, 0]],
  '2,2': [['b_D_Flatiron_1', 0, 0, 0]], '2,4': [['r_hirise', 17, -17, 0], ['r_hirise', -17, 17, 2], ['b_B_FlatFacade_6', 17, 21, 0], ['r_cornershop', -20, -22, 2]], '6,1': [['b_D_ModernOffice_4', 0, 0, 0]], '6,3': [['b_D_ClassicOffice_1', -11.4, 15, 0], ['b_D_BrownstoneOffice_1', 0, -21, 2], ['b_D_ModernOffice_1', 19.4, 16.6, 1]], '6,4': [['b_D_Brutal_1', 0, -11, 0], ['b_B_FlatFacade_6', -15.4, 20, 0], ['b_B_FlatFacade_9', 15.4, 20, 0]], '3,5': [['r_wamu', 0, 0, 0]],
};
/** Rows of buildings along the block edges, picked at random until the edge is full. `set` = metres back from the pavement. */
const LOW = ['b_B_FlatFacade_1', 'b_B_FlatFacade_9', 'b_B_FlatFacade_2', 'b_B_FlatFacade_6', 'b_B_FlatFacade_3', 'b_B_FlatFacade_5', 'b_B_FlatFacade_9_C', 'r_cornershop', 'r_brickshop', 'r_delirow'], SHOP = [1, 3, 4, 5, 6, 7, 8].map(n => 'r_StoreSmall_' + n), HOUSE = ['r_bungalow', 'r_farmhouse', 'r_bungalow', 'r_WoodenBuilding_2', 'r_raised', 'r_HouseOld_1', 'r_bungalow'];
const ROWS = {
  S: [{ n: [...LOW, ...SHOP], s: ['r_Diner_2', ...SHOP, ...SHOP] }, { n: SHOP, s: LOW }, { n: ['r_liquor', ...SHOP], s: [...SHOP, 'b_B_FlatFacade_3'] }], L: [{ n: LOW, s: LOW }, { q: [['b_B_Lowrise_1', -15.5, -15.5, 0], ['b_B_Lowrise_1_B', 15.5, -15.5, 0], ['b_B_Lowrise_1_C', -15.5, 15.5, 0], ['b_D_Residential_2', 15.1, 15.1, 0]] }, { q: [['b_D_Residential_3', -12.4, -12.4, 0], ['b_B_FlatFacade_5', 20.4, -20, 1], ['b_B_FlatFacade_3', 20.4, 2, 1], ['b_B_FlatFacade_2', -16.4, 20, 0]] }, { q: [['b_D_Residential_4', 12.4, 12.4, 0], ['b_B_FlatFacade_1', -15.4, -20, 2], ['b_B_FlatFacade_5', -20.4, 6, 3]] }],
  H: [{ n: HOUSE, s: HOUSE, set: 7 }], I: [{ n: ['r_WoodenBuilding_4', 'r_QuonsetHut_1', 'r_QuonsetHut_1'], s: ['r_QuonsetHut_1', 'r_StoreSmall_2', 'r_QuonsetHut_1', 'r_StoreSmall_8'], yard: true }, { n: ['r_StoreSmall_8', 'r_StoreSmall_6', 'r_StoreSmall_5'], s: ['r_QuonsetHut_1', 'r_QuonsetHut_1', 'r_WoodenBuilding_3'], yard: true }], T: [{ n: ['r_UnmobileHome_1', 'r_TrailerH_1', 'r_TrailerH_2', 'r_UnmobileHome_1'], s: ['r_TrailerH_2', 'r_UnmobileHome_1', 'r_TrailerH_1', 'r_WoodenBuilding_5'], set: 6, gap: 6 }],
};
const FIXED = {
  '0,0': [['r_villa1', -15, -14, 3], ['r_villa2', 15, 14, 1], ['r_villa3', 18, -14, 1], ['r_villa2', -16, 16, 3]], '0,1': [['r_villa3', -17, -14, 3], ['r_villa1', 16, -15, 1], ['r_villa2', -16, 15, 3], ['r_villa1', 16, 15, 1]], '1,0': [['r_mansion', 2, 5, 0]], '2,0': [['r_estate', 0, 7, 0]], '1,1': [['r_estate', 0, -6, 2]],
  '0,2': [['r_villa3', -18, -14, 3], ['r_villa2', -17, 15, 3], ['b_B_FlatFacade_3', 20.4, -15, 1], ['b_B_FlatFacade_5', 20.4, 12, 1]], '0,3': [['r_motelrow', 0, -24, 0], ['r_Diner_2', -18, 24, 0], ['r_liquor', 22, 18, 0]], '0,4': [['r_WoodenBuilding_1', -18, -17, 3], ['r_StoreSmall_2', -20, 14, 3], ['b_B_FlatFacade_1', 20, -13, 1], ['r_StoreSmall_4', 17, 17, 1]], '0,5': [['b_B_Lowrise_1_B', -15, -15, 0], ['r_villa2', -17, 17, 3], ['b_B_FlatFacade_9', 20, 0, 1]],
  '0,6': [['r_villa1', -18, -16, 3], ['r_villa3', -18, 14, 3], ['b_D_Residential_4', 12, 12, 0]], '0,7': [['r_motel', -20, 15, 0], ['r_motelrow', 0, -24, 0], ['r_Diner_1', 14, 24, 0]], '1,7': [['r_WoodenBuilding_1', -18, 17, 0], ['r_StoreSmall_6', 5, 18, 0], ['r_StoreSmall_1', 20, 22, 0], ['b_B_FlatFacade_6', 0, -20, 2]], '2,7': [['b_B_Lowrise_1', -14, 14, 0], ['b_B_FlatFacade_2', 16, 20, 0], ['b_B_FlatFacade_9_C', -15, -20, 2], ['b_B_FlatFacade_3', 14, -20, 2]],
  '4,7': [['r_motelrow', 0, 24, 0], ['r_motel', 20, -15, 2], ['r_liquor', -20, -20, 2]], '5,7': [['r_villa2', -17, 16, 0], ['r_villa1', 15, 17, 0], ['b_B_FlatFacade_1', -15, -20, 2], ['b_B_FlatFacade_9', 15, -20, 2]], '6,7': [['b_B_Lowrise_1_C', 15, 15, 0], ['r_Diner_2', -16, 24, 0], ['b_B_FlatFacade_5', -20, -20, 2], ['b_B_FlatFacade_6', 9, -20, 2]], '7,5': [['r_firehouse', 0, 16, 0]], '7,6': [['gas', 0, 0, 0]],
};

/** Deterministic city: every building, collider, light, tree and prop comes from the table above and one seed. */
export function planCity(pack = {}) {
  const P = { sets: {}, buildings: [], colliders: [], boxes: [], lights: [], signs: [], landmarks: { arcade: [], ramen: [], zakkyo: [], capsule: [] }, props: { lamp: [], signal: [], bin: [], hydrant: [], bench: [], meter: [], cone: [], busstop: [], gantry: [], umbrella: [], container: [], dumpster: [], roadsign: [], signalx: [], lampv: [], drum: [], sawhorse: [], jersey: [], fence: [] }, palms: [], trees: [], cypress: [], bushes: [], billboards: [], cops: [], closed: [[2, 4, 1], [6, 3, 1]], ramps: [], parking: [], pickups: [], roads: ROADS };
  const light = (x, y, z, r, c, k) => P.lights.push({ x, y, z, r, c: c.map(v => v * k) }), warm = [1, .72, .42];
  const free = (x, z, r) => !P.colliders.some(c => x > c.x0 - r && x < c.x1 + r && z > c.z0 - r && z < c.z1 + r), box = (x0, x1, z0, z1, h) => { P.colliders.push({ x0, x1, z0, z1, h }); };
  /** One downloaded building: draw list, colliders and baked-shadow boxes all follow the model outline. */
  function put(name, x, z, q, y = KERB, paint) {
    const m = pack[name]; if (!m) return; const rot = q * Math.PI / 2, c = Math.round(Math.cos(rot)), s = Math.round(Math.sin(rot)); (P.sets[name] ??= []).push({ x, z, y: name === 'r_villa3' ? y - .8 : y, rot, ...(/bungalow|farmhouse/.test(name) ? { paint: [...(paint ?? R.pick(PASTEL)), 0] } : /StoreSmall|FlatFacade/.test(name) ? { paint: R() < .68 ? [...R.pick(SHOPPAINT), .8] : [1, 1, 1, 0] } : {}) });
    shopfront(name, m, x, z, y, rot, c, s);
    for (const [x0, x1, z0, z1, h] of m.slabs) { if (h < .9) continue; const a = [x0 * c + z0 * s, x1 * c + z1 * s], b = [-x0 * s + z0 * c, -x1 * s + z1 * c], X0 = x + Math.min(...a), X1 = x + Math.max(...a), Z0 = z + Math.min(...b), Z1 = z + Math.max(...b); P.colliders.push({ x0: X0, x1: X1, z0: Z0, z1: Z1, h: h + 2 + y - KERB }); P.boxes.push({ x: (X0 + X1) / 2, z: (Z0 + Z1) / 2, w: X1 - X0, d: Z1 - Z0, h: h + y - KERB, slab: true }); }
  }
  /** Boards over the doors, blade signs and rooftop adverts for the shop and walk-up models. */
  function shopfront(name, m, x, z, y, rot, c, s) {
    const low = /StoreSmall|liquor/.test(name), high = /FlatFacade|Lowrise|brickshop|cornershop/.test(name); if (!low && !high) return; const w = m.max[0] - m.min[0], mx = (m.max[0] + m.min[0]) / 2, f = m.max[2], H = m.max[1], at = (u, v) => [x + u * c + v * s, z - u * s + v * c];
    const n = high && w > 15 ? 2 : 1; for (let k = 0; k < n; k++) { if (R() < .14) continue; const W = Math.min(high ? 6.4 : 7.2, w / n * .7), h = W / 4, u = mx + (k - (n - 1) / 2) * w / 2, [X, Z] = at(u, f - .12), yy = low ? Math.min(H - h * .3, 4.35) : 4.1; P.signs.push({ type: 'shop', i: R.int(0, 31), x: X, y: y + yy, z: Z, w: W, h, d: .55, rot }); }
    if (R() < (low ? .4 : .5)) { const e = R.pick([-1, 1]), [X, Z] = at(mx + e * (w / 2 - .7), f + .75), h = low ? 3.6 : 4.8; P.signs.push({ type: 'blade', i: R.int(0, 15), x: X, y: y + (low ? H + .4 : 7.6), z: Z, w: h / 4, h, d: .3, rot: rot + Math.PI / 2, both: true }); }
    if (R() < (low ? .2 : .13) && w > 9) { const [X, Z] = at(mx, (m.max[2] + m.min[2]) / 2 + 1); P.billboards.push({ x: X, z: Z, y: y + H - .3, rot: rot + R.pick([0, Math.PI / 2, -Math.PI / 2]), i: R.int(0, 7), w: 10, up: 1.6 }); }
  }
  /** Fill one side of a block with buildings standing shoulder to shoulder, fronts on the street. */
  function row(pool, cx, cz, side, { set = 0, gap = 1.2 } = {}) {
    const list = pool.filter(n => pack[n]), pick = []; let w = 0; const W = n => pack[n].max[0] - pack[n].min[0]; for (let t = 0; t < 30 && list.length; t++) { const n = R.pick(list); if (n === pick[pick.length - 1] && list.length > 2) continue; if (w + W(n) > 60.5) continue; pick.push(n); w += W(n) + gap; } w -= gap;
    const free_ = 61 - w, g = gap + free_ / pick.length; let u = -30.5 + free_ / pick.length / 2; for (const n of pick) { const m = pack[n], o = u + W(n) / 2; u += W(n) + g; const s = side === 's' ? 1 : -1; put(n, cx + o * 1 - (m.max[0] + m.min[0]) / 2 * s, cz + s * (30.6 - set - m.max[2]), s > 0 ? 0 : 2); }
  }
  for (let i = 0; i < BLOCKS; i++) for (let j = 0; j < BLOCKS; j++) {
    const cx = blockCentre(i), cz = blockCentre(j), t = typeAt(i, j), Z = zone(i, j), key = `${i},${j}`, set = DOWN[key] ?? FIXED[key], rows = !set && ROWS[Z] && ROWS[Z][(i * 3 + j) % ROWS[Z].length], home = 'HTVME'.includes(Z);
    for (const [n, x, z, q] of set ?? rows?.q ?? []) put(n, cx + x, cz + z, q); if (rows?.n) { row(rows.n, cx, cz, 'n', rows); row(rows.s, cx, cz, 's', rows); }
    if (Z === 'G') { P.gas = { x: cx - 5, z: cz + 12.7 }; P.boxes.push({ x: cx - 4.2, z: cz + 12.7, w: 21, d: 16, h: .5 }); for (const u of [-12, -4, 4]) light(cx + u, 5.6, cz + 12, 17, [.9, .95, 1], 1.5); light(cx - 6, 3.4, cz - 3, 14, [1, .3, .7], 1.3); }
    else if (t === 0) for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const u of [-22, -8, 8, 22]) light(cx + nx * 32.4 + (nx ? 0 : u), 3.4, cz + nz * 32.4 + (nz ? 0 : u), 12, R() < (Z === 'S' ? .35 : .75) ? [1, .76, .46] : R.pick(NEON), 1.15);
    else if (t === 3) for (const u of [-20, 0, 20]) for (const w of [-1, 1]) light(cx + u, 2.8, cz + w * 24, 10, warm, 1);
    // planting and yard clutter goes wherever the buildings left room
    const spot = (list, n, r, o) => { for (let q = 0; q < n; q++) { const x = cx + R.range(-29, 29), z = cz + R.range(-29, 29); if (free(x, z, r)) list.push({ x, z, ...o() }); } };
    if (home) { spot(P.trees, Z === 'H' ? 9 : 5, 2.6, () => ({ s: R.range(.6, .95) })); spot(P.palms, 5, 1.6, () => ({ s: R.range(.6, .95) })); if (Z !== 'H' && Z !== 'T') { for (let q = -28; q <= 28; q += 5.6) for (const e of [-1, 1]) if (free(cx + q, cz + e * 29.6, .6)) P.cypress.push({ x: cx + q, z: cz + e * 29.6, s: R.range(.45, .7) }); } for (const e of [-1, 1]) for (const o of [-21, 0, 21]) if (R() < .7 && free(cx + o + 8, cz + e * 25.6, 1.4)) P.parking.push({ x: cx + o + 8, z: cz + e * 25.6, rot: e > 0 ? 0 : Math.PI, y: KERB, lot: true }); }
    else if (rows?.yard) { for (let q = 0; q < 9; q++) { const x = cx - 24 + (q % 5) * 11, z = cz - 3.4 + (q / 5 | 0) * 5.6; if (!free(x, z, 3.2)) continue; for (let l = 0; l < (R() < .45 ? 2 : 1); l++) P.props.container.push({ x, z, y: KERB + l * 2.42, rot: R() < .5 ? 0 : Math.PI, paint: [...R.pick(BOX).map(v => v * 9 + .1), 0] }); box(x - 3.05, x + 3.05, z - 1.5, z + 1.5, 6.8); P.boxes.push({ x, z, w: 6.1, d: 3, h: 2.6 }); } for (const o of [-26, 26]) P.parking.push({ x: cx + o, z: cz + 7, rot: 0, y: KERB, lot: true }); }
    else if (Z === 'B' || Z === 'D' || Z === 'O' || Z === 'F') { spot(P.palms, Z === 'B' ? 9 : 5, 2, () => ({ s: R.range(.7, 1.05) })); if (Z !== 'D') for (let q = 0; q < 5; q++) { const x = cx + R.range(-27, 27), z = cz + R.pick([-1, 1]) * R.range(0, 26); if (free(x, z, 3)) P.parking.push({ x, z, rot: R.pick([0, Math.PI]), y: KERB, lot: true }); } }
    if (t === 0 && Z !== 'G') for (let q = 0; q < 6; q++) { const x = cx + R.range(-28, 28), z = cz + R.range(-9, 9); if (free(x, z, 1.7) && !P.props.container.some(c => Math.hypot(c.x - x, c.z - z) < 5)) { const rot = R.int(0, 3) * Math.PI / 2; P.props.dumpster.push({ x, z, y: KERB, rot }); if (q > 1) break; } }
    if (t === 1) {
      for (let q = 0; q < 26; q++) { const x = R.range(-28, 28), z = R.range(-28, 28); if (Math.abs(x) < 3.4 || Math.abs(z) < 3.4 || Math.hypot(x, z) < 9) continue; (R() < .3 ? P.palms : P.trees).push({ x: cx + x, z: cz + z, s: R.range(.75, 1.15) }); }
      for (const [x, z, r] of [[5, 8, 0], [-5, 8, 0], [5, -8, Math.PI], [-5, -8, Math.PI]]) P.props.bench.push({ x: cx + x, z: cz + z, y: KERB, rot: r }); for (const s of [-1, 1]) for (const u of [-1, 1]) { P.props.lamp.push({ x: cx + 5 * s, z: cz + 5 * u, y: KERB, rot: s > 0 ? Math.PI : 0 }); light(cx + 4 * s, 6.5, cz + 5 * u, 19, [1, .68, .36], .95); }
      P.fountain ??= { x: cx, z: cz };
    } else if (t === 2) {
      for (let q = -24; q <= 24; q += 6) for (const s of [-1, 1]) if (R() < .6) P.parking.push({ x: cx + s * 14, z: cz + q, rot: s > 0 ? Math.PI / 2 : -Math.PI / 2, y: KERB, lot: true });
      P.ramps.push({ x: cx, z: cz - 6, rot: 0, w: 5, l: 8, h: 1.7 }); for (const s of [-1, 1]) { P.props.lamp.push({ x: cx + s * 26, z: cz, y: KERB, rot: s > 0 ? Math.PI : 0 }); light(cx + s * 24, 7, cz, 24, warm, 1.05); } for (let q = 0; q < 6; q++) P.props.cone.push({ x: cx - 4 + (q % 2) * 8, z: cz - 12 - q * 1.6, y: KERB });
    }
    // ---- street furniture around every block. Palm avenues by the sea, on the strip and in the rich north-west; shade trees elsewhere.
    const palmy = 'BSVMED'.includes(Z) || i === 4;
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const at = (s, o) => ({ x: cx + nx * o + (nx ? 0 : s), z: cz + nz * o + (nz ? 0 : s), y: KERB, rot: Math.atan2(nx, nz) });
      for (const s of [-15, 15]) { const p = at(s, 34.1); P.props['SBDL'.includes(Z) && s < 0 || Z === 'S' ? 'lampv' : 'lamp'].push({ ...p, rot: p.rot - Math.PI / 2 }); light(p.x + nx * 2.3, 7.4, p.z + nz * 2.3, 23, [1, .66, .34], 1.15); }
      for (const s of [-24, -7, 7, 24]) if (R() < (Z === 'I' ? .25 : home ? .65 : .85)) { const p = at(s + R.range(-.6, .6), 33.5); (palmy ? P.palms : P.trees).push({ x: p.x, z: p.z, s: palmy ? R.range(.8, 1.12) : R.range(.55, .75), street: true }); }
      if (R() < .6) P.props.bin.push(at(R.range(-20, -17), 33.6)); if (R() < .35) P.props.hydrant.push(at(R.range(17.5, 21), 34)); if (R() < .4) P.props.bench.push(at(R.range(-3, 3), 32.4));
      if (!home && R() < .5) for (let q = 0; q < 3; q++) P.props.meter.push(at(9 + q * 2 + .4, 34.3)); if (t === 0 && R() < .2) P.props.busstop.push(at(0, 32.6));
      if (R() < .4) { const p = at(R.range(-12, 12), 40.45); P.parking.push({ x: p.x - nx * 4.5, z: p.z - nz * 4.5, rot: nx ? (nx > 0 ? 0 : Math.PI) : (nz > 0 ? -Math.PI / 2 : Math.PI / 2), street: true }); }
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.props[sx * sz < 0 ? 'signal' : 'signalx'].push({ x: cx + sx * 34, z: cz + sz * 34, y: KERB, rot: sx * sz < 0 ? (sx > 0 ? 0 : Math.PI) : -sx * Math.PI / 2 }); // US style: the mast stands on the far right corner and reaches over the lanes
  }
  P.parking = P.parking.map(p => p.street ? snapKerb(p) : p);
  // ---- planted medians
  for (const [list, v] of [[AVE_X, 1], [AVE_Z, 0]]) for (const i of list) for (let j = 0; j < BLOCKS; j++) { const X = roadLine(i), Z = blockCentre(j), put2 = (l, u, o) => l.push(v ? { x: X, z: Z + u, ...o } : { x: Z + u, z: X, ...o }); for (let u = -24; u <= 24; u += 12) if (R() < .8) put2(P.palms, u + R.range(-1, 1), { s: R.range(.8, 1.05), street: true }); for (let u = -26; u <= 26; u += 1.25) if (Math.abs((u + 30) % 12 - 6) < 4.4) put2(P.bushes, u, { s: R.range(.75, 1.05) }); }
  // ---- hedges along gardens and car parks
  for (let i = 0; i < BLOCKS; i++) for (let j = 0; j < BLOCKS; j++) { const t = typeAt(i, j), cx = blockCentre(i), cz = blockCentre(j); if (!t || t === 1) continue; for (const e of [-1, 1]) for (let u = -29; u <= 29; u += 1.2) { const hh = Math.floor((u + 29) / 14.5); if ((i * 7 + j * 3 + hh + (e > 0 ? 1 : 0)) % 3 === 0 || Math.abs(u) < 3) continue; for (const [x, z] of t === 2 ? [[cx + u, cz + e * 30.4], [cx + e * 30.4, cz + u]] : [[cx + e * 30.2, cz + u]]) if (free(x, z, .5)) P.bushes.push({ x, z, s: R.range(.8, 1.1) }); } }
  { // the police have closed one street, road works another
    const [i, j] = P.closed[0], X = roadLine(i), z0 = roadLine(j) + RW + 9, z1 = roadLine(j + 1) - RW - 9, car = (x, z, rot, kind, siren) => P.parking.push({ x, z, rot, y: 0, kind, siren, keep: true });
    for (const [z, e] of [[z0, 1], [z1, -1]]) { for (let k = 0; k < 4; k++) P.props.drum.push({ x: X + e * (2.2 + k * 2.1), z, y: 0, rot: k }); for (let k = 0; k < 3; k++) P.props.sawhorse.push({ x: X - e * (3.4 + k * 2.9), z: z - e * .6, y: 0, rot: k * .12 - .1 }); car(X - e * 4.6, z + e * 5, 1.25 * e, 'police', 1); car(X + e * 5, z + e * 10, -.5, k0(e), 1); for (const [a, b, r] of [[-1.2, 2.4, 2.8], [1.6, 3.2, 0], [7.4, 6, 1]]) P.cops.push({ x: X + e * a, z: z + e * b, yaw: r + (e > 0 ? 0 : Math.PI) }); }
    car(X + 1, (z0 + z1) / 2 + 4, .9, 'van'); car(X - 5, (z0 + z1) / 2 - 7, .1, 'ambulance', 1);
    const [a, b] = P.closed[1], W = roadLine(a), w0 = roadLine(b) + RW + 9, w1 = roadLine(b + 1) - RW - 9; for (const [z, e] of [[w0, 1], [w1, -1]]) { for (let k = 0; k < 9; k++) P.props.drum.push({ x: W - 8.8 + k * 2.2, z: z + e * Math.abs(k - 4) * .25, y: 0, rot: k }); for (const o of [-4.5, 0, 4.5]) P.props.fence.push({ x: W + o, z: z + e * 3.4, y: 0, rot: Math.PI / 2 }); } for (let k = 0; k < 6; k++) { const z = w0 + 9 + k * 3.4; P.props.jersey.push({ x: W + .4, z, y: 0, rot: Math.PI / 2 }); box(W + .1, W + .7, z - 1.7, z + 1.7, .9); } for (let k = 0; k < 10; k++) P.props.cone.push({ x: W + 3.4 + (k & 1) * 3, z: w0 + 8 + k * 2.4, y: 0 }); car(W + 6.6, w1 - 11, 3.1, 'boxtruck'); car(W - 5, w0 + 14, .05, 'pickup');
  }
  // ---- big roadside adverts on their own post
  for (const [i, j, x, z, r] of [[4, 5, 28, 28, .5], [2, 6, 26, 26, 2.4], [1, 4, 27, -27, 1.1], [6, 6, -26, 26, -.6], [7, 4, -27, 25, -1.2], [5, 1, 26, 26, .7], [3, 1, -26, 26, -.7]]) { const X = blockCentre(i) + x, Z = blockCentre(j) + z; P.billboards.push({ x: X, z: Z, y: KERB, rot: r, i: R.int(0, 7), w: 12, up: 9, post: true }); box(X - .5, X + .5, Z - .5, Z + .5, 12); }
  for (const b of P.billboards) for (const e of b.post ? [0, Math.PI] : [0]) P.signs.push({ type: 'ad', i: (b.i + (e ? 3 : 0)) % 8, x: b.x + Math.sin(b.rot + e) * .3, z: b.z + Math.cos(b.rot + e) * .3, y: b.y + b.up + b.w / 4, w: b.w, h: b.w / 2, d: .25, rot: b.rot + e });
  // ---- promenades: ocean front along the south and the west, with the pier in the middle of the west side
  const shore = [[u => u, () => 1, 0], [() => -1, u => u, Math.PI / 2]].map(([fx, fz, rot], w) => (u, o) => w ? { x: -EDGE - o, z: u, rot } : { x: u, z: EDGE + o, rot: 0 }), onPier = p => p.x < -EDGE && Math.abs(p.z - PIER.z) < 15 || p.x > 122 && p.x < 346 && p.z > EDGE;
  shore.forEach((at, w) => {
    for (let u = -362; u <= 362; u += 9) { const p = at(u + R.range(-1.5, 1.5), 8 + R.range(-1.5, 1.5)); if (!onPier(p)) P.palms.push({ ...p, s: R.range(.85, 1.25), terrain: true }); }
    for (let u = -300; u <= 300; u += 12) { const p = at(u + R.range(-4, 4), 28 + R.range(-8, 9)); if (!onPier(p)) P.props.umbrella.push({ ...p, terrain: true, rot: R() * 6, paint: [...R.pick(NEON).map(v => Math.min(1, v + .15)), 0] }); }
    for (let u = -352; u <= 352; u += 32) { const p = at(u, 4.5); if (onPier(p)) continue; P.props.lamp.push({ ...p, rot: w ? 0 : Math.PI / 2, terrain: true }); light(p.x + (w ? 2 : 0), 7.4, p.z - (w ? 0 : 2), 24, [1, .66, .34], 1.2); }
  });
  planHarbor(P, { R, box, put, light, colors: BOX });
  for (const x of [-190, 16, -70]) P.ramps.push({ x, z: EDGE + 22, rot: Math.PI / 2, w: 6, l: 10, h: 2.4, terrain: true });
  { // pier: railings are solid, the wheel and the stalls stand on the end platform
    const { z, w, x0, x1, end } = PIER, h = PIER.y + 1.4; box(x1, x0 - 14, z - w - .3, z - w, h); box(x1, x0 - 14, z + w, z + w + .3, h); for (const s of [-1, 1]) { box(end, x1, z + s * PIER.ew - .15, z + s * PIER.ew + .15, h); box(x1 - .15, x1 + .15, Math.min(z + s * w, z + s * PIER.ew), Math.max(z + s * w, z + s * PIER.ew), h); } box(end - .15, end + .15, z - PIER.ew, z + PIER.ew, h);
    if (pack.ferris_base) { const F = P.ferris = { x: (end + x1) / 2 - 4, z: z - 13 }; box(F.x - 11.5, F.x + 11.5, F.z - 5.4, F.z + 5.4, 8); }
    const stall = (k, x, sz, rot, W, D, H) => { P.landmarks[k].push({ x, z: sz, y: PIER.y, rot }); const q = Math.abs(Math.sin(rot)) > .5; box(x - (q ? D : W) / 2, x + (q ? D : W) / 2, sz - (q ? W : D) / 2, sz + (q ? W : D) / 2, H + PIER.y); }; stall('arcade', end + 18, z + 19, Math.PI, 13.4, 9.5, 12); stall('ramen', end + 36, z + 19, Math.PI, 9, 8.6, 15);
    for (let x = x0 - 20; x > end; x -= 22) for (const s of [-1, 1]) { const zz = z + s * (x < x1 ? PIER.ew - 1 : w - .8); P.props.lamp.push({ x, z: zz, y: PIER.y, rot: s > 0 ? Math.PI / 2 : -Math.PI / 2 }); }
    for (let x = x0 - 40; x > x1; x -= 26) for (const s of [-1, 1]) P.props.bench.push({ x, z: z + s * (w - 1.3), y: PIER.y, rot: s > 0 ? 0 : Math.PI }); P.pier = PIER;
  }
  // ---- hills: villas on terraces beside the road, signs over the highway, oaks and scrub on the slopes
  PADS.forEach((p, n) => { const name = ['r_villa1', 'r_villa3', 'r_villa2', 'r_estate', 'r_villa1', 'r_villa2'][n % 6]; put(name === 'r_estate' && p.r < 24 ? 'r_villa3' : name, p.x, p.z, p.q, p.y + .02); for (let a = 0; a < 6.28; a += .45) { const x = p.x + Math.cos(a) * p.r * .98, z = p.z + Math.sin(a) * p.r * .98; if (roadAt(x, z) < 2 || !free(x, z, 1)) continue; const o = { x, z, terrain: true }; if (R() < .55) P.cypress.push({ ...o, s: R.range(.55, .85) }); else if (R() < .5) P.palms.push({ ...o, s: R.range(.7, 1) }); } });
  for (const { pts, hw } of ROADS) for (let k = 14; k < pts.length - 8; k += 11) { const [x, , z] = pts[k], a = pts[k + 1], dx = a[0] - x, dz = a[2] - z, l = Math.hypot(dx, dz); for (const s of [-1, 1]) { const o = hw + 3.4, X = x - dz / l * o * s, Zz = z + dx / l * o * s; if (Math.abs(X) < EDGE + 3 && Math.abs(Zz) < EDGE + 3) continue; if (free(X, Zz, 2) && roadAt(X, Zz) > 1.6 && R() < .55) P.palms.push({ x: X, z: Zz, s: R.range(.75, 1.15), terrain: true }); } }
  for (let q = 0; q < 4200; q++) { const north = R() < .55, x = north ? R.range(-640, 720) : R.range(EDGE + 8, 720), z = north ? R.range(-720, -EDGE - 8) : R.range(-400, 330), h = groundHeight(x, z); if (roadAt(x, z) < 3 || h < .4 || PADS.some(p => Math.hypot(p.x - x, p.z - z) < p.r)) continue; const g = Math.hypot(groundHeight(x + 2, z) - h, groundHeight(x, z + 2) - h) / 2; if (g > .75 || vn(x * .02 + 7, z * .02) < .3 + R() * .34) continue; (R() < .1 ? P.cypress : P.trees).push({ x, z, s: R.range(.55, 1.15), terrain: true, wild: true }); }
  for (const [x, z, r] of [[roadLine(4), 60, 0], [roadLine(2), -118, 0], [120, roadLine(6), Math.PI / 2]]) P.props.gantry.push({ x, z, y: 0, rot: r, m: new Matrix4().makeRotationY(r).scale(new Vector3(1.52, 1.1, 1)).setPosition(x, 0, z) });
  for (const f of [.16, .52, .86]) { const { pts } = ROADS[1], k = Math.floor(pts.length * f), [x, y, z] = pts[k], a = pts[k + 2]; P.props.roadsign.push({ x, z, y: y - .3, rot: Math.atan2(a[0] - x, a[2] - z) + Math.PI / 2 }); }
  for (const t of [...P.palms, ...P.trees]) { const y = t.terrain ? groundHeight(t.x, t.z) : KERB; box(t.x - .2, t.x + .2, t.z - .2, t.z + .2, y + 4); }
  P.parking = P.parking.filter(p => p.keep || free(p.x, p.z, .9)); return P;
}
const k0 = e => e > 0 ? 'policesuv' : 'police';
function snapKerb(p) {
  const horiz = Math.abs(Math.cos(p.rot)) < .5, axis = horiz ? 'z' : 'x', line = Math.round((p[axis] + HALF) / PITCH) * PITCH - HALF; // nearest road
  const side = Math.sign(p[axis] - line) || 1; p[axis] = line + side * (RW - 1.35); p.y = 0; const i = Math.round((p[horiz ? 'x' : 'z'] + HALF) / PITCH - .5); p[horiz ? 'x' : 'z'] = i * PITCH - HALF + PITCH / 2 + clamp(p[horiz ? 'x' : 'z'] - (i * PITCH - HALF + PITCH / 2), -20, 20);
  p.rot = horiz ? (side > 0 ? Math.PI / 2 : -Math.PI / 2) : (side > 0 ? Math.PI : 0); return p;
}

// ------------------------------------------------------------------ terrain
const V = new Float32Array(65536);
{ const r = rng(99); for (let i = 0; i < 65536; i++) V[i] = r(); }
export const vn = (x, z) => { const xi = Math.floor(x), zi = Math.floor(z), f = x - xi, g = z - zi, u = f * f * (3 - 2 * f), w = g * g * (3 - 2 * g), h = (a, b) => V[(a & 255) + (b & 255) * 256]; return (h(xi, zi) * (1 - u) + h(xi + 1, zi) * u) * (1 - w) + (h(xi, zi + 1) * (1 - u) + h(xi + 1, zi + 1) * u) * w; };
export const SEA = -1.5, BOUND = 735, CELLS = 80, CS = 5, WORLD = EDGE + CELLS * CS;
/** Metres past the promenade on the ocean side (south and west); negative inland. */
export const coast = (x, z) => Math.max(z, -x) - EDGE - 6;
const ridge = (x, z) => { let a = 1, s = 0, f = .0042; for (let o = 0; o < 4; o++) { const n = 1 - Math.abs(vn(x * f + 31 * o + 5, z * f + 17) * 2 - 1); s += n * n * a; a *= .5; f *= 2.1; } return s / 1.875; };
function rawTerrain(x, z) {
  const dx = Math.max(0, x - EDGE - 5), dn = Math.max(0, -z - EDGE - 5), s = coast(x, z), d = Math.hypot(dx, dn);
  const n = vn(x * .009 + 40, z * .009 + 40) * .62 + vn(x * .023, z * .023) * .28 + vn(x * .06, z * .06) * .1;
  const hills = smooth(8, 260, d) * (10 + n * 62) + smooth(120, 420, d) * ridge(x, z) * 95 + smooth(0, 30, d) * n * 2.4;
  const h = hills * (1 - smooth(-110, 25, s)) + .15 * smooth(0, 5, Math.max(d, s));
  return h - Math.max(0, s - 8) * .034 - smooth(70, 160, s) * 8;
}
/** Beyond the playable square: the range that closes the horizon to the north and east. */
export function farTerrain(x, z) { const d = Math.hypot(Math.max(0, x - EDGE), Math.max(0, -z - EDGE)), m = smooth(330, 1050, d) * (1 - smooth(-260, 120, coast(x, z))); return rawTerrain(x, z) + m * (40 + ridge(x * .55 + 90, z * .55) * 300); }

// ---- roads outside the grid: a two-lane hill road, a wide highway and the drive up to the lookout behind the sign
const spline = (p, step = 2.5) => { const out = [], c = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3); for (let i = 0; i < p.length - 1; i++) { const a = p[Math.max(0, i - 1)], b = p[i], q = p[i + 1], d = p[Math.min(p.length - 1, i + 2)], n = Math.max(1, Math.round(Math.hypot(q[0] - b[0], q[1] - b[1]) / step)); for (let k = 0; k < n; k++) out.push([c(a[0], b[0], q[0], d[0], k / n), 0, c(a[1], b[1], q[1], d[1], k / n)]); } const l = p[p.length - 1]; out.push([l[0], 0, l[1]]); return out; };
const line = (pts, hw, y0, y1) => { const p = spline(pts), n = p.length; let y = p.map(([x, , z]) => Math.max(.2, rawTerrain(x, z))); y[0] = y0; if (y1 !== undefined) y[n - 1] = y1; for (let t = 0; t < 700; t++) { const q = y.slice(); for (let i = 1; i < n - (y1 === undefined ? 0 : 1); i++) q[i] = i === n - 1 ? y[i - 1] * .5 + y[i] * .5 : y[i - 1] * .25 + y[i] * .5 + y[i + 1] * .25; for (let i = 1; i < 5; i++) q[i] = y0 + (q[i] - y0) * i / 5; y = q; } p.forEach((v, i) => { v[1] = y[i]; }); return { pts: p, hw }; };
/** The outside roads were drawn for a smaller grid; this moves a point outward to match the wide streets. */
export const warp = ([x, z]) => [x, z].map(v => Math.abs(v) <= 336 ? v * HALF / 336 : v + Math.sign(v) * (EDGE - 343));
export const ROADS = [
  line([[-168, -338], [-168, -372], [-158, -412], [-112, -440], [-50, -436], [4, -418], [62, -426], [112, -462], [168, -498], [232, -500], [292, -478], [350, -440], [408, -402], [440, -346], [432, -290]].map(warp), 4.6, 0),
  line([[338, 252], [372, 252], [430, 238], [492, 200], [540, 140], [560, 60], [556, -30], [530, -120], [486, -196], [440, -262], [400, -300], [366, -262], [352, -210], [338, -168]].map(warp), 7, 0, 0),
];
{ const h = ROADS[0].pts, a = ROADS[1].pts, e = h[h.length - 1], near = a.reduce((m, p) => Math.hypot(p[0] - e[0], p[2] - e[2]) < Math.hypot(m[0] - e[0], m[2] - e[2]) ? p : m); for (let k = 0; k < 60; k++) { const p = h[h.length - 1 - k], t = smooth(60, 0, k); p[1] += (near[1] - p[1]) * t; } }
{ const h = ROADS[0].pts.find(p => p[0] > warp([166, 0])[0]); ROADS.push(line([[h[0], h[2]], [196, -536], [178, -580], [122, -600], [52, -596], [-16, -590], [-70, -574], [-104, -556]].map(([a, b], k) => k ? warp([a, b]) : [a, b]), 4.2, h[1])); }
/* Distance field of those roads (also a texture for the ground shader): R = metres from the centre line, G = half width, height kept beside it. */
export const FIELD = { n: 1024, size: WORLD * 2, d: new Float32Array(1024 * 1024).fill(99), y: new Float32Array(1024 * 1024), hw: new Float32Array(1024 * 1024), s: new Float32Array(1024 * 1024).fill(99) };
{ const { n, size, d, y, hw, s: sd } = FIELD, k = size / n, r = Math.ceil(40 / k); for (const { pts, hw: w } of ROADS) for (let s = 0; s < pts.length - 1; s++) { const [ax, ay, az] = pts[s], [bx, by, bz] = pts[s + 1], ex = bx - ax, ez = bz - az, L = ex * ex + ez * ez || 1, ci = Math.round((ax + size / 2) / k - .5), cj = Math.round((az + size / 2) / k - .5); for (let j = Math.max(0, cj - r); j <= Math.min(n - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(n - 1, ci + r); i++) { const x = (i + .5) * k - size / 2, z = (j + .5) * k - size / 2, t = clamp(((x - ax) * ex + (z - az) * ez) / L, 0, 1), q = Math.hypot(x - ax - ex * t, z - az - ez * t), o = j * n + i; if (q - w < d[o] - (hw[o] || 0)) { d[o] = q; y[o] = ay + (by - ay) * t; hw[o] = w; sd[o] = (x - ax) * ez - (z - az) * ex < 0 ? -q : q; } } } }
const field = (x, z) => { const { n, size } = FIELD, i = clamp(Math.floor((x / size + .5) * n), 0, n - 1), j = clamp(Math.floor((z / size + .5) * n), 0, n - 1); return j * n + i; };
/** Metres from the edge of the nearest country road, negative on the tarmac. */
export const roadAt = (x, z) => { const o = field(x, z); return FIELD.d[o] - FIELD.hw[o]; };
/** Level building plots beside the hill roads. */
export const PADS = [];
for (const { pts, hw } of [ROADS[0], ROADS[2], ROADS[1]]) for (let k = 24, s = 1; k < pts.length - 6; k += 6) { const [x, y, z] = pts[k], a = pts[k + 1], dx = a[0] - x, dz = a[2] - z, l = Math.hypot(dx, dz); for (const e of [s, -s]) { const r = 20, X = x - dz / l * (hw + r + 1.5) * e, Z = z + dx / l * (hw + r + 1.5) * e; if (Math.abs(X) < EDGE + r + 6 && Math.abs(Z) < EDGE + r + 6 || coast(X, Z) > -70 || roadAt(X, Z) < r - 1.5 || PADS.some(p => Math.hypot(p.x - X, p.z - Z) < 58) || Math.abs(Z + EDGE + 175) < 26 && X > -120 && X < 110) continue; const fx = x - X, fz = z - Z, q = Math.abs(fx) > Math.abs(fz) ? (fx > 0 ? 1 : 3) : (fz > 0 ? 0 : 2); PADS.push({ x: X, z: Z, y: y + .1, r, q }); s = -e; break; } }
export const PIER = { z: 0, y: 1.7, w: 8, x0: -EDGE - 3, x1: -EDGE - 170, end: -EDGE - 232, ew: 27 };

const xs = []; for (let i = CELLS; i > 0; i--) xs.push(-EDGE - i * CS); for (let i = 0; i <= 68; i++) xs.push(-EDGE + i * EDGE * 2 / 68); for (let i = 1; i <= CELLS; i++) xs.push(EDGE + i * CS);
export const TERRAIN = { xs, n: xs.length, h: new Float32Array(xs.length ** 2) };
for (let j = 0; j < xs.length; j++) for (let i = 0; i < xs.length; i++) {
  const x = xs[i], z = xs[j]; if (Math.abs(x) < EDGE + .1 && Math.abs(z) < EDGE + .1) continue; let h = farTerrain(x, z); if (coast(x, z) < 0) h = Math.max(h, .05); const edge = smooth(0, 14, Math.max(Math.abs(x), Math.abs(z)) - EDGE);
  for (const p of PADS) { const d = Math.hypot(p.x - x, p.z - z); if (d < p.r + 26) h = p.y + (h - p.y) * smooth(p.r + 1, p.r + 26, d); } const o = field(x, z), w = FIELD.hw[o]; if (w) h = FIELD.y[o] + (h - FIELD.y[o]) * smooth(w + 3.5, w + 28, FIELD.d[o]); TERRAIN.h[j * xs.length + i] = h * (coast(x, z) < 0 ? edge : 1);
}
const cell = v => { let f; if (v < -EDGE) f = (v + WORLD) / CS; else if (v <= EDGE) f = CELLS + (v + EDGE) / (EDGE * 2 / 68); else f = CELLS + 68 + (v - EDGE) / CS; return clamp(f, 0, xs.length - 1.001); };
/** The raised strip in the middle of the boulevards. */
export function onMedian(x, z) { const i = Math.round((x + HALF) / PITCH), j = Math.round((z + HALF) / PITCH), a = Math.abs(x - roadLine(i)), b = Math.abs(z - roadLine(j)); return a < MEDIAN && b > MEDIAN_END && AVE_X.includes(i) || b < MEDIAN && a > MEDIAN_END && AVE_Z.includes(j); }
import { deckHeight, inHarbor, onQuay, planHarbor } from './harbor.js';
let RAMPS = []; export const setRamps = r => { RAMPS = r; };
/** Height of whatever a wheel or foot stands on. */
export function groundHeight(x, z) {
  let h; const ax = Math.abs(x), az = Math.abs(z);
  if (ax <= EDGE && az <= EDGE) { const u = ((x + HALF) % PITCH + PITCH) % PITCH, w = ((z + HALF) % PITCH + PITCH) % PITCH, e = Math.min(u - RW, PITCH - RW - u, w - RW, PITCH - RW - w); h = ax < HALF && az < HALF ? clamp(e / .12, 0, 1) * KERB : 0; if (e < 0 && onMedian(x, z)) h = KERB; }
  else { const f = cell(x), g = cell(z), i = f | 0, j = g | 0, u = f - i, w = g - j, H = TERRAIN.h, o = j * xs.length + i, n = xs.length; h = u + w < 1 ? H[o] + (H[o + 1] - H[o]) * u + (H[o + n] - H[o]) * w : H[o + n + 1] + (H[o + n] - H[o + n + 1]) * (1 - u) + (H[o + 1] - H[o + n + 1]) * (1 - w); }
  if (x < PIER.x0 && x > PIER.end && az < (x < PIER.x1 ? PIER.ew : PIER.w)) h = Math.max(h, PIER.y * Math.min(1, (PIER.x0 - x) / 14));
  if (z > EDGE && x > 30) h = Math.max(h, deckHeight(x, z));
  for (const r of RAMPS) { const dx = x - r.x, dz = z - r.z; if (dx * dx + dz * dz > 60) continue; const c = Math.cos(r.rot), s = Math.sin(r.rot), lx = dx * c - dz * s, lz = dx * s + dz * c; if (Math.abs(lx) < r.w / 2 && Math.abs(lz) < r.l / 2) h = Math.max(h, r.base + (lz / r.l + .5) * r.h); }
  return h;
}
/** True on anything paved: used for grip, dust and tyre marks. */
export const paved = (x, z) => Math.abs(x) <= EDGE && Math.abs(z) <= EDGE || coast(x, z) < 6 && coast(x, z) > -7 && (z > 0 || x < 0) || roadAt(x, z) < .4 || onQuay(x, z) || x < PIER.x0 && x > PIER.end && Math.abs(z - PIER.z) < (x < PIER.x1 ? PIER.ew : PIER.w);
export function groundNormal(x, z, out) { const e = .5; return out.set(groundHeight(x - e, z) - groundHeight(x + e, z), 2 * e, groundHeight(x, z - e) - groundHeight(x, z + e)).normalize(); }
