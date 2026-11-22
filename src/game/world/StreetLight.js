import * as THREE from 'three';
import { ROAD } from '../config.js';

/**
 * Low-poly street light: metal pole + arm + lamp head with an emissive bulb.
 * Placed along sidewalks next to roads.
 */
export function createStreetLight() {
  const group = new THREE.Group();
  group.name = 'StreetLight';

  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x4a4a4a,
    roughness: 0.7,
    metalness: 0.6,
  });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfff2cc,
    emissive: 0xffdd88,
    emissiveIntensity: 1.2,
    roughness: 0.4,
  });

  // Pole.
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.16, 6, 8),
    poleMat,
  );
  pole.position.y = 3;
  pole.castShadow = true;
  group.add(pole);

  // Horizontal arm.
  const arm = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.12, 1.6),
    poleMat,
  );
  arm.position.set(0, 5.8, 0.7);
  group.add(arm);

  // Lamp head (box).
  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.6, 0.25, 0.8),
    new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.6, metalness: 0.5 }),
  );
  head.position.set(0, 5.7, 1.4);
  group.add(head);

  // Bulb (emissive sphere).
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 8, 8),
    lampMat,
  );
  bulb.position.set(0, 5.55, 1.4);
  group.add(bulb);

  return group;
}

/**
 * Place street lights along sidewalks next to roads.
 */
export function populateStreetLights(roadRects, half, randFn, spacing = 32) {
  const group = new THREE.Group();
  group.name = 'StreetLights';

  const xCenters = new Set();
  const zCenters = new Set();
  roadRects.forEach((r) => {
    const alongX = r.maxX - r.minX > r.maxZ - r.minZ;
    if (alongX) {
      const c = (r.minZ + r.maxZ) / 2;
      zCenters.add(c);
    } else {
      const c = (r.minX + r.maxX) / 2;
      xCenters.add(c);
    }
  });

  const offset = ROAD.width / 2 + 1.7; // distance from road edge to sidewalk light position

  // Along Z-running roads (centered on x).
  for (const x of xCenters) {
    for (let z = -half + spacing / 2; z <= half; z += spacing) {
      // Place on both sides.
      [-offset, offset].forEach((s) => {
        const light = createStreetLight();
        light.position.set(x + s, 0, z);
        light.rotation.y = s < 0 ? Math.PI / 2 : -Math.PI / 2;
        group.add(light);
      });
    }
  }

  // Along X-running roads (centered on z).
  for (const z of zCenters) {
    for (let x = -half + spacing / 2; x <= half; x += spacing) {
      [-offset, offset].forEach((s) => {
        const light = createStreetLight();
        light.position.set(x, 0, z + s);
        light.rotation.y = s < 0 ? 0 : Math.PI;
        group.add(light);
      });
    }
  }

  return group;
}
