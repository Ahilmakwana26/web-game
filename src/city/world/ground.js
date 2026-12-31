import { Mesh, PlaneGeometry, BoxGeometry, BufferGeometry, BufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, DataTexture, NearestFilter, LinearFilter, RGFormat, HalfFloatType, DataUtils, Box3, Vector3, Color, RedFormat, UnsignedByteType } from 'three';
import { BLOCKS, EDGE, HALF, KERB, PITCH, blockCentre, cityMaterial, REGION, RW, MEDIAN, MEDIAN_END, AVE_X, AVE_Z, roadLine } from '../core/shared.js';
import { loadCityTextures } from '../core/citytex.js';
import { TERRAIN, TYPES, SEA, FIELD, WORLD, CELLS, farTerrain, coast } from './plan.js';

const inList = (v, l) => '(' + l.map(i => `${v}==${i}.`).join('||') + ')';
/** One material draws roads, markings, pavements, lots, hills and beach. Everything is derived from world position. */
async function groundMaterial(renderer) {
  const A = `${import.meta.env.BASE_URL}assets/city/`, [color, nr] = await Promise.all([loadCityTextures(renderer, A + 'ground.tex', { aniso: 8 }), loadCityTextures(renderer, A + 'groundnr.tex', { srgb: false, compress: false, aniso: 8 })]), f16 = DataUtils.toHalfFloat, fd = new Uint16Array(FIELD.d.length * 2); for (let i = 0; i < FIELD.d.length; i++) { fd[i * 2] = f16(Math.min(60, FIELD.d[i] - FIELD.hw[i])); fd[i * 2 + 1] = f16(FIELD.s[i]); }
  const rd = new DataTexture(fd, FIELD.n, FIELD.n, RGFormat, HalfFloatType); rd.minFilter = rd.magFilter = LinearFilter; rd.needsUpdate = true; const T = { color, nr }, ty = new DataTexture(new Uint8Array(TYPES), BLOCKS, BLOCKS, RedFormat, UnsignedByteType); ty.magFilter = ty.minFilter = NearestFilter; ty.unpackAlignment = 1; ty.needsUpdate = true;
  return cityMaterial(new MeshStandardMaterial({ roughness: 1, metalness: 0 }), {
    key: 'ground', uniforms: { tG: { value: T.color }, tN: { value: T.nr }, tTy: { value: ty }, tRd: { value: rd } },
    fp: `precision highp sampler2DArray; uniform sampler2DArray tG,tN; uniform sampler2D tTy; uniform highp sampler2D tRd;
      float hh(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1.,0.)),f.x),mix(hh(i+vec2(0.,1.)),hh(i+1.),f.x),f.y); }
      float ln(float d,float w,float a){ return 1.-smoothstep(w-a,w+a,abs(d)); } vec2 v2(vec2 p){ return floor(p); }
      // painted kerbs: red by the junctions, now and then yellow for loading, bare concrete elsewhere
      vec3 kerbCol(vec2 b,vec2 id,float n){ float t=min(b.x,b.y), e=b.x>b.y?1.:0., h=hh(id*1.7+e*9.); if(t>19.+h*6.) return vec3(.52,.05,.04); if(h>.78&&t<9.) return vec3(.62,.42,.05); return vec3(0.); }`,
    surface: `vec2 P=vW.xz; vec2 A=abs(P); bool city=A.x<${EDGE}.&&A.y<${EDGE}.; float layer=0.,scale=.3; vec3 tint=vec3(1.); float paint=0.; vec3 pc=vec3(.85); float px=length(fwidth(P))*.7+.004; float gutter=0., wear=0.; float layer2=-1., mixk=0., scale2=.21; vec3 tint2=vec3(1.); bool road=false;
      float n1=vn(P*.13), n2=vn(P*.9+7.), n3=vn(P*.021+11.); float tar=0.; const vec3 TAR=vec3(.80,.785,.755), WALK=vec3(1.86,1.86,1.82), GRASS=vec3(1.3,1.18,.7), EARTH=vec3(1.12,1.04,.8);
      if(city){ vec2 L=mod(P+${HALF}.,${PITCH}.); vec2 r=L; r=mix(r,r-${PITCH}.,step(${PITCH / 2}.,r)); vec2 a=abs(r); // a = distance to nearest road centre lines
        if(a.x<${RW}.||a.y<${RW}.){ road=true; layer=0.; tint=TAR*(.88+.22*n1)*mix(vec3(1.),vec3(1.07,1.03,.95),n3);
          bool X=a.x<${RW}.&&a.y<${RW}.; vec2 id2=floor((P+${HALF}.)/${PITCH}.+.5); if(!X){ bool v=a.x<${RW}.; float s=v?r.x:r.y, q=abs(s), al=v?a.y:a.x, along=v?P.y:P.x, dirSide=v?(s*r.y):(-s*r.x); bool ave=v?${inList('id2.x', AVE_X)}:${inList('id2.y', AVE_Z)};
            float worn=.45+.55*smoothstep(.15,.5,n2*.6+vn(P*5.)*.4); vec3 YEL=vec3(.93,.62,.12), WHI=vec3(.84,.83,.8);
            if(ave&&al>${MEDIAN_END.toFixed(1)}&&q<${MEDIAN.toFixed(2)}&&vW.y>.06){ road=false; float rim=min(${MEDIAN.toFixed(2)}-q,al-${MEDIAN_END.toFixed(1)}); if(rim<.2){ layer=6.; tint=WALK*(.95+.15*n1); } else { layer=3.; scale=.45; tint=GRASS*(.75+.4*n1); layer2=5.; tint2=EARTH; mixk=smoothstep(.5,.75,vn(P*.4+9.)); } }
            else {
              if(al>15.6){ float mid=ave?ln(q-1.5,.055,px):ln(q-.15,.055,px); paint=mid; pc=YEL; float dash=ln(q-4.25,.06,px)*step(fract(along/9.),.36); if(dash>paint){ paint=dash; pc=WHI; }
                float pk=ln(q-7.75,.045,px)*.55; if(!v||ave) pk*=step(.25,fract(along/6.)); if(pk>paint&&al>19.){ paint=pk; pc=WHI; } }
              if(al>11.7&&al<14.5){ paint=step(fract((s+${RW}.)/1.22),.5)*smoothstep(10.4,10.2,q); pc=WHI; }
              if(al>15.3&&al<15.75&&dirSide<0.&&q>(ave?1.5:.3)&&q<10.2){ paint=1.; pc=WHI; }
              if(al>19.&&al<23.4&&dirSide<0.){ float lx=q-2.6, ly=al-19.; bool L2=mod(id2.x+id2.y,2.)<1.; float ar=step(abs(lx),.09)*step(.9,ly)*step(ly,3.8)+step(abs(lx),(ly)*.42)*step(ly,1.1); if(L2){ float hx=(lx+.95); ar=step(abs(lx),.09)*step(1.1,ly)*step(ly,3.8)+step(abs(ly-1.1),.1)*step(-.75,lx)*step(lx,.09)+step(abs(ly-1.1),(hx+.3)*.55)*step(0.,hx+.3)*step(hx,.35); } if(ar>.5){ paint=1.; pc=WHI; } }
              paint*=worn; float o1=abs(q-2.6), o2=abs(q-5.9); wear=exp(-pow(min(o1,o2)*1.5,2.)); gutter=smoothstep(10.32,10.36,q);
              tint*=1.-wear*.13*(.5+n2)+.09*exp(-pow((min(o1,o2)-.85)*3.,2.)); if(al<34.) tint*=1.-.16*wear*smoothstep(34.,16.,al)*step(dirSide,0.); } }
          vec2 pc2=v2(P/vec2(7.,4.6)); float pr=hh(pc2+3.); vec2 pf=fract(P/vec2(7.,4.6)); float pe=min(min(pf.x,1.-pf.x)*7.,min(pf.y,1.-pf.y)*4.6); if(pr>.9&&road){ float k=smoothstep(.0,.06,pe-.35); tint*=mix(1.,pr>.955?.68:1.17,k); tint*=1.-.4*k*smoothstep(.16,.02,abs(pe-.42)); }
          if(road){ vec2 wp=vec2(vn(P*.31+3.)-.5,vn(P*.31+17.)-.5)*3.2+vec2(vn(P*1.9)-.5,vn(P*1.9+9.)-.5)*.55, uv_=(P+wp)/vec2(17.,13.), ce=floor(uv_); vec2 cd=abs(fract(uv_)-.5)*vec2(17.,13.); vec2 gt=vec2(step(.45,hh(vec2(ce.x,floor(P.y/23.))+5.)),step(.4,hh(vec2(ce.y,floor(P.x/11.))+8.))); float wd=.018+px*.35, c1=min(cd.x+(1.-gt.x)*9.,cd.y+(1.-gt.y)*9.); float sl=smoothstep(wd+.035,wd,c1)*smoothstep(.3,.5,vn(P*.12+60.)); vec2 hv=(P+wp*.7)/vec2(5.3,3.9); vec2 hd2=abs(fract(hv)-.5)*vec2(5.3,3.9); float hair=smoothstep(.012+px*.4,.0,min(hd2.x,hd2.y))*smoothstep(.55,.72,vn(P*.1+40.)); tint*=1.-sl*.42-hair*.4*smoothstep(70.,15.,length(vViewPosition)); tar=sl;
            vec2 hc=floor(P/27.); if(hh(hc+71.)>.7){ vec2 hp=(hc+.25+.5*vec2(hh(hc+5.),hh(hc+9.)))*27.; float hd=length((P-hp)*vec2(1.,1.35))+(vn(P*1.7)-.5)*1.5+(vn(P*5.)-.5)*.35; float hk=smoothstep(1.75,1.5,hd); if(hk>.01){ paint*=1.-hk; tint=mix(tint,vec3(1.25,1.12,.94)*(.45+.75*smoothstep(.32,.6,vn(P*4.6))),hk*.85); tint*=1.-.45*smoothstep(.28,.0,abs(hd-1.6)); tar=0.; } } }
          if(gutter>.5){ layer=6.; scale=.3; tint=WALK*(.72+.2*n1); tint*=1.-.3*smoothstep(.02+px*.4,.0,abs(fract((a.x<${RW}.?P.y:P.x)/3.)-.5)*3.); tint*=1.-.3*smoothstep(10.75,11.,min(a.x,a.y)); } }
        else { vec2 c=L-${PITCH / 2}.; vec2 b=abs(c); float m=max(b.x,b.y); vec2 id=floor((P+${HALF}.)/${PITCH}.); float t=texelFetch(tTy,ivec2(int(id.y),int(id.x)),0).r*255.; 
          layer=1.; scale=.34; tint=WALK*(.82+.3*n1);
          if(m>34.7){ layer=6.; tint*=1.05; vec3 kc=kerbCol(b,id,n2); tint=mix(tint,kc*3.1,kc.r>.01?.86*smoothstep(.2,.45,vn(P*3.)*.6+n2*.4):0.); } else if(m>34.62) tint*=.55;
          if(m<31.){ if(t>2.5){ layer=3.; scale=.45; tint=GRASS*(.8+.45*n1); layer2=5.; tint2=EARTH; mixk=smoothstep(.56,.8,vn(P*.11+2.))*.75; float dr=abs(mod(c.x+31.,21.)-18.); if(abs(b.y-26.)<6.&&dr<1.7){ layer=6.; scale=.3; tint=WALK*.95; mixk=0.; } }
            else if(t>1.5){ layer=0.; tint=TAR*1.12*(.85+.3*n1); float bx=abs(b.x-14.); if(bx<2.9&&b.y<27.){ paint=ln(mod(c.y+3.,6.)-0.,.06,px)+ln(mod(c.y+3.,6.)-6.,.06,px); } road=true; }
            else if(t>.5){ if(min(b.x,b.y)<2.6||length(c)<9.){ layer=1.; tint=WALK*vec3(1.02,.94,.82)*(.85+.2*n1); } else { layer=3.; scale=.45; tint=GRASS*vec3(.9,1.02,.85)*(.8+.45*n1); } }
            else { layer=6.; scale=.24; tint=WALK*vec3(.93,.93,.95)*(.78+.35*n1); float jt=min(abs(fract(c.x/5.)-.5),abs(fract(c.y/5.)-.5)); tint*=1.-.35*smoothstep(.008+px*.1,.0,jt); } } } }
      else { float s=max(P.y,-P.x)-${EDGE + 6}.; float beach=smoothstep(-2.,3.,s+n2*2.); float slope=1.-vWN.y; vec2 rd=texture2D(tRd,P/${(WORLD * 2).toFixed(1)}+.5).rg;
        layer=5.; scale=.3; tint=EARTH*mix(vec3(1.12,1.,.78),vec3(.72,.86,.62),smoothstep(.35,.75,n3*.6+n1*.4))*(.72+.5*vn(P*.043)); layer2=2.; scale2=.11; tint2=vec3(1.02,.98,.92)*(.8+.4*n1); mixk=smoothstep(.16,.36,slope+n2*.09-.03)+smoothstep(.66,.82,vn(P*.035))*.55;
        if(beach>.5){ layer=4.; scale=.22; tint=vec3(2.35,2.1,1.72)*(.9+.18*n1); mixk=0.; float wet=smoothstep(${(SEA + .75).toFixed(2)},${(SEA + .1).toFixed(2)},vW.y); tint*=1.-wet*.45; if(s<6.&&s>0.){ layer=1.; scale=.34; tint=WALK*vec3(1.05,.98,.88); } }
        else if(rd.x<2.6){ float e=rd.x+(n2-.5)*.7; if(rd.x<0.){ road=true; layer=0.; scale=.3; tint=TAR*(.92+.3*n1); mixk=0.; float q=abs(rd.y), w=q-rd.x; paint=ln(q-.15,.06,px); pc=vec3(.95,.62,.1); float ed=ln(rd.x+.55,.06,px); if(ed>paint){ paint=ed; pc=vec3(.86); } if(w>6.){ float along=dot(P,normalize(vec2(1.,.6))); float da=ln(q-3.6,.06,px)*step(fract(along/9.),.4); if(da>paint){ paint=da; pc=vec3(.86); } } paint*=.6+.4*n2; } else { layer=6.; scale=.3; tint=vec3(1.05,.92,.74); layer2=5.; tint2=EARTH; scale2=.3; mixk=smoothstep(.4,2.2,e); } } }
      vec3 g=texture(tG,vec3(P*scale,layer)).rgb; vec4 gn=texture(tN,vec3(P*scale,layer)); if(city&&layer>5.5) g=mix(textureLod(tG,vec3(P*scale,6.),9.).rgb,g,.3); g*=tint;
      if(!city&&layer>4.5&&layer<5.5){ float fk=smoothstep(25.,140.,length(vViewPosition)); vec3 q=texture(tG,vec3(P.yx*.037+n3*.3,5.)).rgb; g=mix(g*(.55+q.g*2.6),q*tint*mix(.8,1.2,vn(P*.31)),fk); }
      if(layer2>1.5&&mixk>.02){ float k=clamp(mixk,0.,1.); vec3 g2=texture(tG,vec3(P*scale2,layer2)).rgb*tint2; if(layer2<2.5&&vWN.y<.82){ vec3 w=abs(vWN); w/=w.x+w.z+.001; g2=(texture(tG,vec3(vW.zy*scale2,2.)).rgb*w.x+texture(tG,vec3(vW.xy*scale2,2.)).rgb*w.z)*tint2; } if(layer2<2.5){ float fk=smoothstep(20.,160.,length(vViewPosition)); vec3 q=texture(tG,vec3((P.yx+vW.y*vec2(.6,.4))*.027,2.)).rgb*tint2; g2=mix(g2*(.6+q.g*3.),q*1.05,fk); } g=mix(g,g2,k); gn=mix(gn,texture(tN,vec3(P*scale2,layer2)),k); }
      if(city&&abs(vWN.y)<.3){ g=vec3(.42,.40,.37)*(.75+.4*vn(vec2(P.x+P.y,vW.y)*vec2(3.,20.)))*mix(.62,1.,smoothstep(.004,.012,abs(fract((P.x+P.y)*.4)-.5))); { vec2 L=mod(P+${HALF}.,${PITCH}.)-${PITCH / 2}.; vec2 id=floor((P+${HALF}.)/${PITCH}.); vec3 kc=max(abs(L.x),abs(L.y))<35.2?kerbCol(abs(L),id,.5):vec3(0.); if(kc.r>.01) g=mix(g,kc,.8*smoothstep(.2,.5,vn(vec2(P.x+P.y,vW.y*6.)*2.))); else g*=1.25; } gn=vec4(.5,.5,.85,1.); paint=0.; }
      diffuseColor.rgb=mix(g,pc*.72,clamp(paint,0.,1.)*.86); roughnessFactor=mix(clamp(gn.b*1.05,.45,1.),.6,paint*.6); roughnessFactor=mix(roughnessFactor,.42,tar); metalnessFactor=0.; float wetK=0.;
      if(uWet>.01&&vWN.y>.8&&city){ float pud=smoothstep(.5,.72,vn(P*.19+5.)*.75+vn(P*.8)*.25+(road?.1+gutter*.2:-.04)); wetK=uWet*mix(.45,1.,pud); diffuseColor.rgb*=1.-wetK*.45; roughnessFactor=mix(roughnessFactor,mix(.34,.045,pud),uWet); }`,
    bump: `{ vec2 nn=(gn.rg-.5)*2.*(1.-paint*.5)*(1.-wetK*.93); if(abs(vWN.y)>.3){ vec3 wn=normalize(vWN+vec3(nn.x,0.,-nn.y)*.95); if(wetK>.6) wn=normalize(wn+vec3(vn(P*3.+uTime*.3)-.5,0.,vn(P*3.+20.-uTime*.3)-.5)*.012); normal=normalize((viewMatrix*vec4(wn,0.)).xyz); } }`,
  });
}

