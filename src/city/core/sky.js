import { Scene, Mesh, SphereGeometry, CylinderGeometry, ShaderMaterial, BackSide, Vector3, Color, PMREMGenerator, DirectionalLight, FogExp2, EquirectangularReflectionMapping, CanvasTexture, SRGBColorSpace, RepeatWrapping } from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { U, clamp, smooth, rng } from './shared.js';

const SKY = /* glsl */`
uniform vec3 sun, sunCol, zenith, horizon; uniform sampler2D hdr; uniform float cloud, night, t, disc; varying vec3 vD;
float hash(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vh(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); } float vb(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(vh(i),vh(i+vec2(1.,0.)),f.x),mix(vh(i+vec2(0.,1.)),vh(i+1.),f.x),f.y); } float vnoise(vec2 p){ p+=t*.01; return vb(p)*.55+vb(p*2.1+3.)*.28+vb(p*4.3+9.)*.17; }
vec3 sky(vec3 d){
  float y=max(d.y,0.), m=max(dot(d,sun),0.);
  vec3 c=mix(horizon,zenith,1.-exp(-y*3.6));
  c+=sunCol*(pow(m,5.)*.12+pow(m,48.)*.28)*(1.-night);
  // real HDR photograph supplies the cloud structure; colour is re-lit for the time of day
  vec2 uv=vec2(atan(d.z,d.x)*.1591549+.5+t*.00035, asin(clamp(d.y,-1.,1.))*.3183099+.5);
  float l=dot(textureLod(hdr,uv,0.).rgb,vec3(.33)); float k=smoothstep(.62,1.25,l+(vnoise(d.xz/(d.y+.12)*1.6)-.5)*.9)*cloud*smoothstep(.02,.22,d.y);
  c=mix(c,(mix(horizon,vec3(dot(horizon,vec3(.33))),.4)*.95+sunCol*(.24+.5*pow(m,3.)))*(.6+l*.45),k*.75);
  c+=sunCol*disc*smoothstep(.99965,.9998,m)*26.*(1.-k);
  if(night>.01&&d.y>0.){ vec3 q=d*170.; float s=hash(floor(q)); vec3 f=fract(q)-.5; c+=night*disc*step(.9965,s)*smoothstep(.32,.0,length(f))*vec3(.75,.85,1.)*(1.-k)*1.3*smoothstep(0.,.25,d.y); }
  return c;
}`;
const VS = 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }';

