/* Downloads CC0 PBR materials (1K JPG) into public/assets/realistic/materials/<name>/{color,normal,rough,ao}.jpg
 *   node scripts/materials.mjs
 * Sources: Poly Haven and ambientCG, both CC0. */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
const OUT = path.resolve(import.meta.dirname, '../public/assets/realistic/materials'), UA = { headers: { 'User-Agent': 'asset-fetch' } };
const HAVEN = { asphalt: 'asphalt_04', sidewalk: 'concrete_pavement', rock: 'rock_face_03', sand: 'aerial_beach_01', scrub: 'grass_path_2', concrete: 'concrete_floor_02', rooftile: 'clay_roof_tiles_02', stucco: 'white_plaster_02' };
const AMBIENT = { lawn: 'Grass004' };
const get = async u => { const r = await fetch(u, UA); if (!r.ok) throw new Error(`${r.status} ${u}`); return r; };
const put = (n, k, b) => { fs.mkdirSync(path.join(OUT, n), { recursive: true }); fs.writeFileSync(path.join(OUT, n, k + '.jpg'), b); };
/** Minimal zip reader: only the named JPGs are read and only written under our own file names. */
function unzip(b) {
  const out = {}; let e = b.length - 22; while (b.readUInt32LE(e) !== 0x06054b50) e--; let p = b.readUInt32LE(e + 16);
  for (let i = b.readUInt16LE(e + 10); i > 0; i--) {
    const m = b.readUInt16LE(p + 10), n = b.readUInt32LE(p + 20), l = b.readUInt16LE(p + 28), x = b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32), o = b.readUInt32LE(p + 42), name = b.toString('utf8', p + 46, p + 46 + l), s = o + 30 + b.readUInt16LE(o + 26) + b.readUInt16LE(o + 28);
    if (/\.jpg$/i.test(name)) out[name] = m ? zlib.inflateRawSync(b.subarray(s, s + n)) : b.subarray(s, s + n); p += 46 + l + x;
  }
  return out;
}
await Promise.all([
  ...Object.entries(HAVEN).map(async ([n, id]) => {
    const f = await (await get(`https://api.polyhaven.com/files/${id}`)).json();
    await Promise.all(Object.entries({ color: f.Diffuse, normal: f.nor_gl, rough: f.Rough, ao: f.AO }).filter(([, v]) => v).map(async ([k, v]) => put(n, k, Buffer.from(await (await get(v['1k'].jpg.url)).arrayBuffer()))));
    console.log(n, 'Poly Haven', id);
  }),
  ...Object.entries(AMBIENT).map(async ([n, id]) => {
    const z = unzip(Buffer.from(await (await get(`https://ambientcg.com/get?file=${id}_1K-JPG.zip`)).arrayBuffer()));
    for (const [k, re] of Object.entries({ color: /_Color/, normal: /_NormalGL/, rough: /_Roughness/, ao: /_AmbientOcclusion/ })) { const f = Object.keys(z).find(s => re.test(s)); if (f) put(n, k, z[f]); }
    console.log(n, 'ambientCG', id);
  }),
]);
