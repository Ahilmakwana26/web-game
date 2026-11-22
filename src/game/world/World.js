import * as THREE from 'three';
import { createGround } from './Ground.js';
import { PlantFactory } from './Plant.js';
import { buildNeighborhoodRoads, ROAD_RECTS, WALK_RECTS, surfaceHeight } from './NeighborhoodRoads.js';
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
    this.half=76;
    this.roadLights=[];
    this.lampMaterials=[];
    this.roadMaterials=[];
    this.lampIntensity=55;
    this.roadRects=ROAD_RECTS;
    this.walkRects=WALK_RECTS;
    this.mixers=[];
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
    const [road,tree1,tree2,palm,linden,elm,poplar]=await Promise.all([
      this.assets.loadModel('/assets/road3.0/new_road.glb'),
      this.assets.loadModel('/assets/tree/tree1.glb'),
      this.assets.loadModel('/assets/tree/tree2.glb'),
      this.assets.loadModel('/assets/plam_tree/Mexican_fan_palm.glb'),
      this.assets.loadModel('/assets/tree/linden_tree.glb'),
      this.assets.loadModel('/assets/tree/tree_elm.glb'),
      this.assets.loadModel('/assets/tree/poplar_tree_-_hight_texture_low-poly_model.glb'),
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
        o.castShadow=true;o.receiveShadow=true;
        for(const material of Array.isArray(o.material)?o.material:[o.material]) {
          for(const key of ['map','normalMap','roughnessMap']) if(material[key]) material[key].anisotropy=8;
        }
      }});
      return group;
    };
    const place=(name,x,z,dimension,size,rotation=0,collision=false)=>{
      const object=fit(library.get(name),dimension,size);
      object.name=name;object.position.set(x,0,z);object.rotation.y=rotation;
      this.group.add(object);object.updateMatrixWorld(true);
      if(collision){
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
      for(const [a,b] of [[-59,-38],[-18,18],[38,59]]) slab(side*15.5,(a+b)/2,12,b-a,.025,lawn);
      for(const z of [-46,-12,12,46]) {
        slab(side*13.4,z,5,6,.06,soil);
        const tree=fit(palm,'y',3.6);
        tree.name='Mexican_fan_palm roadside model';tree.position.set(side*13.4,0,z);
        // Dense alpha foliage does not need an expensive shadow pass for every leaf.
        tree.traverse(o=>{if(o.isMesh)o.castShadow=false;});
        this.group.add(tree);this.mapTrees.push({x:side*13.4,z});
      }
      for(const z of [-48,-38,-18,0,18,38,48]) {
        place('realistic-street-lamp-01',side*5.7,z,'y',5.6,side<0?Math.PI/2:-Math.PI/2);
        this.addRoadLight(side*4.7,z,side*2.5);
      }
      for(let z=-53;z<=53;z+=4) {
        // Hedges border gardens, with gaps at entrances.
        if(Math.abs(Math.abs(z)-28)<10 || Math.abs(z+5)<4)continue;
        place('clipped-hedge',side*14,z,'x',3.6,Math.PI/2);
      }
      for(const [i,z] of [-46,-12,12,46].entries()) {
        const tree=fit([linden,elm,poplar,tree1][i],'y',7+rand()*3);
        tree.name='Garden tree';tree.position.set(side*18,0,z);this.group.add(tree);
        this.mapTrees.push({x:side*18,z});
      }
    }
    // Residential frontage on the west; small businesses and a hotel on the east.
    for(const z of [-46,-5,46])place('two-story-house',-26,z,'y',7.5,Math.PI/2,true);
    place('realistic-cafe-terrace-01',25,30,'y',8.5,-Math.PI/2,true);
    place('ramen-shop-01',24,6,'y',7,-Math.PI/2,true);
    place('arcade-parlor',25,-13,'y',6,-Math.PI/2,true);
    place('realistic-hotel-01',32,-44,'y',22,-Math.PI/2,true);
    place('zakkyo-building-01',-31,-68,'y',18,0,true);
    // Entrance paths cross the lawns, leaving the main promenade clear.
    for(const z of [-46,-5,46])slab(-19,z,19,2.4,.04,paving);
    for(const z of [-13,6,30])slab(17,z,15,2.4,.04,paving);
    place('realistic-sports-car-01',-3.1,21,'z',4.5,0);
    place('realistic-sports-car-01',3.1,-18,'z',4.5,Math.PI);
    place('realistic-delivery-van-01',3.1,40,'z',5.4,Math.PI);
    place('city-bus-01',-3,-39,'z',9,0);
    place('realistic-bicycle-01',11,27,'y',1.1,Math.PI/2);
    place('realistic-bicycle-01',11,29,'y',1.1,Math.PI/2);
    // Gantry belongs at the far approach, not over the pedestrian promenade.
    place('realistic-road-gantry-01',0,-62,'x',12,0);
    // A short west lane completes the block. New assets become destinations along it.
    place('capsule-hotel',-65,-13,'y',9,Math.PI/2,true);
    place('two-story-house',-65,15,'y',7.5,Math.PI/2,true);
    place('bus-stop-accessible-01',11,20,'y',2.7,-Math.PI/2);
    this.bridge=place('arched-bridge-01',-25,12,'z',6.5,Math.PI/2);
    this.bridgeBounds=new THREE.Box3().setFromObject(this.bridge);
    this.groundRay=new THREE.Raycaster();
    // A shallow ornamental water channel explains the garden footbridge.
    slab(-25,12,2.2,16,.025,new THREE.MeshPhysicalMaterial({color:0x497e82,roughness:.13,metalness:.25,clearcoat:1}));
    for(const x of [-34,-15])slab(x,12,11,2,.05,paving);
    for(const z of [-12,12]) {
      place('realistic-street-lamp-01',-54,z,'y',5.6,Math.PI/2);
      this.addRoadLight(-50,z,-47);
    }
    for(const [x,z,source] of [[-37,-13,linden],[-36,12,elm],[-61,0,poplar]]) {
      const tree=fit(source,'y',8);tree.position.set(x,0,z);this.group.add(tree);this.mapTrees.push({x,z});
    }
    const factory=new PlantFactory(this.assets);await factory.preload();
    for(const side of [-1,1])for(let z=-54;z<=54;z+=2.6) {
      if(Math.abs(Math.abs(z)-28)<10 || [-46,-5,46,6,-13,30].some(entry=>Math.abs(z-entry)<2))continue;
      const plant=factory.create();plant.position.set(side*10.3,.03,z);
      plant.rotation.y=rand()*Math.PI*2;this.group.add(plant);
    }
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
    // Only the six nearest lamps contribute dynamic illumination; all bulbs stay visible.
    if(player) {
      const nearest=[...this.roadLights].sort((a,b)=>a.position.distanceToSquared(player.position)-b.position.distanceToSquared(player.position)).slice(0,6);
      for(const light of this.roadLights)light.visible=nearest.includes(light)&&this.lampIntensity>0;
    }
  }
}
