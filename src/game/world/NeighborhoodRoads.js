import * as THREE from 'three';
import { ASSETS } from '../config.js';

export const ROAD_RECTS = [
  {minX:-5,maxX:5,minZ:-60,maxZ:60},
  {minX:-53,maxX:-43,minZ:-33,maxZ:33},
  {minX:-48,maxX:0,minZ:-33,maxZ:-23},
  {minX:-48,maxX:0,minZ:23,maxZ:33},
];
export const WALK_RECTS = [
  {minX:5,maxX:9.5,minZ:-60,maxZ:60},
  ...[[-60,-33],[-23,23],[33,60]].map(([minZ,maxZ])=>({minX:-9.5,maxX:-5,minZ,maxZ})),
  ...[[-57.5,-53],[-43,-38.5]].map(([minX,maxX])=>({minX,maxX,minZ:-23,maxZ:23})),
  ...[-28,28].flatMap(z=>[-1,1].map(side=>({minX:-43,maxX:-5,minZ:z+side*7.25-2.25,maxZ:z+side*7.25+2.25}))),
];
export function surfaceHeight(x,z) {
  if(WALK_RECTS.some(r=>x>=r.minX&&x<=r.maxX&&z>=r.minZ&&z<=r.maxZ))return .16;
  return ROAD_RECTS.some(r=>x>=r.minX&&x<=r.maxX&&z>=r.minZ&&z<=r.maxZ)? .06:0;
}

/** Four straight corridors, with trimmed road modules and unmarked junction squares. */
export function buildNeighborhoodRoads(assets, road, fit) {
  const group=new THREE.Group(); group.name='Neighborhood streets';
  const materials=[];
  const size=new THREE.Box3().setFromObject(road).getSize(new THREE.Vector3());
  const nativeLength=size.z*10/size.x;
  const segment=(x,z,length,rotation=0)=>{
    const object=fit(road,'x',10);
    object.scale.z=length/nativeLength;
    object.rotation.y=rotation;object.position.set(x,.015,z);
    object.traverse(o=>{if(o.isMesh){
      o.material=o.material.clone();o.material.normalScale?.setScalar(.25);
      o.material.roughness=.28;materials.push(o.material);
    }});
    group.add(object);
  };
  for(const [start,end] of [[-60,-33],[-23,23],[33,60]]) segment(0,(start+end)/2,end-start);
  segment(-48,0,46);
  for(const z of [-28,28])segment(-24,z,38,Math.PI/2);
  const asphalt=assets.loadMaterialTextures({color:ASSETS.roadColor,normal:ASSETS.roadNormal,roughness:ASSETS.roadRoughness,repeat:[2,2]});
  const junctionMat=new THREE.MeshStandardMaterial({...asphalt,roughness:.28});
  materials.push(junctionMat);
  for(const x of [-48,0])for(const z of [-28,28]) {
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(10,10),junctionMat);
    mesh.rotation.x=-Math.PI/2;mesh.position.set(x,.06,z);mesh.receiveShadow=true;group.add(mesh);
  }
  const pavement=assets.loadMaterialTextures({color:ASSETS.pavementColor,normal:ASSETS.pavementNormal,roughness:ASSETS.pavementRoughness});
  const paving=new THREE.MeshStandardMaterial({...pavement,roughness:.6});
  for(const r of WALK_RECTS){
    const w=r.maxX-r.minX,d=r.maxZ-r.minZ;
    const geometry=new THREE.BoxGeometry(w,.16,d);
    const uv=geometry.attributes.uv,p=geometry.attributes.position;
    for(let i=0;i<uv.count;i++)uv.setXY(i,(p.getX(i)+(r.minX+r.maxX)/2)/2,(p.getZ(i)+(r.minZ+r.maxZ)/2)/2);
    const mesh=new THREE.Mesh(geometry,paving);mesh.position.set((r.minX+r.maxX)/2,.08,(r.minZ+r.maxZ)/2);
    mesh.receiveShadow=true;group.add(mesh);
  }
  return {group,materials};
}
