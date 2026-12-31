/* Cuts the CC0 field recordings in public/assets/sfx_src into short game sounds and packs them as one file: open /tools/sound.html once.
   Pack: u32 header length, JSON { rate, list: { name: [[offset, samples], ...] } }, then 16-bit mono PCM. */
const log = s => { document.body.append(s + '\n'); }, RATE = 32000;
/* name: [[file, how, ...]]  hits(n, len): the n loudest separate events; loop(len): the steadiest stretch, cross-faded into itself */
const WANT = {
  skid: [['2368', 'loop', 1.1], ['0500', 'loop', 2.2]], door: [['0655', 'hits', 1, 1.1], ['1524', 'hits', 1, .9], ['1526', 'hits', 1, .9]], horn: [['0257', 'hits', 1, .9], ['0850', 'hits', 1, 1], ['0969', 'hits', 1, 1]],
  metal: [['0235', 'hits', 1, 1.1]], glass: [['0148', 'hits', 1, 1.2], ['0771', 'hits', 1, 1.3], ['0387', 'hits', 1, 1.3]], punch: [['0105', 'hits', 1, .45], ['2459', 'hits', 1, .4], ['2460', 'hits', 1, .4], ['2461', 'hits', 1, .4]],
  step: [['1318', 'hits', 6, .26]], walk: [['0514', 'hits', 6, .32]], town: [['2762', 'loop', 14]], traffic: [['0608', 'loop', 14]], gulls: [['2573', 'loop', 10]], sea: [['0698', 'loop', 14]], wind: [['0595', 'loop', 8]],
  heli: [['0263', 'loop', 3]], splash: [['1519', 'hits', 1, 1.6]], whoosh: [['0572', 'hits', 1, .45], ['1796', 'hits', 1, .45]], start: [['0189', 'start', 1.8]], handbrake: [['0657', 'hits', 1, .7]], chirp: [['0970', 'hits', 1, .6]],
};
const db = v => 20 * Math.log10(Math.max(1e-5, v));
async function mono(file) { const b = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await (await fetch(`/assets/sfx_src/${file}.ogg`)).arrayBuffer()), o = new Float32Array(b.length); for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < o.length; i++) o[i] += d[i] / b.numberOfChannels; } return o; }
const env = (d, w) => { const n = Math.floor(d.length / w), e = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < w; k++) s += d[i * w + k] ** 2; e[i] = Math.sqrt(s / w); } return e; };
const norm = (d, peak) => { let m = 1e-6; for (const v of d) m = Math.max(m, Math.abs(v)); for (let i = 0; i < d.length; i++) d[i] *= peak / m; return d; };
function hits(d, n, len) {
  const w = 160, e = env(d, w), L = Math.round(len * RATE), gap = Math.round(len * RATE / w), out = [], used = new Uint8Array(e.length); while (out.length < n) {
    let b = -1; for (let i = 0; i < e.length; i++) if (!used[i] && (b < 0 || e[i] > e[b])) b = i; if (b < 0) break; let a = b; while (a > 0 && e[a - 1] > e[b] * .12 && b - a < 60) a--; for (let i = Math.max(0, b - gap); i < Math.min(e.length, b + gap); i++) used[i] = 1;
    const s = Math.max(0, a * w - 60), c = d.slice(s, s + L), f = Math.round(c.length * .3); for (let i = 0; i < f; i++) c[c.length - 1 - i] *= i / f; for (let i = 0; i < 48; i++) c[i] *= i / 48; out.push(norm(c, .85));
  } return out;
}
function loop(d, len) {
  const x = Math.min(Math.round(RATE * Math.min(1.2, len * .2)), d.length >> 2), L = Math.min(Math.round(len * RATE), d.length - x - 1), w = 1600, e = env(d, w), W = Math.floor((L + x) / w); let best = 0, bs = 1e9; const mean = e.reduce((a, b) => a + b, 0) / e.length;
  for (let i = 0; i + W <= e.length; i += 2) { let m = 0, v = 0; for (let k = 0; k < W; k++) m += e[i + k]; m /= W; for (let k = 0; k < W; k++) v += Math.abs(e[i + k] - m); const s = v / W / (m + 1e-5) + Math.max(0, 1 - m / (mean * .8)) * 2; if (s < bs) { bs = s; best = i; } }
  const s = best * w, o = d.slice(s, s + L); for (let i = 0; i < x; i++) { const t = i / x; o[i] = o[i] * Math.sin(t * Math.PI / 2) + d[s + L + i] * Math.cos(t * Math.PI / 2); } return [norm(o, .7)];
}
/** From just before the loudest early rise. */
function start(d, len) { const w = 320, e = env(d, w), m = Math.max(...e.slice(0, Math.min(e.length, 1200))); let i = 0; while (i < e.length && e[i] < m * .18) i++; const c = d.slice(Math.max(0, (i - 4) * w), Math.max(0, (i - 4) * w) + Math.round(len * RATE)), f = Math.round(RATE * .5); for (let k = 0; k < f; k++) c[c.length - 1 - k] *= k / f; return [norm(c, .8)]; }
try {
  const list = {}, parts = []; let at = 0; for (const [name, src] of Object.entries(WANT)) { list[name] = []; for (const [file, how, a, b] of src) { const d = await mono(file), got = how === 'hits' ? hits(d, a, b) : how === 'loop' ? loop(d, a) : start(d, a); for (const c of got) { const p = new Int16Array(c.length); let r = 0; for (let i = 0; i < c.length; i++) { p[i] = Math.max(-1, Math.min(1, c[i])) * 32767; r += c[i] ** 2; } list[name].push([at, p.length]); parts.push(p); at += p.length; log(`${name} ${file}: ${(p.length / RATE).toFixed(2)} s, loudness ${db(Math.sqrt(r / p.length)).toFixed(0)} dB`); } } }
  const h = new TextEncoder().encode(JSON.stringify({ rate: RATE, list })), n = h.length + (h.length & 1), head = new Uint8Array(4 + n).fill(32); new DataView(head.buffer).setUint32(0, n, true); head.set(h, 4);
  const z = new Uint8Array(await new Response(new Blob([head, ...parts]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); const r = await fetch('/__bake?name=sounds.pack', { method: 'POST', body: z }); log(`saved sounds.pack ${(z.length / 1048576).toFixed(2)} MB ${r.status}`); log('DONE');
} catch (e) { log('FAILED ' + e.stack); }
