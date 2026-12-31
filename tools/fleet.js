/* Second bake step: public/assets/sketchfab/*.glb  ->  public/assets/city/fleet.pack + city.tex
 * Run in the dev server at /tools/fleet.html (download the sources first with scripts/sketchfab.mjs).
 * - every vehicle becomes ONE mesh + one wheel, with paint / lamp / siren parts tagged per vertex
 * - all textures go into one 1K texture array, so every model still shares a single material
 * - pedestrians get the Mixamo walk/run retargeted and baked into vertex animation tables */
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';

const log = s => { document.body.append(s + '\n'); console.log('[fleet]', s); }, V3 = THREE.Vector3;
const save = async (name, data) => { const r = await fetch(`/__bake?name=${name}`, { method: 'POST', body: data }); if (!r.ok) throw new Error(`save ${name}: ${r.status}`); log(`saved ${name} ${(data.byteLength / 1048576).toFixed(2)} MB`); };
await MeshoptSimplifier.ready;
const gltf = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('/decoders/draco/')), load = async (n, dir = 'sketchfab') => { const s = (await gltf.loadAsync(`/assets/${dir}/${n}.glb`)).scene; s.updateMatrixWorld(true); return s; };
const enc = v => Math.round(Math.sqrt(Math.min(1, Math.max(0, v))) * 255), toLin = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };

// ------------------------------------------------------------------ binary pack
const chunks = [], header = { models: {}, people: [] }; let bytes = 0;
const push = arr => { const at = bytes, u = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength); chunks.push(u); bytes += u.length; const pad = (4 - bytes % 4) % 4; if (pad) { chunks.push(new Uint8Array(pad)); bytes += pad; } return [at, arr.length]; };
const container = (head, parts, total) => { const h = new TextEncoder().encode(JSON.stringify(head)), pad = (4 - h.length % 4) % 4, out = new Uint8Array(8 + h.length + pad + total), dv = new DataView(out.buffer); dv.setUint32(0, 0x4b415051, true); dv.setUint32(4, h.length + pad, true); out.fill(32, 8, 8 + h.length + pad); out.set(h, 8); let at = 8 + h.length + pad; for (const c of parts) { out.set(c, at); at += c.length; } return out; };

// ------------------------------------------------------------------ texture array
const S = 1024, layers = [], seen = new Map(), byTex = new Map(), small = Object.assign(document.createElement('canvas'), { width: 32, height: 32 }), sx = small.getContext('2d', { willReadFrequently: true });
function info(map) {
  if (!map?.image) return null; if (byTex.has(map.source.uuid)) return byTex.get(map.source.uuid);
  sx.clearRect(0, 0, 32, 32); sx.imageSmoothingQuality = 'high'; sx.drawImage(map.image, 0, 0, 32, 32); const d = sx.getImageData(0, 0, 32, 32).data; let r = 0, g = 0, b = 0, w = 0; for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; r += toLin(d[i]) * a; g += toLin(d[i + 1]) * a; b += toLin(d[i + 2]) * a; w += a; }
  let key = ''; for (let i = 0; i < d.length; i++) key += String.fromCharCode(65 + (d[i] >> 4)); let o = seen.get(key); if (!o) seen.set(key, o = { avg: [r / w, g / w, b / w], image: map.image, layer: -1 }); byTex.set(map.source.uuid, o); return o;
}
function layerOf(map, name, m) { const o = info(map); if (!o) return -1; if (o.layer < 0) { o.layer = layers.length; layers.push({ image: o.image, name, normal: m?.normalMap?.image, rough: m?.roughnessMap?.image }); } return o.layer; }

// ------------------------------------------------------------------ geometry: pos3 nrm3 rgb3 paint rough metal kind uv2 layer
const W = 16;
/** style(name, material, centre) -> null to drop, or { paint, rough, metal, kind, color, tex:false|'avg' } */
function gather(meshes, style) {
  const out = [], v = new V3(), q = new V3(), uvv = new THREE.Vector2(), col = new THREE.Color();
  for (const o of meshes) {
    const m = [o.material].flat()[0], g = o.geometry, box = new THREE.Box3().setFromObject(o), st = style(o.name, m, box.getCenter(new V3()), box); if (!st) continue;
    const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, uv = g.attributes[m.map?.channel ? `uv${m.map.channel}` : 'uv'], nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld), flip = o.matrixWorld.determinant() < 0;
    const useTex = m.map && st.tex !== false && uv, avg = st.tex === 'avg' && m.map ? info(m.map).avg : [1, 1, 1], L = useTex && st.tex !== 'avg' ? layerOf(m.map, m.name, m) : -1; if (L >= 0) m.map.updateMatrix();
    const cnt = g.index ? g.index.count : p.count, C = st.color ?? [m.color.r * avg[0], m.color.g * avg[1], m.color.b * avg[2]];
    for (let t = 0; t < cnt; t += 3) {
      const tri = [], uvs = []; for (let k = 0; k < 3; k++) { const i = g.index ? g.index.getX(t + (flip ? 2 - k : k)) : t + (flip ? 2 - k : k); if (L >= 0) { uvv.fromBufferAttribute(uv, i).applyMatrix3(m.map.matrix); uvs.push([uvv.x, uvv.y]); } tri.push(i); }
      let du = 0, dv = 0; if (L >= 0) { du = Math.floor(Math.min(...uvs.map(a => a[0])) + .001); dv = Math.floor(Math.min(...uvs.map(a => a[1])) + .001); if (Math.abs(du) < 3 && Math.abs(dv) < 3 && Math.max(...uvs.flat()) < 6) du = dv = 0; }
      for (let k = 0; k < 3; k++) { const i = tri[k]; v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); q.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); let r = C[0], gg = C[1], b = C[2]; if (c && !st.color) { r *= c.getX(i); gg *= c.getY(i); b *= c.getZ(i); } const kd = typeof st.kind === 'function' ? st.kind(v) : st.kind ?? 0; out.push(v.x, v.y, v.z, q.x, q.y, q.z, r, gg, b, st.paint ?? 0, st.rough ?? m.roughness, st.metal ?? 0, kd, L >= 0 ? Math.max(-7.9, Math.min(7.9, uvs[k][0] - du)) : 0, L >= 0 ? Math.max(-7.9, Math.min(7.9, uvs[k][1] - dv)) : 0, L); }
    }
  }
  return new Float32Array(out);
}
function weld(raw) {
  const map = new Map(), verts = [], idx = new Uint32Array(raw.length / W);
  for (let i = 0; i < idx.length; i++) { const o = i * W, R = (k, s) => Math.round(raw[o + k] * s); const key = `${R(0, 2000)},${R(1, 2000)},${R(2, 2000)},${R(3, 5)},${R(4, 5)},${R(5, 5)},${enc(raw[o + 6]) >> 3},${enc(raw[o + 7]) >> 3},${enc(raw[o + 8]) >> 3},${raw[o + 9]},${raw[o + 12]},${R(13, 1024)},${R(14, 1024)},${raw[o + 15]}`; let id = map.get(key); if (id === undefined) { id = verts.length / W; map.set(key, id); for (let k = 0; k < W; k++) verts.push(raw[o + k]); } idx[i] = id; }
  return { v: new Float32Array(verts), idx };
}
function simplify({ v, idx }, tris, err, uvw = .8) {
  const n = v.length / W, pos = new Float32Array(n * 3), at = new Float32Array(n * 5); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { pos[i * 3 + k] = v[i * W + k]; at[i * 5 + k] = v[i * W + 3 + k]; } at[i * 5 + 3] = v[i * W + 13]; at[i * 5 + 4] = v[i * W + 14]; }
  const target = Math.min(idx.length, Math.floor(tris) * 3); if (target >= idx.length) return idx; let [r] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, at, 5, [.3, .3, .3, uvw, uvw], null, target, err, ['Prune']);
  if (uvw < 1 && r.length > target * 1.5) [r] = MeshoptSimplifier.simplifySloppy(r, pos, 3, null, target, .25); return r;
}
function packLod(v, idx, scale, c) {
  const used = new Map(), order = [], ix = new Uint32Array(idx.length); idx.forEach((id, i) => { let t = used.get(id); if (t === undefined) { t = order.length; used.set(id, t); order.push(id); } ix[i] = t; });
  const n = order.length, p = new Int16Array(n * 4), nr = new Int8Array(n * 4), col = new Uint8Array(n * 4), pbr = new Uint8Array(n * 4), tx = new Int16Array(n * 4);
  order.forEach((id, i) => { const o = id * W; for (let k = 0; k < 3; k++) { p[i * 4 + k] = Math.round((v[o + k] - c[k]) / scale * 32767); nr[i * 4 + k] = Math.round(v[o + 3 + k] * 127); col[i * 4 + k] = enc(v[o + 6 + k]); } col[i * 4 + 3] = v[o + 9] * 255; pbr[i * 4] = v[o + 10] * 255; pbr[i * 4 + 1] = v[o + 11] * 255; pbr[i * 4 + 2] = v[o + 12]; tx[i * 4] = Math.round(v[o + 13] / 8 * 32767); tx[i * 4 + 1] = Math.round(v[o + 14] / 8 * 32767); tx[i * 4 + 2] = v[o + 15] + 1; });
  const I = n < 65536 ? new Uint16Array(ix) : ix; return { p: push(p), n: push(nr), c: push(col), m: push(pbr), t: push(tx), i: push(I), wide: I instanceof Uint32Array, tris: ix.length / 3 };
}
function bakeGeometry(name, raw, lods, extra = {}) {
  if (!raw.length) throw new Error(name + ' is empty'); const w = weld(raw), mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < w.v.length; i += W) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], w.v[i + k]); mx[k] = Math.max(mx[k], w.v[i + k]); }
  const c = mn.map((a, k) => (a + mx[k]) / 2), scale = Math.max(...mn.map((a, k) => (mx[k] - a) / 2)), out = lods.map(([t, e, u]) => packLod(w.v, simplify(w, t, e, u), scale, c)); header.models[name] = { scale, center: c, min: mn, max: mx, lods: out, ...extra };
  log(`${name}: ${raw.length / W / 3} -> ${out.map(l => l.tris).join(' / ')} tris  size ${mn.map((a, k) => (mx[k] - a).toFixed(1)).join(' x ')}`);
}
const meshesOf = (s, f = () => true) => { const l = []; s.traverse(o => o.isMesh && f(o) && l.push(o)); return l; };
const move = (raw, f) => { const v = new V3(), n = new V3(); for (let i = 0; i < raw.length; i += W) { v.set(raw[i], raw[i + 1], raw[i + 2]); n.set(raw[i + 3], raw[i + 4], raw[i + 5]); f(v, n); raw.set([v.x, v.y, v.z, n.x, n.y, n.z], i); } return raw; };

