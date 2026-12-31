import { MeshStandardMaterial, Matrix4, Vector3, DoubleSide, MeshDepthMaterial, RGBADepthPacking } from 'three';
import { Impostor } from './impostor.js';
import { cityMaterial, rng, KERB } from '../core/shared.js';
import { Scatter } from '../core/geo.js';

/* Species: scale, leaf tint, how far the two mesh levels reach. The meshes are real tree models, cut down in tools/fleet.js. */
const SPECIES = {
  tall1: { tint: [.86, .95, .62] }, tall2: { tint: [.86, .95, .62] }, fan: { tint: [.58, .62, .46] }, date: { tint: [.5, .56, .4] },
  oak: { tint: [2.2, 2.05, 1.45], k: .95 }, shade: { tint: [.78, .3, .26], k: .8 }, cypress: { tint: [1.2, 1.3, .9], k: 1 }, bush: { tint: [1.05, 1.2, .7], k: 1.35, near: [16, 48], reach: 260 },
};
const SWAY = `vTu=aTex.xy*(8./32767.); vLf=vec2(aTex.z-1.,aCol.a); { float w=aCol.a; vec3 o=vec3(0.);
#ifdef USE_INSTANCING
 o=instanceMatrix[3].xyz;
#endif
 transformed.x+=w*(sin(uTime*1.3+o.x*.3+position.y*3.)*.010+sin(uTime*3.7+position.x*9.+o.z)*.004); transformed.z+=w*cos(uTime*1.1+o.z*.3+position.x*3.)*.009; }`;
const ALPHA = 'vec4 lf=texture(tLeaf,vec3(vTu,vLf.x)); { vec2 dT=fwidth(vTu)*512.; lf.a*=1.+max(0.,log2(max(dT.x,dT.y)))*.35; }';

export class Trees {
  constructor(renderer, plan, scene, heightAt, pack, map) {
    this.trans = { value: 0 }; const lists = Object.fromEntries(Object.keys(SPECIES).map(k => [k, []])), R = rng(12);
    for (const t of plan.palms) { const r = R(); lists[r < .24 ? 'fan' : r < .56 ? 'tall1' : r < .84 ? 'tall2' : 'date'].push(t); } for (const t of plan.trees) lists[R() < (t.wild ? .78 : .5) ? 'oak' : 'shade'].push(t); lists.cypress = plan.cypress; lists.bush = plan.bushes;
    const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide }); depth.onBeforeCompile = s => { s.uniforms.tLeaf = { value: map }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCol,aTex; varying vec2 vTu; flat varying float vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTu=aTex.xy*(8./32767.); vL=aTex.z-1.;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray tLeaf; varying vec2 vTu; flat varying float vL;').replace('#include <map_fragment>', 'if(texture(tLeaf,vec3(vTu,vL)).a<.42)discard;'); };
    this.sets = Object.entries(lists).filter(([, l]) => l.length).map(([name, list]) => {
      const S = SPECIES[name], lods = pack.trees[name].lods, tint = { value: new Vector3(...S.tint) };
      const mat = cityMaterial(new MeshStandardMaterial({ side: DoubleSide, roughness: .78, metalness: 0 }), { key: 'foliage', uniforms: { tLeaf: { value: map }, uTrans: this.trans, uTint: tint }, vp: 'attribute vec4 aCol,aTex; varying vec2 vTu; varying vec2 vLf;', begin: SWAY, fp: 'precision highp sampler2DArray; uniform sampler2DArray tLeaf; uniform float uTrans; uniform vec3 uTint; varying vec2 vTu; varying vec2 vLf;',
        surface: `${ALPHA} if(lf.a<.42)discard; bool leaf_=vLf.y>.01; diffuseColor.rgb=lf.rgb*(leaf_?uTint:vec3(.9)); if(leaf_) diffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(.3,.6,.1))),diffuseColor.rgb,.72); aoMul=leaf_?.5+.5*vLf.y:.8; metalnessFactor=0.; if(!leaf_) roughnessFactor=.95;`, bump: '#ifdef DOUBLE_SIDED\n normal*=faceDirection;\n#endif', glow: 'if(leaf_) glow_+=diffuseColor.rgb*uTrans;' });
      const items = list.map((t, i) => { const rot = i * 2.1 % 6.28, y = (t.terrain ? heightAt(t.x, t.z) : KERB) - .06, s = t.s * (S.k ?? 1); return { x: t.x, z: t.z, y, s, rot, m: new Matrix4().makeRotationY(rot).scale(new Vector3(s, s, s)).setPosition(t.x, y, t.z) }; });
      const sc = new Scatter([{ model: lods[0], dist: S.near?.[0] ?? 24 }, { model: lods[1], dist: S.near?.[1] ?? 70 }], mat, items, scene); for (const b of sc.batches) b.mesh.customDepthMaterial = depth; sc.batches[1].mesh.castShadow = false;
      return { sc, items, reach: S.reach ?? 900, imp: new Impostor(renderer, lods[0], { map, tint, cap: items.length, scene, trans: this.trans }) };
    });
    this.counts = [0, 0, 0];
  }
  update(culler, cam, k, sun) {
    this.trans.value = sun * .06; this.counts.fill(0);
    for (const s of this.sets) {
      s.sc.update(culler, cam, k); this.counts[0] += s.sc.batches[0].n; this.counts[1] += s.sc.batches[1].n; this.counts[2] += s.imp.update(s.sc, culler, cam, k, s.reach);
    }
  }
}
