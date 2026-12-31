import { setRenderQuality } from './core/Renderer.js';

export const LIGHT_PRESETS = {
  daylight:{sun:2.4,ambient:1.2,exposure:1.05,lamps:55,wetness:.65,elevation:48,color:'#ffdfaf'},
  golden:{sun:2.7,ambient:.65,exposure:1,lamps:80,wetness:.8,elevation:22,color:'#ffb76c'},
  dusk:{sun:.15,ambient:.28,exposure:1.15,lamps:170,wetness:.9,elevation:12,color:'#a7b9ed'},
};
export function applyLighting(scene,renderer,world,values) {
  const rig=scene.userData.lighting;
  rig.sun.intensity=values.sun;rig.sun.position.y=values.elevation;rig.sun.color.set(values.color);
  rig.hemi.intensity=values.ambient;rig.fill.intensity=values.ambient*.3;
  scene.environmentIntensity=values.ambient*.5;
  const skyBrightness=.22+values.ambient*.65;
  rig.skyMaterial.uniforms.brightness.value=skyBrightness;
  scene.fog.color.copy(rig.skyMaterial.uniforms.haze.value).multiplyScalar(skyBrightness);
  renderer.toneMappingExposure=values.exposure;
  renderer.shadowMap.needsUpdate=true;
  world.lampIntensity=values.lamps;
  for(const lamp of world.roadLights) {lamp.intensity=values.lamps;lamp.color.set(0xffce86);}
  for(const mat of world.lampMaterials) {mat.emissiveIntensity=values.lamps>0?2+values.lamps/35:0;}
  for(const mat of world.roadMaterials) {
    mat.roughness=.8-values.wetness*.65;
    mat.envMapIntensity=.5+values.wetness*1.5;
  }
}
export class LightingControls {
  constructor(scene,renderer,world,parent) {
    this.scene=scene;this.renderer=renderer;this.world=world;
    this.values={...LIGHT_PRESETS.golden};
    this.panel=document.createElement('details');this.panel.className='lighting-panel';
    this.panel.innerHTML=`<summary>Lighting <kbd>L</kbd></summary>
      <p>Press Esc to release the mouse.</p>
      <label>Render quality<select name="quality" aria-label="Render quality"><option value="performance" selected>Performance (adaptive)</option><option value="balanced">Sharper image</option></select></label>
      <label>Scene preset<select name="preset" aria-label="Scene preset"><option value="daylight">Daylight</option><option value="golden" selected>Golden afternoon</option><option value="dusk">Dusk / road lights</option></select></label>
      ${[['sun','Sun strength',0,4,.05],['ambient','Sky fill',.1,2,.01],['exposure','Exposure',.4,1.8,.05],['elevation','Sun height',8,80,1],['lamps','Road lights',0,220,5],['wetness','Wet road',0,1,.05]].map(([name,label,min,max,step])=>`<label>${label}<output for="light-${name}"></output><input id="light-${name}" name="${name}" aria-label="${label}" type="range" min="${min}" max="${max}" step="${step}"></label>`).join('')}
      <label>Sun color<input type="color" name="color" value="${this.values.color}"></label>
      <button type="button">Reset lighting</button>`;
    parent.appendChild(this.panel);
    this.panel.addEventListener('input',e=>{
      const {name,value}=e.target;
      if(name==='preset' || name==='quality')return;
      if(!(name in this.values))return;
      this.values[name]=name==='color'?value:Number(value);this.sync();
    });
    this.panel.querySelector('select[name=quality]').addEventListener('change',e=>setRenderQuality(renderer,e.target.value));
    this.panel.querySelector('select[name=preset]').addEventListener('change',e=>{
      this.values={...LIGHT_PRESETS[e.target.value]};this.sync();
    });
    this.panel.querySelector('button').addEventListener('click',()=>{
      this.values={...LIGHT_PRESETS.golden};this.panel.querySelector('select[name=preset]').value='golden';this.sync();
    });
    this.sync();
  }
  sync() {
    for(const [name,value] of Object.entries(this.values)) {
      const field=this.panel.querySelector(`input[name="${name}"]`);
      if(field)field.value=value;
      const output=this.panel.querySelector(`output[for="light-${name}"]`);
      if(output)output.value=Number.isInteger(value)?String(value):Number(value).toFixed(2);
    }
    applyLighting(this.scene,this.renderer,this.world,this.values);
  }
  toggle() {
    this.panel.open=!this.panel.open;
    if(this.panel.open)document.exitPointerLock?.();
  }
}
