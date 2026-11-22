// Small math / helper utilities used across the game.

/** Clamp a value between min and max. */
export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

/** Linear interpolation. */
export const lerp = (a, b, t) => a + (b - a) * t;

/** Degrees to radians. */
export const deg2rad = (d) => (d * Math.PI) / 180;

/** Random float in [min, max). */
export const rand = (min, max) => min + Math.random() * (max - min);

/** Random integer in [min, max] inclusive. */
export const randInt = (min, max) => Math.floor(rand(min, max + 1));

/** Pick a random element from an array. */
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/**
 * Frame-rate independent damping. Returns the factor to apply when moving
 * `current` toward `target` over a frame of `dt` seconds.
 * Use: current += (target - current) * damp(smoothness, dt)
 */
export const damp = (smoothness, dt) =>
  1 - Math.pow(smoothness, Math.min(dt * 60, 1));

/**
 * Smoothly rotate `current` (radians) toward `target` (radians),
 * taking the shortest arc. Returns the new angle.
 */
export const dampAngle = (current, target, t) => {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * t;
};

/** Seeded PRNG (mulberry32) for reproducible world layout. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
