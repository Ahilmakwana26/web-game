import * as THREE from 'three';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Central asset loader with caching.
 *
 * In Phase 1 most of the world is procedural (low-poly geometry), but the
 * plants use existing GLB models and the roads use existing textures.
 * When real assets arrive, just add paths here and call loadModel/loadTexture.
 */
export class AssetLoader {
  constructor() {
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('/decoders/draco/');
    this.dracoLoader.setWorkerLimit(2);
    this.gltfLoader = new GLTFLoader().setDRACOLoader(this.dracoLoader);
    // Preserve diffuse foliage maps from older Sketchfab specular/glossiness exports.
    this.gltfLoader.register(parser=>({name:'KHR_materials_pbrSpecularGlossiness',beforeRoot(){
      for(const material of parser.json.materials ?? []) {
        const legacy=material.extensions?.KHR_materials_pbrSpecularGlossiness;
        if(!legacy)continue;
        material.pbrMetallicRoughness={baseColorFactor:legacy.diffuseFactor ?? [1,1,1,1],
          baseColorTexture:legacy.diffuseTexture,metallicFactor:0,roughnessFactor:1-(legacy.glossinessFactor ?? .2)};
        delete material.extensions.KHR_materials_pbrSpecularGlossiness;
      }
    }}));
    this.textureLoader = new THREE.TextureLoader();
    this.exrLoader = new EXRLoader();
    this.cache = new Map();
  }

  /** Load (or return cached) GLTF model. Returns the cloned scene. */
  loadModel(url) {
    if (this.cache.has(url)) {
      const cached = this.cache.get(url);
      if (cached.scene) return Promise.resolve(cached.scene.clone(true));
      return cached.then((gltf) => gltf.scene.clone(true));
    }
    const promise = new Promise((resolve, reject) => {
      this.gltfLoader.load(
        url,
        (gltf) => {
          gltf.scene.animations=gltf.animations;
          this.cache.set(url, gltf);
          resolve(gltf);
        },
        undefined,
        (err) => {
          this.cache.delete(url);
          reject(err);
        },
      );
    });
    this.cache.set(url, promise);
    return promise.then((gltf) => gltf.scene.clone(true));
  }

  /** Load (or return cached) texture with sRGB + sensible defaults. */
  loadTexture(url, { repeat = [1, 1], colorSpace = THREE.SRGBColorSpace } = {}) {
    const key = `${url}::${repeat[0]}x${repeat[1]}::${colorSpace}`;
    if (this.cache.has(key)) return this.cache.get(key);

    const loader = /\.exr$/i.test(url) ? this.exrLoader : this.textureLoader;
    const tex = loader.load(url, (t) => {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeat[0], repeat[1]);
      t.colorSpace = colorSpace;
      t.needsUpdate = true;
    });
    this.cache.set(key, tex);
    return tex;
  }

  /** Load a full material texture set (color/normal/roughness/displacement). */
  loadMaterialTextures({ color, normal, roughness, displacement, repeat = [1, 1] } = {}) {
    const map = color ? this.loadTexture(color, { repeat }) : null;
    const normalMap = normal
      ? this.loadTexture(normal, { repeat, colorSpace: THREE.NoColorSpace })
      : null;
    const roughnessMap = roughness
      ? this.loadTexture(roughness, { repeat, colorSpace: THREE.NoColorSpace })
      : null;
    const displacementMap = displacement
      ? this.loadTexture(displacement, { repeat, colorSpace: THREE.NoColorSpace })
      : null;
    return { map, normalMap, roughnessMap, displacementMap };
  }
}
