import * as THREE from 'three';
import { COLORS } from '../config.js';
import { pick, rand, randInt } from '../utils/math.js';

/**
 * Low-poly tree: cylinder trunk + cone foliage (pine) or icosahedron (round).
 */
export function createTree({ type = 'pine', scale = 1 } = {}) {
  const group = new THREE.Group();
  group.name = 'Tree';

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.25 * scale, 0.35 * scale, 2 * scale, 6),
    new THREE.MeshStandardMaterial({ color: COLORS.trunk, roughness: 1 }),
  );
  trunk.position.y = 1 * scale;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  group.add(trunk);

  const leafColor = pick(COLORS.leaves);
  const leafMat = new THREE.MeshStandardMaterial({
    color: leafColor,
    roughness: 0.9,
    flatShading: true,
  });

  if (type === 'pine') {
    const layers = randInt(2, 3);
    for (let i = 0; i < layers; i++) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry((1.6 - i * 0.35) * scale, 2 * scale, 7),
        leafMat,
      );
      cone.position.y = (2 + i * 1.1) * scale;
      cone.castShadow = true;
      group.add(cone);
    }
  } else {
    // Round / bushy tree.
    const ball = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.6 * scale, 1),
      leafMat,
    );
    ball.position.y = 3 * scale;
    ball.castShadow = true;
    group.add(ball);
  }

  return group;
}

/**
 * Low-poly palm tree (matches the reference vibe).
 */
export function createPalm({ scale = 1 } = {}) {
  const group = new THREE.Group();
  group.name = 'Palm';

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2 * scale, 0.3 * scale, 5 * scale, 7),
    new THREE.MeshStandardMaterial({ color: COLORS.palmTrunk, roughness: 1 }),
  );
  trunk.position.y = 2.5 * scale;
  trunk.castShadow = true;
  group.add(trunk);

  const leafMat = new THREE.MeshStandardMaterial({
    color: COLORS.palmLeaves,
    roughness: 0.9,
    flatShading: true,
    side: THREE.DoubleSide,
  });

  for (let i = 0; i < 12; i++) {
    const angle = i / 12 * Math.PI * 2;
    const positions = [], indices = [];
    for (let j = 0; j <= 10; j++) {
      const t = j / 10;
      const reach = t * 3.5 * scale;
      const y = (5 + Math.sin(t * Math.PI) * .8 - t * .9) * scale;
      const width = Math.sin(t * Math.PI) * .42 * scale + .015;
      for (const side of [-1, 1]) positions.push(
        Math.cos(angle)*reach + Math.sin(angle)*width*side,
        y, Math.sin(angle)*reach - Math.cos(angle)*width*side);
      if (j < 10) { const k=j*2; indices.push(k,k+1,k+2,k+1,k+3,k+2); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const frond = new THREE.Mesh(geo, leafMat);
    frond.castShadow = true;
    group.add(frond);
  }

  return group;
}

/**
 * Scatter trees around the city (avoiding roads & buildings).
 */
export function populateTrees(roadRects, buildingColliders, half, randFn) {
  const group = new THREE.Group();
  group.name = 'Avenue palms';
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    for (const [a, b] of [[11,16], [11,34], [18,11], [36,11]]) {
      const palm = createPalm({ scale: 1.35 + randFn()*.35 });
      palm.position.set(sx*a, 0, sz*b);
      group.add(palm);
    }
    const tree = createTree({ type: 'round', scale: 1.5 });
    tree.position.set(sx*39, 0, sz*19);
    group.add(tree);
  }
  return group;
}
