import * as THREE from 'three';

export function setRenderQuality(renderer,quality) {
  renderer.renderQuality=quality;
  renderer.resolutionScale=quality==='balanced'?1.25:1;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,renderer.resolutionScale));
  renderer.shadowMap.needsUpdate=true;
}
/** Pixel count is bounded; static district shadows are refreshed only after lighting changes. */
export function createRenderer(canvas) {
  const renderer=new THREE.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance'});
  renderer.setSize(window.innerWidth,window.innerHeight);
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.05;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate=false;
  setRenderQuality(renderer,'performance');
  window.addEventListener('resize',()=>renderer.setSize(window.innerWidth,window.innerHeight));
  return renderer;
}
/** Gradually lower pixel density if the real frame time stays high, without changing model visibility. */
export class RenderBudget {
  constructor(renderer){this.renderer=renderer;this.warmup=4;this.time=0;this.frames=0;}
  update(dt){
    if(dt<=0 || dt>.5)return;
    if(this.warmup>0){this.warmup-=dt;return;}
    this.time+=dt;this.frames++;
    if(this.time<2)return;
    if(this.renderer.renderQuality==='performance' && this.time/this.frames>1/36 && this.renderer.resolutionScale>.7){
      this.renderer.resolutionScale=Math.max(.7,this.renderer.resolutionScale-.1);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio,this.renderer.resolutionScale));
    }
    this.time=0;this.frames=0;
  }
}
