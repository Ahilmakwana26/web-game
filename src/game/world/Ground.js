import * as THREE from 'three';
import { COLORS, WORLD, ASSETS } from '../config.js';

/**
 * Ground: a thick box with the real ground texture on top.
 * The box has thickness so the player never sees "under" the ground.
 */
export function createGround(assets) {
  const group = new THREE.Group();
  group.name = 'Ground';

  const thickness = 2; // meters deep — prevents seeing under the world

  const groundTex = assets.loadMaterialTextures({
    color: ASSETS.groundColor,
    repeat: [WORLD.size / 4, WORLD.size / 4],
  });

  const topMat = new THREE.MeshStandardMaterial({
    map: groundTex.map,
    normalMap: groundTex.normalMap,
    roughnessMap: groundTex.roughnessMap,
    // Keep the walkable surface flat; relief comes from the normal map.
    
    color: 0xffffff,
    roughness: 1,
    metalness: 0,
  });

  // Side/bottom material (solid dark earth color so edges look natural).
  const sideMat = new THREE.MeshStandardMaterial({
    color: 0x4a3a2a,
    roughness: 1,
  });

  // BoxGeometry materials: [+x, -x, +y, -y, +z, -z]
  const materials = [sideMat, sideMat, topMat, sideMat, sideMat, sideMat];

  const geo = new THREE.BoxGeometry(WORLD.size, thickness, WORLD.size, 1, 1, 1);
  const mesh = new THREE.Mesh(geo, materials);
  mesh.position.y = -thickness / 2; // top face sits at y = 0
  mesh.receiveShadow = true;
  group.add(mesh);

  // Two cheap backdrop triangles hide the horizon edge; this is not a playable map extension.
  const backdrop=new THREE.Mesh(new THREE.PlaneGeometry(1200,1200),new THREE.MeshBasicMaterial({color:0x596c49}));
  backdrop.rotation.x=-Math.PI/2;backdrop.position.y=-.04;group.add(backdrop);
  return group;
}
