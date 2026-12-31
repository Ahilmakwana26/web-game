// Sketchfab helper. The API token is read from .env.local (git-ignored) and is never bundled into the game.
//   node scripts/sketchfab.mjs search "police car" [maxFaces]
// Set ASSET_DIR=realistic to download into public/assets/realistic instead.
//   node scripts/sketchfab.mjs get <name>=<uid> ...  -> public/assets/sketchfab/<name>.glb + src/city/credits.json
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..'), OUT = path.join(ROOT, 'public/assets', process.env.ASSET_DIR ?? 'sketchfab'), CREDITS = path.join(ROOT, 'src/city/credits.json');
const token = process.env.SKETCHFAB_TOKEN ?? /SKETCHFAB_TOKEN=(\S+)/.exec(fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8'))?.[1];
const api = async (p, n = 0) => { const r = await fetch(p.startsWith('http') ? p : `https://api.sketchfab.com/v3/${p}`, { headers: { Authorization: `Token ${token}` } }); if (r.status === 429 && n < 8) { await new Promise(k => setTimeout(k, 30000)); return api(p, n + 1); } if (!r.ok) throw new Error(`${r.status} ${p.split('?')[0]} ${(await r.text()).slice(0, 200)}`); return r.json(); };
const OK = /^(CC Attribution|CC0 Public Domain)$/; // commercial use and changes allowed, credit only
const [cmd, a, b] = process.argv.slice(2);
if (cmd === 'search') {
  for (const lic of ['by', 'cc0']) {
    const q = new URLSearchParams({ type: 'models', q: a, downloadable: 'true', license: lic, sort_by: '-likeCount', count: '24' }); if (b) q.set('max_face_count', b);
    for (const m of (await api(`search?${q}`)).results) console.log([lic, m.uid, m.faceCount, 'tex' + (m.archives?.glb?.textureCount ?? '?'), ((m.archives?.glb?.size ?? 0) / 1e6).toFixed(1) + 'MB', '♥' + m.likeCount, m.name.slice(0, 60), '@' + m.user.username].join(' | '));
  }
} else if (cmd === 'info') {
  const m = await api(`models/${a}`); console.log(m.name, '|', m.license?.label, '|', m.user.username, '\n', m.description?.replace(/<[^>]+>/g, ' ').slice(0, 900), '\n', m.tags?.map(t => t.name).join(','));
} else if (cmd === 'thumbs') {
  fs.mkdirSync(b, { recursive: true });
  for (const u of a.split(',')) { const m = await api(`models/${u}`), t = m.thumbnails.images.filter(i => i.width <= 720).sort((x, y) => y.width - x.width)[0]; fs.writeFileSync(path.join(b, u + '.jpg'), Buffer.from(await (await fetch(t.url)).arrayBuffer())); console.log(u, m.name, m.license?.label); }
} else if (cmd === 'get') {
  const c = fs.existsSync(CREDITS) ? JSON.parse(fs.readFileSync(CREDITS)) : {}, jobs = process.argv.slice(3).map(x => x.split('=')); fs.mkdirSync(OUT, { recursive: true });
  const one = async ([name, uid]) => {
    if (!/^[\w-]+$/.test(name) || !/^\w{32}$/.test(uid ?? '')) throw new Error('use name=uid'); const f = path.join(OUT, name + '.glb');
    const m = await api(`models/${uid}`); if (!OK.test(m.license?.label)) throw new Error(`${name}: licence "${m.license?.label}" not allowed`);
    if (!fs.existsSync(f)) { const d = await api(`models/${uid}/download`); if (!d.glb) throw new Error(name + ': no glb'); const buf = Buffer.from(await (await fetch(d.glb.url)).arrayBuffer()); if (buf.toString('latin1', 0, 4) !== 'glTF') throw new Error(name + ': not a glb'); fs.writeFileSync(f, buf); }
    c[name] = { title: m.name, author: m.user.displayName, url: m.viewerUrl, authorUrl: m.user.profileUrl, license: m.license.label }; console.log(name, (fs.statSync(f).size / 1e6).toFixed(1) + ' MB', m.name, 'by', m.user.displayName);
  };
  const work = async () => { for (let j; (j = jobs.shift());) await one(j).catch(e => { console.error('FAILED', j[0], e.message); process.exitCode = 1; }); };
  await Promise.all(Array.from({ length: 5 }, work)); fs.writeFileSync(CREDITS, JSON.stringify(Object.fromEntries(Object.entries(c).sort()), null, 1));
} else console.log('search | info | get');
