// dev helper: import('/tools/autotest.js') after starting the game. Drives real routes with the real physics, no drawing.
import { ROADS, PIER, groundHeight, roadAt, coast } from '/src/city/world/plan.js';
import { route, keepRight } from '/src/city/play/traffic.js';
import { JOBS } from '/src/city/play/missions.js';
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), g = window.game;
const quiet = f => { const r = g.post.render; g.post.render = () => {}; try { return f(); } finally { g.post.render = r; g.input.k.clear(); } };
export const clearRoad = () => { g.police.clear(); g.traffic.count = 0; for (const c of [...g.traffic.cars]) if (c.mode !== 'held' && c.mode !== 'parked') g.traffic.remove(c); };
/** Follow points with the keyboard; returns what happened. */
export function follow(pts, { vmax = 22, limit = 120, near = 7, stop = () => false } = {}) {
  const c = g.car; let i = 0, t = 0, hits = 0, maxOff = 0, air = 0, stuck = 0, low = 1e9, dmg0 = c.health, where = [], k = g.input.k;
  while (i < pts.length && t < limit) {
    const p = c.pos; while (i < pts.length && Math.hypot(pts[i][0] - p.x, pts[i][1] - p.z) < (i === pts.length - 1 ? Math.min(near, 4.5) : near)) i++; if (i >= pts.length || stop()) break;
    const e = wrap(Math.atan2(pts[i][0] - p.x, pts[i][1] - p.z) - c.yaw), v = c.speed; k.clear();
    if (stuck > 1.2) { k.add('KeyS'); k.add(e > 0 ? 'KeyD' : 'KeyA'); if ((stuck += 1 / 60) > 2.4) stuck = 0; }
    else { if (Math.abs(e) > .05) k.add(e > 0 ? 'KeyA' : 'KeyD'); let want = vmax * Math.max(.3, 1 - Math.abs(e) * 1.1), D = Math.hypot(pts[i][0] - p.x, pts[i][1] - p.z), q = p; for (let j = i, A = [p.x, p.z]; j < pts.length - 1 && D < 90; j++) { const B = pts[j], C = pts[j + 1], turn = Math.abs(wrap(Math.atan2(C[0] - B[0], C[1] - B[1]) - Math.atan2(B[0] - A[0], B[1] - A[1]))); if (turn > .35) want = Math.min(want, Math.sqrt((turn > 1 ? 9 : 15) ** 2 + 2 * 7 * Math.max(0, D - near))); D += Math.hypot(C[0] - B[0], C[1] - B[1]); A = B; } if (v < want) k.add('KeyW'); else if (v > want + 3) k.add('KeyS'); stuck = Math.abs(v) < .7 && t > 2 ? stuck + 1 / 60 : 0; }
    g.frame(1 / 60); t += 1 / 60; if (c.impact > 3) { hits++; if (hits % 8 === 1 && where.length < 8) where.push([p.x | 0, p.z | 0]); } const h = p.y - groundHeight(p.x, p.z); if (h > 1.2) air++; low = Math.min(low, h);
  }
  return { done: i >= pts.length, at: `${i}/${pts.length}`, sec: +t.toFixed(1), impactFrames: hits, where: where.join(' '), airFrames: air, lowest: +low.toFixed(2), damage: +(dmg0 - c.health).toFixed(1), pos: [c.pos.x | 0, +c.pos.y.toFixed(1), c.pos.z | 0], state: g.state };
}
const put = (x, z, tx, tz) => { g.toOwn?.(); g.own.place(x, z, Math.atan2(tx - x, tz - z)); g.health = 100; };
export const roads = () => quiet(() => ROADS.map(({ pts, hw }, i) => { clearRoad(); const L = pts.filter((_, k) => k % 3 === 0).map(p => [p[0], p[2]]); const one = l => { put(...l[0], ...l[2]); return follow(l.slice(2), { limit: 150 }); }; return { road: i, up: one(L), down: one(L.slice().reverse()) }; }));
export const pier = () => quiet(() => { clearRoad(); const x0 = PIER.x0 + 25; put(x0, PIER.z, x0 - 9, PIER.z); const out = follow([[PIER.x0 - 60, 0], [PIER.x1 + 5, 0], [PIER.end + 14, 0]].map(([x, z]) => [x, z + PIER.z]), { vmax: 14 }); put(PIER.x0 - 60, PIER.z, PIER.x0 - 60, PIER.z + 9); follow([[PIER.x0 - 60, PIER.z + 60]], { limit: 6 }); return { out, railSide: [g.car.pos.x | 0, +g.car.pos.y.toFixed(1), +g.car.pos.z.toFixed(1)] }; });
export const water = () => quiet(() => [[-416, 120, -690, 120], [60, 416, 60, 690], [PIER.x0 - 30, 40, PIER.x0 - 220, 60]].map(([x, z, a, b]) => { clearRoad(); put(x, z, a, b); const r = follow([[a, b]], { limit: 25 }); return { from: [x, z], end: r.pos, state: r.state, coast: +coast(g.car.pos.x, g.car.pos.z).toFixed(0) }; }));
export const jobs = (ids = JOBS.map(j => j.id)) => quiet(() => JOBS.filter(j => ids.includes(j.id)).map(j => {
  if (j.type === 'heat') { const c0 = g.save.cash; g.missions.start(j); const s = g.police.stars; g.police.clear(); g.missions.evaded(); return { id: j.id, stars: s, paid: g.save.cash - c0 }; }
  clearRoad(); const m = g.missions, cash = g.save.cash; put(j.at[0], j.at[1], j.at[0], j.at[1] - 9); let from = j.at, pts = [], raw = [];
  for (const p of j.path) { if (Math.abs(p[0]) > 372 || Math.abs(p[1]) > 372) { const [h, , s] = ROADS, e = [h.pts[0][0], h.pts[0][2]]; pts.push(...keepRight(route(...from, ...e))); const far = q => Math.hypot(q[0] - s.pts[0][0], q[2] - s.pts[0][2]); let b = h.pts.reduce((a, q, k) => far(q) < far(h.pts[a]) ? k : a, 0); pts.push(...h.pts.slice(0, b).filter((_, k) => k % 3 === 0).map(q => [q[0], q[2]]), ...s.pts.filter((_, k) => k % 3 === 0).map(q => [q[0], q[2]]), p); } else { const r = route(...from, ...p); raw.push(...(raw.length ? r.slice(1) : r)); } from = p; }
  if (raw.length) pts.push(...keepRight(raw)); // the whole path at once, so corners between checkpoints stay in lane
  m.start(j); const r = follow(pts.filter((p, i) => !i || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 1), { vmax: 27, limit: j.time + 5, near: 8, stop: () => !m.job }); return { id: j.id, ...r, paid: g.save.cash - cash, limit: j.time };
}));

