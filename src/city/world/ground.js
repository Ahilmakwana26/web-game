import { Mesh, PlaneGeometry, BoxGeometry, BufferGeometry, BufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, DataTexture, NearestFilter, LinearFilter, RGFormat, HalfFloatType, DataUtils, Box3, Vector3, Color, RedFormat, UnsignedByteType } from 'three';
import { BLOCKS, EDGE, HALF, KERB, PITCH, blockCentre, cityMaterial, REGION } from '../core/shared.js';
import { loadCityTextures } from '../core/citytex.js';
import { TERRAIN, TYPES, SEA, FIELD, WORLD, CELLS, farTerrain, coast } from './plan.js';

/** One material draws roads, markings, pavements, lots, hills and beach. Everything is derived from world position. */
async function groundMaterial(renderer) {
  const A = `${import.meta.env.BASE_URL}assets/city/`, [color, nr] = await Promise.all([loadCityTextures(renderer, A + 'ground.tex', { aniso: 8 }), loadCityTextures(renderer, A + 'groundnr.tex', { srgb: false, compress: false, aniso: 8 })]), f16 = DataUtils.toHalfFloat, fd = new Uint16Array(FIELD.d.length * 2); for (let i = 0; i < FIELD.d.length; i++) { fd[i * 2] = f16(Math.min(60, FIELD.d[i] - FIELD.hw[i])); fd[i * 2 + 1] = f16(FIELD.s[i]); }
  const rd = new DataTexture(fd, FIELD.n, FIELD.n, RGFormat, HalfFloatType); rd.minFilter = rd.magFilter = LinearFilter; rd.needsUpdate = true; const T = { color, nr }, ty = new DataTexture(new Uint8Array(TYPES), BLOCKS, BLOCKS, RedFormat, UnsignedByteType); ty.magFilter = ty.minFilter = NearestFilter; ty.unpackAlignment = 1; ty.needsUpdate = true;
  return cityMaterial(new MeshStandardMaterial({ roughness: 1, metalness: 0 }), {
    key: 'ground', uniforms: { tG: { value: T.color }, tN: { value: T.nr }, tTy: { value: ty }, tRd: { value: rd } },
    fp: `precision highp sampler2DArray; uniform sampler2DArray tG,tN; uniform sampler2D tTy; uniform highp sampler2D tRd;
      float hh(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1.,0.)),f.x),mix(hh(i+vec2(0.,1.)),hh(i+1.),f.x),f.y); }
      float ln(float d,float w,float a){ return 1.-smoothstep(w-a,w+a,abs(d)); }`,
    surface: `vec2 P=vW.xz; vec2 A=abs(P); bool city=A.x<${EDGE}.&&A.y<${EDGE}.; float layer=0.,scale=.3; vec3 tint=vec3(1.); float paint=0.; vec3 pc=vec3(.85); float px=length(fwidth(P))*.7+.004; float gutter=0., wear=0.; float layer2=-1., mixk=0., scale2=.21; vec3 tint2=vec3(1.); bool road=false;
      float n1=vn(P*.13), n2=vn(P*.9+7.), n3=vn(P*.021+11.); const vec3 TAR=vec3(.40,.405,.42), WALK=vec3(1.62,1.68,1.74), GRASS=vec3(1.12,1.,.62), EARTH=vec3(1.02,.95,.74);
      if(city){ vec2 L=mod(P+${HALF}.,${PITCH}.); vec2 r=L; r=mix(r,r-${PITCH}.,step(${PITCH / 2}.,r)); vec2 a=abs(r); // a = distance to nearest road centre lines
        if(a.x<7.||a.y<7.){ road=true; layer=0.; tint=TAR*(.86+.3*n1);
          bool X=a.x<7.&&a.y<7.; if(!X){ bool v=a.x<7.; float s=v?r.x:r.y, q=abs(s), al=v?a.y:a.x, along=v?P.y:P.x; float dirSide=v?(s*r.y):(-s*r.x);
            if(al>12.){ float dbl=max(ln(q-.14,.055,px),0.); paint=dbl; pc=vec3(.95,.62,.1); float dash=ln(q-3.6,.06,px)*step(fract(along/6.),.5); if(dash>paint){ paint=dash; pc=vec3(.86);} }
            if(al>7.8&&al<10.8){ float z=step(fract((s+7.)/1.15),.52)*smoothstep(6.6,6.4,q); paint=z; pc=vec3(.86); }
            if(al>11.4&&al<11.9&&dirSide<0.&&q>.3&&q<6.7){ paint=1.; pc=vec3(.86); }
            wear=(exp(-pow((q-1.9)*1.1,2.))+exp(-pow((q-5.2)*1.1,2.)))*.5-.35*exp(-pow((q-3.5)*1.3,2.)); gutter=smoothstep(6.55,6.7,q); }
          paint*=.5+.5*smoothstep(.2,.6,n2+vn(P*4.)*.4); float crack=smoothstep(.03,.0,abs(vn(P*.33+3.)-.5))*smoothstep(.5,.65,n1); vec2 pid=floor(P/vec2(9.,5.)); float patch_=step(.93,hh(pid))*step(.12,min(fract(P.x/9.),fract(P.y/5.)));
          tint*=1.-wear*.22-crack*.4-gutter*.25-patch_*.3; tint*=mix(vec3(1.),vec3(1.12,1.07,.98),n3); }
        else { vec2 c=L-${PITCH / 2}.; vec2 b=abs(c); float m=max(b.x,b.y); vec2 id=floor((P+${HALF}.)/${PITCH}.); float t=texelFetch(tTy,ivec2(int(id.y),int(id.x)),0).r*255.; 
          layer=1.; scale=.34; tint=WALK*(.82+.3*n1);
          if(m>34.72){ tint*=1.12; } else if(m>34.62) tint*=.55;
          if(m<31.){ if(t>2.5){ layer=3.; scale=.45; tint=GRASS*(.8+.45*n1); layer2=5.; tint2=EARTH; mixk=smoothstep(.56,.8,vn(P*.11+2.))*.75; float dr=abs(mod(c.x+31.,21.)-18.); if(abs(b.y-26.)<6.&&dr<1.7){ layer=6.; scale=.3; tint=WALK*.95; mixk=0.; } }
            else if(t>1.5){ layer=0.; tint=TAR*1.12*(.85+.3*n1); float bx=abs(b.x-14.); if(bx<2.9&&b.y<27.){ paint=ln(mod(c.y+3.,6.)-0.,.06,px)+ln(mod(c.y+3.,6.)-6.,.06,px); } road=true; }
            else if(t>.5){ if(min(b.x,b.y)<2.6||length(c)<9.){ layer=1.; tint=WALK*vec3(1.02,.94,.82)*(.85+.2*n1); } else { layer=3.; scale=.45; tint=GRASS*vec3(.9,1.02,.85)*(.8+.45*n1); } }
            else { layer=6.; scale=.24; tint=WALK*vec3(.93,.93,.95)*(.78+.35*n1); float jt=min(abs(fract(c.x/5.)-.5),abs(fract(c.y/5.)-.5)); tint*=1.-.35*smoothstep(.008+px*.1,.0,jt); } } } }
      else { float s=max(P.y,-P.x)-${EDGE + 6}.; float beach=smoothstep(-2.,3.,s+n2*2.); float slope=1.-vWN.y; vec2 rd=texture2D(tRd,P/${(WORLD * 2).toFixed(1)}+.5).rg;
        layer=5.; scale=.3; tint=EARTH*mix(vec3(1.12,1.,.78),vec3(.72,.86,.62),smoothstep(.35,.75,n3*.6+n1*.4))*(.72+.5*vn(P*.043)); layer2=2.; scale2=.11; tint2=vec3(1.02,.98,.92)*(.8+.4*n1); mixk=smoothstep(.16,.36,slope+n2*.09-.03)+smoothstep(.66,.82,vn(P*.035))*.55;
        if(beach>.5){ layer=4.; scale=.22; tint=vec3(2.35,2.1,1.72)*(.9+.18*n1); mixk=0.; float wet=smoothstep(${(SEA + .75).toFixed(2)},${(SEA + .1).toFixed(2)},vW.y); tint*=1.-wet*.45; if(s<6.&&s>0.){ layer=1.; scale=.34; tint=WALK*vec3(1.05,.98,.88); } }
        else if(rd.x<2.6){ float e=rd.x+(n2-.5)*.7; if(rd.x<0.){ road=true; layer=0.; scale=.3; tint=TAR*(.92+.3*n1); mixk=0.; float q=abs(rd.y), w=q-rd.x; paint=ln(q-.15,.06,px); pc=vec3(.95,.62,.1); float ed=ln(rd.x+.55,.06,px); if(ed>paint){ paint=ed; pc=vec3(.86); } if(w>6.){ float along=dot(P,normalize(vec2(1.,.6))); float da=ln(q-3.6,.06,px)*step(fract(along/9.),.4); if(da>paint){ paint=da; pc=vec3(.86); } } paint*=.6+.4*n2; } else { layer=6.; scale=.3; tint=vec3(1.05,.92,.74); layer2=5.; tint2=EARTH; scale2=.3; mixk=smoothstep(.4,2.2,e); } } }
      vec3 g=texture(tG,vec3(P*scale,layer)).rgb; vec4 gn=texture(tN,vec3(P*scale,layer)); g*=tint;
      if(!city&&layer>4.5&&layer<5.5){ float fk=smoothstep(25.,140.,length(vViewPosition)); vec3 q=texture(tG,vec3(P.yx*.037+n3*.3,5.)).rgb; g=mix(g*(.55+q.g*2.6),q*tint*mix(.8,1.2,vn(P*.31)),fk); }
      if(layer2>1.5&&mixk>.02){ float k=clamp(mixk,0.,1.); vec3 g2=texture(tG,vec3(P*scale2,layer2)).rgb*tint2; if(layer2<2.5&&vWN.y<.82){ vec3 w=abs(vWN); w/=w.x+w.z+.001; g2=(texture(tG,vec3(vW.zy*scale2,2.)).rgb*w.x+texture(tG,vec3(vW.xy*scale2,2.)).rgb*w.z)*tint2; } if(layer2<2.5){ float fk=smoothstep(20.,160.,length(vViewPosition)); vec3 q=texture(tG,vec3((P.yx+vW.y*vec2(.6,.4))*.027,2.)).rgb*tint2; g2=mix(g2*(.6+q.g*3.),q*1.05,fk); } g=mix(g,g2,k); gn=mix(gn,texture(tN,vec3(P*scale2,layer2)),k); }
      if(city&&abs(vWN.y)<.3){ g=vec3(.42,.40,.37)*(.75+.4*vn(vec2(P.x+P.y,vW.y)*vec2(3.,20.)))*mix(.62,1.,smoothstep(.004,.012,abs(fract((P.x+P.y)*.4)-.5))); gn=vec4(.5,.5,.85,1.); paint=0.; }
      diffuseColor.rgb=mix(g,pc*.72,clamp(paint,0.,1.)*.86); roughnessFactor=mix(clamp(gn.b*1.05,.35,1.),.55,paint*.6); metalnessFactor=0.; float wetK=0.;
      if(uWet>.01&&vWN.y>.8&&city){ float pud=smoothstep(.5,.72,vn(P*.19+5.)*.75+vn(P*.8)*.25+(road?.1+gutter*.2:-.04)); wetK=uWet*mix(.45,1.,pud); diffuseColor.rgb*=1.-wetK*.45; roughnessFactor=mix(roughnessFactor,mix(.34,.045,pud),uWet); }`,
    bump: `{ vec2 nn=(gn.rg-.5)*2.*(1.-paint*.5)*(1.-wetK*.93); if(abs(vWN.y)>.3){ vec3 wn=normalize(vWN+vec3(nn.x,0.,-nn.y)*.95); if(wetK>.6) wn=normalize(wn+vec3(vn(P*3.+uTime*.3)-.5,0.,vn(P*3.+20.-uTime*.3)-.5)*.012); normal=normalize((viewMatrix*vec4(wn,0.)).xyz); } }`,
  });
}

