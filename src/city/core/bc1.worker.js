/* Decodes one texture-array layer, builds its mip chain and compresses it to BC1/DXT1 (8:1, 1-bit alpha). */
const u16 = (r, g, b) => (r >> 3) << 11 | (g >> 2) << 5 | b >> 3;
function bc1(px, w, h) {
  const out = new Uint8Array(Math.max(1, w >> 2) * Math.max(1, h >> 2) * 8), dv = new DataView(out.buffer); let o = 0;
  for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) {
    let r0 = 255, g0 = 255, b0 = 255, r1 = 0, g1 = 0, b1 = 0, clear = false, sr = 0, sg = 0, sb = 0, n = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const p = (Math.min(h - 1, y + j) * w + Math.min(w - 1, x + i)) * 4; if (px[p + 3] < 128) { clear = true; continue; } const r = px[p], g = px[p + 1], b = px[p + 2]; if (r < r0) r0 = r; if (r > r1) r1 = r; if (g < g0) g0 = g; if (g > g1) g1 = g; if (b < b0) b0 = b; if (b > b1) b1 = b; sr += r; sg += g; sb += b; n++; }
    if (!n) { dv.setUint32(o + 4, 0xffffffff, true); o += 8; continue; }
    // pick the bounding-box diagonal that follows the colours
    sr /= n; sg /= n; sb /= n; let crg = 0, cbg = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const p = (Math.min(h - 1, y + j) * w + Math.min(w - 1, x + i)) * 4; if (px[p + 3] < 128) continue; const g = px[p + 1] - sg; crg += (px[p] - sr) * g; cbg += (px[p + 2] - sb) * g; } if (crg < 0) { const t = r0; r0 = r1; r1 = t; } if (cbg < 0) { const t = b0; b0 = b1; b1 = t; }
    const ir = (r1 - r0) / 16, ig = (g1 - g0) / 16, ib = (b1 - b0) / 16; let A = u16(r1 - ir, g1 - ig, b1 - ib), B = u16(r0 + ir, g0 + ig, b0 + ib), ar = r1, ag = g1, ab = b1, br = r0, bg = g0, bb = b0;
    if (clear ? A > B : A < B) { let t = A; A = B; B = t; t = ar; ar = br; br = t; t = ag; ag = bg; bg = t; t = ab; ab = bb; bb = t; } dv.setUint16(o, A, true); dv.setUint16(o + 2, B, true);
    const dr = br - ar, dg = bg - ag, db = bb - ab, L = dr * dr + dg * dg + db * db; let bits = 0; const steps = clear ? 2 : 3, MAP = clear ? [0, 2, 1] : [0, 2, 3, 1];
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const p = (Math.min(h - 1, y + j) * w + Math.min(w - 1, x + i)) * 4; let k = 3; if (px[p + 3] >= 128) { const t = L ? ((px[p] - ar) * dr + (px[p + 1] - ag) * dg + (px[p + 2] - ab) * db) / L : 0; k = A === B ? 0 : MAP[Math.max(0, Math.min(steps, Math.round(t * steps)))]; } else if (!clear) k = 0; bits |= k << (j * 4 + i) * 2; }
    dv.setUint32(o + 4, bits >>> 0, true); o += 8;
  } return out;
}
function half(px, w, h) { const W = w >> 1, H = h >> 1, o = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = (y * 2 * w + x * 2) * 4, b = a + 4, c = a + w * 4, d = c + 4, k = (y * W + x) * 4; for (let i = 0; i < 4; i++) o[k + i] = (px[a + i] + px[b + i] + px[c + i] + px[d + i] + 2) >> 2; } return o; }
onmessage = async ({ data: { id, bytes, size, s3tc } }) => {
  try {
    const im = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }), { premultiplyAlpha: 'none' }), c = new OffscreenCanvas(size, size), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, size, size); im.close();
    let px = x.getImageData(0, 0, size, size).data, s = size; const mips = []; for (;;) { mips.push(s3tc ? bc1(px, s, s) : new Uint8Array(px.buffer)); if (s === 1) break; px = half(px, s, s); s >>= 1; } postMessage({ id, mips }, mips.map(m => m.buffer));
  } catch (e) { postMessage({ id, error: String(e) }); }
};
