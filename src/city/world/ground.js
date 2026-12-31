import { Mesh, PlaneGeometry, BoxGeometry, BufferGeometry, BufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, DataTexture, NearestFilter, Box3, Vector3, Color, RedFormat, UnsignedByteType } from 'three';
import { BLOCKS, EDGE, HALF, KERB, PITCH, blockCentre, cityMaterial, REGION } from '../core/shared.js';
import { groundTextures } from './textures.js';
import { TERRAIN, TYPES, SEA } from './plan.js';

/** One material draws roads, markings, pavements, lots, hills and beach. Everything is derived from world position. */
async function groundMaterial() {
  const T = await groundTextures(), ty = new DataTexture(new Uint8Array(TYPES), BLOCKS, BLOCKS, RedFormat, UnsignedByteType); ty.magFilter = ty.minFilter = NearestFilter; ty.unpackAlignment = 1; ty.needsUpdate = true;
  return cityMaterial(new MeshStandardMaterial({ roughness: 1, metalness: 0 }), {
    key: 'ground', uniforms: { tG: { value: T.color }, tN: { value: T.nr }, tTy: { value: ty } },
    fp: `precision highp sampler2DArray; uniform sampler2DArray tG,tN; uniform sampler2D tTy;
      float hh(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1.,0.)),f.x),mix(hh(i+vec2(0.,1.)),hh(i+1.),f.x),f.y); }
      float ln(float d,float w,float a){ return 1.-smoothstep(w-a,w+a,abs(d)); }`,
    surface: `vec2 P=vW.xz; vec2 A=abs(P); bool city=A.x<${EDGE}.&&A.y<${EDGE}.; float layer=0.,scale=.22; vec3 tint=vec3(1.); float paint=0.; vec3 pc=vec3(.85); float px=length(fwidth(P))*.7+.004; float gutter=0., wear=0.; float layer2=-1., mixk=0.; bool road=false;
      float n1=vn(P*.13), n2=vn(P*.9+7.);
      if(city){ vec2 L=mod(P+${HALF}.,${PITCH}.); vec2 r=L; r=mix(r,r-${PITCH}.,step(${PITCH / 2}.,r)); vec2 a=abs(r); // a = distance to nearest road centre lines
        if(a.x<7.||a.y<7.){ road=true; layer=0.; tint=vec3(2.1,2.06,2.)*(.82+.3*n1);
          bool X=a.x<7.&&a.y<7.; if(!X){ bool v=a.x<7.; float s=v?r.x:r.y, q=abs(s), al=v?a.y:a.x, along=v?P.y:P.x; float dirSide=v?(s*r.y):(-s*r.x);
            if(al>12.){ float dbl=max(ln(q-.14,.055,px),0.); paint=dbl; pc=vec3(.95,.62,.1); float dash=ln(q-3.6,.06,px)*step(fract(along/6.),.5); if(dash>paint){ paint=dash; pc=vec3(.86);} }
            if(al>7.8&&al<10.8){ float z=step(fract((s+7.)/1.15),.52)*smoothstep(6.6,6.4,q); paint=z; pc=vec3(.86); }
            if(al>11.4&&al<11.9&&dirSide<0.&&q>.3&&q<6.7){ paint=1.; pc=vec3(.86); }
            wear=(exp(-pow((q-1.9)*1.1,2.))+exp(-pow((q-5.2)*1.1,2.)))*.5; gutter=smoothstep(6.55,6.7,q); }
          paint*=.55+.45*smoothstep(.2,.6,n2+vn(P*4.)*.4); float crack=smoothstep(.035,.0,abs(vn(P*.33+3.)-.5))*smoothstep(.55,.7,n1); tint*=1.-wear*.18-crack*.35-gutter*.25; }
        else { vec2 c=L-${PITCH / 2}.; vec2 b=abs(c); float m=max(b.x,b.y); vec2 id=floor((P+${HALF}.)/${PITCH}.); float t=texelFetch(tTy,ivec2(int(id.y),int(id.x)),0).r*255.; 
          layer=1.; scale=.33; tint=vec3(1.6,1.52,1.42)*(.8+.3*n1);
          if(m>34.72){ tint*=1.12; } else if(m>34.62) tint*=.55;
          if(m<31.){ if(t>2.5){ layer=3.; scale=.4; tint=vec3(1.15,.95,.85)*(.75+.5*n1); float dr=abs(mod(c.x+30.75+3.6,20.5)-10.25-0.); if(abs(b.y-26.)<6.&&dr<1.6){ layer=1.; scale=.33; tint=vec3(.9); } }
            else if(t>1.5){ layer=0.; tint=vec3(2.2,2.15,2.1); scale=.22; float bx=abs(b.x-14.); if(bx<2.9&&b.y<27.){ paint=ln(mod(c.y+3.,6.)-0.,.06,px)+ln(mod(c.y+3.,6.)-6.,.06,px); } road=true; }
            else if(t>.5){ if(min(b.x,b.y)<2.6||length(c)<9.){ layer=1.; tint=vec3(1.05,.92,.78)*(.85+.2*n1); } else { layer=3.; scale=.4; tint=vec3(1.1,.93,.8)*(.7+.55*n1); } }
            else { tint=vec3(1.5,1.46,1.4)*(.8+.25*n1); scale=.2; } } } }
      else { float s=P.y-${EDGE + 6}.; float beach=smoothstep(-2.,3.,s+n2*2.-max(0.,A.x-${EDGE}.)*.12); float slope=1.-vWN.y; layer=3.; scale=.3; tint=mix(vec3(1.,.86,.5),vec3(.8,.95,.6),n1)*(.75+.35*vn(P*.02));
        layer2=2.; mixk=smoothstep(.10,.26,slope+n2*.07-.02)+smoothstep(.58,.8,vn(P*.035))*.8; if(beach>.5){ layer=4.; scale=.35; tint=vec3(1.)*(.9+.15*n1); mixk=0.; float wet=smoothstep(${(SEA + .75).toFixed(2)},${(SEA + .1).toFixed(2)},vW.y); tint*=1.-wet*.45; if(s<6.&&s>0.){ layer=1.; scale=.33; tint=vec3(1.05,.95,.82); } } }
      vec3 g=texture(tG,vec3(P*scale,layer)).rgb; vec4 gn=texture(tN,vec3(P*scale,layer)); 
      if(mixk>.02){ vec3 g2=texture(tG,vec3(P*.21,layer2)).rgb*vec3(1.25,1.02,.8); g=mix(g*tint,g2,clamp(mixk,0.,1.)); gn=mix(gn,texture(tN,vec3(P*.21,layer2)),clamp(mixk,0.,1.)); } else g*=tint;
      if(abs(vWN.y)<.3){ g=vec3(.42,.40,.37)*(.75+.4*vn(vec2(P.x+P.y,vW.y)*vec2(3.,20.)))*step(.04,abs(fract((P.x+P.y)*.4)-.5)+.02); gn=vec4(.5,.5,.85,1.); paint=0.; }
      diffuseColor.rgb=mix(g,pc*.72,paint*.86); roughnessFactor=mix(clamp(gn.b*1.05,.3,1.),.55,paint*.6); metalnessFactor=0.; float wetK=0.;
      if(uWet>.01&&vWN.y>.8&&city){ float pud=smoothstep(.5,.72,vn(P*.19+5.)*.75+vn(P*.8)*.25+(road?.1+gutter*.2:-.04)); wetK=uWet*mix(.45,1.,pud); diffuseColor.rgb*=1.-wetK*.45; roughnessFactor=mix(roughnessFactor,mix(.34,.045,pud),uWet); }`,
    bump: `{ vec2 nn=(gn.rg-.5)*2.*(1.-paint*.5)*(1.-wetK*.93); if(abs(vWN.y)>.3){ vec3 wn=normalize(vWN+vec3(nn.x,0.,-nn.y)*.95); if(wetK>.6) wn=normalize(wn+vec3(vn(P*3.+uTime*.3)-.5,0.,vn(P*3.+20.-uTime*.3)-.5)*.012); normal=normalize((viewMatrix*vec4(wn,0.)).xyz); } }`,
  });
}