// ------------------------------------------------------------------ vehicles
const CARS = { sedan: 5.0, saloon: 4.5, hatch: 4.05, suv: 4.35, pickup: 4.75, taxi: 5.1, police: 5.2, policesuv: 4.6, van: 5.0, ambulance: 5.4, truck: 5.9, muscle: 4.85, cheetah: 4.5, super: 4.5, tuner: 4.6, compact: 2.75, offroad: 5.0 }, CARS2 = { duke: 5.1, wagon: 4.95, eighty: 5.15, elcamo: 5.1, boxtruck: 6.1, stinger: 4.45, lasley: 3.2, duntov: 4.5, tozzo: 4.5, riverside: 4.9, bokaroo: 4.1, armored: 6.6, towtruck: 6.0, rancher: 4.9, hotrod: 4.1, doutrive: 4.85, carter: 5.1, exterminator: 4.7, tiara: 4.25 };
function carStyle(name, m, c) {
  if (/suspension|interior|steering|caliper|badge|(trunk|hood|reardoor)\w*_inner|trunk_door_inner|_np_|plates?_misk/i.test(name) && !/numberplate|NP_|_np_/i.test(name)) return null;
  if (/wh(ee|el)l/i.test(name)) return null;
  if (/numberplate|NP_Stock|_np_/i.test(name)) return { rough: .5, plate: 1 };
  if (/lightbar/i.test(name)) return /glass/i.test(name) ? { rough: .15, kind: v => v.x > c.x ? 16 : 17 } : { rough: .5 };
  if (/beacon/i.test(name)) return { rough: .4, kind: 5 };
  if (/headlights?_panels/i.test(name)) return { paint: 1, color: [1, 1, 1], rough: .28, metal: .35 };
  if (/headlight/i.test(name)) return { rough: .1, kind: 1 };
  if (/brakelight|taillight|backlight/i.test(name)) return { rough: .12, kind: 2 };
  if (/blinker/i.test(name)) return { rough: .15, kind: 3 };
  if (/reverse/i.test(name)) return { rough: .15 };
  if (/glass|windshield|Body_(Passanger|Driver)/i.test(name)) return { color: [.012, .016, .02], tex: false, rough: .04, kind: 9 }; // kind 9: the shader draws seats and a driver behind it
  if (/bodymat|\d_Body$/i.test(m.name)) return m.map ? { rough: .28, metal: .12 } : { paint: 1, color: [1, 1, 1], rough: .28, metal: .35 };
  return { rough: .55, metal: .15 };
}
async function vehicle(name, length, dir) {
  const s = await load(name, dir), all = meshesOf(s), cen = re => { const b = new THREE.Box3(); all.filter(o => re.test(o.name)).forEach(o => b.expandByObject(o)); return b.isEmpty() ? null : b.getCenter(new V3()); };
  const wheels = all.filter(o => /wh(ee|el)l/i.test(o.name) && !/steering/i.test(o.name)), wb = wheels.map(o => new THREE.Box3().setFromObject(o)), wc = wb.map(b => b.getCenter(new V3())), front = cen(/headlight/i), rear = cen(/brakelight|taillight|backlight/i);
  const mid = wc.reduce((a, b) => a.add(b), new V3()).divideScalar(wc.length), f = front.clone().sub(rear).setY(0).normalize(), yaw = Math.round(Math.atan2(f.x, f.z) / (Math.PI / 2)) * Math.PI / 2, rot = new THREE.Matrix4().makeRotationY(-yaw);
  let raw = gather(all, carStyle); const r3 = new THREE.Matrix3().setFromMatrix4(rot), box = new THREE.Box3(); move(raw, (v, n) => { v.sub(mid).applyMatrix4(rot); n.applyMatrix3(r3); box.expandByPoint(v); });
  const k = length / (box.max.z - box.min.z), zc = (box.max.z + box.min.z) / 2, hubs = wc.map(c => c.clone().sub(mid).applyMatrix4(rot)); hubs.forEach(h => { h.z -= zc; h.multiplyScalar(k); });
  const i0 = hubs.findIndex(h => h.x > 0 && h.z > 0), rad = Math.max(wb[i0].max.y - wb[i0].min.y) / 2 * k, y0 = hubs[i0].y, zf = Math.max(...hubs.map(h => h.z)), zr = Math.min(...hubs.map(h => h.z));
  move(raw, v => { v.z -= zc; v.multiplyScalar(k); v.y += rad - y0; });
  { // where the heads go: stored in the unused roughness (z) and metalness (y) bytes of the glass, relative to the model centre
    let y0 = 1e9, y1 = -1e9, zm = -1e9, lo = 1e9, hi = -1e9; for (let i = 0; i < raw.length; i += W) { lo = Math.min(lo, raw[i + 1]); hi = Math.max(hi, raw[i + 1]); if (raw[i + 12] === 9) { y0 = Math.min(y0, raw[i + 1]); y1 = Math.max(y1, raw[i + 1]); zm = Math.max(zm, raw[i + 2]); } }
    const hy = y0 + (y1 - y0) * .52 - (lo + hi) / 2, hz = zm - Math.min(1.5, .75 + (y1 - y0) * .95); if (zm > -1e8) { for (let i = 0; i < raw.length; i += W) if (raw[i + 12] === 9) { raw[i + 10] = Math.min(1, Math.max(0, hz / 5 + .5)); raw[i + 11] = Math.min(1, Math.max(0, hy / 1.5)); } log(`   driver head y ${hy.toFixed(2)} z ${hz.toFixed(2)}`); }
  }
  const wheel = gather([wheels[i0]], () => ({ rough: .55, metal: .25 })), c0 = wc[i0].clone(); move(wheel, (v, n) => { v.sub(c0).applyMatrix4(rot).multiplyScalar(k); n.applyMatrix3(r3); });
  bakeGeometry(name, raw, [[11000, .006], [2600, .04], [650, .15]], { hub: { x: Math.abs(hubs[i0].x), y: rad, zf, zr, r: rad } }); bakeGeometry(name + '_wheel', wheel, [[1200, .01], [150, .2]]);
  log(`   hub x ${hubs[i0].x.toFixed(2)} r ${rad.toFixed(2)} zf ${zf.toFixed(2)} zr ${zr.toFixed(2)} scale ${k.toFixed(2)} wheels ${wheels.length}`);
}

