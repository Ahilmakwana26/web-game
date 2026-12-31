import * as THREE from 'three';

import { createRenderer, RenderBudget } from './core/Renderer.js';

import { setupScene } from './core/SceneSetup.js';

import { AssetLoader } from './assets/AssetLoader.js';

import { InputManager } from './input/InputManager.js';

import { World } from './world/World.js';

import { Player } from './player/Player.js';

import { LightingControls } from './LightingControls.js';

import { Minimap } from './Minimap.js';

import { CameraRig } from './player/CameraRig.js';
import { DISTRICT, SPAWN } from './world/NeighborhoodRoads.js';

/**

 * Top-level game controller. Owns the scene, renderer, world, player, and

 * the requestAnimationFrame loop.

 */

export class Game {

  constructor(canvas) {

    this.canvas = canvas;

    this.assets = new AssetLoader();

    this.renderer = createRenderer(canvas);
    this.renderBudget=new RenderBudget(this.renderer);

    this.scene = setupScene(this.assets);

    this.camera = new THREE.PerspectiveCamera(

      58,

      window.innerWidth / window.innerHeight,

      0.1,

      650,

    );

    this.input = new InputManager(canvas);

    this.world = new World(this.assets);

    this.player = null;

    this.cameraRig = null;

    this.clock = new THREE.Timer();

    this.clock.connect(document); // handle tab visibility

    this._running = false;

    this._loadingEl = null;

    // FPS tracking.

    this._fpsEl = null;

    this._frameCount = 0;

    this._fpsTime = 0;

  }

  async init() {

    this._showLoading('Loading Palm Quarter...');

    await this.world.build();

    this.scene.add(this.world.group);

    // Player.

    this.player = new Player(this.world.colliders,this.world.groundHeight.bind(this.world));

    await this.player.load();

    this.scene.add(this.player.mesh);

    // Camera rig.

    this.cameraRig = new CameraRig(this.camera);

    this.cameraRig.yaw = 0; // face into the scene

    // Resize handling.

    window.addEventListener('resize', () => {

      this.camera.aspect = window.innerWidth / window.innerHeight;

      this.camera.updateProjectionMatrix();

    });

    this._hideLoading();

    this._showOverlay();

  }

  start() {

    if (this._running) return;

    this._running = true;

    this.clock.update(); // initialize timer baseline

    this._loop();

  }

  _loop = (timestamp) => {

    if (!this._running) return;

    requestAnimationFrame(this._loop);

    this.clock.update(timestamp);

    const frameDt=this.clock.getDelta();
    const dt = Math.min(frameDt, 0.05);
    this.renderBudget.update(frameDt);

    // Input -> mouse look.

    const mouse = this.input.consumeMouse();

    this.cameraRig.applyMouse(mouse.x, mouse.y);

    // Toggle camera mode with V.

    if (this.input.consume('KeyV')) {

      this.cameraRig.toggleMode();

    }

    if (this.input.consume('KeyL')) this.lightingControls.toggle();
    if (this.input.consume('KeyR')) this.returnToStreet();

    // Input -> player movement.

    const move = this.input.getMoveVector();

    this.player.update(dt, {

      moveX: move.x,

      moveZ: move.z,

      run: this.input.isRun(),

      jump: this.input.isJumpPressed(),

      yaw: this.cameraRig.yaw,

    });

    const p=this.player.position;
    if(p.x<DISTRICT.minX || p.x>DISTRICT.maxX || p.z<DISTRICT.minZ || p.z>DISTRICT.maxZ || p.y < -5) this.returnToStreet();

    // Hide the avatar in first person to keep the camera out of its face.

    this.player.mesh.visible = this.cameraRig.mode !== 'first';

    // Camera follow.

    this.cameraRig.update(dt, this.player);

    // Animate world systems (traffic, etc.).

    this.world.update(dt,this.player);

    this._mapTime=(this._mapTime??0)+dt;
    if(this._mapTime>=.1){this.minimap?.update(this.player,this.cameraRig.yaw);this._mapTime=0;}

    // Render.

    this.renderer.render(this.scene, this.camera);

    // FPS counter (updates ~4 times per second).

    this._frameCount++;

    this._fpsTime += frameDt;

    if (this._fpsTime >= 0.25) {

      const fps = Math.round(this._frameCount / this._fpsTime);

      if (this._fpsEl) this._fpsEl.textContent = `${fps} FPS`;

      this._frameCount = 0;

      this._fpsTime = 0;

    }

    this.input.endFrame();

  };

  returnToStreet() {
    this.player.position.set(SPAWN.x,SPAWN.y,SPAWN.z);
    this.player.velocity.set(0,0,0);this.player.onGround=true;
    this.player.yaw=Math.PI;this.player.heading=Math.PI;this.player.mesh.rotation.y=Math.PI;
    this.player.mesh.position.copy(this.player.position);
    this.cameraRig.yaw=0;this.cameraRig.pitch=.05;
    this.camera.position.set(SPAWN.x,SPAWN.y+2.4,SPAWN.z+4.4);
  }

  _showLoading(text) {

    const el = document.createElement('div');

    el.id = 'game-loading';

    el.textContent = text;

    document.body.appendChild(el);

    this._loadingEl = el;

  }

  _hideLoading() {

    if (this._loadingEl) {

      this._loadingEl.remove();

      this._loadingEl = null;

    }

  }

  _showOverlay() {

    const overlay = document.createElement('div');

    overlay.id = 'game-hud';

    overlay.innerHTML = `

      <div class="crosshair"></div>

      <div class="fps">-- FPS</div>
      <button class="return-street" type="button">Return to street (R)</button>

      <div class="hint">

        <strong>Click to play</strong><br/>

        WASD move · Shift run · Space jump · V toggle first/third person · L lighting panel | R return to street | Esc release mouse

      </div>

    `;

    document.body.appendChild(overlay);

    this._fpsEl = overlay.querySelector('.fps');
    overlay.querySelector('.return-street').addEventListener('click',()=>this.returnToStreet());

    this.minimap = new Minimap(this.world, overlay);

    this.lightingControls=new LightingControls(this.scene,this.renderer,this.world,overlay);

  }

}