export class Ground {
  constructor(scene) { this.scene = scene; this.strips = []; }
  async build() {
    const mat = await groundMaterial(), scene = this.scene; mat.name = 'ground';
    // 0.15 m kerb slabs, one instanced draw, bottom face never visible
    const slab = new BoxGeometry(70, KERB, 70), slabs = this.slabs = new InstancedMesh(slab, mat, BLOCKS * BLOCKS); let n = 0; const m = new Matrix4();
    for (let i = 0; i < BLOCKS; i++) for (let j = 0; j < BLOCKS; j++) slabs.setMatrixAt(n++, m.makeTranslation(blockCentre(i), KERB / 2, blockCentre(j))); slabs.receiveShadow = true; slabs.frustumCulled = false; scene.add(slabs);
    const plane = new Mesh(new PlaneGeometry(EDGE * 2, EDGE * 2).rotateX(-Math.PI / 2), mat); plane.receiveShadow = true; plane.renderOrder = 1; scene.add(plane);
    const { xs, h, n: N } = TERRAIN, strip = (i0, i1, j0, j1) => {
      const W = i1 - i0 + 1, H = j1 - j0 + 1, p = new Float32Array(W * H * 3), ix = []; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) p.set([xs[i0 + i], h[(j0 + j) * N + i0 + i], xs[j0 + j]], (j * W + i) * 3);
      for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) { const o = j * W + i; ix.push(o, o + W, o + 1, o + 1, o + W, o + W + 1); } const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); const s = new Mesh(g, mat); s.receiveShadow = true; s.renderOrder = 2; s.frustumCulled = false; g.computeBoundingBox(); scene.add(s); this.strips.push(s);
    };
    for (const [a, b] of [[0, 42], [42, 76], [76, 110], [110, 152]]) { strip(a, b, 0, 42); strip(a, b, 110, 152); } for (const [a, b] of [[42, 76], [76, 110]]) { strip(0, 42, a, b); strip(110, 152, a, b); }
    const sea = this.sea = new Mesh(new PlaneGeometry(2400, 900).rotateX(-Math.PI / 2), cityMaterial(new MeshStandardMaterial({ color: 0x04222c, roughness: .12, metalness: 0 }), {
      key: 'sea', fp: 'float sw(vec2 p,vec2 d,float f,float s){ return cos(dot(p,d)*f+uTime*s)*f; }',
      surface: `float shore=vW.z-${(EDGE + 6 + 55).toFixed(1)}+sin(vW.x*.09)*1.6+sin(vW.x*.031)*2.; float fm=smoothstep(.55,1.,sin(shore*.42-uTime*.75+sin(vW.x*.13)))*smoothstep(26.,2.,shore); diffuseColor.rgb=mix(diffuseColor.rgb*(1.+smoothstep(40.,0.,shore)*vec3(3.,6.,5.)),vec3(.85),fm*.8); roughnessFactor=mix(.12,.8,fm);`,
      bump: `{ vec2 p=vW.xz; vec2 g=vec2(0.); g+=vec2(.8,.6)*sw(p,vec2(.8,.6),.5,1.1)*.16; g+=vec2(-.3,.95)*sw(p,vec2(-.3,.95),1.1,1.7)*.07; g+=vec2(.96,-.28)*sw(p,vec2(.96,-.28),2.3,2.4)*.03; g+=vec2(-.7,-.7)*sw(p,vec2(-.7,-.7),4.1,3.3)*.012; float f=1./(1.+length(vViewPosition)*.012); normal=normalize((viewMatrix*vec4(normalize(vec3(-g.x*f,1.,-g.y*f)),0.)).xyz); }`,
    })); sea.position.set(0, SEA, 350 + 450); scene.add(sea); this.seaBox = new Box3(new Vector3(-1200, SEA - 1, 380), new Vector3(1200, SEA + 1, 1200));
  }
  update(culler) { for (const s of this.strips) s.visible = culler.test(s.geometry.boundingBox); this.sea.visible = culler.test(this.seaBox); }
}
