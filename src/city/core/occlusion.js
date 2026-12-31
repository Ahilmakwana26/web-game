import { Frustum, Matrix4, Vector3, Box3 } from 'three';

const W = 112, H = 64;
/**
 * CPU software occlusion culling. The nearest large buildings are rasterised as solid boxes into a tiny
 * depth buffer; anything whose screen rectangle is entirely behind them is skipped. Unlike GPU queries
 * there is no read-back latency, so nothing pops when turning quickly.
 */
export class Culler {
  constructor(occluders) {
    this.occ = occluders; this.buf = new Float32Array(W * H); this.frustum = new Frustum(); this.vp = new Matrix4(); this.cam = new Vector3(); this.enabled = true;
    this.v = new Float32Array(8 * 4); this.poly = new Float32Array(16 * 3); this.stats = { frustum: 0, occluded: 0, visible: 0 }; this.near = [];
    this.faces = [[0, 1, 5, 4], [3, 2, 6, 7], [0, 3, 7, 4], [1, 2, 6, 5]];
  }
  begin(camera) {
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.vp); this.cam.setFromMatrixPosition(camera.matrixWorld);
    this.stats.frustum = this.stats.occluded = this.stats.visible = 0; this.buf.fill(0); if (!this.enabled) return;
    const c = this.cam, list = this.near; list.length = 0;
    for (const o of this.occ) {
      const dx = Math.max(0, Math.abs(o.x - c.x) - o.w / 2), dz = Math.max(0, Math.abs(o.z - c.z) - o.d / 2), d = dx * dx + dz * dz;
      if (d < 200 * 200 && d > .05) { o._k = (o.h * Math.max(o.w, o.d)) / (d + 20); if (this.frustum.intersectsBox(o.box)) list.push(o); }
    }
    list.sort((a, b) => b._k - a._k); const n = Math.min(list.length, 34); for (let i = 0; i < n; i++) this.raster(list[i]);
  }
  raster(o) {
    const e = this.vp.elements, v = this.v, x0 = o.x - o.w / 2, x1 = o.x + o.w / 2, z0 = o.z - o.d / 2, z1 = o.z + o.d / 2, c = this.cam;
    for (let i = 0; i < 8; i++) { const x = (i & 3) === 0 || (i & 3) === 3 ? x0 : x1, z = (i & 3) < 2 ? z0 : z1, y = i < 4 ? 0 : o.h; v[i * 4] = e[0] * x + e[4] * y + e[8] * z + e[12]; v[i * 4 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; v[i * 4 + 2] = e[3] * x + e[7] * y + e[11] * z + e[15]; }
    if (c.z < z0) this.face(0); if (c.z > z1) this.face(1); if (c.x < x0) this.face(2); if (c.x > x1) this.face(3);
  }
  face(f) {
    const F = this.faces[f], v = this.v, p = this.poly, near = .3; let n = 0;
    for (let i = 0; i < 4; i++) {   // clip against the near plane, emit screen x,y,1/w
      const a = F[i] * 4, b = F[(i + 1) & 3] * 4, wa = v[a + 2], wb = v[b + 2];
      if (wa > near) { p[n * 3] = (v[a] / wa * .5 + .5) * W; p[n * 3 + 1] = (v[a + 1] / wa * .5 + .5) * H; p[n * 3 + 2] = 1 / wa; n++; }
      if ((wa > near) !== (wb > near)) { const t = (near - wa) / (wb - wa); p[n * 3] = ((v[a] + (v[b] - v[a]) * t) / near * .5 + .5) * W; p[n * 3 + 1] = ((v[a + 1] + (v[b + 1] - v[a + 1]) * t) / near * .5 + .5) * H; p[n * 3 + 2] = 1 / near; n++; }
    }
    for (let i = 1; i < n - 1; i++) this.tri(0, i * 3, i * 3 + 3);
  }
  tri(a, b, c) {
    const p = this.poly; let ax = p[a], ay = p[a + 1], aw = p[a + 2], bx = p[b], by = p[b + 1], bw = p[b + 2], cx = p[c], cy = p[c + 1], cw = p[c + 2];
    let area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(area) < 1e-5) return;
    const dwx = ((bw - aw) * (cy - ay) - (cw - aw) * (by - ay)) / area, dwy = ((cw - aw) * (bx - ax) - (bw - aw) * (cx - ax)) / area;
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - .5)), y1 = Math.min(H - 1, Math.floor(Math.max(ay, by, cy) - .5));
    for (let y = y0; y <= y1; y++) {
      const Y = y + .5; let l = 1e9, r = -1e9;
      const edge = (x0, y0, x1, y1) => { if ((y0 <= Y) !== (y1 <= Y)) { const x = x0 + (x1 - x0) * (Y - y0) / (y1 - y0); if (x < l) l = x; if (x > r) r = x; } };
      edge(ax, ay, bx, by); edge(bx, by, cx, cy); edge(cx, cy, ax, ay); if (l > r) continue;
      const s = Math.max(0, Math.ceil(l - .5)), t = Math.min(W - 1, Math.floor(r - .5)); let w = aw + (s + .5 - ax) * dwx + (Y - ay) * dwy, o = y * W + s;
      for (let x = s; x <= t; x++, o++, w += dwx) if (w > this.buf[o]) this.buf[o] = w;
    }
  }
  /** Returns true when the box should be drawn. */
  test(b) {
    if (!this.frustum.intersectsBox(b)) { this.stats.frustum++; return false; }
    if (!this.enabled) { this.stats.visible++; return true; }
    const e = this.vp.elements; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, nw = 1e9;
    for (let i = 0; i < 8; i++) {
      const x = i & 1 ? b.max.x : b.min.x, y = i & 2 ? b.max.y : b.min.y, z = i & 4 ? b.max.z : b.min.z, w = e[3] * x + e[7] * y + e[11] * z + e[15];
      if (w < .4) { this.stats.visible++; return true; }
      const sx = (e[0] * x + e[4] * y + e[8] * z + e[12]) / w, sy = (e[1] * x + e[5] * y + e[9] * z + e[13]) / w;
      if (sx < x0) x0 = sx; if (sx > x1) x1 = sx; if (sy < y0) y0 = sy; if (sy > y1) y1 = sy; if (w < nw) nw = w;
    }
    const X0 = Math.max(0, Math.floor((x0 * .5 + .5) * W - .5)), X1 = Math.min(W - 1, Math.ceil((x1 * .5 + .5) * W - .5)), Y0 = Math.max(0, Math.floor((y0 * .5 + .5) * H - .5)), Y1 = Math.min(H - 1, Math.ceil((y1 * .5 + .5) * H - .5)), k = 1 / nw * 1.004;
    for (let y = Y0; y <= Y1; y++) for (let o = y * W + X0, E = y * W + X1; o <= E; o++) if (this.buf[o] < k) { this.stats.visible++; return true; }
    this.stats.occluded++; return false;
  }
}
export { Box3 };