// ------------------------------------------------------------------ buildings and set pieces
/** Fire escapes share the facade texture. Anything standing proud of the main wall plane is ironwork, not a lit window. */
function darkIron(raw) {
  for (const [ax, sg] of [[0, 1], [0, -1], [2, 1], [2, -1]]) {
    const area = new Map(), mid = t => (raw[t + ax] + raw[t + W + ax] + raw[t + 2 * W + ax]) / 3 * sg; for (let t = 0; t < raw.length; t += W * 3) { if (raw[t + 3 + ax] * sg < .9) continue; const e = [0, 1, 2].map(k => raw[t + W + k] - raw[t + k]), f = [0, 1, 2].map(k => raw[t + 2 * W + k] - raw[t + k]), A = Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]), k = Math.round(mid(t) / .15); area.set(k, (area.get(k) ?? 0) + A); }
    if (!area.size) continue; const plane = [...area].sort((a, b) => b[1] - a[1])[0][0] * .15; for (let t = 0; t < raw.length; t += W * 3) if (mid(t) > plane + .22) for (let k = 0; k < 3; k++) raw[t + k * W + 12] = 0;
  } return raw;
}
const wall = (name, m) => /masked/i.test(m.name) ? { rough: .6, metal: .3 } : { rough: .82, paint: /FlatFacade/.test(name) ? 1 : 0, kind: /concrete|wall_1|trim_FLR/i.test(m.name) ? 0 : 7 };
const recentre = (raw, y = null) => { const b = new THREE.Box3(); move(raw, v => b.expandByPoint(v)); const c = b.getCenter(new V3()); move(raw, v => { v.x -= c.x; v.z -= c.z; if (y !== null) v.y -= b.min.y - y; }); return raw; };
/** Footprint as slabs [x0,x1,z0,z1,h] in two height bands: colliders, baked shadows and occluders follow the real outline. */
function slabs(raw, n = 7) {
  let H = 0, X0 = 1e9, X1 = -1e9; for (let i = 0; i < raw.length; i += W) { H = Math.max(H, raw[i + 1]); X0 = Math.min(X0, raw[i]); X1 = Math.max(X1, raw[i]); }
  const cut = H > 40 ? H * .38 : H, out = [], dx = (X1 - X0) / n;
  for (const [y0, y1] of H > 40 ? [[0, cut], [cut, H]] : [[0, H]]) {
    const st = Array.from({ length: n }, () => [1e9, -1e9, 0]); for (let t = 0; t < raw.length; t += W * 3) { const P = [0, 1, 2].map(k => [raw[t + k * W], raw[t + k * W + 1], raw[t + k * W + 2]]); if (Math.max(...P.map(p => p[1])) < y0 + .5 || Math.min(...P.map(p => p[1])) > y1 - .5) continue;
      for (let a = 0; a <= 8; a++) for (let b = 0; a + b <= 8; b++) { const f = a / 8, g = b / 8, h = 1 - f - g, q = k => P[0][k] * f + P[1][k] * g + P[2][k] * h, y = q(1); if (y < y0 || y > y1) continue; const c = st[Math.max(0, Math.min(n - 1, Math.floor((q(0) - X0) / dx)))], z = q(2); c[0] = Math.min(c[0], z); c[1] = Math.max(c[1], z); c[2] = Math.max(c[2], y); } }
    let run = null; st.forEach((c, i) => { if (c[1] - c[0] < 1) { run = null; return; } if (run && Math.abs(run[2] - c[0]) < 1.6 && Math.abs(run[3] - c[1]) < 1.6 && Math.abs(run[4] - c[2]) < 4) { run[1] = X0 + (i + 1) * dx; run[2] = Math.min(run[2], c[0]); run[3] = Math.max(run[3], c[1]); run[4] = Math.max(run[4], c[2]); } else out.push(run = [X0 + i * dx, X0 + (i + 1) * dx, c[0], c[1], c[2]]); });
  }
  return out.map(b => b.map(v => +v.toFixed(2)));
}
const WANT = /^(Downtown_(Flatiron_1|ModernOffice_(1|1_B|4|5|5_B)|ClassicOffice_1|BrownstoneOffice_1|Residential_[234]|Brutal_1)|Brownstone_(FlatFacade_(1|2|3|5|6|9|9_C)|Lowrise_1(_[BC])?))$/;
async function buildings() {
  for (const file of ['downtown', 'brownstone']) { const s = await load(file), groups = new Map(); for (const o of meshesOf(s)) { const k = /^((?:Downtown|Brownstone)_[A-Za-z]+_\d+(?:_[BC](?=_))?)/.exec(o.name)?.[1]; if (k && WANT.test(k)) { if (!groups.has(k)) groups.set(k, []); groups.get(k).push(o); } } for (const [k, l] of groups) { const raw = recentre(gather(l, wall)), n = raw.length / W / 3; if (/FlatFacade/.test(k)) darkIron(raw); bakeGeometry('b_' + k.replace(/^(D|B)\w*?_/, '$1_'), raw, n < 4500 ? [[n, 0]] : [[n, 0], [n * .3, .02, 6]], { ...(/FlatFacade|Lowrise/.test(k) ? { dist: [170], far: true } : {}), slabs: slabs(raw) }); } }
  { const s = await load('tower'), raw = recentre(gather(meshesOf(s), (n, m) => /interior/i.test(m.name) ? null : /emm/i.test(m.name) ? { rough: .4, kind: 5 } : /glass/i.test(m.name) ? { rough: .2, metal: .5, kind: 7 } : { rough: .7 }), 0); bakeGeometry('b_tower', raw, [[26000, .001], [6000, .02, 6]], { slabs: slabs(raw) }); }
  { const s = await load('gas'), keep = /sign|fuel_pump|plaster|roof_tiles|metalplates|brick|concrete|asphalt$|door|refriger/i, bb = o => new THREE.Box3().setFromObject(o), all = meshesOf(s, o => { const c = bb(o).getCenter(new V3()), z = bb(o).getSize(new V3()); return c.x > -12 && c.x < 28 && c.z > -30 && c.z < 14 && Math.max(z.x, z.z) < 34 && bb(o).max.y > 0 && !/^(Trees|Road|Ground|Decal|Grass|AsphaltDam|Cereal|Frying|Metal_03)/i.test(o.name) && !/food/i.test(o.name); }), G = new THREE.Box3(); all.forEach(o => G.union(bb(o))); const g = G.getCenter(new V3());
    const raw = gather(all, (n, m) => /^glass/i.test(m.name) ? { color: [.03, .05, .06], tex: false, rough: .05 } : /light/i.test(m.name) ? { color: [1, .96, .86], tex: false, kind: 6 } : /sign/i.test(m.name) ? { rough: .4, kind: 5 } : { rough: .75, tex: keep.test(m.name) ? undefined : 'avg' }); move(raw, v => { v.x -= g.x; v.z -= g.z; });
    const sol = re => { const m = new Map(); all.filter(o => re.test(o.name)).forEach(o => { const k = /^6twelve/.test(o.name) ? 'shop' : o.name, b = m.get(k) ?? new THREE.Box3(); m.set(k, b.union(bb(o))); }); return [...m.values()].map(b => [b.min.x - g.x, b.max.x - g.x, b.min.z - g.z, b.max.z - g.z, b.max.y].map(v => +v.toFixed(2))); };
    bakeGeometry('gas', raw, [[24000, .001], [3000, .05]], { slabs: sol(/^6twelve|bathrooms|fuel_pump|dispenser|pillar/i) }); log('   solids ' + JSON.stringify(header.models.gas.slabs)); }
  { const s = await load('ferris'), lit = { rough: .45, metal: .3, kind: 5 }, w = meshesOf(s, o => /^wheel/i.test(o.name)), cab = meshesOf(s, o => /^polySurface/i.test(o.name)), rest = meshesOf(s, o => !/^(wheel|polySurface|plane)/i.test(o.name)), hub = new THREE.Box3(); w.forEach(o => hub.expandByObject(o)); const c = hub.getCenter(new V3()), R = hub.getSize(new V3()), k = 34 / Math.max(R.x, R.y, R.z), thin = R.x < R.z ? Math.PI / 2 : 0, g = new THREE.Box3(); rest.forEach(o => g.expandByObject(o)); const M = new THREE.Matrix4().makeRotationY(thin), N = new THREE.Matrix3().setFromMatrix4(M), to = o => (v, n) => { v.sub(o).multiplyScalar(k).applyMatrix4(M); n.applyMatrix3(N); };
    bakeGeometry('ferris_wheel', move(gather(w, () => lit), to(c)), [[4868, .001], [1600, .05]]); const base = c.clone().setY(g.min.y); bakeGeometry('ferris_base', move(gather(rest, () => ({ rough: .6, metal: .2 })), to(base)), [[4500, .003], [800, .08]]);
    const pos = cab.map(o => new THREE.Box3().setFromObject(o)), P = pos.map(b => { const v = b.getCenter(new V3()); v.y = b.max.y; return v.sub(c).multiplyScalar(k).applyMatrix4(M); }), t = pos[0].getCenter(new V3()); t.y = pos[0].max.y; bakeGeometry('ferris_cabin', move(gather([cab[0]], () => lit), to(t)), [[900, .02], [200, .1]]); header.models.ferris_wheel.hang = P.map(v => [v.x, v.y]); header.models.ferris_base.axle = (c.y - g.min.y) * k; log(`   ferris axle ${header.models.ferris_base.axle.toFixed(1)} cabins ${P.length}`); }
  { const s = await load('heli'), rotor = /^(Propeller_2)/i, tail = /^Propeller_Palette/i, all = meshesOf(s), b = new THREE.Box3(); all.filter(o => !rotor.test(o.name)).forEach(o => b.expandByObject(o)); const z = b.getSize(new V3()), k = 11 / Math.max(z.x, z.z), c = b.getCenter(new V3()), tb = new THREE.Box3(); all.filter(o => tail.test(o.name)).forEach(o => tb.expandByObject(o)); const t = tb.getCenter(new V3()).sub(c), yaw = Math.atan2(-t.x, -t.z), snap = Math.round(yaw / (Math.PI / 2)) * Math.PI / 2, M = new THREE.Matrix4().makeRotationY(-snap), N = new THREE.Matrix3().setFromMatrix4(M), to = o => (v, n) => { v.sub(o).multiplyScalar(k).applyMatrix4(M); n.applyMatrix3(N); }, base = c.clone().setY(b.min.y), st = () => ({ rough: .3, metal: .2, tex: undefined });
    const part = (name, re, l) => { const q = new THREE.Box3(), m = all.filter(o => re.test(o.name)); m.forEach(o => q.expandByObject(o)); const o = q.getCenter(new V3()); bakeGeometry(name, move(gather(m, st), to(o)), [[l, .001]]); header.models[name].at = o.clone().sub(base).multiplyScalar(k).applyMatrix4(M).toArray(); }; bakeGeometry('heli', move(gather(all.filter(o => !rotor.test(o.name) && !tail.test(o.name)), st), to(base)), [[4000, .001], [500, .05]]); part('heli_rotor', rotor, 500); part('heli_tail', tail, 500); log('   rotor at ' + header.models.heli_rotor.at.map(v => v.toFixed(1)) + ' tail at ' + header.models.heli_tail.at.map(v => v.toFixed(1))); }
}

