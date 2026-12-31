/* Offline asset pipeline (run in the dev server at /tools/bake.html).
 * - merges multi-material models into ONE vertex-coloured mesh (1 draw call)
 * - generates LODs with meshoptimizer
 * - quantizes: positions int16, normals int8, colours uint8
 * - bakes the walk/run skeleton animation into a vertex animation table for crowds
 * - packs 4K/EXR texture sets into 1K colour + normal/roughness images */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';

const log = s => { document.body.append(s + '\n'); console.log('[bake]', s); };
const save = async (name, data) => {
  const r = await fetch(`/__bake?name=${name}`, { method: 'POST', body: data });
  if (!r.ok) throw new Error(`save ${name}: ${r.status}`);
  log(`saved ${name} ${((data.byteLength ?? data.size) / 1024).toFixed(0)} KB`);
};
await MeshoptSimplifier.ready;
const gltf = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('/decoders/draco/'));

const chunks = []; let bytes = 0; const header = { models: {} };
const push = arr => {
  const at = bytes, u = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
  chunks.push(u); bytes += u.length;
  const pad = (4 - bytes % 4) % 4; if (pad) { chunks.push(new Uint8Array(pad)); bytes += pad; }
  return [at, arr.length];
};

const px = document.createElement('canvas'); px.width = px.height = 1;
const pctx = px.getContext('2d', { willReadFrequently: true });
const toLin = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
function averageColor(map) {
  if (!map?.image) return [1, 1, 1];
  pctx.clearRect(0, 0, 1, 1); pctx.imageSmoothingQuality = 'high';
  pctx.drawImage(map.image, 0, 0, 1, 1);
  const d = pctx.getImageData(0, 0, 1, 1).data;
  return [toLin(d[0]), toLin(d[1]), toLin(d[2])];
}
const enc = v => Math.round(Math.sqrt(Math.min(1, Math.max(0, v))) * 255);

