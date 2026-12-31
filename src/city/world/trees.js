import { BufferGeometry, BufferAttribute, InstancedBufferGeometry, InstancedBufferAttribute, Mesh, MeshStandardMaterial, MeshBasicMaterial, ShaderMaterial, WebGLRenderTarget, LinearMipmapLinearFilter, OrthographicCamera, Scene, Matrix4, Vector3, DoubleSide, PlaneGeometry, DynamicDrawUsage, NoBlending, MeshDepthMaterial, RGBADepthPacking, SRGBColorSpace } from 'three';
import { cityMaterial, rng, U } from '../core/shared.js';
import { quantStats, Scatter } from '../core/geo.js';
import { foliageTexture } from './textures.js';

class Leafy {
  constructor() { this.p = []; this.n = []; this.u = []; this.i = []; }
  v(p, n, u, v, s) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.u.push(u, v, s); return this.p.length / 3 - 1; }
  tube(path, radii, sides) { const T = new Vector3(), A = new Vector3(), B = new Vector3(); let prev; path.forEach((c, k) => { T.copy(path[Math.min(k + 1, path.length - 1)]).sub(path[Math.max(0, k - 1)]).normalize(); A.set(0, 0, 1).cross(T).normalize(); B.copy(T).cross(A); const row = []; for (let s = 0; s <= sides; s++) { const a = s / sides * 6.2832, n = A.clone().multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a)); row.push(this.v(c.clone().addScaledVector(n, radii[k]), n, .77 + .22 * s / sides, k * .5 % 1, 0)); } if (prev) for (let s = 0; s < sides; s++) this.i.push(prev[s], prev[s + 1], row[s], prev[s + 1], row[s + 1], row[s]); prev = row; }); }
  build() {
    const n = this.p.length / 3, mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; this.p.forEach((v, i) => { mn[i % 3] = Math.min(mn[i % 3], v); mx[i % 3] = Math.max(mx[i % 3], v); }); const c = mn.map((a, k) => (a + mx[k]) / 2), s = Math.max(...mn.map((a, k) => (mx[k] - a) / 2));
    const P = new Int16Array(n * 4), N = new Int8Array(n * 4), Q = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { P[i * 4 + k] = (this.p[i * 3 + k] - c[k]) / s * 32767; N[i * 4 + k] = this.n[i * 3 + k] * 127; Q[i * 4 + k] = this.u[i * 3 + k] * 255; } }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(P, 4, true)); g.setAttribute('normal', new BufferAttribute(N, 4, true)); g.setAttribute('aLeaf', new BufferAttribute(Q, 4, true)); g.setIndex(this.i); quantStats.raw += n * 36; quantStats.packed += n * 20;
    return { geo: g, dequant: new Matrix4().makeTranslation(...c).multiply(new Matrix4().makeScale(s, s, s)), min: mn, max: mx };
  }
}
function palm(lod) {
  const g = new Leafy(), R = rng(4), H = 9.5, path = [], rad = [], seg = lod ? 3 : 8; for (let i = 0; i <= seg; i++) { const t = i / seg; path.push(new Vector3(Math.sin(t * 1.3) * .8, t * H, t * t * .35)); rad.push(.27 - t * .11 + (t < .08 ? .1 : 0)); } g.tube(path, rad, lod ? 4 : 7);
  const top = path[seg], fr = lod ? 11 : 20, S = lod ? 3 : 6; for (let f = 0; f < fr; f++) { const a = f * 2.39996, up = 1 - (f / fr) * 1.45, L = R.range(3, 3.9), dir = new Vector3(Math.cos(a), 0, Math.sin(a)), side = new Vector3(-dir.z, 0, dir.x); let prev; for (let k = 0; k <= S; k++) { const t = k / S, y = up * t * 2 - t * t * (2.5 + (1 - up) * .5), c = top.clone().addScaledVector(dir, L * t * (1 - .12 * t)).add(new Vector3(0, y, 0)), w = .85 * (lod ? 1.2 : 1), n = new Vector3(0, 1, 0).addScaledVector(dir, .35 + t * .4).normalize(), row = [-1, 0, 1].map(s => g.v(c.clone().addScaledVector(side, s * w * .5).add(new Vector3(0, s ? -.24 : .04, 0)), n.clone().addScaledVector(side, s * .45).normalize(), (640 + s * 118) / 1024, Math.max(.01, 1 - t * .98), .25 + t * .75)); if (prev) for (let s = 0; s < 2; s++) g.i.push(prev[s], prev[s + 1], row[s], prev[s + 1], row[s + 1], row[s]); prev = row; } }
  return g.build();
}
function broadleaf(lod) {
  const g = new Leafy(), R = rng(8), H = 3.4; g.tube([0, .25, .6, 1].map(t => new Vector3(Math.sin(t * 2) * .16, t * H, t * .1)), [.34, .24, .19, .15], lod ? 4 : 7); const mid = new Vector3(.15, 5.1, .1); if (!lod) for (let b = 0; b < 5; b++) { const a = b * 1.256, d = new Vector3(Math.cos(a) * 1.7, 2.2 + (b % 2) * .7, Math.sin(a) * 1.7), s = new Vector3(.14, H * .86, .09); g.tube([s, s.clone().addScaledVector(d, .55), s.clone().add(d)], [.1, .07, .03], 4); }
  const N = lod ? 24 : 78, sz = lod ? 2.7 : 1.65; for (let i = 0; i < N; i++) { const y = 1 - 2 * (i + .5) / N, r = Math.sqrt(1 - y * y), a = i * 2.39996, k = R.range(.62, 1), n = new Vector3(Math.cos(a) * r, y, Math.sin(a) * r), c = mid.clone().add(new Vector3(n.x * 2.35 * k, n.y * 1.95 * k, n.z * 2.35 * k)), f = new Vector3(R() - .5, R() * .8, R() - .5).addScaledVector(n, .9).normalize(), t = new Vector3(R() - .5, R() - .5, R() - .5).cross(f).normalize(), b = f.clone().cross(t), s = sz * R.range(.8, 1.15), id = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const p = c.clone().addScaledVector(t, u * s / 2).addScaledVector(b, v * s / 2), q = p.clone().sub(mid).normalize().lerp(new Vector3(0, 1, 0), .18).normalize(); return g.v(p, q, .25 + u * .235, .5 + v * .47, .5 + .3 * R()); }); g.i.push(id[0], id[1], id[2], id[0], id[2], id[3]); }
  return g.build();
}
const SWAY = `vLf=aLeaf.xyz; { float w=aLeaf.z; vec3 o=vec3(0.); 
#ifdef USE_INSTANCING
 o=instanceMatrix[3].xyz; #endif
 transformed.x+=w*(sin(uTime*1.3+o.x*.3+position.y*3.)*.013+sin(uTime*3.7+position.x*9.+o.z)*.005); transformed.z+=w*cos(uTime*1.1+o.z*.3+position.x*3.)*.011; }`.replace('; #endif', ';\n#endif');

