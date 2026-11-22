import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { PLAYER } from '../config.js';

/** Textured Mixamo character and in-place animation states. */
export async function loadCharacter() {
  const loader = new FBXLoader();
  const [model, walking, running, jumping] = await Promise.all(
    ['Ch02_nonPBR', 'Walking', 'Running', 'Jumping'].map(name =>
      loader.loadAsync(`${(import.meta.env?.BASE_URL ?? '/')}assets/character/${name}.fbx`)),
  );
  const bounds = new THREE.Box3().setFromObject(model);
  const scale = PLAYER.height / bounds.getSize(new THREE.Vector3()).y;
  model.scale.setScalar(scale);
  model.position.y = -bounds.min.y * scale;
  model.traverse(object => {
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });
  const mixer = new THREE.AnimationMixer(model);
  const hips = model.getObjectByName('mixamorigHips');
  const root = hips.position.clone();
  const prepare = (source, name) => {
    const clip = source.animations.find(c => c.duration > 0 && c.tracks.length)?.clone();
    if (!clip) throw new Error(`Missing ${name} animation`);
    clip.name = name;
    for (const track of clip.tracks) {
      if (track.name === 'mixamorigHips.position') {
        const originY = track.values[1];
        for (let i=0; i<track.values.length; i+=3) {
          track.values[i] = root.x;
          track.values[i+2] = root.z;
          track.values[i+1] = root.y + (name === 'jump' ? 0 : track.values[i+1]-originY);
        }
      }
    }
    return clip;
  };
  const walk = prepare(walking, 'walk');
  const run = prepare(running, 'run');
  const jump = prepare(jumping, 'jump');
  // Blend opposite walk phases into a relaxed stationary pose until an idle asset is supplied.
  const idleTracks = walk.tracks.map(track => {
    const sample = track.createInterpolant();
    const a = Array.from(sample.evaluate(0));
    const b = Array.from(sample.evaluate(walk.duration/2));
    if (track.ValueTypeName === 'quaternion') {
      const q = new THREE.Quaternion().fromArray(a).slerp(new THREE.Quaternion().fromArray(b), .5);
      return new THREE.QuaternionKeyframeTrack(track.name, [0,1], [...q.toArray(),...q.toArray()]);
    }
    if (track.name === 'mixamorigHips.position') {
      return new THREE.VectorKeyframeTrack(track.name,[0,1],[...root.toArray(),...root.toArray()]);
    }
    return track.clone();
  });
  const actions = Object.fromEntries([new THREE.AnimationClip('idle',1,idleTracks),walk,run,jump]
    .map(clip => [clip.name,mixer.clipAction(clip)]));
  actions.jump.setLoop(THREE.LoopOnce,1);
  actions.jump.clampWhenFinished = true;
  // Fit the supplied jump performance to the controller's ballistic airtime.
  actions.jump.setDuration(2 * PLAYER.jumpSpeed / PLAYER.gravity);
  let active = null;
  return {
    model,
    update(dt, state) {
      const next = actions[state];
      if (next !== active) {
        next.reset().fadeIn(.16).play();
        if (active) active.fadeOut(.16);
        active = next;
      }
      mixer.update(dt);
    },
  };
}