/** Collect all triangles as an unindexed vertex list: pos3 nrm3 rgb3 paint rough metal kind */
const W = 13;
function gather(root, { drop, shop }) {
  root.updateMatrixWorld(true);
  const out = [];
  root.traverse(o => {
    if (!o.isMesh || drop?.test(o.name)) return;
    const g = o.geometry, p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, m = o.material;
    const avg = averageColor(m.map), nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
    const v = new THREE.Vector3(), q = new THREE.Vector3();
    const name = o.name, glass = /glass/i.test(name), paint = /paint/i.test(name) ? 1 : 0;
    let kind = /emitW|lensWhite/.test(name) ? 1 : /lensRed/.test(name) ? 2 : /lensAmb/.test(name) ? 3 : 0;
    const count = g.index ? g.index.count : p.count;
    for (let k = 0; k < count; k++) {
      const i = g.index ? g.index.getX(k) : k;
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); q.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      let r = m.color.r * avg[0], gg = m.color.g * avg[1], b = m.color.b * avg[2];
      if (c) { r *= c.getX(i); gg *= c.getY(i); b *= c.getZ(i); }
      let ro = m.roughness, me = m.metalness;
      if (glass) { r = .012; gg = .016; b = .02; ro = .04; me = .0; }
      if (paint) { const l = c ? (c.getX(i) + c.getY(i) + c.getZ(i)) / 3 : 1; r = gg = b = l; ro = .28; me = .35; }
      if (kind === 1) r = gg = b = .8; if (kind === 2) { r = .5; gg = .02; b = .02; } if (kind === 3) { r = .8; gg = .3; b = .02; }
      let kd = kind;
      if (shop) { const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b); if (mx > .3 && (mx - mn) / mx > .72) kd = 5; }
      out.push(v.x, v.y, v.z, q.x, q.y, q.z, r, gg, b, paint, ro, me, kd);
    }
  });
  return new Float32Array(out);
}
function weld(raw) {
  const map = new Map(), verts = [], idx = new Uint32Array(raw.length / W);
  for (let i = 0; i < idx.length; i++) {
    const o = i * W;
    const key = `${Math.round(raw[o] * 4000)},${Math.round(raw[o + 1] * 4000)},${Math.round(raw[o + 2] * 4000)},${Math.round(raw[o + 3] * 6)},${Math.round(raw[o + 4] * 6)},${Math.round(raw[o + 5] * 6)},${enc(raw[o + 6]) >> 4},${enc(raw[o + 7]) >> 4},${enc(raw[o + 8]) >> 4},${raw[o + 9]},${raw[o + 12]}`;
    let id = map.get(key);
    if (id === undefined) { id = verts.length / W; map.set(key, id); for (let k = 0; k < W; k++) verts.push(raw[o + k]); }
    idx[i] = id;
  }
  return { v: new Float32Array(verts), idx };
}
function simplify({ v, idx }, tris, err) {
  const n = v.length / W, pos = new Float32Array(n * 3), attr = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) pos[i * 3 + k] = v[i * W + k]; for (let k = 0; k < 6; k++) attr[i * 6 + k] = v[i * W + 3 + k]; }
  const target = Math.min(idx.length, tris * 3);
  let [r] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, attr, 6, [.25, .25, .25, .3, .3, .3], null, target, err, ['Prune']);
  if (r.length > target * 1.6) [r] = MeshoptSimplifier.simplifySloppy(r, pos, 3, null, target, .2);
  return r;
}
function packLod(v, idx, scale, c) {
  const used = new Map(), order = [];
  const ix = new (Uint32Array)(idx.length);
  idx.forEach((id, i) => { let t = used.get(id); if (t === undefined) { t = order.length; used.set(id, t); order.push(id); } ix[i] = t; });
  const n = order.length, p = new Int16Array(n * 4), nr = new Int8Array(n * 4), col = new Uint8Array(n * 4), pbr = new Uint8Array(n * 4);
  order.forEach((id, i) => {
    const o = id * W;
    for (let k = 0; k < 3; k++) { p[i * 4 + k] = Math.round((v[o + k] - c[k]) / scale * 32767); nr[i * 4 + k] = Math.round(v[o + 3 + k] * 127); col[i * 4 + k] = enc(v[o + 6 + k]); }
    col[i * 4 + 3] = v[o + 9] * 255; pbr[i * 4] = v[o + 10] * 255; pbr[i * 4 + 1] = v[o + 11] * 255; pbr[i * 4 + 2] = v[o + 12];
  });
  const I = n < 65536 ? new Uint16Array(ix) : ix;
  return { p: push(p), n: push(nr), c: push(col), m: push(pbr), i: push(I), wide: I instanceof Uint32Array, tris: ix.length / 3 };
}
function bakeGeometry(name, raw, lods, extra = {}) {
  const w = weld(raw), mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < w.v.length; i += W) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], w.v[i + k]); mx[k] = Math.max(mx[k], w.v[i + k]); }
  const c = mn.map((a, k) => (a + mx[k]) / 2), scale = Math.max(...mn.map((a, k) => (mx[k] - a) / 2));
  const out = [];
  for (const [tris, err] of lods) out.push(packLod(w.v, simplify(w, tris, err), scale, c));
  header.models[name] = { scale, center: c, min: mn, max: mx, lods: out, ...extra };
  log(`${name}: ${raw.length / W / 3} tris -> ${out.map(l => l.tris).join(' / ')}`);
}
/** Split triangles near the four wheel hubs off the body. */
function splitWheels(raw, hubs, r, minX) {
  const body = [], wheel = [];
  for (let t = 0; t < raw.length; t += W * 3) {
    const cx = (raw[t] + raw[t + W] + raw[t + 2 * W]) / 3, cy = (raw[t + 1] + raw[t + W + 1] + raw[t + 2 * W + 1]) / 3, cz = (raw[t + 2] + raw[t + W + 2] + raw[t + 2 * W + 2]) / 3;
    let hit = -1;
    if (Math.abs(cx) > minX && raw[t + 9] === 0) hubs.forEach((h, i) => { if (Math.hypot(cy - h[1], cz - h[2]) < r) hit = i; });
    const tri = raw.subarray(t, t + W * 3);
    if (hit < 0) for (const x of tri) body.push(x);
    else if (hit === 0 && cx > 0) { const h = hubs[0]; for (let k = 0; k < 3; k++) for (let j = 0; j < W; j++) wheel.push(tri[k * W + j] - (j < 3 ? h[j] : 0)); }
  }
  return [new Float32Array(body), new Float32Array(wheel)];
}
const load = async n => { const s = (await gltf.loadAsync(`/assets/low_ploy/${n}.glb`)).scene; s.traverse(o => o.position.set(0, 0, 0)); return s; }; // geometry is authored on the ground plane; the exporter's root offset is not wanted

