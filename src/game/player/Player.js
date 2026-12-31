import * as THREE from 'three';
import { PLAYER } from '../config.js';
import { loadCharacter } from './Character.js';
import { surfaceHeight, SPAWN } from '../world/NeighborhoodRoads.js';
import { damp, dampAngle } from '../utils/math.js';

/**
 * FBX explorer character with skeletal locomotion animations.
 * Handles movement, jumping, gravity, and simple AABB collision against
 * the building colliders provided by the world.
 */
export class Player {
  constructor(colliders = [], groundSampler = surfaceHeight) {
    this.groundSampler=groundSampler;
    this.colliders = colliders;
    this.position = new THREE.Vector3(SPAWN.x, SPAWN.y, SPAWN.z);
    this.velocity = new THREE.Vector3();
    this.onGround = true;
    this.yaw = Math.PI; // facing direction (radians)
    this.heading = Math.PI; // visual heading (smoothed)
    this.walkPhase = 0;

    this.mesh = new THREE.Group();
    this.mesh.name = 'Player';
    this.avatar = null;
    this.mesh.position.copy(this.position);
  }

  async load() {
    this.avatar = await loadCharacter();
    this.avatar.model.traverse(o=>{if(o.isMesh)o.castShadow=false;});
    this.mesh.add(this.avatar.model);
    this.avatar.update(0, 'idle');
    const shadow=new THREE.Mesh(new THREE.CircleGeometry(.36,16),new THREE.MeshBasicMaterial({color:0x111a13,transparent:true,opacity:.2,depthWrite:false}));
    shadow.rotation.x=-Math.PI/2;shadow.position.y=.012;this.mesh.add(shadow);
  }

  /**
   * @param {object} input - { moveX, moveZ, run, jump, yaw }
   *   moveX/moveZ are in camera space (z = forward).
   *   yaw is the camera yaw used to convert camera-space input to world space.
   */
  update(dt, input) {
    const { moveX, moveZ, run, jump, yaw } = input;

    // Convert camera-space input to world-space horizontal direction.
    const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));

    const dir = new THREE.Vector3();
    dir.addScaledVector(forward, moveZ);
    dir.addScaledVector(right, moveX);

    const moving = dir.lengthSq() > 0.0001;
    if (moving) dir.normalize();

    const speed = run ? PLAYER.runSpeed : PLAYER.walkSpeed;

    // Horizontal velocity (snappy).
    this.velocity.x = dir.x * speed;
    this.velocity.z = dir.z * speed;

    // Jump.
    if (jump && this.onGround) {
      this.velocity.y = PLAYER.jumpSpeed;
      this.onGround = false;
    }

    // Gravity.
    this.velocity.y -= PLAYER.gravity * dt;

    // Integrate with collision (resolve X then Z then Y for simplicity).
    const next = this.position.clone();

    next.x += this.velocity.x * dt;
    if (this._collides(next)) next.x = this.position.x;

    next.z += this.velocity.z * dt;
    if (this._collides(next)) next.z = this.position.z;

    next.y += this.velocity.y * dt;
    const groundHeight = this.getGroundHeight(next.x, next.z);
    if (next.y <= groundHeight) {
      next.y = groundHeight;
      this.velocity.y = 0;
      this.onGround = true;
    }

    this.position.copy(next);

    // Facing direction follows movement (or camera when idle).
    if (moving) {
      this.yaw = Math.atan2(dir.x, dir.z);
    }
    this.heading = dampAngle(this.heading, this.yaw, damp(0.001, dt));
    this.mesh.rotation.y = this.heading;

    this.avatar?.update(dt, !this.onGround ? 'jump' : moving ? (run ? 'run' : 'walk') : 'idle');

    this.mesh.position.copy(this.position);
  }

  getGroundHeight(x, z) { return this.groundSampler(x,z); }

  /** AABB collision test against building colliders. */
  _collides(pos) {
    const r = PLAYER.radius;
    for (const c of this.colliders) {
      if (
        pos.x + r > c.minX &&
        pos.x - r < c.maxX &&
        pos.z + r > c.minZ &&
        pos.z - r < c.maxZ
      ) {
        return true;
      }
    }
    return false;
  }

  /** World position of the character's head (for first-person camera). */
  getHeadPosition() {
    return new THREE.Vector3(
      this.position.x,
      this.position.y + PLAYER.height - 0.1,
      this.position.z,
    );
  }
}