// ------------------------------------------------------------------ realistic set: refined in Blender (tools/refine.py) or used straight from a set
const TINTED = /^(bungalow|farmhouse)$/, DIR = 'realistic/refined';
async function realistic() {
  const lods = n => n < 1600 ? [[n, 0]] : [[n, 0], [n * .22, .03, 3]];
    for (const n of ['banktower', 'midrise', 'slab', 'laloft', 'wamu', 'villa1', 'villa2', 'villa3', 'mansion', 'estate', 'bungalow', 'farmhouse', 'raised', 'motel', 'motelrow', 'liquor', 'firehouse', 'brickshop', 'cornershop', 'delirow', 'hirise', ...Array.from({ length: 10 }, (_, i) => `tower${i + 1}`)]) {
    const s = await load(n, DIR), glassy = /^(tower|bank)/.test(n), raw = recentre(gather(meshesOf(s), (o, m) => n === 'motel' && /light/.test(m.name) ? { rough: .4, kind: 5 } : { kind: glassy ? 8 : 7, paint: TINTED.test(n) ? 1 : 0 }), 0);
    bakeGeometry('r_' + n, raw, lods(raw.length / W / 3), { ...(raw.length / W / 3 > 3500 && n !== 'laloft' ? { dist: [70, 150], far: true } : {}), slabs: slabs(raw, n === 'villa1' || n === 'villa2' || n === 'villa3' ? 9 : 7) });
  }
  { const s = await load('rural', 'realistic'), groups = new Map(); s.traverse(o => { if (!o.isMesh) return; let k; for (let q = o; q && !k; q = q.parent) k = /Rural_([A-Za-z]+_\d+)/.exec(q.name)?.[1]; if (k) (groups.get(k) ?? groups.set(k, []).get(k)).push(o); }); for (const [k, l] of groups) { const raw = recentre(gather(l, () => ({ kind: 7, paint: /StoreSmall/.test(k) ? 1 : 0 })), 0); bakeGeometry('r_' + k, raw, [[raw.length / W / 3, 0]], { slabs: slabs(raw, 5) }); } }
  const prop = async (file, out, size, budget, style, pick = () => true) => { const s = await load(file, 'realistic'), raw = recentre(gather(meshesOf(s, pick), style), 0), b = new THREE.Box3(); move(raw, v => b.expandByPoint(v)); const z = b.getSize(new V3()), turn = z.x > z.z, k = size / Math.max(z.x, z.z); move(raw, (v, n) => { v.multiplyScalar(k); if (!turn) { v.set(v.z, v.y, -v.x); n.set(n.z, n.y, -n.x); } }); bakeGeometry(out, raw, budget); };
  await prop('container', 'container', 6.1, [[1400, .02], [160, .2]], () => ({ paint: 1 })); await prop('dumpster', 'dumpster', 2.1, [[1300, .02], [200, .15]], () => ({}), o => /_01_0$/.test(o.name)); await prop('barriers', 'sawhorse', 2.4, [[136, 0], [80, .1]], () => ({ rough: .7 }), o => /^Wooden/.test(o.name)); await prop('barriers', 'jersey', 3.3, [[68, 0], [40, .1]], () => ({ rough: .9 }), o => /^Cement/.test(o.name)); await prop('barriers', 'fence', 2.3, [[1500, .02], [240, .2]], () => ({ rough: .45, metal: .6 }), o => /^Metal/.test(o.name)); await prop('roadsign', 'roadsign', 15, [[860, 0], [240, .08]], () => ({}));
}