async function vehicles() {
  // hubs measured from the tyre meshes
  for (const [name, file, drop, tyre, lods] of [
    ['sport', 'realistic-sports-car-01', /cabin|alc|engAl|lensClear|plateB/, /_rub$/, [[42000, .004], [9000, .02], [1600, .08]]],
    ['van', 'realistic-delivery-van-01', /interior|liner|card|lensClear/, /tyre/, [[16000, .005], [4500, .03], [900, .1]]],
  ]) {
    const s = await load(file); s.updateMatrixWorld(true);
    let ty; s.traverse(o => { if (o.isMesh && tyre.test(o.name)) ty = o; });
    const p = ty.geometry.attributes.position, z = [[], []]; let xs = [];
    for (let i = 0; i < p.count; i++) if (p.getY(i) < .06 && p.getX(i) > .3) { (p.getZ(i) > 0 ? z[0] : z[1]).push(p.getZ(i)); xs.push(p.getX(i)); }
    const mid = a => (Math.min(...a) + Math.max(...a)) / 2, zf = mid(z[0]), zr = mid(z[1]), x = mid(xs);
    let r = 0; for (let i = 0; i < p.count; i++) if (p.getX(i) > .3 && Math.abs(p.getZ(i) - zf) < .05 && p.getY(i) < .8) r = Math.max(r, p.getY(i)); r /= 2;
    log(`${name} hubs zf ${zf.toFixed(2)} zr ${zr.toFixed(2)} x ${x.toFixed(2)} r ${r.toFixed(3)}`);
    const raw = gather(s, { drop }), hubs = [[x, r, zf], [x, r, zr]];
    const [body, wheel] = splitWheels(raw, hubs, r * 1.02, x - .24);
    bakeGeometry(name, body, lods, { hub: { x, y: r, zf, zr, r } });
    bakeGeometry(name + '_wheel', wheel, [[5000, .01], [900, .05], [160, .2]]);
  }
  for (const [name, f, lods, scale] of [
    ['bus', 'city-bus-01', [[8000, .01], [2500, .04], [700, .1]], 1.45],
    ['arcade', 'arcade-parlor', [[14000, .008], [1500, .06]], 2.2],
    ['ramen', 'ramen-shop-01', [[11000, .008], [1400, .06]], 2.2],
    ['zakkyo', 'zakkyo-building-01', [[15000, .006], [1800, .05]], 2.6],
    ['capsule', 'capsule-hotel', [[16000, .008], [2000, .06]], 2.6],
    ['busstop', 'bus-stop-accessible-01', [[3500, .01], [500, .08]], 1],
    ['gantry', 'realistic-road-gantry-01', [[5000, .01], [700, .06]], 1.25],
  ]) {
    const s = await load(f); s.scale.setScalar(scale);
    bakeGeometry(name, gather(s, { shop: /arcade|ramen|zakkyo|capsule/.test(name) }), lods);
  }
}

