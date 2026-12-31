import * as THREE from 'three';
/** Collapse repeated static meshes to shared instanced draws; animated objects stay separate. */
export function batchStaticMeshes(root) {
  root.updateMatrixWorld(true);
  const buckets=new Map();
  function collect(object) {
    if(object.userData.dynamic)return;
    if(object.isMesh && !object.isSkinnedMesh && !object.geometry.morphAttributes.position && !Array.isArray(object.material) && !object.material.transparent){
      const key=`${object.geometry.uuid}:${object.material.uuid}:${object.castShadow}:${object.receiveShadow}`;
      if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(object);
    }
    for(const child of object.children)collect(child);
  }
  collect(root);let before=0,after=0;
  const inverse=new THREE.Matrix4().copy(root.matrixWorld).invert();
  for(const meshes of buckets.values()){
    if(meshes.length<3)continue;
    const first=meshes[0],batch=new THREE.InstancedMesh(first.geometry,first.material,meshes.length);
    batch.name='Batched '+(first.name || 'scenery');batch.castShadow=first.castShadow;batch.receiveShadow=first.receiveShadow;
    meshes.forEach((mesh,i)=>batch.setMatrixAt(i,new THREE.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld)));
    batch.computeBoundingSphere();root.add(batch);
    for(const mesh of meshes)mesh.removeFromParent();
    before+=meshes.length;after++;
  }
  return {drawsBefore:before,drawsAfter:after};
}
