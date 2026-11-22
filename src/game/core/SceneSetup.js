import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { COLORS, WORLD, ASSETS } from '../config.js';

/**
 * Sets up the base scene: sky (cloud HDR texture with gradient fallback), fog,
 * sun (directional light) with shadows, and an ambient/hemisphere fill.
 */
export function setupScene(assets) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.sky);
  scene.fog = new THREE.Fog(COLORS.fog, 80, WORLD.size * 0.9);

  // --- Lights ------------------------------------------------------------
  const hemi = new THREE.HemisphereLight(0xffffff, COLORS.groundDark, 0.8);
  hemi.position.set(0, 50, 0);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffffff, 1.1);
  sun.position.set(60, 80, 40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 250;
  const s = 120;
  sun.shadow.camera.left = -s;
  sun.shadow.camera.right = s;
  sun.shadow.camera.top = s;
  sun.shadow.camera.bottom = -s;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  // Soft fill from the opposite side so shadows aren't pitch black.
  const fill = new THREE.DirectionalLight(0xbfd9ff, 0.35);
  fill.position.set(-40, 30, -40);
  scene.add(fill);

  // --- Sky dome (gradient, used as fallback until the HDR sky loads) -----
  const skyGeo = new THREE.SphereGeometry(WORLD.size * 1.2, 32, 16);
  const gradientMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x4a90d9) },
      bottomColor: { value: new THREE.Color(COLORS.fog) },
      offset: { value: 40 },
      exponent: { value: 0.7 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 topColor;
      uniform vec3 bottomColor;
      uniform float offset;
      uniform float exponent;
      varying vec3 vWorldPosition;
      void main() {
        float h = normalize(vWorldPosition + offset).y;
        gl_FragColor = vec4(mix(bottomColor, topColor, max(pow(max(h, 0.0), exponent), 0.0)), 1.0);
      }
    `,
  });

  const skyMesh = new THREE.Mesh(skyGeo, gradientMat);
  scene.add(skyMesh);

  // --- Load the locally bundled cloudy sky HDR texture --------------------
  // Local CC0 overcast pure-sky HDRI from Poly Haven.
  const rgbeLoader = new RGBELoader();
  rgbeLoader.load(
    ASSETS.sky,
    (texture) => {
      texture.mapping = THREE.EquirectangularReflectionMapping;
      scene.background = texture;
      scene.environment = texture; // also use for PBR reflections
      // Hide the gradient sky dome — the HDR background covers it.
      skyMesh.visible = false;
    },
    undefined,
    () => {
      // HDR failed to load — keep the gradient sky fallback.
    },
  );

  return scene;
}
