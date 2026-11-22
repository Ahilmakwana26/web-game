import * as THREE from 'three';
import { createCar } from './Car.js';
import { ROAD, COLORS } from '../config.js';
import { pick, rand } from '../utils/math.js';

/**
 * Simple traffic system: cars drive along the road grid and turn at intersections.
 * Cars are low-poly dummies (no physics) and loop around the city.
 */
export class Traffic {
  constructor(roadRects, half, count = 12, signals = null) {
    this.signals = signals;
    this.roadRects = roadRects;
    this.half = half;
    this.group = new THREE.Group();
    this.group.name = 'Traffic';
    this.cars = [];

    // Determine road centerlines (unique X and Z positions).
    this.xCenters = new Set();
    this.zCenters = new Set();
    roadRects.forEach((r) => {
      const alongX = r.maxX - r.minX > r.maxZ - r.minZ;
      if (alongX) this.zCenters.add((r.minZ + r.maxZ) / 2);
      else this.xCenters.add((r.minX + r.maxX) / 2);
    });
    this.xList = [...this.xCenters].sort((a, b) => a - b);
    this.zList = [...this.zCenters].sort((a, b) => a - b);

    for (let i = 0; i < count; i++) {
      this._spawnCar();
    }
  }

  _spawnCar() {
    const car = createCar({ color: pick(COLORS.cars) });
    const startOnX = Math.random() < 0.5;

    if (startOnX) {
      // Driving along X (on a Z-centered road).
      const z = pick(this.zList);
      const x = rand(-this.half, this.half);
      car.position.set(x, 0, z);
      car.rotation.y = Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2;
    } else {
      // Driving along Z (on an X-centered road).
      const x = pick(this.xList);
      const z = rand(-this.half, this.half);
      car.position.set(x, 0, z);
      car.rotation.y = Math.random() < 0.5 ? 0 : Math.PI;
    }

    const speed = rand(4, 9);
    this.cars.push({ mesh: car, speed, laneOffset: 0 });
    this.group.add(car);
  }

  update(dt) {
    for (const c of this.cars) {
      const { mesh, speed } = c;
      const forward = new THREE.Vector3(
        Math.sin(mesh.rotation.y),
        0,
        Math.cos(mesh.rotation.y),
      );
      const alongX = Math.abs(forward.x) > 0.5;
      const axis = alongX ? 'x' : 'z';
      const crossings = alongX ? this.xList : this.zList;
      const direction = alongX ? forward.x : forward.z;
      let travel = speed * dt;
      if (this.signals && this.signals.state(axis) !== 'green') {
        for (const crossing of crossings) {
          if (Math.abs(crossing) >= this.half) continue;
          const distance = (crossing - mesh.position[axis]) * direction;
          const stopDistance = ROAD.width / 2 + 2.5;
          // Stop before the junction; cars already inside clear it.
          if (distance >= stopDistance - 0.01) {
            travel = Math.min(travel, Math.max(0, distance - stopDistance));
          }
        }
      }
      mesh.position.addScaledVector(forward, travel);

      // Wrap around if out of bounds.
      if (mesh.position.x > this.half + 5) mesh.position.x = -this.half - 5;
      if (mesh.position.x < -this.half - 5) mesh.position.x = this.half + 5;
      if (mesh.position.z > this.half + 5) mesh.position.z = -this.half - 5;
      if (mesh.position.z < -this.half - 5) mesh.position.z = this.half + 5;
    }
  }
}
