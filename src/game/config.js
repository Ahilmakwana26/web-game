// Central configuration for the game.
// Phase 1: low-poly procedural scene. Values here make it easy to tune or
// swap to real assets later (see world/AssetLoader.js and the asset paths).

export const WORLD = {
  // Size of the playable ground plane (meters).
  size: 3000,
  // Grid step used to place buildings / trees / roads.
  cell: 20,
};

export const ROAD = {
  width: 10,
  // Number of city blocks along each axis inside the road grid.
  blocks: 2,
  // Length of a single road segment before repeating the texture.
  segmentLength: 48,
};

export const COLORS = {
  sky: 0x87ceeb,
  fog: 0xb6c3c9,
  ground: 0x6fb04f,
  groundDark: 0x5a9a42,
  sidewalk: 0x9a9a9a,
  road: 0x3a3a3a,
  roadLine: 0xf2e16b,

  // Building palette (low-poly friendly).
  buildings: [
    0xd9c7a3, 0xc9b794, 0xb8a98a, 0x9fb0b8, 0x8fa3ad,
    0xd8b4a0, 0xc79a84, 0xe0c9a8, 0xa9bed1, 0xbfc4c9,
  ],
  roofs: [0x8b4a3a, 0x6b3a2e, 0x5a6b7a, 0x4a5a4a, 0x7a5a3a],
  window: 0xbfe3ff,
  windowDark: 0x4a5a6a,
  door: 0x4a3526,

  // Trees & plants.
  trunk: 0x6b4a2a,
  leaves: [0x3f8f3f, 0x4f9f4f, 0x2f7f2f, 0x6faf4f],
  palmTrunk: 0x8a6a3a,
  palmLeaves: 0x3f9f4f,

  // Cars.
  cars: [0xc0392b, 0x2c3e50, 0xffffff, 0xf1c40f, 0x16a085, 0x8e44ad],
  tire: 0x1a1a1a,

  // Character.
  skin: 0xe0ac69,
  shirt: 0x4a7a3a,
  pants: 0x3a3a5a,
  hair: 0x2a1a0a,
  shoe: 0x1a1a1a,
};

export const PLAYER = {
  height: 1.85,
  radius: 0.4,
  walkSpeed: 4.5,
  runSpeed: 8.5,
  jumpSpeed: 7,
  gravity: 22,
  // Camera.
  thirdPersonOffset: { x: 0, y: 1.25, z: -4.4 },
  firstPersonOffset: { x: 0, y: 1.6, z: 0 },
  mouseSensitivity: 0.0022,
  minPitch: -1.2,
  maxPitch: 1.2,
};

export const ASSETS = {
  // Road texture set.
  roadColor: '/assets/Road/Road006_4K_Color.jpg',
  roadNormal: '/assets/Road/Road006_4K_Normal.jpg',
  roadRoughness: '/assets/Road/Road006_4K_Roughness.jpg',
  roadDisplacement: '/assets/Road/Road006_4K_Displacement.jpg',

  pavementColor: '/assets/brick&block/textures/concrete_pavement_diff_2k.jpg',
  pavementNormal: '/assets/brick&block/textures/concrete_pavement_nor_gl_2k.exr',
  pavementRoughness: '/assets/brick&block/textures/concrete_pavement_rough_2k.exr',

  // Ground texture (grass/ground).
  groundColor: '/assets/ground_texture/brown_mud_leaves_01_diff_1k.jpg',
  groundNormal: '/assets/ground_texture/brown_mud_leaves_01_nor_gl_1k.exr',
  groundRoughness: '/assets/ground_texture/brown_mud_leaves_01_rough_1k.exr',
  groundDisplacement: '/assets/ground_texture/brown_mud_leaves_01_disp_1k.png',

  // Sky / cloud HDR texture (loaded from internet; falls back to gradient sky).
  sky: '/assets/sky/overcast_soil_puresky_1k.hdr',

  // Existing plant models (low-poly fallback is used if loading fails).
  plants: [
    '/assets/anthurium_botany/anthurium_botany_01.glb',
    '/assets/anthurium_botany/anthurium_botany_03.glb',
    '/assets/anthurium_botany/anthurium_botany_mini.glb',
  ],
};
