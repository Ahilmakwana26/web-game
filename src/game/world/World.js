import * as THREE from 'three';
import { createGardens } from './Gardens.js';
import { createGround } from './Ground.js';
import { createRoads } from './Road.js';
import { populateBuildings } from './Building.js';
import { populateTrees } from './Tree.js';
import { PlantFactory, populatePlants } from './Plant.js';
import { populateCars } from './Car.js';
import { populateStreetLights } from './StreetLight.js';
import { Traffic } from './Traffic.js';
import { mulberry32 } from '../utils/math.js';

/**
 * Assembles the entire low-poly world: ground, roads, buildings, trees,
 * plants, and dummy cars. Returns the group plus building colliders.
 */
export class World {
  constructor(assets) {
    this.assets = assets;
    this.group = new THREE.Group();
    this.group.name = 'World';
    this.colliders = [];
    this.plantFactory = new PlantFactory(assets);
    this.half = 0;
    this.traffic = null;
  }

  async build() {
    const rand = mulberry32(1337); // deterministic layout

    // Ground.
    this.group.add(createGround(this.assets));

    // Roads (with collision rectangles).
    const roads = createRoads(this.assets);
    this.group.add(roads.group);
    this.half = roads.half;
    this.roadRects = roads.rects;
    const roadRects = roads.rects;

    this.group.add(createGardens(this.assets));

    // Buildings + houses (with colliders for player collision).
    const buildings = populateBuildings(roadRects, roads.half, rand);
    this.group.add(buildings.group);
    this.colliders = buildings.colliders;

    // Pre-load plant GLB models, then scatter plants.
    await this.plantFactory.preload();
    this.group.add(
      populatePlants(
        this.plantFactory,
        roadRects,
        buildings.colliders,
        roads.half,
        rand,
      ),
    );

    // Trees.
    this.group.add(
      populateTrees(roadRects, buildings.colliders, roads.half, rand),
    );

    // Street lights along sidewalks.
    this.group.add(populateStreetLights(roadRects, roads.half, rand));

    // Parked dummy cars.
    this.group.add(populateCars(roadRects, buildings.colliders, roads.half, rand, 4));

    // Moving traffic.
    this.traffic = new Traffic(roadRects, roads.half, 4);
    this.group.add(this.traffic.group);

    return this;
  }

  /** Update animated world systems (traffic, etc.). */
  update(dt) {
    if (this.traffic) this.traffic.update(dt);
  }
}
