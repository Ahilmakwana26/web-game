import * as THREE from 'three';
import { PLAYER } from '../config.js';
import { clamp, damp } from '../utils/math.js';

/**
 * First / third person camera rig.
 * - Mouse look controls yaw (around Y) and pitch (up/down).
 * - Third person: camera sits behind the player at an offset and orbits with yaw/pitch.
 * - First person: camera sits at the player's head and rotates with yaw/pitch.
 */
export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.yaw = 0;
    this.pitch = 0.05;
    this.mode = 'third'; // 'first' | 'third'
    this._targetYaw = 0;
  }

  toggleMode() {
    this.mode = this.mode === 'third' ? 'first' : 'third';
  }

  setMode(mode) {
    this.mode = mode;
  }

  /** Apply accumulated mouse movement to yaw/pitch. */
  applyMouse(dx, dy) {
    this.yaw -= dx * PLAYER.mouseSensitivity;
    this.pitch -= dy * PLAYER.mouseSensitivity;
    this.pitch = clamp(this.pitch, PLAYER.minPitch, PLAYER.maxPitch);
  }

  update(dt, player) {
    const head = player.getHeadPosition();
    const target = new THREE.Vector3(player.position.x, player.position.y + 1.2, player.position.z);

    if (this.mode === 'first') {
      // Camera at head, looking along yaw/pitch.
      this.camera.position.lerp(head, damp(0.001, dt));

      const lookDir = new THREE.Vector3(
        -Math.sin(this.yaw) * Math.cos(this.pitch),
        Math.sin(this.pitch),
        -Math.cos(this.yaw) * Math.cos(this.pitch),
      );
      const lookAt = head.clone().add(lookDir);
      this.camera.lookAt(lookAt);
    } else {
      // Third person: orbit behind player based on yaw/pitch.
      const offset = new THREE.Vector3(
        PLAYER.thirdPersonOffset.x,
        PLAYER.thirdPersonOffset.y,
        PLAYER.thirdPersonOffset.z,
      );
      // Apply pitch by raising/lowering the camera and shortening the distance.
      const cosPitch = Math.cos(this.pitch);
      const sinPitch = Math.sin(this.pitch);

      const camOffset = new THREE.Vector3(
        Math.sin(this.yaw) * (-offset.z) * cosPitch,
        offset.y - sinPitch * Math.abs(offset.z),
        Math.cos(this.yaw) * (-offset.z) * cosPitch,
      );

      const desired = target.clone().add(camOffset);
      // Keep the whole near plane above roads and raised sidewalks.
      desired.y = Math.max(0.65, desired.y);
      this.camera.position.lerp(desired, damp(0.0008, dt));
      this.camera.position.y = Math.max(0.65, this.camera.position.y);

      // Look slightly ahead of the player in the yaw direction.
      const lookAhead = new THREE.Vector3(
        -Math.sin(this.yaw) * 2,
        0.15,
        -Math.cos(this.yaw) * 2,
      );
      this.camera.lookAt(target.clone().add(lookAhead));
    }
  }
}
