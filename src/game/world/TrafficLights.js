import * as THREE from 'three';
import { ROAD } from '../config.js';

/** Synchronized alternating signals at interior intersections. */
export class TrafficLights {
  constructor(half) {
    this.group = new THREE.Group();
    this.group.name = 'Traffic lights';
    this.time = 0;
    this.signals = [];
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x454b50 });
    const housingMat = new THREE.MeshStandardMaterial({ color: 0x191d20 });
    for (let i = 1; i < ROAD.blocks; i++) {
      for (let j = 1; j < ROAD.blocks; j++) {
        const x = -half + i * ROAD.segmentLength;
        const z = -half + j * ROAD.segmentLength;
        for (let dir = 0; dir < 4; dir++) {
          const assembly = new THREE.Group();
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 4.5, 8), poleMat);
          pole.position.y = 2.25;
          assembly.add(pole);
          const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.5, 0.4), housingMat);
          box.position.y = 4;
          assembly.add(box);
          const lamps = [0xff3425, 0xffba24, 0x32e777].map((color, k) => {
            const material = new THREE.MeshStandardMaterial({ color, emissive: color });
            const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), material);
            lamp.position.set(0, 4.46 - k * 0.46, 0.23);
            assembly.add(lamp);
            return material;
          });
          const angle = dir * Math.PI / 2;
          assembly.position.set(x + Math.sin(angle) * 6 + Math.cos(angle) * 6,
            0, z + Math.cos(angle) * 6 - Math.sin(angle) * 6);
          assembly.rotation.y = angle;
          this.group.add(assembly);
          this.signals.push({ axis: dir % 2 === 0 ? 'z' : 'x', lamps });
        }
      }
    }
    this.update(0);
  }
  state(axis) {
    const t = (this.time + (axis === 'x' ? 12 : 0)) % 24;
    return t < 9 ? 'green' : t < 11 ? 'amber' : 'red';
  }
  update(dt) {
    this.time = (this.time + dt) % 24;
    for (const signal of this.signals) {
      const active = { red: 0, amber: 1, green: 2 }[this.state(signal.axis)];
      signal.lamps.forEach((material, i) => {
        material.emissiveIntensity = i === active ? 1.5 : 0;
        material.color.setScalar(i === active ? 1 : 0.12).multiply(material.emissive);
      });
    }
  }
}