export class Trees {
  constructor(renderer, plan, scene, heightAt) {
    const map = foliageTexture(), key = 'foliage';
    const mat = cityMaterial(new MeshStandardMaterial({ side: DoubleSide, roughness: .8, metalness: 0 }), { key, uniforms: { tLeaf: { value: map } }, vp: 'attribute vec4 aLeaf; varying vec3 vLf;', begin: SWAY, fp: 'uniform sampler2D tLeaf; varying vec3 vLf;',
      surface: 'vec4 lf=texture2D(tLeaf,vLf.xy); if(lf.a<.42)discard; diffuseColor.rgb=lf.rgb*1.25; aoMul=vLf.z>.01?.55+.45*vLf.z:.8; metalnessFactor=0.;', bump: '#ifdef DOUBLE_SIDED\n normal*=faceDirection;\n#endif',
      glow: 'glow_+=diffuseColor.rgb*step(.01,vLf.z)*uTrans;' });
    this.trans = { value: 0 }; const base = mat.onBeforeCompile; mat.onBeforeCompile = s => { base(s); s.uniforms.uTrans = this.trans; s.fragmentShader = s.fragmentShader.replace('uniform sampler2D tLeaf;', 'uniform sampler2D tLeaf; uniform float uTrans;'); };
    const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide }); depth.onBeforeCompile = s => { s.uniforms.tLeaf = { value: map }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aLeaf; varying vec3 vLf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLf=aLeaf.xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tLeaf; varying vec3 vLf;').replace('#include <map_fragment>', 'if(texture2D(tLeaf,vLf.xy).a<.42)discard;'); };
    this.sets = [[palm, plan.palms], [broadleaf, plan.trees]].map(([make, list], k) => {
      const lods = [make(0), make(1)]; const items = list.map((t, i) => { const rot = i * 2.1 % 6.28, y = heightAt(t.x, t.z) - .05, s = t.s * (k ? 1.05 : 1); return { x: t.x, z: t.z, y, s, rot, m: new Matrix4().makeRotationY(rot).scale(new Vector3(s, s, s)).setPosition(t.x, y, t.z) }; });
      const sc = new Scatter([{ model: lods[0], dist: 26 }, { model: lods[1], dist: 62 }], mat, items, scene); for (const b of sc.batches) { b.mesh.customDepthMaterial = depth; } sc.batches[1].mesh.castShadow = false;
      return { sc, items, imp: this.impostor(renderer, lods[0], map, items.length, scene) };
    });
    this.counts = [0, 0, 0];
  }
  /** Render 8 views of the full tree (albedo + normals) into an atlas; far trees become one lit quad each. */
  impostor(renderer, model, map, cap, scene) {
    const mk = () => { const t = new WebGLRenderTarget(1024, 512, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter }); t.texture.anisotropy = 4; return t; }, col = mk(), nor = mk(), s = new Scene(), vs = 'attribute vec4 aLeaf; varying vec3 vL,vN; void main(){ vL=aLeaf.xyz; vN=normalize(mat3(modelViewMatrix)*normal); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }';
    const mc = new ShaderMaterial({ side: DoubleSide, uniforms: { t: { value: map } }, vertexShader: vs, fragmentShader: 'uniform sampler2D t; varying vec3 vL,vN; void main(){ vec4 c=texture2D(t,vL.xy); if(c.a<.4)discard; gl_FragColor=vec4(sqrt(c.rgb*1.25*(vL.z>.01?.55+.45*vL.z:.8)),1.); }' }), mn = new ShaderMaterial({ side: DoubleSide, uniforms: { t: { value: map } }, vertexShader: vs, fragmentShader: 'uniform sampler2D t; varying vec3 vL,vN; void main(){ if(texture2D(t,vL.xy).a<.4)discard; gl_FragColor=vec4(normalize(vN)*.5+.5,1.); }' });
    const o = new Mesh(model.geo, mc); o.matrixAutoUpdate = false; o.matrix.copy(model.dequant); o.frustumCulled = false; s.add(o); const r = Math.max(...[0, 2].map(k => Math.max(-model.min[k], model.max[k]))) * 1.05, h = model.max[1] * 1.02, cam = new OrthographicCamera(-r, r, h, 0, .1, 100), auto = renderer.autoClear, a0 = renderer.getClearAlpha();
    renderer.autoClear = false; for (const [rt, m] of [[col, mc], [nor, mn]]) { o.material = m; renderer.setRenderTarget(rt); renderer.setClearColor(m === mc ? 0x6a7a3a : 0x8080ff, 0); renderer.clear(); for (let f = 0; f < 8; f++) { const a = f / 8 * Math.PI * 2; cam.position.set(Math.sin(a) * 40, 0, Math.cos(a) * 40); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); const x = (f % 4) * 256, y = (f >> 2) * 256; rt.viewport.set(x, y, 256, 256); rt.scissor.set(x, y, 256, 256); rt.scissorTest = true; renderer.setRenderTarget(rt); renderer.render(s, cam); } }
    renderer.setRenderTarget(null); renderer.autoClear = auto; renderer.setClearColor(0, a0);
    const g = new InstancedBufferGeometry(), q = new PlaneGeometry(1, 1).translate(0, .5, 0); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('normal', q.attributes.normal); g.setAttribute('uv', q.attributes.uv); const at = new InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(DynamicDrawUsage), ro = new InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(DynamicDrawUsage); g.setAttribute('iAt', at); g.setAttribute('iRot', ro); g.instanceCount = 0;
    const mat = cityMaterial(new MeshStandardMaterial({ roughness: .9, metalness: 0 }), { key: 'impostor' + cap, uniforms: { tIc: { value: col.texture }, tIn: { value: nor.texture }, uIs: { value: new Vector3(r * 2, h, 0) }, uTrans: (this.trans ??= { value: 0 }) },
      vp: 'attribute vec4 iAt; attribute float iRot; uniform vec3 uIs; varying vec2 vI; varying vec3 vR,vB;', normal: 'vec3 toC=cameraPosition-iAt.xyz; toC.y=0.; toC=normalize(toC); vR=vec3(toC.z,0.,-toC.x); vB=toC; objectNormal=toC;',
      begin: 'transformed=iAt.xyz+vR*position.x*uIs.x*iAt.w+vec3(0.,position.y*uIs.y*iAt.w,0.); float fr=mod(floor((atan(toC.x,toC.z)-iRot)/.7853982+.5),8.); vI=(vec2(mod(fr,4.),floor(fr/4.))+vec2(uv.x,uv.y)*.99+.005)*vec2(.25,.5);',
      fp: 'uniform sampler2D tIc,tIn; uniform float uTrans; varying vec2 vI; varying vec3 vR,vB;', surface: 'vec4 ic=texture2D(tIc,vI); if(ic.a<.38)discard; ic.rgb/=max(ic.a,.5); diffuseColor.rgb=ic.rgb*ic.rgb; metalnessFactor=0.;', bump: '{ vec3 q=texture2D(tIn,vI).xyz*2.-1.; normal=normalize((viewMatrix*vec4(vR*q.x+vec3(0.,q.y,0.)+vB*q.z,0.)).xyz); }', glow: 'glow_+=diffuseColor.rgb*uTrans;' });
    const mesh = new Mesh(g, mat); mesh.frustumCulled = false; mesh.receiveShadow = false; scene.add(mesh); return { mesh, g, at, ro };
  }
  update(culler, cam, k, sun) {
    this.trans.value = sun * .16; this.counts.fill(0);
    for (const s of this.sets) {
      s.sc.update(culler, cam, k); this.counts[0] += s.sc.batches[0].n; this.counts[1] += s.sc.batches[1].n; const near = s.sc.dist[1] * k, far = 620 * 620; let n = 0; const { at, ro, g, mesh } = s.imp;
      for (const c of s.sc.chunks) { const dx = Math.max(Math.abs(cam.x - c.box.min.x), Math.abs(cam.x - c.box.max.x)), dz = Math.max(Math.abs(cam.z - c.box.min.z), Math.abs(cam.z - c.box.max.z)); if (dx * dx + dz * dz < near || !culler.test(c.box)) continue; for (const t of c.items) { const d = (t.x - cam.x) ** 2 + (t.z - cam.z) ** 2; if (d < near || d > far) continue; at.array.set([t.x, t.y, t.z, t.s], n * 4); ro.array[n++] = t.rot; } }
      g.instanceCount = n; mesh.visible = n > 0; this.counts[2] += n; for (const [a, w] of [[at, 4], [ro, 1]]) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, n) * w); a.needsUpdate = true; }
    }
  }
}
