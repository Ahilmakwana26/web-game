import * as THREE from 'three';
import { COLORS, ASSETS } from '../config.js';
import { pick, rand } from '../utils/math.js';

/**
 * Plants. Tries to use the existing anthurium GLB models; falls back to a
 * low-poly bush if the model fails to load. All models are cloned per instance.
 */
export class PlantFactory {
  constructor(assets) {
    this.assets = assets;
    this.models = [];
    this.fallbackReady = false;
  }

  /** Pre-load all plant GLB models. Safe to call even if some fail. */
  async preload() {
    const urls = ASSETS.plants;
    for (const url of urls) {
      try {
        const model = await this.assets.loadModel(url);
        model.traverse((o) => {
          if (o.isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
        // Normalize inconsistent source units and put roots at ground level.
        const bounds = new THREE.Box3().setFromObject(model);
        const size = bounds.getSize(new THREE.Vector3());
        model.scale.multiplyScalar(0.95 / Math.max(size.y, 0.001));
        const fitted = new THREE.Box3().setFromObject(model);
        const center = fitted.getCenter(new THREE.Vector3());
        model.position.sub(new THREE.Vector3(center.x, fitted.min.y, center.z));
        const rooted = new THREE.Group();
        rooted.add(model);
        this.models.push(rooted);
      } catch (e) {
        // Fallback will be used for this slot.
      }
    }
    this.fallbackReady = true;
  }

  /** Create a single plant instance. */
  create() {
    if (this.models.length > 0) {
      const m = pick(this.models).clone(true);
      const s = rand(0.6, 1.4);
      m.scale.setScalar(s);
      return m;
    }
    return this._fallbackBush();
  }

  _fallbackBush() {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: pick(COLORS.leaves),
      roughness: 0.9,
      flatShading: true,
    });
    const balls = 3;
    for (let i = 0; i < balls; i++) {
      const b = new THREE.Mesh(
        new THREE.IcosahedronGeometry(rand(0.4, 0.8), 1),
        mat,
      );
      b.position.set(rand(-0.5, 0.5), rand(0.3, 0.9), rand(-0.5, 0.5));
      b.castShadow = true;
      group.add(b);
    }
    return group;
  }
}

/**
 * Scatter plants (flower beds / bushes) near houses and along sidewalks.
 */
export function populatePlants(factory, roadRects, buildingColliders, half, randFn) {
  const group = new THREE.Group();
  group.name = 'Planted gardens';
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x34291d, roughness: 1 });
  const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x386333, roughness: 0.9 });
  const addPlant = (x, z) => {
    if (Math.abs(Math.abs(x)-23) < 1.5 && Math.abs(z) < 11) return;
    if (buildingColliders.some(b => x > b.minX-1 && x < b.maxX+1 && z > b.minZ-1 && z < b.maxZ+1)) return;
    const plant = factory.create();
    plant.position.set(x, 0.08, z);
    plant.rotation.y = randFn() * Math.PI * 2;
    group.add(plant);
  };
  // Low flower beds frame each corner; keep the full 2.5m pavement clear.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    for (const axis of ['x', 'z']) {
      const bed = new THREE.Mesh(new THREE.BoxGeometry(axis === 'x' ? 24 : 2.2, .12, axis === 'z' ? 24 : 2.2), soilMat);
      bed.position.set(sx * (axis === 'x' ? 23 : 9.2), .06, sz * (axis === 'z' ? 23 : 9.2));
      bed.receiveShadow = true;
      group.add(bed);
      for (let t = 12; t <= 34; t += 1.65) {
        for (const row of [-.45, .45]) addPlant(sx * (axis === 'x' ? t : 9.2 + row), sz * (axis === 'z' ? t : 9.2 + row));
      }
      // A clipped hedge behind the flower border, with an opening into the garden.
      for (const t of [15, 31]) {
        const hedge = new THREE.Mesh(new THREE.BoxGeometry(axis === 'x' ? 7 : 1.2, 1.1, axis === 'z' ? 7 : 1.2), hedgeMat);
        hedge.position.set(sx * (axis === 'x' ? t : 12), .55, sz * (axis === 'z' ? t : 12));
        hedge.castShadow = true;
        group.add(hedge);
      }
    }
    // Smaller clusters near the house entrance.
    for (let i = 0; i < 10; i++) addPlant(sx*(23 + randFn()*12), sz*(20 + randFn()*2));
  }
  return group;
}
