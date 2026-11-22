import * as THREE from 'three';
import { COLORS, ROAD, ASSETS } from '../config.js';

/** Textured street segments: no overlapping strips or individual marking meshes. */
export function createRoads(assets) {
  const group = new THREE.Group();
  group.name = 'Roads';
  const half = ROAD.blocks * ROAD.segmentLength / 2;
  const tex = assets.loadMaterialTextures({
    color: ASSETS.roadColor, normal: ASSETS.roadNormal,
    roughness: ASSETS.roadRoughness, repeat: [1, 1],
  });
  // Bake paint onto the supplied asphalt image instead of creating line geometry.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  const painted = new THREE.CanvasTexture(canvas);
  painted.colorSpace = THREE.SRGBColorSpace;
  painted.wrapS = painted.wrapT = THREE.RepeatWrapping;
  painted.repeat.set(1, (ROAD.segmentLength - ROAD.width) / ROAD.width);
  const paint = (image) => {
    if (image) ctx.drawImage(image, 0, 0, 1024, 1024);
    else { ctx.fillStyle = '#454545'; ctx.fillRect(0, 0, 1024, 1024); }
    ctx.fillStyle = '#e6dfae';
    ctx.fillRect(503, 150, 18, 350);
    ctx.fillStyle = '#deded5';
    ctx.fillRect(35, 0, 10, 1024);
    ctx.fillRect(979, 0, 10, 1024);
    painted.needsUpdate = true;
  };
  paint();
  new THREE.ImageLoader().load(ASSETS.roadColor, paint);
  const streetMat = new THREE.MeshStandardMaterial({
    map: painted, normalMap: tex.normalMap, roughnessMap: tex.roughnessMap,
    roughness: 0.38,
  });
  const junctionMat = new THREE.MeshStandardMaterial({
    map: tex.map, normalMap: tex.normalMap, roughnessMap: tex.roughnessMap,
    roughness: 0.38,
  });
  const pavement = assets.loadMaterialTextures({
    color: ASSETS.pavementColor, normal: ASSETS.pavementNormal,
    roughness: ASSETS.pavementRoughness,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: pavement.map, normalMap: pavement.normalMap,
    roughnessMap: pavement.roughnessMap, roughness: 0.85,
  });
  const segment = ROAD.segmentLength - ROAD.width;
  const addSurface = (x, z, w, d, mat, rotate = false) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    mesh.rotation.set(-Math.PI / 2, 0, rotate ? Math.PI / 2 : 0);
    mesh.position.set(x, 0.025, z);
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  const addWalk = (x, z, w, d) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.15, d), sidewalkMat);
    // World-sized UVs keep paving blocks the same size on both street axes.
    const uv = mesh.geometry.attributes.uv;
    const pos = mesh.geometry.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + x) / 2, (pos.getZ(i) + z) / 2);
    mesh.position.set(x, 0.075, z);
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  const rects = [];
  for (let i = 0; i <= ROAD.blocks; i++) {
    const c = -half + i * ROAD.segmentLength;
    rects.push({ minX: c - ROAD.width / 2, maxX: c + ROAD.width / 2, minZ: -half, maxZ: half });
    rects.push({ minX: -half, maxX: half, minZ: c - ROAD.width / 2, maxZ: c + ROAD.width / 2 });
    for (let j = 0; j <= ROAD.blocks; j++) {
      const other = -half + j * ROAD.segmentLength;
      addSurface(c, other, ROAD.width, ROAD.width, junctionMat);
      if (j === ROAD.blocks) continue;
      const mid = other + ROAD.segmentLength / 2;
      addSurface(c, mid, ROAD.width, segment, streetMat);
      addSurface(mid, c, ROAD.width, segment, streetMat, true);
      for (const side of [-1, 1]) {
        const edge = c + side * (ROAD.width / 2 + 1.25);
        addWalk(edge, mid, 2.5, segment);
        addWalk(mid, edge, segment, 2.5);
      }
    }
  }
  return { group, rects, half };
}