async function character() {
  const fbx = new FBXLoader();
  const [model, walk, run, jump] = await Promise.all(['Ch02_nonPBR', 'Walking', 'Running', 'Jumping'].map(n => fbx.loadAsync(`/assets/character/${n}.fbx`)));
  const meshes = []; model.traverse(o => o.isSkinnedMesh && meshes.push(o));
  // FBX textures decode after loadAsync resolves, so wait for the pixels before sampling them
  for (const m of meshes) for (const t of [[m.material].flat()[0].map, [m.material].flat()[0].normalMap]) if (t) for (let i = 0; !(t.image?.width > 0 && t.image.complete !== false); i++) { if (i > 300) throw new Error('texture never loaded: ' + t.name); await new Promise(r => setTimeout(r, 100)); }
  log('character meshes ' + meshes.map(m => `${m.name}:${m.geometry.attributes.position.count / 3 | 0}t mats:${[m.material].flat().length}`).join(' '));
  const clip = (src, name) => { const c = src.animations.find(c => c.duration > 0 && c.tracks.length).clone(); c.name = name; return c; };
  const clips = [clip(walk, 'walk'), clip(run, 'run'), clip(jump, 'jump')];
  const hips = model.getObjectByName('mixamorigHips'), root = hips.position.clone();
  for (const c of clips) for (const t of c.tracks) if (t.name.endsWith('Hips.position')) {
    const y0 = t.values[1]; for (let i = 0; i < t.values.length; i += 3) { t.values[i] = root.x; t.values[i + 2] = root.z; t.values[i + 1] = root.y + (c.name === 'jump' ? 0 : t.values[i + 1] - y0); }
  }
  // --- crowd mesh: simplified + vertex animation table
  const height = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).y, S = 1.8 / height;
  const canv = new Map();
  const texel = (map, u, v) => {
    if (!map?.image) return [.5, .5, .5];
    let d = canv.get(map.uuid);
    if (!d) { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.drawImage(map.image, 0, 0, 256, 256); d = x.getImageData(0, 0, 256, 256).data; canv.set(map.uuid, d); }
    u = ((u % 1) + 1) % 1; v = ((v % 1) + 1) % 1; if (map.flipY) v = 1 - v;
    const o = (Math.min(255, v * 256 | 0) * 256 + Math.min(255, u * 256 | 0)) * 4;
    return [toLin(d[o]), toLin(d[o + 1]), toLin(d[o + 2])];
  };
  const V = [], I = [], C = [];
  for (const m of meshes) {
    const mat = [m.material].flat()[0];
    if (/lash/i.test(m.name) || /lash/i.test(mat.name)) continue;
    const p = m.geometry.attributes.position, uv = m.geometry.attributes.uv, map = new Map(), pos = [], ids = [], idx = [];
    for (let i = 0; i < p.count; i++) {
      const k = `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`;
      let id = map.get(k); if (id === undefined) { id = ids.length; map.set(k, id); ids.push(i); pos.push(p.getX(i), p.getY(i), p.getZ(i)); } idx.push(id);
    }
    const share = idx.length;
    const target = Math.max(120, Math.round(share / meshes.reduce((a, b) => a + b.geometry.attributes.position.count, 0) * 2600)) * 3;
    let [s] = MeshoptSimplifier.simplify(new Uint32Array(idx), new Float32Array(pos), 3, target, .05);
    const used = new Map();
    for (const id of s) { let t = used.get(id); if (t === undefined) { t = V.length; used.set(id, t); V.push([m, ids[id]]); C.push(texel(mat.map, uv.getX(ids[id]), uv.getY(ids[id]))); } I.push(t); }
  }
  const mixer = new THREE.AnimationMixer(model), FR = 16, rows = [], v = new THREE.Vector3();
  const record = () => { model.updateMatrixWorld(true); meshes.forEach(m => m.skeleton.update()); const row = new Float32Array(V.length * 3); V.forEach(([m, i], k) => { v.fromBufferAttribute(m.geometry.attributes.position, i); m.applyBoneTransform(i, v); v.applyMatrix4(m.matrixWorld).multiplyScalar(S); row.set([v.x, v.y, v.z], k * 3); }); rows.push(row); };
  for (const c of clips.slice(0, 2)) { mixer.stopAllAction(); const a = mixer.clipAction(c).play(); for (let f = 0; f < FR; f++) { mixer.setTime(c.duration * f / FR); record(); } a.stop(); }
  const minY = Math.min(...rows.map(r => { let m = 9; for (let i = 1; i < r.length; i += 3) m = Math.min(m, r[i]); return m; }));
  const N = V.length, tex = new Int16Array(N * rows.length * 4), nor = new Int8Array(N * rows.length * 4), R = 1.3;
  rows.forEach((r, f) => {
    const nn = new Float32Array(N * 3), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let t = 0; t < I.length; t += 3) { a.fromArray(r, I[t] * 3); b.fromArray(r, I[t + 1] * 3); c.fromArray(r, I[t + 2] * 3); b.sub(a); c.sub(a); b.cross(c); for (let k = 0; k < 3; k++) { const o = I[t + k] * 3; nn[o] += b.x; nn[o + 1] += b.y; nn[o + 2] += b.z; } }
    for (let i = 0; i < N; i++) { a.fromArray(nn, i * 3).normalize(); const o = (f * N + i) * 4; tex[o] = r[i * 3] / R * 32767; tex[o + 1] = (r[i * 3 + 1] - minY - 1) / R * 32767; tex[o + 2] = r[i * 3 + 2] / R * 32767; nor[o] = a.x * 127; nor[o + 1] = a.y * 127; nor[o + 2] = a.z * 127; }
  });
  const col = new Uint8Array(N * 4), hsl = {}, cc = new THREE.Color();
  C.forEach((c, i) => {
    cc.setRGB(...c).getHSL(hsl); const y = rows[0][i * 3 + 1] - minY; let mask = 0; const l = Math.max(...c);
    if (hsl.h > .06 && hsl.h < .17 && hsl.s > .5 && y > .85 && y < 1.55 && c[2] < c[0] * .35) mask = 1; else if (hsl.h > .5 && hsl.h < .75 && y < 1.2) mask = 2;
    if (mask) c = [Math.min(1, l * 1.6), Math.min(1, l * 1.6), Math.min(1, l * 1.6)];
    col.set([enc(c[0]), enc(c[1]), enc(c[2]), mask * 100], i * 4);
  });
  header.crowd = { verts: N, frames: FR, range: R, pos: push(tex), nrm: push(nor), col: push(col), idx: push(new Uint16Array(I)), tris: I.length / 3 };
  log(`crowd: ${N} verts, ${I.length / 3} tris, ${rows.length} frames`);
  // --- hero GLB: textures to 1K JPEG, simplified, quantized
  mixer.stopAllAction(); model.updateMatrixWorld(true); // restores the bind pose; skeleton.pose() would break the nested duplicate bones
  const small = map => {
    if (!map?.image) return null; const c = document.createElement('canvas'); c.width = c.height = 1024; c.getContext('2d').drawImage(map.image, 0, 0, 1024, 1024);
    const t = new THREE.CanvasTexture(c); t.flipY = map.flipY; t.colorSpace = map.colorSpace; t.wrapS = map.wrapS; t.wrapT = map.wrapT; t.userData.mimeType = 'image/jpeg'; return t;
  };
  const cache = new Map();
  for (const m of meshes) {
    const old = [m.material].flat()[0];
    if (!cache.has(old.uuid)) cache.set(old.uuid, new THREE.MeshStandardMaterial({ name: old.name, map: small(old.map), normalMap: small(old.normalMap), roughness: .75, metalness: 0, alphaTest: /lash|hair/i.test(old.name) ? .4 : 0 }));
    m.material = cache.get(old.uuid);
    m.geometry.clearGroups();
    const g = m.geometry, keep = ['position', 'normal', 'uv', 'skinIndex', 'skinWeight'];
    for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k);
    // weld + simplify + compact
    const P = g.attributes.position, U = g.attributes.uv, Nn = g.attributes.normal, map = new Map(), ids = [], idx = [];
    for (let i = 0; i < P.count; i++) { const k = `${P.getX(i).toFixed(3)},${P.getY(i).toFixed(3)},${P.getZ(i).toFixed(3)},${U.getX(i).toFixed(4)},${U.getY(i).toFixed(4)},${Nn.getX(i).toFixed(1)},${Nn.getY(i).toFixed(1)},${Nn.getZ(i).toFixed(1)}`; let id = map.get(k); if (id === undefined) { id = ids.length; map.set(k, id); ids.push(i); } idx.push(id); }
    const fp = new Float32Array(ids.length * 3), fa = new Float32Array(ids.length * 2); ids.forEach((i, k) => { fp.set([P.getX(i), P.getY(i), P.getZ(i)], k * 3); fa.set([U.getX(i), U.getY(i)], k * 2); });
    const [s] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(idx), fp, 3, fa, 2, [.5, .5], null, Math.min(idx.length, Math.max(600, Math.floor(idx.length * .3 / 3) * 3)), .01);
    const used = new Map(), order = [], ni = []; for (const id of s) { let t = used.get(id); if (t === undefined) { t = order.length; used.set(id, t); order.push(ids[id]); } ni.push(t); }
    const ng = new THREE.BufferGeometry();
    for (const k of keep) {
      const a = g.attributes[k], n = a.itemSize, get = (i, j) => a.getComponent(i, j);
      const arr = k === 'normal' ? new Int8Array(order.length * 3) : k === 'skinIndex' ? new Uint8Array(order.length * 4) : k === 'skinWeight' ? new Uint8Array(order.length * 4) : new Float32Array(order.length * n);
      order.forEach((i, q) => { for (let j = 0; j < n; j++) arr[q * n + j] = k === 'normal' ? Math.round(get(i, j) * 127) : k === 'skinWeight' ? Math.round(get(i, j) * 255) : get(i, j); });
      ng.setAttribute(k, new THREE.BufferAttribute(arr, n, k === 'normal' || k === 'skinWeight'));
    }
    ng.setIndex(ni); m.geometry = ng;
    log(`hero ${m.name}: ${idx.length / 3} -> ${s.length / 3} tris`);
  }
  const glb = await new GLTFExporter().parseAsync(model, { binary: true, animations: clips, onlyVisible: false });
  await save('hero.glb', glb);
}