// ------------------------------------------------------------------ trees: bark + leaf cards, own 512 texture array
const treeLayers = [];
/** Split a triangle soup into connected pieces (leaf cards or fronds). */
function islands(raw) {
  const n = raw.length / W / 3, par = Int32Array.from({ length: n }, (_, i) => i), find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }, seen = new Map();
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { const o = (t * 3 + k) * W, key = `${Math.round(raw[o] * 500)},${Math.round(raw[o + 1] * 500)},${Math.round(raw[o + 2] * 500)}`, q = seen.get(key); if (q === undefined) seen.set(key, t); else par[find(t)] = find(q); }
  const m = new Map(); for (let t = 0; t < n; t++) { const r = find(t); (m.get(r) ?? m.set(r, []).get(r)).push(t); } return [...m.values()];
}
const flat = (w, ix) => { const o = new Float32Array(ix.length * W); ix.forEach((id, i) => o.set(w.v.subarray(id * W, id * W + W), i * W)); return o; };
/** Bring foliage to a triangle budget: simplify the cards, then drop some and enlarge the rest so the crown stays full. */
function foliage(raw, budget) {
  if (raw.length / W / 3 > budget) { const w = weld(raw), ix = simplify(w, budget, .08, .5 + .5); raw = flat(w, ix); }
  const isl = islands(raw), total = raw.length / W / 3; if (total <= budget * 1.15) return raw; const keep = budget / total, grow = Math.min(1.9, Math.sqrt(1 / keep)), out = []; let acc = 0;
  isl.sort((a, b) => a[0] * 7919 % 1009 - b[0] * 7919 % 1009); for (const l of isl) { acc += keep; if (acc < 1) continue; acc -= 1; const c = [0, 0, 0]; for (const t of l) for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) c[a] += raw[(t * 3 + k) * W + a] / l.length / 3; for (const t of l) for (let k = 0; k < 3; k++) { const v = [...raw.subarray((t * 3 + k) * W, (t * 3 + k + 1) * W)]; for (let a = 0; a < 3; a++) v[a] = c[a] + (v[a] - c[a]) * grow; out.push(...v); } }
  return new Float32Array(out);
}
/** A slim trunk rebuilt as a clean 7-sided tube along its own centre line; the simplifier tears it apart at this budget. */
function tube(B, rings = 8, n = 7) {
  let y0 = 1e9, y1 = -1e9; for (let i = 0; i < B.length; i += W) { y0 = Math.min(y0, B[i + 1]); y1 = Math.max(y1, B[i + 1]); } const R = [], out = [], span = (y1 - y0) / rings; let L = 0;
  for (let k = 0; k <= rings; k++) { const y = y0 + span * k, s = [0, 0, 0]; const near = []; for (let i = 0; i < B.length; i += W) if (Math.abs(B[i + 1] - y) < span * .5) { near.push(i); s[0] += B[i]; s[1] += B[i + 2]; s[2]++; if (k === rings >> 1) L = B[i + 15]; } const c = s[2] ? [s[0] / s[2], s[1] / s[2]] : [R[k - 1].x, R[k - 1].z]; R.push({ y, x: c[0], z: c[1], r: near.length ? Math.min(.45, near.reduce((a, i) => a + Math.hypot(B[i] - c[0], B[i + 2] - c[1]), 0) / near.length) : R[k - 1].r }); }
  const v = (k, a) => { const q = R[k], t = a / n * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); return [q.x + c * q.r, q.y, q.z + s * q.r, c, 0, s, 1, 1, 1, 0, .9, 0, 0, a / n, k * .9, L]; };
  for (let k = 0; k < rings; k++) for (let a = 0; a < n; a++) out.push(...v(k, a), ...v(k + 1, a), ...v(k + 1, a + 1), ...v(k, a), ...v(k + 1, a + 1), ...v(k, a + 1)); log('   tube r ' + R.map(q => q.r.toFixed(2)).join(' ')); return new Float32Array(out);
}
async function trees() {
  header.trees = {};
  const SPEC = [['fan', 'palmfan', 11, [[2300, 420], [620, 60]], /leaf/i], ['tall1', 'palmtall', 17, [[420, 420], [420, 190]], /frond/i, /^PALMLOW_/], ['tall2', 'palmtall', 19, [[420, 420], [420, 190]], /frond/i, /^PALMLOW3_/], ['date', 'palmdate', 9.5, [[2600, 420], [700, 60]], /leaf/i], ['oak', 'oak', 9, [[1024, 900], [420, 110]], /leaf/i], ['cypress', 'cypress', 10, [[1700, 160], [420, 0]], /sided/i], ['shade', 'shade', 11, [[1024, 500], [420, 80]], /leaf/i], ['bush', 'bush', .95, [[320, 0], [90, 0]], /leaf/i]];
  for (const [name, file, H, lods, leafy, pick] of SPEC) {
    const s = await load(file, 'realistic'), all = meshesOf(s, o => !pick || pick.test(o.name)), mats = new Map(), bark = [], leaf = [];
    for (const o of all) { const m = [o.material].flat()[0], isLeaf = leafy.test(m.name); if (!m.map && !isLeaf && file === 'cypress') { continue; } const key = file + m.name; let L = treeLayers.findIndex(t => t.key === key); if (L < 0) L = treeLayers.push({ key, image: m.map?.image, leaf: isLeaf }) - 1; const raw = gather([o], () => ({ tex: false, color: [1, 1, 1] })), g = o.geometry, uv = g.attributes[m.map?.channel ? `uv${m.map.channel}` : 'uv'], flip = o.matrixWorld.determinant() < 0, q = new THREE.Vector2(), n = raw.length / W; m.map?.updateMatrix();
      for (let i = 0; i < n; i++) { const t = i - i % 3, k = t + (flip ? 2 - i % 3 : i % 3), id = g.index ? g.index.getX(k) : k; q.fromBufferAttribute(uv, id); if (m.map) q.applyMatrix3(m.map.matrix); raw[i * W + 13] = q.x; raw[i * W + 14] = q.y; raw[i * W + 15] = L; } for (let t = 0; t < n; t += 3) for (const c of [13, 14]) { const f = Math.floor(Math.min(raw[t * W + c], raw[(t + 1) * W + c], raw[(t + 2) * W + c]) + .001); for (let k = 0; k < 3; k++) raw[(t + k) * W + c] = Math.max(-7.9, Math.min(7.9, raw[(t + k) * W + c] - f)); } (isLeaf ? leaf : bark).push(raw); }
    const join = l => { const o = new Float32Array(l.reduce((a, b) => a + b.length, 0)); let at = 0; for (const x of l) { o.set(x, at); at += x.length; } return o; }, B = join(bark), F = join(leaf), box = new THREE.Box3(); for (const r of [B, F]) move(r, v => box.expandByPoint(v)); const k = H / (box.max.y - box.min.y), base = new THREE.Box3(); move(B, v => { if (v.y < box.min.y + (box.max.y - box.min.y) * .08) base.expandByPoint(v); }); const c = (base.isEmpty() ? box : base).getCenter(new V3());
    for (const r of [B, F]) move(r, v => { v.x -= c.x; v.z -= c.z; v.y -= box.min.y; v.multiplyScalar(k); }); if (/^tall/.test(name)) move(B, (v, n) => { v.x += n.x * .1; v.z += n.z * .1; }); // the street palms had trunks like broomsticks
      const fb = new THREE.Box3(); move(F, v => fb.expandByPoint(v)); const mid = fb.getCenter(new V3()), sz = fb.getSize(new V3());
      const out = lods.map(([nf, nb], li) => { const parts = [foliage(F, nf)]; if (li && /^tall/.test(name)) parts.push(tube(B)); else if (nb) { const w = weld(B); parts.push(flat(w, simplify(w, nb, .15))); } const r = join(parts), nF = parts[0].length / W;
      for (let i = 0; i < r.length / W; i++) { const o = i * W, l = i < nF; if (l) { const d = new V3((r[o] - mid.x) / sz.x, (r[o + 1] - mid.y + sz.y * .22) / sz.y, (r[o + 2] - mid.z) / sz.z).normalize(), n = new V3(r[o + 3], r[o + 4], r[o + 5]); if (n.dot(d) < 0) n.negate(); n.multiplyScalar(.45).addScaledVector(d, .75).normalize(); r.set([n.x, n.y, n.z], o + 3); } r[o + 9] = l ? Math.min(1, .25 + Math.hypot((r[o] - mid.x) / sz.x, (r[o + 2] - mid.z) / sz.z) * 1.4) : 0; } return r; });
    const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (const r of out) for (let i = 0; i < r.length; i += W) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], r[i + a]); mx[a] = Math.max(mx[a], r[i + a]); } const cc = mn.map((a, i) => (a + mx[i]) / 2), scale = Math.max(...mn.map((a, i) => (mx[i] - a) / 2));
    header.trees[name] = { scale, center: cc, min: mn, max: mx, lods: out.map(r => { const w = weld(r); return packLod(w.v, w.idx, scale, cc); }) }; log(`tree ${name}: bark ${B.length / W / 3} leaf ${F.length / W / 3} -> ${header.trees[name].lods.map(l => l.tris).join(' / ')} tris, ${mn.map((a, i) => (mx[i] - a).toFixed(1)).join(' x ')}`);
  }
}
async function treeTextures() {
  const D = 512, x = Object.assign(document.createElement('canvas'), { width: D, height: D }).getContext('2d', { willReadFrequently: true }), parts = [], head = { size: D, layers: [] }; let at = 0; x.imageSmoothingQuality = 'high';
  for (const l of treeLayers) { x.clearRect(0, 0, D, D); if (l.image) x.drawImage(l.image, 0, 0, D, D); else { x.fillStyle = '#5d4b3a'; x.fillRect(0, 0, D, D); }
    if (l.leaf) { const im = x.getImageData(0, 0, D, D), d = im.data; let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 90) { d[i] = r / n; d[i + 1] = g / n; d[i + 2] = b / n; d[i + 3] = Math.max(1, d[i + 3]); } x.putImageData(im, 0, 0); }
    const u = new Uint8Array(await (await new Promise(q => x.canvas.toBlob(q, 'image/webp', .85))).arrayBuffer()); head.layers.push({ name: l.key, at, n: u.length }); parts.push(u); at += u.length; }
  log('tree layers: ' + treeLayers.map(l => l.key).join(', ')); await save('trees.tex', container(head, parts, at));
}

