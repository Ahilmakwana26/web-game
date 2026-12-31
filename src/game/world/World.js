import * as THREE from 'three';
import { createGround } from './Ground.js';
import { PlantFactory } from './Plant.js';
import { buildNeighborhoodRoads, ROAD_RECTS, WALK_RECTS, surfaceHeight } from './NeighborhoodRoads.js';
import { batchStaticMeshes } from './optimizeScene.js';
import { ASSETS } from '../config.js';
import { mulberry32 } from '../utils/math.js';

/** Compact, hand-placed residential / café avenue built from the supplied assets. */
export class World {
  constructor(assets) {
    this.assets=assets;
    this.group=new THREE.Group();
    this.group.name='Palm Quarter avenue';
    this.colliders=[];
    this.mapBuildings=[];
    this.mapTrees=[];
    this.half=50;
    this.roadLights=[];
    this.lampMaterials=[];
    this.roadMaterials=[];
    this.lampIntensity=55;
    this.roadRects=ROAD_RECTS;
    this.walkRects=WALK_RECTS;
    this.mixers=[];
    this.lightTimer=0;
  }
  async build() {
    const rand=mulberry32(1337);
    this.group.add(createGround(this.assets));
    const names=['two-story-house','realistic-cafe-terrace-01','realistic-hotel-01',
      'arcade-parlor','ramen-shop-01','zakkyo-building-01','realistic-street-lamp-01',
      'realistic-sports-car-01','realistic-delivery-van-01','city-bus-01',
      'realistic-bicycle-01','clipped-hedge','realistic-road-gantry-01',
      'capsule-hotel','bus-stop-accessible-01','arched-bridge-01'];
    const library=new Map(await Promise.all(names.map(async name=>
      [name,await this.assets.loadModel(`/assets/low_ploy/${name}.glb`)])));
    const [road,tree1,tree2,palm,linden,elm,poplar,animatedTree]=await Promise.all([
      this.assets.loadModel('/assets/road3.0/new_road.glb'),
      this.assets.loadModel('/assets/tree/tree1.glb'),
      this.assets.loadModel('/assets/tree/tree2.glb'),
      this.assets.loadModel('/assets/optimized/Mexican_fan_palm.glb'),
      this.assets.loadModel('/assets/optimized/linden_tree.glb'),
      this.assets.loadModel('/assets/optimized/tree_elm.glb'),
      this.assets.loadModel('/assets/tree/poplar_tree_-_hight_texture_low-poly_model.glb'),
      this.assets.loadModel('/assets/optimized/tree_animate.glb'),
    ]);
    const fit=(source,dimension,size)=>{
      const model=source.clone(true);
      const bounds=new THREE.Box3().setFromObject(model);
      const scale=size/bounds.getSize(new THREE.Vector3())[dimension];
      model.scale.multiplyScalar(scale);
      const box=new THREE.Box3().setFromObject(model);
      const center=box.getCenter(new THREE.Vector3());
      model.position.sub(new THREE.Vector3(center.x,box.min.y,center.z));
      const group=new THREE.Group();group.add(model);
      model.traverse(o=>{if(o.isMesh){
        o.castShadow=false;o.receiveShadow=true;
        for(const material of Array.isArray(o.material)?o.material:[o.material]) {
          for(const key of ['map','normalMap','roughnessMap']) if(material[key]) material[key].anisotropy=4;
        }
      }});
      return group;
    };
    const place=(name,x,z,dimension,size,rotation=0,collision=false)=>{
      const object=fit(library.get(name),dimension,size);
      object.name=name;object.position.set(x,0,z);object.rotation.y=rotation;
      this.group.add(object);object.updateMatrixWorld(true);
      if(collision){
        object.traverse(o=>{if(o.isMesh)o.castShadow=true;});
        const b=new THREE.Box3().setFromObject(object);
        const rect={minX:b.min.x-.2,maxX:b.max.x+.2,minZ:b.min.z-.2,maxZ:b.max.z+.2};
        this.colliders.push(rect);this.mapBuildings.push(rect);
      }
      return object;
    };
    const streets=buildNeighborhoodRoads(this.assets,road,fit);
    this.group.add(streets.group);this.roadMaterials=streets.materials;
    const pavement=this.assets.loadMaterialTextures({color:ASSETS.pavementColor,
      normal:ASSETS.pavementNormal,roughness:ASSETS.pavementRoughness});
    const paving=new THREE.MeshStandardMaterial({...pavement,roughness:.65});
    const lawn=new THREE.MeshStandardMaterial({color:0x526f3e,roughness:1});
    const soil=new THREE.MeshStandardMaterial({color:0x463729,roughness:1});
    const slab=(x,z,w,d,h,mat)=>{
      const geo=new THREE.BoxGeometry(w,h,d);
      const uv=geo.attributes.uv,pos=geo.attributes.position;
      for(let i=0;i<uv.count;i++)uv.setXY(i,(pos.getX(i)+x)/2,(pos.getZ(i)+z)/2);
      const mesh=new THREE.Mesh(geo,mat);mesh.position.set(x,h/2,z);mesh.receiveShadow=true;
      this.group.add(mesh);return mesh;
    };
    for(const side of [-1,1]) {
      for(const [a,b] of [[-39,-30],[-10,10],[30,39]]) slab(side*15.5,(a+b)/2,12,b-a,.025,lawn);
      for(const z of [-32,5,32]) {
        slab(side*13.4,z,5,6,.06,soil);
        const tree=fit(palm,'y',3.6);
        tree.name='Mexican_fan_palm roadside model';tree.position.set(side*13.4,0,z);
        // Dense alpha foliage does not need an expensive shadow pass for every leaf.
        tree.traverse(o=>{if(o.isMesh)o.castShadow=false;});
        this.group.add(tree);this.mapTrees.push({x:side*13.4,z});
      }
      for(const z of [-33,0,33]) {
        place('realistic-street-lamp-01',side*5.7,z,'y',5.6,side<0?Math.PI/2:-Math.PI/2);
        this.addRoadLight(side*4.7,z,side*2.5);
      }
      for(let z=-34;z<=34;z+=5) {
        // Hedges border gardens, with gaps at entrances.
        if(Math.abs(Math.abs(z)-20)<10 || Math.abs(z)<4)continue;
        place('clipped-hedge',side*14,z,'x',3.6,Math.PI/2);
      }
      for(const [i,z] of [-32,5,32].entries()) {
        const tree=fit([linden,elm,poplar][i],'y',7+rand()*3);
        tree.name='Garden tree';tree.position.set(side*18,0,z);this.group.add(tree);
        this.mapTrees.push({x:side*18,z});
      }
    }
    // Residential frontage on the west; small businesses and a hotel on the east.
    for(const z of [-32,0,32])place('two-story-house',-17,z,'y',7.5,Math.PI/2,true);
    place('realistic-cafe-terrace-01',23,26,'y',8,-Math.PI/2,true);
    place('ramen-shop-01',22,5,'y',7,-Math.PI/2,true);
    place('arcade-parlor',22,-13,'y',6,-Math.PI/2,true);
    place('realistic-hotel-01',27,-33,'y',17,-Math.PI/2,true);
    place('zakkyo-building-01',-43,-34,'y',12,0,true);
    // Entrance paths cross the lawns, leaving the main promenade clear.
    for(const z of [-32,0,32])slab(-12,z,6,2.4,.04,paving);
    for(const z of [-13,5,26])slab(15,z,11,2.4,.04,paving);
    place('realistic-sports-car-01',-3.1,9,'z',4.5,0);
    place('realistic-sports-car-01',3.1,-9,'z',4.5,Math.PI);
    place('realistic-delivery-van-01',3.1,31,'z',5.4,Math.PI);
    place('city-bus-01',-3,-32,'z',9,0);
    place('realistic-bicycle-01',11,25,'y',1.1,Math.PI/2);
    place('realistic-bicycle-01',11,27,'y',1.1,Math.PI/2);
    // Gantry belongs at the far approach, not over the pedestrian promenade.
    place('realistic-road-gantry-01',0,-40,'x',12,0);
    // A short west lane completes the block. New assets become destinations along it.
    place('capsule-hotel',-46,-10,'y',8,Math.PI/2,true);
    place('two-story-house',-46,12,'y',7,Math.PI/2,true);
    place('bus-stop-accessible-01',11,15,'y',2.7,-Math.PI/2);
    this.bridge=place('arched-bridge-01',-17,10,'z',5,Math.PI/2);
    this.bridgeBounds=new THREE.Box3().setFromObject(this.bridge);
    this.groundRay=new THREE.Raycaster();
    // A shallow ornamental water channel explains the garden footbridge.
    slab(-17,10,1.8,9,.025,new THREE.MeshPhysicalMaterial({color:0x497e82,roughness:.13,metalness:.25,clearcoat:1}));
    for(const x of [-21,-13])slab(x,10,4,2,.05,paving);
    for(const z of [-9,9]) {
      place('realistic-street-lamp-01',-38,z,'y',5.6,Math.PI/2);
      this.addRoadLight(-34,z,-31);
    }
    for(const [x,z,source] of [[-24,-9,tree1],[-24,9,tree2],[-43,0,poplar]]) {
      const tree=fit(source,'y',8);tree.position.set(x,0,z);this.group.add(tree);this.mapTrees.push({x,z});
    }
    // Previously unused animated tree asset is a small garden feature, not a distant giant.
    const animated=fit(animatedTree,'y',2.5);animated.name='Animated garden tree';
    animated.position.set(18,0,15);animated.userData.dynamic=true;this.group.add(animated);
    if(animatedTree.animations.length){
      const mixer=new THREE.AnimationMixer(animated);mixer.clipAction(animatedTree.animations[0]).play();this.mixers.push(mixer);
    }
    const factory=new PlantFactory(this.assets);await factory.preload();
    for(const side of [-1,1])for(const z of [-35,-29,-6,1,8,29,35]) {
      const plant=factory.create();plant.position.set(side*10.3,.03,z);
      plant.traverse(o=>{if(o.isMesh)o.castShadow=false;});
      plant.rotation.y=rand()*Math.PI*2;this.group.add(plant);
    }
    this.batchStats=batchStaticMeshes(this.group);
    return this;
  }
  groundHeight(x,z) {
    const b=this.bridgeBounds;
    if(b && x>=b.min.x && x<=b.max.x && z>=b.min.z && z<=b.max.z) {
      this.groundRay.set(new THREE.Vector3(x,b.max.y+1,z),new THREE.Vector3(0,-1,0));
      const hit=this.groundRay.intersectObject(this.bridge,true).find(h=>
        h.face.normal.clone().transformDirection(h.object.matrixWorld).y>.25);
      if(hit)return Math.max(surfaceHeight(x,z),hit.point.y);
    }
    return surfaceHeight(x,z);
  }
  addRoadLight(x,z,targetX) {
    const light=new THREE.SpotLight(0xffce86,this.lampIntensity,19,.8,.85,2);
    light.position.set(x,5.25,z);light.target.position.set(targetX,0,z);
    light.castShadow=false;this.group.add(light,light.target);this.roadLights.push(light);
    const mat=new THREE.MeshStandardMaterial({color:0xffd68c,emissive:0xffb64c,emissiveIntensity:3});
    const bulb=new THREE.Mesh(new THREE.SphereGeometry(.14,8,6),mat);bulb.position.copy(light.position);
    this.group.add(bulb);this.lampMaterials.push(mat);
  }
  update(dt,player) {
    for(const mixer of this.mixers)mixer.update(dt);
    // Only the two nearest lamps contribute dynamic illumination; all bulbs stay visible.
    this.lightTimer-=dt;
    if(player && this.lightTimer<=0) {
      this.lightTimer=.25;
      const nearest=[...this.roadLights].sort((a,b)=>a.position.distanceToSquared(player.position)-b.position.distanceToSquared(player.position)).slice(0,2);
      for(const light of this.roadLights)light.visible=nearest.includes(light)&&this.lampIntensity>0;
    }
  }
}
