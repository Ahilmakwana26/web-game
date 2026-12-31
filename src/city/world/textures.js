import { DataArrayTexture, RepeatWrapping, LinearMipmapLinearFilter, LinearFilter, SRGBColorSpace, NoColorSpace, CanvasTexture } from 'three';
import { rng } from '../core/shared.js';

const mk = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };
function arrayTexture(data, size, layers, srgb) {
  const t = new DataArrayTexture(data, size, size, layers); t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; t.needsUpdate = true; return t;
}
/** Height canvas (red channel) -> tangent-space normal in RG. */
function toNormal(hd, out, off, S, k) {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const o = y * S + x, l = hd[(y * S + (x - 1 & S - 1)) * 4], r = hd[(y * S + (x + 1 & S - 1)) * 4], u = hd[((y - 1 & S - 1) * S + x) * 4], d = hd[((y + 1 & S - 1) * S + x) * 4];
    const nx = (l - r) * k, ny = (d - u) * k, q = 127 / Math.sqrt(nx * nx + ny * ny + 1); out[off + o * 4] = nx * q + 128; out[off + o * 4 + 1] = ny * q + 128;
  }
}

/** Eight 4x4-bay facade tiles painted at load time: colour, normal, roughness and a glass mask. */
export function facadeTextures() {
  const S = 512, L = 9, B = S / 4, R = rng(5), col = new Uint8Array(S * S * 4 * L), nr = new Uint8Array(S * S * 4 * L);
  const [cc, c] = mk(S), [hc, h] = mk(S), [mc, m] = mk(S);   // colour, height, material(r = glass, g = roughness)
  const g = v => `rgb(${v},${v},${v})`;
  const box = (x, y, w, d, { c: k, z, glass = 0, rough }) => { if (k !== undefined) { c.fillStyle = typeof k === 'number' ? g(k) : k; c.fillRect(x, y, w, d); } if (z !== undefined) { h.fillStyle = g(z); h.fillRect(x, y, w, d); } if (rough !== undefined) { m.fillStyle = `rgb(${glass * 255},${rough * 255},0)`; m.fillRect(x, y, w, d); } };
  const glass = (x, y, w, d, z = 40) => box(x, y, w, d, { c: 150, z, glass: 1, rough: .06 });
  const grime = (n, a) => { for (let i = 0; i < n; i++) { const v = R() < .5 ? 0 : 255; c.fillStyle = `rgba(${v},${v},${v},${R() * a})`; const s = R.range(2, 40); c.fillRect(R() * S, R() * S, s, R.range(2, 90)); } };
  const each = f => { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) f(i * B, j * B, i, j); };
  const paint = [
    () => { box(0, 0, S, S, { c: 105, z: 90, rough: .3 }); each((x, y) => { for (const k of [0, 1]) { glass(x + k * 64 + 2, y + 2, 60, 90, 80); box(x + k * 64 + 2, y + 95, 60, 30, { c: 120, z: 80, glass: .55, rough: .12 }); } }); for (let i = 0; i < 8; i++) box(i * 64 - 2, 0, 4, S, { c: 170, z: 190, rough: .3 }); for (let j = 0; j < 4; j++) box(0, j * B - 1, S, 3, { c: 130, z: 150, rough: .35 }); },
    () => { box(0, 0, S, S, { c: 60, z: 60, rough: .4 }); each((x, y) => { glass(x + 10, y + 4, 108, 96, 40); box(x + 62, y + 4, 4, 96, { c: 90, z: 90, rough: .35 }); }); for (let i = 0; i < 4; i++) { box(i * B - 8, 0, 16, S, { c: 205, z: 230, rough: .45 }); box(i * B - 3, 0, 6, S, { c: 150, z: 190, rough: .4 }); } },
    () => { box(0, 0, S, S, { c: 205, z: 180, rough: .85 }); grime(200, .06); each((x, y) => { glass(x, y + 34, B, 60, 60); for (const k of [0, 42, 84]) box(x + k, y + 34, 3, 60, { c: 70, z: 95, rough: .4 }); box(x, y + 94, B, 5, { c: 225, z: 235, rough: .8 }); box(x, y + 30, B, 4, { c: 130, z: 110, rough: .8 }); }); for (let j = 0; j < 4; j++) box(0, j * B + 126, S, 2, { c: 110, z: 90, rough: .9 }); },
    () => { box(0, 0, S, S, { c: 120, z: 110, rough: .92 }); for (let y = 0; y < S; y += 8) for (let x = -16; x < S; x += 16) { const v = R.int(165, 225); box(x + (y / 8 % 2) * 8, y, 15, 7, { c: v, z: R.int(145, 170), rough: .88 }); } grime(120, .06); each((x, y) => { box(x + 34, y + 24, 60, 80, { c: 235, z: 190, rough: .7 }); glass(x + 40, y + 30, 48, 68, 50); box(x + 40, y + 62, 48, 4, { c: 230, z: 110, rough: .6 }); box(x + 62, y + 30, 3, 68, { c: 230, z: 100, rough: .6 }); box(x + 28, y + 104, 72, 7, { c: 225, z: 240, rough: .8 }); }); },
    () => { box(0, 0, S, S, { c: 236, z: 128, rough: .9 }); for (let i = 0; i < 5000; i++) { h.fillStyle = `rgba(255,255,255,${R() * .12})`; h.fillRect(R() * S, R() * S, 3, 3); } grime(80, .035); each((x, y, i) => { const wide = i % 2; glass(x + (wide ? 14 : 38), y + 28, wide ? 100 : 52, 72, 40); box(x + (wide ? 62 : 62), y + 28, 4, 72, { c: 250, z: 90, rough: .5 }); box(x + (wide ? 8 : 32), y + 100, wide ? 112 : 64, 6, { c: 250, z: 210, rough: .7 }); box(x + (wide ? 8 : 32), y + 20, wide ? 112 : 64, 7, { c: 215, z: 230, rough: .7 }); }); for (let j = 0; j < 4; j++) box(0, j * B + 122, S, 4, { c: 205, z: 165, rough: .8 }); },
    () => { box(0, 0, S, S, { c: 215, z: 170, rough: .85 }); grime(120, .05); each((x, y) => { glass(x + 12, y + 14, 104, 108, 30); box(x + 62, y + 14, 4, 108, { c: 210, z: 70, rough: .4 }); box(x + 90, y + 14, 3, 108, { c: 190, z: 60, rough: .4 }); box(x, y + 122, B, 6, { c: 235, z: 230, rough: .8 }); }); for (let i = 0; i < 4; i++) box(i * B - 5, 0, 10, S, { c: 230, z: 225, rough: .8 }); },
    () => { box(0, 0, S, S, { c: 120, z: 120, rough: .7 }); each((x, y, i) => { box(x, y, B, 26, { c: 85, z: 170, rough: .6 }); glass(x + 6, y + 28, 116, 82, 60); box(x + 6, y + 110, 116, 18, { c: 60, z: 150, rough: .55 }); box(x - 5, y, 10, B, { c: 175, z: 215, rough: .7 }); if (i % 2) { box(x + 40, y + 28, 48, 100, { c: 45, z: 90, rough: .4 }); glass(x + 45, y + 34, 17, 88, 60); glass(x + 66, y + 34, 17, 88, 60); } else box(x + 62, y + 28, 3, 82, { c: 60, z: 100, rough: .4 }); }); },
    () => { box(0, 0, S, S, { c: 215, z: 128, rough: .93 }); for (let i = 0; i < 9000; i++) { const v = R.int(150, 255); c.fillStyle = `rgba(${v},${v},${v},.25)`; const x = R() * S, y = R() * S; c.fillRect(x, y, 3, 3); h.fillStyle = `rgba(${v},${v},${v},.35)`; h.fillRect(x, y, 2, 2); } grime(60, .06); },
    () => {   // 4x4 neon shop signs
      box(0, 0, S, S, { c: 10, z: 128, rough: .4 }); const names = ['NOODLE BAR', 'PALM CUTS', 'VOLT', 'LIQUOR', 'PAWN', 'HOTEL SOL', 'CLUB 88', 'TACOS', 'AUTO SPA', 'DINER', 'ARCADIA', 'BAIL', 'COFFEE', 'VINYL', 'GYM 24H', 'MOTEL'];
      c.textAlign = 'center'; c.textBaseline = 'middle'; names.forEach((n, i) => { const x = i % 4 * B, y = (i >> 2) * B; c.save(); c.beginPath(); c.rect(x, y, B, B); c.clip(); c.strokeStyle = '#fff'; c.lineWidth = 3; c.strokeRect(x + 6, y + 34, B - 12, 60); c.font = `800 ${Math.min(38, 190 / n.length)}px "Arial Narrow", Arial, sans-serif`; c.fillStyle = '#fff'; c.fillText(n, x + 64, y + 66, 106); c.restore(); });
    },
  ];
  paint.forEach((f, i) => {
    c.globalAlpha = h.globalAlpha = 1; f(); const C = c.getImageData(0, 0, S, S).data, H = h.getImageData(0, 0, S, S).data, M = m.getImageData(0, 0, S, S).data, o = i * S * S * 4;
    toNormal(H, nr, o, S, .035); for (let k = 0; k < S * S; k++) { const q = o + k * 4; col[q] = C[k * 4]; col[q + 1] = C[k * 4 + 1]; col[q + 2] = C[k * 4 + 2]; col[q + 3] = 120 + H[k * 4] * .53; nr[q + 2] = M[k * 4 + 1]; nr[q + 3] = M[k * 4]; }
  });
  // canvas rows run top-down: flip so v grows upward
  for (const a of [col, nr]) for (let l = 0; l < L; l++) for (let y = 0; y < S / 2; y++) { const p = (l * S + y) * S * 4, q = (l * S + S - 1 - y) * S * 4, t = a.slice(p, p + S * 4); a.copyWithin(p, q, q + S * 4); a.set(t, q); }
  return { color: arrayTexture(col, S, L, true), nr: arrayTexture(nr, S, L, false) };
}
