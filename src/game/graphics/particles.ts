import { Random } from "./random.ts";

export interface RainParticles {
  positions: Float32Array;
  speeds: Float32Array;
  tips: Float32Array;
  lengths: Float32Array;
  count: number;
  radius: number;
  height: number;
}

export interface StarParticles {
  positions: Float32Array;
  sizes: Float32Array;
  brightness: Float32Array;
  count: number;
  radius: number;
}

function safeCount(value: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(max, Math.floor(value)));
}

/** Line segments share x/z/speed and differ only in the tip attribute. */
export function createRainParticles(count: number, radius: number, height: number, seed = 42): RainParticles {
  const safe = safeCount(count, 12000);
  const safeRadius = Number.isFinite(radius) ? Math.max(1, radius) : 40;
  const safeHeight = Number.isFinite(height) ? Math.max(1, height) : 25;
  const positions = new Float32Array(safe * 2 * 3);
  const speeds = new Float32Array(safe * 2);
  const tips = new Float32Array(safe * 2);
  const lengths = new Float32Array(safe * 2);
  const random = new Random(seed);
  for (let i = 0; i < safe; i++) {
    const x = random.signed(safeRadius);
    const y = random.range(0, safeHeight);
    const z = random.signed(safeRadius);
    const speed = random.range(14, 25);
    const length = random.range(0.35, 0.9);
    for (let vertex = 0; vertex < 2; vertex++) {
      const index = i * 2 + vertex;
      positions[index * 3] = x;
      positions[index * 3 + 1] = y;
      positions[index * 3 + 2] = z;
      speeds[index] = speed;
      tips[index] = vertex;
      lengths[index] = length;
    }
  }
  return { positions, speeds, tips, lengths, count: safe, radius: safeRadius, height: safeHeight };
}

/** Sample a hemisphere with a denser horizon-free distribution. */
export function createStarParticles(count: number, radius: number, seed = 63): StarParticles {
  const safe = safeCount(count, 5000);
  const safeRadius = Number.isFinite(radius) ? Math.max(1, radius) : 500;
  const positions = new Float32Array(safe * 3);
  const sizes = new Float32Array(safe);
  const brightness = new Float32Array(safe);
  const random = new Random(seed);
  for (let i = 0; i < safe; i++) {
    const azimuth = random.range(0, Math.PI * 2);
    const y = random.range(0.08, 0.97);
    const horizontal = Math.sqrt(1 - y * y);
    positions[i * 3] = Math.cos(azimuth) * horizontal * safeRadius;
    positions[i * 3 + 1] = y * safeRadius;
    positions[i * 3 + 2] = Math.sin(azimuth) * horizontal * safeRadius;
    sizes[i] = random.range(1, 2.6);
    brightness[i] = random.range(0.35, 0.95);
  }
  return { positions, sizes, brightness, count: safe, radius: safeRadius };
}

export interface RippleSeed {
  x: number;
  z: number;
  phase: number;
  speed: number;
  radius: number;
}

export function createRippleSeeds(count: number, radius: number, seed = 78): RippleSeed[] {
  const random = new Random(seed);
  const safe = safeCount(count, 256);
  const spread = Number.isFinite(radius) ? Math.max(1, radius) : 20;
  return Array.from({ length: safe }, () => ({
    x: random.signed(spread),
    z: random.signed(spread),
    phase: random.next(),
    speed: random.range(0.6, 1.1),
    radius: random.range(0.16, 0.38),
  }));
}

/** Stable sawtooth cycle for a ripple, regardless of positive or negative phase. */
export function rippleAge(elapsed: number, seed: RippleSeed): number {
  if (!Number.isFinite(elapsed)) return 0;
  const age = elapsed * seed.speed + seed.phase;
  return ((age % 1) + 1) % 1;
}
