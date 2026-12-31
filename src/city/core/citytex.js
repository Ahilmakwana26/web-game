import { CompressedArrayTexture, NoColorSpace, DataArrayTexture, RGBA_S3TC_DXT1_Format, RGBAFormat, UnsignedByteType, SRGBColorSpace, RepeatWrapping, LinearMipmapLinearFilter, LinearFilter } from 'three';

export const texStats = { layers: 0, mb: 0 };
/** Every downloaded model samples one texture array. Layers ship as WebP and are block-compressed in workers while loading. */
export async function loadCityTextures(renderer, url, { srgb = true, compress = true, aniso = 4 } = {}) {
  const buf = await (await fetch(url)).arrayBuffer(), dv = new DataView(buf); if (dv.getUint32(0, true) !== 0x4b415051) throw new Error('Baked textures missing: open /tools/fleet.html');
  const hl = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl))), N = head.layers.length, s3tc = compress && renderer.extensions.has('WEBGL_compressed_texture_s3tc') && renderer.extensions.has('WEBGL_compressed_texture_s3tc_srgb'), size = s3tc || !compress ? head.size : 256, mips = []; for (let s = size; s >= 1; s >>= 1) mips.push({ data: new Uint8Array(N * (s3tc ? Math.max(1, s >> 2) ** 2 * 8 : s * s * 4)), width: s, height: s });
  const pool = Array.from({ length: Math.max(2, Math.min(4, (navigator.hardwareConcurrency ?? 4) - 1)) }, () => new Worker(new URL('./bc1.worker.js', import.meta.url), { type: 'module' })); let next = 0;
  try {
    await Promise.all(pool.map(w => new Promise((ok, bad) => { const go = () => { if (next >= N) return ok(); const id = next++, l = head.layers[id]; w.postMessage({ id, bytes: new Uint8Array(buf, 8 + hl + l.at, l.n), size, s3tc }); }; w.onerror = e => bad(new Error('Texture worker: ' + (e.message ?? 'failed'))); w.onmessage = ({ data: d }) => { if (d.error) return bad(new Error(d.error)); d.mips.forEach((m, i) => mips[i].data.set(m, m.length * d.id)); go(); }; go(); })));
  } finally { pool.forEach(w => w.terminate()); }
  const t = s3tc ? new CompressedArrayTexture(mips, size, size, N, RGBA_S3TC_DXT1_Format, UnsignedByteType) : new DataArrayTexture(mips[0].data, size, size, N); if (!s3tc) { t.format = RGBAFormat; t.generateMipmaps = true; }
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = aniso; t.needsUpdate = true; texStats.layers += N; texStats.mb += mips.reduce((a, m) => a + m.data.length, 0) / 1048576; return t;
}