/** Day/night sky. The same sky (HDR clouds + skyline) is prefiltered with PMREM and drives all image-based lighting. */
export class Sky {
  constructor(renderer, scene) {
    this.r = renderer; this.scene = scene; this.time = 14.2; this.pmrem = new PMREMGenerator(renderer); this.env = null; this.lastEnv = -99;
    this.u = { sun: { value: new Vector3() }, sunCol: { value: new Color() }, zenith: { value: new Color() }, horizon: { value: new Color() }, hdr: { value: null }, cloud: { value: 1 }, night: { value: 0 }, t: { value: 0 }, disc: { value: 1 } };
    this.dome = new Mesh(new SphereGeometry(1, 32, 20), new ShaderMaterial({ side: BackSide, depthWrite: false, uniforms: this.u, vertexShader: VS, fragmentShader: `${SKY} void main(){ gl_FragColor=vec4(sky(normalize(vD)),1.); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }));
    this.dome.frustumCulled = false; this.dome.renderOrder = 900; scene.add(this.dome);
    this.light = new DirectionalLight(0xffffff, 3); this.light.castShadow = true; const s = this.light.shadow; s.mapSize.set(1024, 1024);
    Object.assign(s.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 160 }); s.bias = -.0006; s.normalBias = .04; s.radius = 2.5; scene.add(this.light, this.light.target);
    scene.fog = new FogExp2(0xffffff, .0013); this.lightDir = new Vector3();
    // environment-only scene: sky + a skyline silhouette so paint and glass reflect a city
    this.envScene = new Scene(); const eu = { ...this.u, disc: { value: 0 } };
    this.envScene.add(new Mesh(new SphereGeometry(50, 32, 20), new ShaderMaterial({ side: BackSide, uniforms: eu, vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `${SKY} void main(){ vec3 d=normalize(vD); vec3 c=sky(d); vec3 g=mix(horizon*vec3(.62,.57,.5),vec3(.05,.035,.022),night); c=mix(c,g,smoothstep(.01,-.05,d.y)); gl_FragColor=vec4(min(c,vec3(12.)),1.); }` })));
    const c = document.createElement('canvas'); c.width = 1024; c.height = 128; const x = c.getContext('2d'), R = rng(7);
    for (let i = 0; i < 90; i++) { const w = R.range(10, 34), h = R.range(18, 40) + (R() < .22 ? R.range(20, 60) : 0), px = R() * 1024, v = R.int(50, 120); x.fillStyle = `rgb(${v},0,0)`; x.fillRect(px, 128 - h, w, h);
      for (let a = px + 2; a < px + w - 2; a += 3) for (let b = 128 - h + 3; b < 124; b += 4) if (R() < .4) { x.fillStyle = `rgb(${v},${R.int(120, 255)},0)`; x.fillRect(a, b, 1.6, 2); } }
    const map = new CanvasTexture(c); map.wrapS = RepeatWrapping;
    this.envScene.add(new Mesh(new CylinderGeometry(20, 20, 9, 48, 1, true).translate(0, 4, 0), new ShaderMaterial({ side: BackSide, transparent: true, uniforms: { ...this.u, map: { value: map } }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform sampler2D map; uniform vec3 horizon,sunCol; uniform float night; varying vec2 vUv; void main(){ vec4 t=texture2D(map,vec2(vUv.x*2.,vUv.y)); if(t.a<.5)discard; gl_FragColor=vec4(t.r*(horizon*.55+sunCol*.12)+t.g*vec3(1.6,1.05,.5)*night*.8,1.); }' })));
  }
  async load() {
    const t = await new HDRLoader().loadAsync(`${import.meta.env.BASE_URL}assets/city/sky.hdr`); t.mapping = EquirectangularReflectionMapping; t.wrapS = RepeatWrapping; this.u.hdr.value = t;
  }
  /** Colour script over 24 h. */
  apply() {
    const a = (this.time - 6) / 12 * Math.PI, el = Math.sin(a), u = this.u;
    const sun = new Vector3(Math.cos(a) * .92, el, .38).normalize(), day = smooth(-.02, .3, el), dusk = clamp(1 - Math.abs(el - .02) / .3, 0, 1), night = 1 - smooth(-.16, .06, el);
    u.sun.value.copy(sun); u.night.value = night; this.night = night; this.day = day;
    const mix3 = (n, d, k) => new Color(...n).multiplyScalar(night * .9 + .1 * (1 - day)).add(new Color(...d).multiplyScalar(day)).add(new Color(...k).multiplyScalar(dusk * (1 - night * .75)));
    u.zenith.value.copy(mix3([.006, .011, .032], [.21, .42, .82], [.09, .08, .2])); u.horizon.value.copy(mix3([.045, .036, .062], [.84, .93, 1.02], [.85, .33, .16]));
    const warm = new Color(1, .93, .82).lerp(new Color(1, .42, .14), clamp(1 - el / .42, 0, 1)); u.sunCol.value.copy(warm).multiplyScalar(1.25 * smooth(-.1, .06, el)); u.cloud.value = 1 - night * .35;
    // key light: sun by day, moon by night
    const moon = el < -.03; if (moon) this.lightDir.set(-.42, .78, -.46).normalize(); else this.lightDir.copy(sun).setY(Math.max(sun.y, .07)).normalize();
    this.light.color.copy(moon ? new Color(.45, .6, 1) : warm); this.light.intensity = moon ? .28 * smooth(-.03, -.14, el) : 6.4 * smooth(-.03, .14, el);
    this.scene.fog.color.copy(u.horizon.value).multiplyScalar(.86).add(new Color(warm.r, warm.g, warm.b).multiplyScalar(.04 * dusk)); this.scene.fog.density = .00135 + night * .0003 + dusk * .0004;
    U.uNight.value = smooth(.13, -.02, el); this.exposure = .84 + night * .8 + dusk * .36 * (1 - night);
  }
  update(dt, focus, hoursPerSec, jump) {
    this.time = (this.time + dt * hoursPerSec) % 24; this.u.t.value += dt; this.apply();
    const L = this.light, d = this.lightDir, step = 68 / 1024; L.target.position.set(Math.round(focus.x / step / 8) * step * 8, focus.y, Math.round(focus.z / step / 8) * step * 8); L.position.copy(L.target.position).addScaledVector(d, 80);
    if (jump || Math.abs(this.time - this.lastEnv) > .22) this.bakeEnv();
  }
  bakeEnv() {
    this.lastEnv = this.time; const old = this.env; this.env = this.pmrem.fromScene(this.envScene, 0, .1, 100, { size: 128 }); this.scene.environment = this.env.texture; this.scene.environmentIntensity = 1 + .2 * this.day; old?.dispose();
  }
}