// ------------------------------------------------------------------ pedestrians: retarget Mixamo clips by world-space rotation deltas
const BONES = [[/^(mixamorig:?)?hips/, 'Hips'], [/^(mixamorig:?)?spine2|^upperchest/, 'Spine2'], [/^(mixamorig:?)?spine_?1|^spine1/, 'Spine1'], [/^(mixamorig:?)?spine/, 'Spine'], [/^chest/, 'Chest'], [/neck/, 'Neck'], [/^(mixamorig:?)?head(?!top)/, 'Head']];
const LIMB = [[/shoulder|clavicle/, 'Shoulder'], [/forearm|lower_?arm/, 'ForeArm'], [/upper_?arm|leftarm|rightarm/, 'Arm'], [/upleg|upper_?leg/, 'UpLeg'], [/lower_?leg|leftleg|rightleg/, 'Leg'], [/foot/, 'Foot'], [/toe/, 'ToeBase'], [/hand(?!.*(thumb|index|middle|ring|pinky))/, 'Hand']];
/** Renderpeople (rp_name_..._upperarm_l) and Character Creator (CC_Base_L_Upperarm) names -> plain ones. */
const plain = n => n.replace(/^rp_.*?_(?=(hip|spine|neck|head|shoulder|upper|lower|hand|foot|ball|finger|thumb|index|middle|ring|pinky|jaw|eye|mouth|root))/, '').replace(/^.*cc_base_/, '').replace(/^([lr])_(.*)$/, '$2_$1').replace(/^thigh_/, 'upleg_').replace(/^calf_/, 'lowerleg_').replace(/^spine_?03/, 'spine2').replace(/^spine_?02/, 'spine1').replace(/^spine_?01/, 'spine').replace(/^necktwist01/, 'neck').replace(/^ball_/, 'toe_').replace(/^(hip|pelvis)$/, 'hips');
function boneKey(raw, rigChest) { const n = plain(raw.toLowerCase().replace(/_0*\d+$/, '')); if (/twist|sharebone|_end|headtop|facial|toe[_\d]*end/.test(n)) return null; for (const [re, k] of LIMB) if (re.test(n) && !/finger|thumb|index|middle|ring|pinky|little|end$/.test(n)) return (/left|l$/.test(n) ? 'Left' : 'Right') + k; for (const [re, k] of BONES) if (re.test(n)) return k === 'Chest' ? rigChest : k; return null; }
const CHILD = { LeftArm: 'LeftForeArm', LeftForeArm: 'LeftHand', RightArm: 'RightForeArm', RightForeArm: 'RightHand', LeftUpLeg: 'LeftLeg', LeftLeg: 'LeftFoot', RightUpLeg: 'RightLeg', RightLeg: 'RightFoot' };
const mapBones = root => { const b = {}, names = []; root.traverse(o => o.isBone && names.push(o)); const up = names.some(o => /upperchest/i.test(o.name)); for (const o of names) { const k = boneKey(o.name, up ? 'Spine1' : 'Spine2'); if (k && !b[k]) b[k] = o; } return b; };
/** Playable character: skinned mesh at a higher budget, with the Mixamo clips written as tracks for its own skeleton. */
const FULL = new Map();
async function hero(holder, meshes, order, hips, set, mixer, src, pose, rate = 24, cap = 4600) {
  const clips = Object.entries(set).map(([name, c]) => { const n = Math.max(8, Math.round(c.duration * rate)), times = [], q = order.map(() => []), p = []; mixer.stopAllAction(); const a = mixer.clipAction(c).play(); for (let f = 0; f <= n; f++) { const t = c.duration * f / n; times.push(t); mixer.setTime(Math.min(t, c.duration * .9999)); src.updateMatrixWorld(true); pose(); order.forEach(([o], i) => q[i].push(...o.quaternion.toArray())); p.push(...hips.position.toArray()); } a.stop(); return new THREE.AnimationClip(name, c.duration, [...order.map(([o], i) => new THREE.QuaternionKeyframeTrack(o.name + '.quaternion', times, q[i])), new THREE.VectorKeyframeTrack(hips.name + '.position', times, p)]); });
  for (const m of meshes) {
    const g = m.geometry, A = g.attributes, map = new Map(), ids = [], ix = [], cnt = g.index ? g.index.count : A.position.count; for (let k = 0; k < cnt; k++) { const i = g.index ? g.index.getX(k) : k, key = [A.position.getX(i), A.position.getY(i), A.position.getZ(i), A.uv.getX(i) * 9, A.uv.getY(i) * 9].map(v => v.toFixed(3)).join(); let id = map.get(key); if (id === undefined) { id = ids.length; map.set(key, id); ids.push(i); } ix.push(id); }
    const P = new Float32Array(ids.length * 3), U = new Float32Array(ids.length * 2); ids.forEach((i, k) => { P.set([A.position.getX(i), A.position.getY(i), A.position.getZ(i)], k * 3); U.set([A.uv.getX(i), A.uv.getY(i)], k * 2); }); const [r] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(ix), P, 3, U, 2, [.5, .5], null, Math.min(ix.length, cap * 3), .01), used = new Map(), ord = [], ni = []; for (const id of r) { let t = used.get(id); if (t === undefined) { t = ord.length; used.set(id, t); ord.push(ids[id]); } ni.push(t); }
    const ng = new THREE.BufferGeometry(), put = (k, T, n, f, norm) => { const a = new T(ord.length * n); ord.forEach((i, q) => { for (let j = 0; j < n; j++) a[q * n + j] = f(A[k].getComponent(i, j)); }); ng.setAttribute(k, new THREE.BufferAttribute(a, n, norm)); }; put('position', Float32Array, 3, v => v); put('normal', Int8Array, 3, v => Math.round(v * 127), true); put('uv', Float32Array, 2, v => v); put('skinIndex', Uint8Array, 4, v => v); put('skinWeight', Uint8Array, 4, v => Math.round(v * 255), true); ng.setIndex(ni);
    const old = [m.material].flat()[0], hair = /hair/i.test(old.name), copy = (o, D, png) => { const c = Object.assign(document.createElement('canvas'), { width: D, height: D }); c.getContext('2d').drawImage(o.image, 0, 0, D, D); const t = new THREE.CanvasTexture(c); t.flipY = o.flipY; t.colorSpace = o.colorSpace; t.wrapS = o.wrapS; t.wrapT = o.wrapT; t.userData.mimeType = png ? 'image/png' : 'image/jpeg'; return t; }, t = old.map && copy(old.map, /face/i.test(old.name) ? 1024 : 512, hair); FULL.set(m, [m.geometry, m.material]); m.geometry = ng; m.material = new THREE.MeshStandardMaterial({ name: old.name, map: t, color: /shirt/i.test(old.name) ? 0x1d6f78 : old.color, normalMap: old.normalMap && !hair ? copy(old.normalMap, 512) : null, roughness: /eyes/i.test(old.name) ? .25 : /face|torso|hand|legs|feet/i.test(old.name) ? .62 : .85, metalness: 0, alphaTest: hair ? .35 : 0, side: hair || /shirt|shorts/i.test(old.name) ? THREE.DoubleSide : THREE.FrontSide }); log(`hero: ${ix.length / 3} -> ${ni.length / 3} tris`);
  }
  await save('hero.glb', await new GLTFExporter().parseAsync(holder, { binary: true, animations: clips, onlyVisible: false })); for (const m of meshes) [m.geometry, m.material] = FULL.get(m);
}
async function people() {
  // CC0 clips from Mesh2Motion: one skeleton, one file per movement
  const gl = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), clip = async n => { const c = (await gl.loadAsync(`/assets/anim/${n}.glb`)).animations[0]; c.name = n; return c; }, src = (await gl.loadAsync('/assets/anim/skeleton.glb')).scene; src.updateMatrixWorld(true);
  const sb = mapBones(src), wq = o => o.getWorldQuaternion(new THREE.Quaternion()), wp = o => o.getWorldPosition(new V3()), sr = {}, sp = {}; for (const k in sb) { sr[k] = wq(sb[k]); sp[k] = wp(sb[k]); } const legS = sp.Hips.y - Math.min(sp.LeftFoot.y, sp.RightFoot.y); log(`clip skeleton: ${Object.keys(sb).length} bones, legs ${legS.toFixed(2)}`);
  const mixer = new THREE.AnimationMixer(src), MOVES = { idle: 'idle-listening', idle2: 'idle-foldarms', idle3: 'idle-a', idle4: 'idle-subtle', walk: 'walk', jog: 'jog', run: 'sprint', jump: 'jump-start', air: 'jump-air', land: 'jump-land', jab: 'punch-jab', cross: 'punch-cross', kick: 'kick-front', guard: 'fighting-idle', hit: 'hit-chest', fall: 'death-a', door: 'open-door', swim: 'swim-fwd', tread: 'swim-idle', dance: 'dance-simple', dance2: 'dance-arm-pump', wave: 'greeting', phone: 'idle-talkingphone', crouch: 'crouch-idle', sneak: 'crouch-walk', roll: 'roll' }, FR = 16;
  const got = Object.fromEntries(await Promise.all([...new Set([...Object.values(MOVES), 'walk-female', 'walk-relaxed', 'run-female', 'jog', 'idle-talking', 'idle-foldarms', 'idle-listening'])].map(async n => [n, await clip(n)]))), heroSet = Object.fromEntries(Object.entries(MOVES).map(([k, n]) => [k, got[n]])), WOMEN = new Set(['sophia', 'carla', 'claudia']);
  for (const [file, budget, height, dir] of [['joe', 0, 1.82, 'realistic/refined'], ['nathan', 3400, 1.83, 'realistic'], ['sophia', 3400, 1.7, 'realistic'], ['eric', 3400, 1.84, 'realistic'], ['carla', 3400, 1.72, 'realistic'], ['manuel', 3400, 1.8, 'realistic'], ['claudia', 3400, 1.73, 'realistic'], ['dealer', 4000, 1.82, 'realistic'], ['guard', 3400, 1.83, 'realistic'], ['xander', 4200, 1.8, 'realistic'], ['cop', 3600, 1.84]]) {
    const holder = new THREE.Group(), s = await load(file, dir); holder.add(s); holder.updateMatrixWorld(true); let tb = mapBones(s); const miss = Object.keys(CHILD).concat('Hips').filter(k => !tb[k]); if (miss.length) throw new Error(`${file}: bones missing ${miss} of ${Object.keys(tb)}`);
    const fwd = wp(tb.LeftUpLeg).sub(wp(tb.RightUpLeg)).cross(new V3(0, 1, 0)); holder.rotation.y = -Math.atan2(fwd.x, fwd.z); holder.updateMatrixWorld(true); // left-to-right axis x up = facing
    const tr = {}, tp = {}, al = {}; for (const k in tb) { tr[k] = wq(tb[k]); tp[k] = wp(tb[k]); } for (const k in CHILD) al[k] = new THREE.Quaternion().setFromUnitVectors(tp[CHILD[k]].clone().sub(tp[k]).normalize(), sp[CHILD[k]].clone().sub(sp[k]).normalize()); for (const e of ['Left', 'Right']) if (tb[e + 'Hand'] && sb[e + 'Hand']) al[e + 'Hand'] = al[e + 'ForeArm']; // hands follow the forearm's correction
    const legT = tp.Hips.y - Math.min(tp.LeftFoot.y, tp.RightFoot.y), ratio = legT / legS, order = []; s.traverse(o => { if (o.isBone) { const k = Object.keys(tb).find(k => tb[k] === o); if (k && sb[k]) order.push([o, k]); } });
    const meshes = []; s.traverse(o => o.isSkinnedMesh && meshes.push(o)); const rows = [], v = new V3(), q = new THREE.Quaternion(), pq = new THREE.Quaternion(), pose = () => { for (const [o, k] of order) { q.copy(wq(sb[k])).multiply(sr[k].clone().invert()); if (al[k]) q.multiply(al[k]); q.multiply(tr[k]); o.parent.getWorldQuaternion(pq); o.quaternion.copy(pq.invert().multiply(q)); if (k === 'Hips') { const y = (wp(sb.Hips).y - sp.Hips.y) * ratio; v.copy(tp.Hips); v.y += y; v.x += (wp(sb.Hips).x - sp.Hips.x) * ratio; v.z += (wp(sb.Hips).z - sp.Hips.z) * ratio; o.position.copy(o.parent.worldToLocal(v)); } o.updateWorldMatrix(false, true); } }; if (file === 'joe') { await hero(holder, meshes, order, tb.Hips, heroSet, mixer, src, pose); continue; }
    const V = [], I = [], C = [], T = [], w = WOMEN.has(file), clips = [w ? 'walk-female' : file === 'cop' || file === 'guard' ? 'walk' : 'walk-relaxed', w ? 'run-female' : 'jog', 'idle-subtle', 'idle-talking', 'idle-talkingphone', 'idle-foldarms', 'death-a'].map(n => got[n]);
    for (const m of meshes) {
      const mat = [m.material].flat()[0], g = m.geometry, p = g.attributes.position, uv = g.attributes.uv, n = g.attributes.normal, map = new Map(), ids = [], pos = [], at = [], idx = [], L = layerOf(mat.map, file, mat), cnt = g.index ? g.index.count : p.count, wv = new V3(); mat.map?.updateMatrix();
      for (let k = 0; k < cnt; k++) { const i = g.index ? g.index.getX(k) : k, key = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)},${uv.getX(i).toFixed(3)},${uv.getY(i).toFixed(3)}`; let id = map.get(key); if (id === undefined) { id = ids.length; map.set(key, id); ids.push(i); wv.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); pos.push(wv.x, wv.y, wv.z); at.push(uv.getX(i), uv.getY(i)); } idx.push(id); }
      const total = meshes.reduce((a, b) => a + (b.geometry.index ?? b.geometry.attributes.position).count, 0) / 3, want = Math.min(idx.length, Math.round(idx.length / 3 * Math.min(1, budget / total)) * 3); let r = new Uint32Array(idx); if (want < idx.length) [r] = MeshoptSimplifier.simplifyWithAttributes(r, new Float32Array(pos), 3, new Float32Array(at), 2, [.4, .4], null, want, .06);
      const used = new Map(); for (const id of r) { let t = used.get(id); if (t === undefined) { t = V.length; used.set(id, t); V.push([m, ids[id]]); const w = new THREE.Vector2(at[id * 2], at[id * 2 + 1]); if (mat.map) w.applyMatrix3(mat.map.matrix); T.push(Math.round(w.x / 8 * 32767), Math.round(w.y / 8 * 32767), L + 1, 0); C.push(255, 255, 255, 0); } I.push(t); }
    }
    
    for (const c of clips) { mixer.stopAllAction(); const a = mixer.clipAction(c).play(); for (let f = 0; f < FR; f++) {
      mixer.setTime(c === got['death-a'] ? c.duration * .8 * f / (FR - 1) : c.duration * f / FR); src.updateMatrixWorld(true); pose(); holder.updateMatrixWorld(true); meshes.forEach(m => m.skeleton.update()); const row = new Float32Array(V.length * 3); V.forEach(([m, i], j) => { v.fromBufferAttribute(m.geometry.attributes.position, i); m.applyBoneTransform(i, v); v.applyMatrix4(m.matrixWorld); row.set([v.x, v.y, v.z], j * 3); }); rows.push(row);
    } a.stop(); }
    const st = rows[0]; let y0 = 1e9, y1 = -1e9, cx = 0, cz = 0; for (const r of rows.slice(0, FR)) for (let i = 1; i < r.length; i += 3) y0 = Math.min(y0, r[i]); for (let i = 0; i < st.length; i += 3) { y1 = Math.max(y1, st[i + 1]); } cx = tp.Hips.x; cz = tp.Hips.z; const k = height / (y1 - y0), N = V.length, tex = new Int16Array(N * rows.length * 4), nor = new Int8Array(N * rows.length * 4), R = 2.2;
    rows.forEach((r, f) => { for (let i = 0; i < r.length; i += 3) { r[i] = (r[i] - cx) * k; r[i + 1] = (r[i + 1] - y0) * k; r[i + 2] = (r[i + 2] - cz) * k; } const nn = new Float32Array(N * 3), a = new V3(), b = new V3(), c = new V3(), by = new Map(); for (let t = 0; t < I.length; t += 3) { a.fromArray(r, I[t] * 3); b.fromArray(r, I[t + 1] * 3); c.fromArray(r, I[t + 2] * 3); b.sub(a); c.sub(a); b.cross(c); for (let j = 0; j < 3; j++) { const o = I[t + j] * 3; nn[o] += b.x; nn[o + 1] += b.y; nn[o + 2] += b.z; } }
      for (let i = 0; i < N; i++) { const key = `${r[i * 3].toFixed(4)},${r[i * 3 + 1].toFixed(4)},${r[i * 3 + 2].toFixed(4)}`; let e = by.get(key); if (!e) by.set(key, e = [0, 0, 0]); for (let j = 0; j < 3; j++) e[j] += nn[i * 3 + j]; } // smooth across texture seams
      for (let i = 0; i < N; i++) { a.fromArray(by.get(`${r[i * 3].toFixed(4)},${r[i * 3 + 1].toFixed(4)},${r[i * 3 + 2].toFixed(4)}`)).normalize(); const o = (f * N + i) * 4; tex[o] = r[i * 3] / R * 32767; tex[o + 1] = (r[i * 3 + 1] - 1) / R * 32767; tex[o + 2] = r[i * 3 + 2] / R * 32767; nor[o] = a.x * 127; nor[o + 1] = a.y * 127; nor[o + 2] = a.z * 127; } });
    const fp = new Float32Array(N * 3), fu = new Float32Array(N * 2); for (let i = 0; i < N; i++) { for (let a = 0; a < 3; a++) fp[i * 3 + a] = tex[i * 4 + a] / 32767 * R; for (let a = 0; a < 2; a++) fu[i * 2 + a] = T[i * 4 + a] / 32767 * 8; } const [low] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(I), fp, 3, fu, 2, [.15, .15], null, 750 * 3, .2);
    header.people.push({ name: file, far: push(new Uint16Array(low)), verts: N, frames: FR, clips: clips.length, range: R, pos: push(tex), nrm: push(nor), col: push(new Uint8Array(C)), tex: push(new Int16Array(T)), idx: push(new Uint16Array(I)), tris: I.length / 3 }); log(`${file}: ${N} verts ${I.length / 3} / ${low.length / 3} tris, bones ${order.length}, scale ${k.toFixed(2)}`);
  }
}

/** Second array, same layer numbers: tangent-space normal in RG, roughness in B. Flat where the source has no maps. */
async function detail() {
  const D = 512, mk = () => Object.assign(document.createElement('canvas'), { width: D, height: D }).getContext('2d', { willReadFrequently: true }), a = mk(), b = mk(), parts = [], head = { size: D, layers: [] }; let at = 0; for (const x of [a, b]) x.imageSmoothingQuality = 'high';
  for (const l of layers) { a.fillStyle = 'rgb(128,128,255)'; a.fillRect(0, 0, D, D); if (l.normal) a.drawImage(l.normal, 0, 0, D, D); b.fillStyle = '#fff'; b.fillRect(0, 0, D, D); if (l.rough) b.drawImage(l.rough, 0, 0, D, D); const n = a.getImageData(0, 0, D, D), r = b.getImageData(0, 0, D, D).data; for (let i = 0; i < r.length; i += 4) { n.data[i + 2] = r[i + 1]; n.data[i + 3] = 255; } a.putImageData(n, 0, 0); const u = new Uint8Array(await (await new Promise(q => a.canvas.toBlob(q, 'image/webp', .86))).arrayBuffer()); head.layers.push({ name: l.name, at, n: u.length }); parts.push(u); at += u.length; }
  log(`${layers.filter(l => l.normal).length} layers with normal maps, ${layers.filter(l => l.rough).length} with roughness maps`); await save('detail.tex', container(head, parts, at));
}
async function textures() {
  const c = Object.assign(document.createElement('canvas'), { width: S, height: S }), x = c.getContext('2d', { willReadFrequently: true }), parts = [], head = { size: S, layers: [] }; let at = 0;
  for (const l of layers) { x.clearRect(0, 0, S, S); x.imageSmoothingQuality = 'high'; x.drawImage(l.image, 0, 0, S, S); const u = new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/webp', .82))).arrayBuffer()); head.layers.push({ name: l.name, at, n: u.length }); parts.push(u); at += u.length; }
  log(`${layers.length} texture layers: ${layers.map(l => l.name).join(', ')}`); await save('city.tex', container(head, parts, at)); await detail(); await treeTextures();
}
try {
  for (const [n, l] of Object.entries(CARS)) await vehicle(n, l); for (const [n, l] of Object.entries(CARS2)) await vehicle(n, l, 'realistic'); await buildings(); await realistic(); await trees(); await people(); await save('fleet.pack', new Uint8Array(await new Response(new Blob([container(header, chunks, bytes)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer())); await textures(); log('DONE');
} catch (e) { log('FAILED ' + (e.stack ?? e)); }
