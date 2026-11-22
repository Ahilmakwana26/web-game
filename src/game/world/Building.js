import * as THREE from 'three';
import { COLORS } from '../config.js';
import { pick, rand, randInt } from '../utils/math.js';

/**
 * A single low-poly building (box with windows).
 * Procedural so it can be swapped for a real GLTF later.
 */
export function createBuilding({
  width = 12,
  depth = 12,
  height = 16,
  color,
} = {}) {
  const group = new THREE.Group();
  group.name = 'Building';

  const bodyColor = color ?? pick(COLORS.buildings);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: 0.85,
    metalness: 0.05,
  });

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    bodyMat,
  );
  body.position.y = height / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Flat roof slab.
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.6, 0.5, depth + 0.6),
    new THREE.MeshStandardMaterial({ color: 0x444444, roughness: 0.9 }),
  );
  roof.position.y = height + 0.25;
  roof.castShadow = true;
  group.add(roof);

  // Window grid on all four sides.
  const windowMat = new THREE.MeshStandardMaterial({
    color: COLORS.window,
    emissive: COLORS.window,
    emissiveIntensity: 0.25,
    roughness: 0.3,
    metalness: 0.4,
  });

  const winW = 1.4;
  const winH = 1.8;
  const cols = Math.max(2, Math.floor(width / 2.6));
  const rows = Math.max(2, Math.floor(height / 3));

  const makeFace = (face) => {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // Skip some windows for variety.
        if (Math.random() < 0.12) continue;
        const win = new THREE.Mesh(
          new THREE.PlaneGeometry(winW, winH),
          windowMat,
        );
        const x = -width / 2 + ((c + 0.5) * width) / cols;
        const y = 2 + (r + 0.5) * ((height - 3) / rows);
        win.position.set(
          face === 'front' ? x : face === 'back' ? -x : 0,
          y,
          face === 'left' ? -x : face === 'right' ? x : 0,
        );
        if (face === 'front') win.position.z = depth / 2 + 0.01;
        if (face === 'back') {
          win.position.z = -depth / 2 - 0.01;
          win.rotation.y = Math.PI;
        }
        if (face === 'left') {
          win.position.x = -width / 2 - 0.01;
          win.rotation.y = -Math.PI / 2;
        }
        if (face === 'right') {
          win.position.x = width / 2 + 0.01;
          win.rotation.y = Math.PI / 2;
        }
        group.add(win);
      }
    }
  };
  makeFace('front');
  makeFace('back');
  makeFace('left');
  makeFace('right');

  // Door.
  const door = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, 2.6),
    new THREE.MeshStandardMaterial({ color: COLORS.door, roughness: 0.8 }),
  );
  door.position.set(0, 1.3, depth / 2 + 0.02);
  group.add(door);

  return group;
}

/**
 * A low-poly house: box body + pyramid roof.
 */
export function createHouse({
  width = 10,
  depth = 10,
  height = 5,
  color,
  roofColor,
} = {}) {
  const group = new THREE.Group();
  group.name = 'House';

  const bodyMat = new THREE.MeshStandardMaterial({
    color: color ?? pick(COLORS.buildings),
    roughness: 0.9,
  });
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    bodyMat,
  );
  body.position.y = height / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Pyramid roof.
  const roofH = height * 0.7;
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(Math.max(width, depth) * 0.75, roofH, 4),
    new THREE.MeshStandardMaterial({
      color: roofColor ?? pick(COLORS.roofs),
      roughness: 0.8,
    }),
  );
  roof.position.y = height + roofH / 2;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  group.add(roof);

  // Simple door + a couple of windows.
  const door = new THREE.Mesh(
    new THREE.PlaneGeometry(1.2, 2.2),
    new THREE.MeshStandardMaterial({ color: COLORS.door, roughness: 0.8 }),
  );
  door.position.set(0, 1.1, depth / 2 + 0.01);
  group.add(door);

  const winMat = new THREE.MeshStandardMaterial({
    color: COLORS.window,
    emissive: COLORS.window,
    emissiveIntensity: 0.2,
    roughness: 0.3,
    metalness: 0.4,
  });
  [width / 4, -width / 4].forEach((x) => {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.2), winMat);
    w.position.set(x, height * 0.55, depth / 2 + 0.01);
    group.add(w);
  });

  return group;
}

/**
 * Scatter buildings across the city blocks (avoiding roads).
 * Returns the group plus colliders (box AABBs) for player collision.
 */
export function populateBuildings(roadRects, half, randFn) {
  const group = new THREE.Group();
  group.name = 'Buildings';
  const colliders = [];
  // Four compact lots with generous front gardens facing the central crossing.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * 31, z = sz * 31;
    const width = 13, depth = 12;
    const building = sx === 1 && sz === -1
      ? createBuilding({ width, depth, height: 15 })
      : createHouse({ width, depth, height: 5, roofColor: 0x48545a });
    building.position.set(x, 0, z);
    building.rotation.y = sz > 0 ? Math.PI : 0;
    group.add(building);
    colliders.push({ minX: x-width/2-.5, maxX: x+width/2+.5,
      minZ: z-depth/2-.5, maxZ: z+depth/2+.5 });
  }
  return { group, colliders };
}
