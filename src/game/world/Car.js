import * as THREE from 'three';
import { COLORS } from '../config.js';
import { pick, rand } from '../utils/math.js';

/**
 * Low-poly dummy car: chassis + cabin + 4 wheels.
 * Later: replace with a real vehicle GLTF and add driving physics.
 */
export function createCar({ color } = {}) {
  const group = new THREE.Group();
  group.name = 'Car';

  const bodyColor = color ?? pick(COLORS.cars);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: 0.35,
    metalness: 0.5,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x223344,
    roughness: 0.1,
    metalness: 0.3,
    transparent: true,
    opacity: 0.7,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: COLORS.tire,
    roughness: 0.9,
  });

  // Lower chassis.
  const chassis = new THREE.Mesh(
    new THREE.BoxGeometry(2, 0.6, 4.2),
    bodyMat,
  );
  chassis.position.y = 0.7;
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  group.add(chassis);

  // Cabin.
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 0.8, 2.2),
    bodyMat,
  );
  cabin.position.set(0, 1.35, -0.2);
  cabin.castShadow = true;
  group.add(cabin);

  // Windshield / windows (slightly inset).
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(1.7, 0.7, 2.1),
    glassMat,
  );
  glass.position.set(0, 1.4, -0.2);
  group.add(glass);

  // Headlights.
  const hlMat = new THREE.MeshStandardMaterial({
    color: 0xffffee,
    emissive: 0xffffaa,
    emissiveIntensity: 0.6,
  });
  [-0.7, 0.7].forEach((x) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.1), hlMat);
    hl.position.set(x, 0.8, 2.1);
    group.add(hl);
  });

  // Wheels.
  const wheelGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.35, 12);
  const wheelPositions = [
    [-1.05, 0.45, 1.3],
    [1.05, 0.45, 1.3],
    [-1.05, 0.45, -1.3],
    [1.05, 0.45, -1.3],
  ];
  for (const [x, y, z] of wheelPositions) {
    const wheel = new THREE.Mesh(wheelGeo, tireMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(x, y, z);
    wheel.castShadow = true;
    group.add(wheel);
  }

  return group;
}

/**
 * Place a few parked dummy cars along the roads.
 */
export function populateCars(roadRects, buildingColliders, half, randFn, count = 14) {
  const group = new THREE.Group();
  group.name = 'Cars';

  const isBlocked = (x, z, w = 2.2, d = 4.4) => {
    for (const b of buildingColliders) {
      if (x + w / 2 > b.minX && x - w / 2 < b.maxX && z + d / 2 > b.minZ && z - d / 2 < b.maxZ)
        return true;
    }
    return false;
  };

  for (let i = 0; i < count; i++) {
    // Pick a road and park just beside it.
    const r = pick(roadRects);
    const alongX = r.maxX - r.minX > r.maxZ - r.minZ; // road runs along X
    let x, z, rot;
    if (alongX) {
      x = rand(r.minX, r.maxX);
      z = r.minZ + 1.6 + (randFn() < 0.5 ? 0 : (r.maxZ - r.minZ) - 3.2);
      rot = Math.PI / 2;
    } else {
      z = rand(r.minZ, r.maxZ);
      x = r.minX + 1.6 + (randFn() < 0.5 ? 0 : (r.maxX - r.minX) - 3.2);
      rot = 0;
    }
    if (Math.abs(x) > half - 6 || Math.abs(z) > half - 6) continue;
    // Keep crossing centers open.
    if (roadRects.some(other => {
      const otherAlongX = other.maxX-other.minX > other.maxZ-other.minZ;
      return otherAlongX !== alongX && x > other.minX-3 && x < other.maxX+3 && z > other.minZ-3 && z < other.maxZ+3;
    })) continue;
    if (isBlocked(x, z)) continue;

    const car = createCar();
    car.position.set(x, 0, z);
    car.rotation.y = rot;
    group.add(car);
  }

  return group;
}