/** Ram every solid box from two sides at speed; `inside` lists breaches. */
export const ram = (step = 1) => quiet(() => {
  clearRoad(); const col = g.plan.colliders.filter(c => c.x1 - c.x0 > 2.5 && c.z1 - c.z0 > 2.5), out = { boxes: col.length, runs: 0, inside: [], nan: 0 }, hit = (x, z, r = 0) => g.plan.colliders.some(c => x > c.x0 - r && x < c.x1 + r && z > c.z0 - r && z < c.z1 + r);
  for (let n = 0; n < col.length; n += step) { const c = col[n], cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2; let did = 0; for (const [sx, sz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) { if (did >= 2) break; const x = cx + sx * ((c.x1 - c.x0) / 2 + 9), z = cz + sz * ((c.z1 - c.z0) / 2 + 9); if (hit(x, z, 3) || groundHeight(x, z) < -.3) continue; did++; out.runs++; g.own.health = 100; g.health = 100; put(x, z, cx, cz); g.own.vel.set(-sx * 30, 0, -sz * 30); g.input.k.clear(); g.input.k.add('KeyW'); for (let i = 0; i < 75; i++) g.frame(1 / 60); const p = g.own.pos; if (!Number.isFinite(p.x + p.y + p.z)) out.nan++; if (p.y < c.h && p.x > c.x0 && p.x < c.x1 && p.z > c.z0 && p.z < c.z1) out.inside.push([p.x | 0, p.z | 0, c]); } }
  return out; });
/** Parked cars or walkers that start inside something solid. */
export const placed = () => { const inb = (x, z, y, r) => g.plan.colliders.find(c => y < c.h && x > c.x0 - r && x < c.x1 + r && z > c.z0 - r && z < c.z1 + r), P = g.traffic.cars.filter(c => c.mode === 'parked'); return { parked: P.length, bad: P.filter(c => inb(c.x, c.z, c.y, .7)).map(c => [c.kind, c.x | 0, c.z | 0]), peds: g.crowd.list.length, pedsBad: g.crowd.list.filter(p => inb(p.x, p.z, 0, 0)).map(p => [p.x | 0, p.z | 0]) }; };
