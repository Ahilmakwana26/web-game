import { ShaderChunk, Vector2, Vector3, Vector4, Color } from 'three';

/** World layout constants. +x east, +z south (ocean), y up. */
export const PITCH = 92, BLOCKS = 8, ROAD_W = 22, WALK_W = 4, KERB = .15, RW = ROAD_W / 2;
/** Lane centres from the road centre line, half width of the planted median, and which streets are boulevards (line numbers). */
export const LANES = [2.6, 5.9], MEDIAN = 1.2, MEDIAN_END = 17.5, AVE_X = [4], AVE_Z = [1, 5];
export const HALF = PITCH * BLOCKS / 2;              // 368: outermost road centre lines
export const EDGE = HALF + ROAD_W / 2;               // 379: end of asphalt
export const REGION = 768;                           // side of the square covered by baked light
export const roadLine = i => i * PITCH - HALF;
export const blockCentre = i => roadLine(i) + PITCH / 2;

/** Uniforms shared by every lit material, so one write per frame updates the whole city. */
export const U = {
  uSunA: { value: null }, uSunB: { value: null }, uSunMix: { value: 0 },
  uLamp: { value: null }, uNight: { value: 0 }, uWet: { value: 0 }, uTime: { value: 0 },
  uHeadPos: { value: new Vector3() }, uHeadDir: { value: new Vector3(0, 0, 1) }, uHeadOn: { value: 0 },
  uGlowPos: { value: new Vector3(0, -99, 0) }, uGlowDir: { value: new Vector2(0, 1) }, uGlowHalf: { value: new Vector2(1, 2.2) },
  uGlowCol: { value: new Color(0) }, uSignal: { value: new Vector4(1, 0, 0, 1) }, uSiren: { value: 0 },
};

export const LIGHT_PARS = /* glsl */`
uniform sampler2D uSunA, uSunB, uLamp;
uniform float uSunMix, uNight, uWet, uTime, uHeadOn;
uniform vec3 uHeadPos, uHeadDir, uGlowPos, uGlowCol;
uniform vec2 uGlowDir, uGlowHalf;
varying vec3 vW; varying vec3 vWN;
// Baked height-field shadow: the texture stores the altitude below which a column is in shadow.
float citySun(vec3 p, vec3 n){
  vec2 uv=(p.xz+n.xz*1.1)/${REGION}.0+.5;
  if(uv.x<.002||uv.y<.002||uv.x>.998||uv.y>.998) return 1.;
  float h=mix(texture2D(uSunA,uv).r,texture2D(uSunB,uv).r,uSunMix);
  return smoothstep(-.65,-.02,p.y-h);
}
// Baked lightmap: rgb = street lamp / neon irradiance, a = sky visibility.
vec4 cityLamp(vec3 p, vec3 n){
  vec2 uv=(p.xz+n.xz*1.4)/${REGION}.0+.5;
  if(uv.x<.002||uv.y<.002||uv.x>.998||uv.y>.998) return vec4(0.,0.,0.,1.);
  vec4 t=texture2D(uLamp,uv);
  float up=max(0.,p.y-1.5);
  return vec4(t.rgb*uNight*exp(-up*.16)*(n.y>.5?1.:.62), mix(.3+.7*t.a,1.,smoothstep(0.,38.,p.y)));
}
// Headlights of the player car (analytic twin cone) + neon underglow (distance to the car footprint).
vec3 carLight(vec3 p, vec3 n){
  vec3 c=vec3(0.);
  if(uHeadOn>0.){
    vec3 d=p-uHeadPos; float r=length(d); d/=max(r,.01);
    float a=dot(d,uHeadDir);
    float cone=smoothstep(.80,.985,a)*.9+smoothstep(.93,.999,a)*1.5;
    c+=vec3(1.,.95,.84)*uHeadOn*cone*max(.0,dot(n,-d)*.92+.08)*26./(6.+r*r*.09);
  }
  vec3 g=p-uGlowPos;
  if(dot(g,g)<30.){
    vec2 q=vec2(g.x*uGlowDir.y-g.z*uGlowDir.x, g.x*uGlowDir.x+g.z*uGlowDir.y);
    vec2 e=abs(q)-uGlowHalf; float o=length(max(e,0.));
    float tube=exp(-o*o*2.2)*.9+exp(-o*1.5)*.45;
    c+=uGlowCol*tube*exp(-max(0.,g.y)*2.6)*(.35+.65*max(0.,n.y));
  }
  return c;
}`;

export const WORLD_VARYINGS = /* glsl */`
{ vec4 wp_=vec4(transformed,1.);
#ifdef USE_BATCHING
 wp_=batchingMatrix*wp_;
#endif
#ifdef USE_INSTANCING
 wp_=instanceMatrix*wp_;
#endif
 vW=(modelMatrix*wp_).xyz; vWN=normalize((vec4(transformedNormal,0.)*viewMatrix).xyz); }`;

const DIR = 'getDirectionalLightInfo( directionalLight, directLight );';
const LIGHTS = ShaderChunk.lights_fragment_begin.replace(DIR, DIR + '\n directLight.color *= cSun;');

/**
 * Patch a MeshStandardMaterial with baked city lighting.
 * Hooks: vp/fp = extra declarations, begin = after begin_vertex, normal = after beginnormal_vertex,
 * surface = runs after map/roughness (may edit diffuseColor, roughnessFactor, metalnessFactor),
 * bump = after normal maps (may edit normal), glow = adds to totalEmissiveRadiance.
 */
export function cityMaterial(mat, h = {}) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, h.uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vW; varying vec3 vWN; uniform float uTime;\n${h.vp ?? ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${h.normal ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${h.begin ?? ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${WORLD_VARYINGS}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${LIGHT_PARS}\n${h.fp ?? ''}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\nvec3 glow_=vec3(0.); float aoMul=1.;\n${h.surface ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${h.bump ?? ''}\nvec3 wN_=normalize((vec4(normal,0.)*viewMatrix).xyz);\nfloat cSun=citySun(vW,normalize(vWN)); vec4 cLamp=cityLamp(vW,normalize(vWN)); cLamp.a*=aoMul;`)
      .replace('#include <emissivemap_fragment>', `${h.glow ?? ''}\ntotalEmissiveRadiance+=glow_;`)
      .replace('#include <lights_fragment_begin>', `${LIGHTS}\nirradiance+=(cLamp.rgb+carLight(vW,wN_))*3.14159;`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\niblIrradiance*=cLamp.a; radiance*=mix(.35,1.,cLamp.a)*${h.env ?? '1.'};`);
    h.done?.(s);
  };
  mat.customProgramCacheKey = () => h.key ?? mat.uuid;
  return mat;
}

export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
export const wrapAngle = a => { a = (a + Math.PI) % (Math.PI * 2); return a < 0 ? a + Math.PI : a - Math.PI; };
export function rng(seed) {
  let a = seed >>> 0;
  const f = () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, a | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  f.range = (a, b) => a + f() * (b - a); f.int = (a, b) => Math.floor(f.range(a, b + 1)); f.pick = l => l[Math.floor(f() * l.length)];
  return f;
}