export class Ground {
  constructor(renderer, scene, sky) { this.r = renderer; this.sky = sky; this.scene = scene; this.strips = []; }
  async build() {
    const mat = await groundMaterial(this.r), scene = this.scene, sky = this.sky; mat.name = 'ground';
    // 0.15 m kerb slabs, one instanced draw, bottom face never visible
    const slab = new BoxGeometry(70, KERB, 70), slabs = this.slabs = new InstancedMesh(slab, mat, BLOCKS * BLOCKS); let n = 0; const m = new Matrix4();
    for (let i = 0; i < BLOCKS; i++) for (let j = 0; j < BLOCKS; j++) slabs.setMatrixAt(n++, m.makeTranslation(blockCentre(i), KERB / 2, blockCentre(j))); slabs.receiveShadow = true; slabs.frustumCulled = false; scene.add(slabs);
    const plane = new Mesh(new PlaneGeometry(EDGE * 2, EDGE * 2).rotateX(-Math.PI / 2), mat); plane.receiveShadow = true; plane.renderOrder = 1; scene.add(plane);
    const { xs, h, n: N } = TERRAIN, strip = (i0, i1, j0, j1) => {
      const W = i1 - i0 + 1, H = j1 - j0 + 1, p = new Float32Array(W * H * 3), ix = []; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) p.set([xs[i0 + i], h[(j0 + j) * N + i0 + i], xs[j0 + j]], (j * W + i) * 3);
      for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) { const o = j * W + i; ix.push(o, o + W, o + 1, o + 1, o + W, o + W + 1); } const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); const s = new Mesh(g, mat); s.receiveShadow = true; s.renderOrder = 2; s.frustumCulled = false; g.computeBoundingBox(); scene.add(s); this.strips.push(s);
    };
    const cut = [0, CELLS / 2, CELLS, CELLS + 34, CELLS + 68, CELLS * 1.5 + 68, CELLS * 2 + 68]; for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) if (a < 2 || a > 3 || b < 2 || b > 3) strip(cut[a], cut[a + 1], cut[b], cut[b + 1]);
    { // mountains that close the horizon: square rings that get coarser with distance
      const R = [-6, 30, 75, 130, 200, 290, 400, 530, 680, 850, 1040].map(v => v + WORLD), S = 88, p = [], ix = []; R.forEach((r, k) => { for (let i = 0; i < S * 4; i++) { const e = i / S | 0, u = (i % S) / S * 2 - 1, [x, z] = [[u * r, -r], [r, u * r], [-u * r, r], [-r, -u * r]][e]; p.push(x, farTerrain(x, z) - (k ? 0 : 3), z); } });
      const N4 = S * 4; for (let k = 0; k < R.length - 1; k++) for (let i = 0; i < N4; i++) { const a = k * N4 + i, b = k * N4 + (i + 1) % N4; if (coast(p[a * 3], p[a * 3 + 2]) > 150 && coast(p[b * 3], p[b * 3 + 2]) > 150) continue; ix.push(a, b, a + N4, b, b + N4, a + N4); } const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setIndex(ix); g.computeVertexNormals(); const far = new Mesh(g, mat); far.frustumCulled = false; far.renderOrder = 2; scene.add(far);
    }
    const sea = this.sea = new Mesh(new PlaneGeometry(4800, 4800).rotateX(-Math.PI / 2), cityMaterial(new MeshStandardMaterial({ color: 0x04222c, roughness: .12, metalness: 0 }), {
      key: 'sea', env: '0.', uniforms: { uZen: sky.u.zenith, uHor: sky.u.horizon }, fp: 'uniform vec3 uZen,uHor; float sw(vec2 p,vec2 d,float f,float s){ return cos(dot(p,d)*f+uTime*s)*f; }',
      surface: `float al_=vW.x+vW.z; float shore=max(vW.z,-vW.x)-${(EDGE + 6 + 55).toFixed(1)}+sin(al_*.09)*1.6+sin(al_*.031)*2.; float fm=smoothstep(.55,1.,sin(shore*.42-uTime*.75+sin(al_*.13)))*smoothstep(26.,2.,shore); diffuseColor.rgb=mix(diffuseColor.rgb*(1.+smoothstep(40.,0.,shore)*vec3(3.,6.,5.)),vec3(.85),fm*.8); roughnessFactor=mix(.12,.8,fm);`, glow: '{ vec3 V=normalize(cameraPosition-vW), N=normalize(wN_); float F=.02+.98*pow(1.-max(dot(V,N),0.),5.); vec3 R=reflect(-V,N); glow_+=mix(uHor*.92,uZen,1.-exp(-max(R.y,0.)*3.2))*F; }',
      bump: `{ vec2 p=vW.xz; vec2 g=vec2(0.); g+=vec2(.8,.6)*sw(p,vec2(.8,.6),.5,1.1)*.16; g+=vec2(-.3,.95)*sw(p,vec2(-.3,.95),1.1,1.7)*.07; g+=vec2(.96,-.28)*sw(p,vec2(.96,-.28),2.3,2.4)*.03; g+=vec2(-.7,-.7)*sw(p,vec2(-.7,-.7),4.1,3.3)*.012; float f=1./(1.+length(vViewPosition)*.02+dot(vViewPosition,vViewPosition)*.0001); normal=normalize((viewMatrix*vec4(normalize(vec3(-g.x*f,1.,-g.y*f)),0.)).xyz); }`,
    })); sea.position.set(0, SEA, 0); sea.renderOrder = 3; scene.add(sea); this.seaBox = [new Box3(new Vector3(-2400, SEA - 1, 380), new Vector3(2400, SEA + 1, 2400)), new Box3(new Vector3(-2400, SEA - 1, -2400), new Vector3(-380, SEA + 1, 2400))];
  }
  update(culler) { for (const s of this.strips) s.visible = culler.test(s.geometry.boundingBox); this.sea.visible = this.seaBox.some(b => culler.test(b)); }
}
