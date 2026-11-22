import * as THREE from 'three';
import { ASSETS } from '../config.js';

/** Small garden lawns and pedestrian routes between the avenue and each home. */
export function createGardens(assets) {
  const group = new THREE.Group();
  group.name = 'Pocket gardens';
  const lawn = new THREE.MeshStandardMaterial({ color: 0x527449, roughness: 1 });
  const maps = assets.loadMaterialTextures({ color: ASSETS.pavementColor,
    normal: ASSETS.pavementNormal, roughness: ASSETS.pavementRoughness });
  const paving = new THREE.MeshStandardMaterial({ map: maps.map, normalMap: maps.normalMap,
    roughnessMap: maps.roughnessMap, roughness: .85 });
  const plane = (x,z,w,d,mat,y) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w,d),mat);
    if(mat === paving) {
      const uv=mesh.geometry.attributes.uv;
      for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*w/2,uv.getY(i)*d/2);
    }
    mesh.rotation.x=-Math.PI/2;
    mesh.position.set(x,y,z);
    mesh.receiveShadow=true;
    group.add(mesh);
  };
  for(const sx of [-1,1]) for(const sz of [-1,1]) {
    plane(sx*24,sz*24,32,32,lawn,.012);
    // Openings in the flower borders lead to an L-shaped garden walk.
    plane(sx*23,sz*16,2.2,17,paving,.018);
    plane(sx*27,sz*23,10,2.2,paving,.019);
  }
  return group;
}