export class Ground {
  constructor(renderer, scene, sky) { this.r = renderer; this.sky = sky; this.scene = scene; this.strips = []; }
  async build() {
    const medians = []; for (const [list, v] of [[AVE_X, 1], [AVE_Z, 0]]) for (const i of list) for (let j = 0; j < BLOCKS; j++) medians.push([v ? roadLine(i) : blockCentre(j), v ? blockCentre(j) : roadLine(i), v]);
    const mat = await groundMaterial(this.r), scene = this.scene, sky = this.sky; mat.name = 'ground';
    // 0.15 m kerb slabs, one instanced draw, bottom face never visible
    const slab = new BoxGeometry(70, KERB, 70), slabs = this.slabs = new InstancedMesh(slab, mat, BLOCKS * BLOCKS); let n = 0; const m = new Matrix4();
    for (let i = 0; i < BLOCKS; i++) for (let j = 0; j < BLOCKS; j++) slabs.setMatrixAt(n++, m.makeTranslation(blockCentre(i), KERB / 2, blockCentre(j))); slabs.receiveShadow = true; slabs.frustumCulled = false; scene.add(slabs);
    const strips = new InstancedMesh(new BoxGeometry(MEDIAN * 2, KERB, PITCH - MEDIAN_END * 2), mat, medians.length); medians.forEach(([x, z, v], i) => { m.makeRotationY(v ? 0 : Math.PI / 2).setPosition(x, KERB / 2, z); strips.setMatrixAt(i, m); }); strips.receiveShadow = true; strips.frustumCulled = false; scene.add(strips);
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
