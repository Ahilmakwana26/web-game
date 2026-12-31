// Build lighter copies of uncompressed GLBs without changing textures or original assets.
import fs from 'node:fs';
import path from 'node:path';
import { MeshoptSimplifier } from '../node_modules/three/examples/jsm/libs/meshopt_simplifier.module.js';
await MeshoptSimplifier.ready;
const inputs=[['plam_tree/Mexican_fan_palm.glb',.16],['tree/linden_tree.glb',.35],['tree/tree_elm.glb',.35],['tree/tree_animate.glb',.45]];
const widths={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
const types={5126:Float32Array,5125:Uint32Array,5123:Uint16Array,5121:Uint8Array,5122:Int16Array,5120:Int8Array};
const report=[];
for(const [file,ratio] of inputs){
 const input=fs.readFileSync(`public/assets/${file}`);
 const jsonSize=input.readUInt32LE(12),j=JSON.parse(input.subarray(20,20+jsonSize));
 const bin=input.subarray(28+jsonSize,28+jsonSize+input.readUInt32LE(20+jsonSize));
 const chunks=[Buffer.from(bin)];let total=bin.length;
 const append=(bytes)=>{const pad=(4-total%4)%4;if(pad){chunks.push(Buffer.alloc(pad));total+=pad;}const index=j.bufferViews.length;j.bufferViews.push({buffer:0,byteOffset:total,byteLength:bytes.length});chunks.push(bytes);total+=bytes.length;return index;};
 const read=(id)=>{const a=j.accessors[id],v=j.bufferViews[a.bufferView],C=types[a.componentType],n=widths[a.type];
  if(a.sparse)throw new Error('Sparse geometry unsupported');
  const result=new C(a.count*n);const stride=v.byteStride??n*C.BYTES_PER_ELEMENT;
  for(let i=0;i<a.count;i++)for(let k=0;k<n;k++){
   const off=(v.byteOffset??0)+(a.byteOffset??0)+i*stride+k*C.BYTES_PER_ELEMENT;
   result[i*n+k]=new C(bin.buffer,bin.byteOffset+off,1)[0];
  }return result;
 };
 let before=0,after=0;
 for(const mesh of j.meshes)for(const p of mesh.primitives){
  if(p.extensions?.KHR_draco_mesh_compression)throw new Error('Use uncompressed input');
  const positions=read(p.attributes.POSITION);
  const indices=p.indices===undefined?Uint32Array.from({length:positions.length/3},(_,i)=>i):new Uint32Array(read(p.indices));
  before+=indices.length/3;
  // Morph targets retain their original vertex numbering; just simplify their index stream.
  const [simple]=MeshoptSimplifier.simplify(indices,new Float32Array(positions),3,Math.floor(indices.length*ratio/3)*3,.02);
  after+=simple.length/3;
  if(p.targets || j.skins?.length){
   const accessor={bufferView:append(Buffer.from(simple.buffer,simple.byteOffset,simple.byteLength)),componentType:5125,count:simple.length,type:'SCALAR'};
   p.indices=j.accessors.push(accessor)-1;continue;
  }
  const unique=[...new Set(simple)],remap=new Map(unique.map((v,i)=>[v,i]));
  for(const [name,id] of Object.entries(p.attributes)){
   const a=j.accessors[id],values=read(id),n=widths[a.type],compact=new values.constructor(unique.length*n);
   unique.forEach((v,i)=>compact.set(values.subarray(v*n,(v+1)*n),i*n));
   const accessor={...a,bufferView:append(Buffer.from(compact.buffer)),byteOffset:0,count:unique.length};
   if(name==='POSITION'){
    accessor.min=[Infinity,Infinity,Infinity];accessor.max=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<compact.length;i++) {accessor.min[i%3]=Math.min(accessor.min[i%3],compact[i]);accessor.max[i%3]=Math.max(accessor.max[i%3],compact[i]);}
   }
   p.attributes[name]=j.accessors.push(accessor)-1;
  }
  const compact=Uint32Array.from(simple,v=>remap.get(v));
  p.indices=j.accessors.push({bufferView:append(Buffer.from(compact.buffer)),componentType:5125,count:compact.length,type:'SCALAR'})-1;
 }
 // Repack only referenced accessors and image views, removing unused high-detail geometry.
 const used=new Set();for(const m of j.meshes)for(const p of m.primitives){Object.values(p.attributes).forEach(i=>used.add(i));used.add(p.indices);for(const t of p.targets??[])Object.values(t).forEach(i=>used.add(i));}
 for(const s of j.skins??[])if(s.inverseBindMatrices!==undefined)used.add(s.inverseBindMatrices);
 for(const a of j.animations??[])for(const s of a.samplers){used.add(s.input);used.add(s.output);}
 const ids=[...used],map=new Map(ids.map((id,i)=>[id,i]));
 for(const m of j.meshes)for(const p of m.primitives){for(const k in p.attributes)p.attributes[k]=map.get(p.attributes[k]);p.indices=map.get(p.indices);for(const t of p.targets??[])for(const k in t)t[k]=map.get(t[k]);}
 for(const s of j.skins??[])if(s.inverseBindMatrices!==undefined)s.inverseBindMatrices=map.get(s.inverseBindMatrices);
 for(const a of j.animations??[])for(const s of a.samplers){s.input=map.get(s.input);s.output=map.get(s.output);}
 j.accessors=ids.map(i=>j.accessors[i]);
 const views=new Set(j.accessors.map(a=>a.bufferView).filter(i=>i!==undefined));
 for(const a of j.accessors)if(a.sparse){views.add(a.sparse.indices.bufferView);views.add(a.sparse.values.bufferView);}
 for(const image of j.images??[])if(image.bufferView!==undefined)views.add(image.bufferView);
 const combined=Buffer.concat(chunks),viewMap=new Map(),out=[];let offset=0;const newViews=[];
 for(const id of views){const v=j.bufferViews[id],pad=(4-offset%4)%4;if(pad){out.push(Buffer.alloc(pad));offset+=pad;}
  viewMap.set(id,newViews.length);newViews.push({...v,byteOffset:offset});out.push(combined.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength));offset+=v.byteLength;}
 for(const a of j.accessors){if(a.bufferView!==undefined)a.bufferView=viewMap.get(a.bufferView);if(a.sparse){a.sparse.indices.bufferView=viewMap.get(a.sparse.indices.bufferView);a.sparse.values.bufferView=viewMap.get(a.sparse.values.bufferView);}}
 for(const image of j.images??[])if(image.bufferView!==undefined)image.bufferView=viewMap.get(image.bufferView);
 j.bufferViews=newViews;j.buffers=[{byteLength:offset}];
 const padBin=(4-offset%4)%4;if(padBin)out.push(Buffer.alloc(padBin));const binary=Buffer.concat(out);
 const text=Buffer.from(JSON.stringify(j));const padded=Buffer.concat([text,Buffer.alloc((4-text.length%4)%4,32)]);
 const header=Buffer.alloc(20);header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);header.writeUInt32LE(28+padded.length+binary.length,8);header.writeUInt32LE(padded.length,12);header.writeUInt32LE(0x4e4f534a,16);
 const bh=Buffer.alloc(8);bh.writeUInt32LE(binary.length,0);bh.writeUInt32LE(0x004e4942,4);
 const output=`public/assets/optimized/${path.basename(file)}`;fs.writeFileSync(output,Buffer.concat([header,padded,bh,binary]));
 report.push({file,output,trianglesBefore:before,trianglesAfter:after,bytesBefore:input.length,bytesAfter:fs.statSync(output).size});
}
fs.writeFileSync('public/assets/optimized/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