async function image(url) {
  if (/exr$/.test(url)) {
    const t = await new EXRLoader().setDataType(THREE.FloatType).loadAsync(url), { data, width, height } = t.image, n = data.length / width / height;
    const c = document.createElement('canvas'); c.width = width; c.height = height; const x = c.getContext('2d'), im = x.createImageData(width, height);
    for (let y = 0; y < height; y++) for (let i = 0; i < width; i++) { const s = ((height - 1 - y) * width + i) * n, d = (y * width + i) * 4; for (let k = 0; k < 3; k++) im.data[d + k] = data[s + (n >= 3 ? k : 0)] * 255; im.data[d + 3] = 255; }
    x.putImageData(im, 0, 0); return c;
  }
  const i = new Image(); i.src = url; await i.decode(); return i;
}
async function textures() {
  const S = 1024, pixels = src => { const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); x.drawImage(src, 0, 0, S, S); return [c, x, x.getImageData(0, 0, S, S)]; };
  for (const [name, col, nor, rough] of [
    ['asphalt', '/assets/road2.0/Asphalt010_1K-JPG_Color.jpg', '/assets/road2.0/Asphalt010_1K-JPG_NormalGL.jpg', '/assets/road2.0/Asphalt010_1K-JPG_Roughness.jpg'],
    ['pavement', '/assets/brick&block/textures/concrete_pavement_diff_2k.jpg', '/assets/brick&block/textures/concrete_pavement_nor_gl_2k.exr', '/assets/brick&block/textures/concrete_pavement_rough_2k.exr'],
    ['earth', '/assets/ground_texture/brown_mud_leaves_01_diff_1k.jpg', '/assets/ground_texture/brown_mud_leaves_01_nor_gl_1k.exr', '/assets/ground_texture/brown_mud_leaves_01_rough_1k.exr'],
  ]) {
    const enc = u => u;
    const [c] = pixels(await image(enc(col))); await save(`${name}_color.jpg`, await new Promise(r => c.toBlob(r, 'image/jpeg', .86)));
    const [nc, nx, n] = pixels(await image(enc(nor))), [, , r] = pixels(await image(enc(rough)));
    for (let i = 0; i < n.data.length; i += 4) n.data[i + 2] = r.data[i]; nx.putImageData(n, 0, 0);
    await save(`${name}_nr.jpg`, await new Promise(r => nc.toBlob(r, 'image/jpeg', .92)));
  }
  await save('sky.hdr', await (await fetch('/assets/sky/overcast_soil_puresky_1k.hdr')).arrayBuffer());
}
try {
  if (location.search !== '?textures') { await vehicles(); await character();
  const h = new TextEncoder().encode(JSON.stringify(header)), pad = (4 - h.length % 4) % 4, out = new Uint8Array(8 + h.length + pad + bytes), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x4b415051, true); dv.setUint32(4, h.length + pad, true); out.fill(32, 8, 8 + h.length + pad); out.set(h, 8); let at = 8 + h.length + pad; for (const c of chunks) { out.set(c, at); at += c.length; }
  await save('models.pack', out); }
  await textures(); log('DONE');
} catch (e) { log('FAILED ' + (e.stack ?? e.message ?? e.type)); }
