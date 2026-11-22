import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { COLORS, ASSETS } from '../config.js';

/** Warm daylight with a hazy horizon; the HDR's lower hemisphere never replaces land. */
export function setupScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.fog);
  scene.fog = new THREE.FogExp2(COLORS.fog, 0.006);
  const hemi=new THREE.HemisphereLight(0xddeaff, 0x687253, 1.2);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffdfaf, 2.4);
  sun.position.set(-45, 48, 22);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { near: 1, far: 220, left: -65, right: 65, top: 80, bottom: -80 });
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = .035;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xd2e4ff, .5);
  fill.position.set(40, 30, -30);
  scene.add(fill);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sky: {value: null}, ready: {value: 0}, brightness: {value: 1}, haze: {value: new THREE.Color(COLORS.fog)} },
    vertexShader: `varying vec3 direction;
      void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform sampler2D sky;uniform float ready;uniform float brightness;uniform vec3 haze;varying vec3 direction;
      void main(){vec3 d=normalize(direction);
        vec2 uv=vec2(atan(d.z,d.x)*0.159154943+0.5,asin(clamp(d.y,-1.,1.))*0.318309886+0.5);
        vec3 fallback=mix(haze,vec3(.30,.54,.78),smoothstep(0.,.75,d.y));
        vec3 cloud=texture2D(sky,uv).rgb;
        vec3 color=mix(fallback,cloud,ready);
        color=mix(haze,color,smoothstep(.015,.32,d.y));
        gl_FragColor=vec4(color*brightness,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1800,48,24),material);
  sky.frustumCulled=false;
  scene.add(sky);
  new HDRLoader().load(ASSETS.sky, texture => {
    texture.mapping=THREE.EquirectangularReflectionMapping;
    scene.environment=texture;
    scene.environmentIntensity=scene.userData.lighting?.hemi.intensity*.5 || .65;
    material.uniforms.sky.value=texture;
    material.uniforms.ready.value=1;
  }, undefined, error => console.warn('Sky HDR unavailable; using atmospheric fallback.',error));
  // Distant scenery only: no perimeter walls or invisible barriers.
  const hills = new THREE.Group();
  hills.name='Distant landscape';
  const hillMat=new THREE.MeshStandardMaterial({color:0x748876,roughness:1});
  for(let i=0;i<14;i++) {
    const angle=i/14*Math.PI*2;
    const hill=new THREE.Mesh(new THREE.SphereGeometry(1,16,8),hillMat);
    hill.scale.set(65+(i%3)*18,16+(i%4)*7,65);
    hill.position.set(Math.cos(angle)*310,-10,Math.sin(angle)*310);
    hills.add(hill);
  }
  scene.add(hills);
  scene.userData.lighting={sun,hemi,fill,skyMaterial:material};
  return scene;
}
