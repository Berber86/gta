import { Random } from "../graphics/random.ts";

export interface AsphaltRecipe {
  seed: number;
  /** Base sRGB channels for the mineral aggregate. */
  base: readonly [number, number, number];
  aggregate: number;
  blotches: number;
  roughness: number;
  normalStrength: number;
}

export interface AsphaltPixels {
  size: number;
  color: Uint8ClampedArray;
  roughness: Uint8ClampedArray;
  normal: Uint8ClampedArray;
}

export const ARTERIAL_ASPHALT: AsphaltRecipe = {
  seed: 7281,
  base: [46, 47, 50],
  aggregate: 28,
  blotches: 22,
  roughness: 192,
  normalStrength: 2.25,
};

export const CROSS_ASPHALT: AsphaltRecipe = {
  seed: 1179,
  base: [52, 51, 50],
  aggregate: 30,
  blotches: 20,
  roughness: 204,
  normalStrength: 2.35,
};

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function smooth(value: number): number {
  return value * value * (3 - 2 * value);
}

/** Periodic grid noise: neighbouring tiles share the same values at their borders. */
function periodicNoise(size: number, cells: number, random: Random): Float32Array {
  const lattice = new Float32Array(cells * cells);
  for (let i = 0; i < lattice.length; i++) lattice[i] = random.next() * 2 - 1;
  const output = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const gy = y * cells / size;
    const y0 = Math.floor(gy);
    const fy = smooth(gy - y0);
    for (let x = 0; x < size; x++) {
      const gx = x * cells / size;
      const x0 = Math.floor(gx);
      const fx = smooth(gx - x0);
      const at = (dx: number, dy: number) => lattice[((y0 + dy) % cells) * cells + ((x0 + dx) % cells)];
      const top = at(0, 0) * (1 - fx) + at(1, 0) * fx;
      const bottom = at(0, 1) * (1 - fx) + at(1, 1) * fx;
      output[y * size + x] = top * (1 - fy) + bottom * fy;
    }
  }
  return output;
}

/**
 * Generate matching albedo, roughness and tangent-space normal maps.
 * The coarse layers are periodic; normal gradients wrap at texture edges.
 */
export function generateAsphaltPixels(size: number, recipe: AsphaltRecipe): AsphaltPixels {
  if (!Number.isInteger(size) || size < 8 || size > 1024) throw new Error("Asphalt size must be an integer between 8 and 1024");
  if (![...recipe.base, recipe.seed, recipe.aggregate, recipe.blotches, recipe.roughness, recipe.normalStrength].every(Number.isFinite)) {
    throw new Error("Asphalt recipe must contain finite values");
  }
  const random = new Random(recipe.seed);
  const coarse = periodicNoise(size, 4, random);
  const medium = periodicNoise(size, 16, random);
  const fine = periodicNoise(size, 48, random);
  const heights = new Float32Array(size * size);
  const color = new Uint8ClampedArray(size * size * 4);
  const roughness = new Uint8ClampedArray(size * size * 4);
  const normal = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const grain = random.next() * 2 - 1;
    const pebble = Math.max(0, grain - 0.72) * recipe.aggregate * 1.5;
    const broad = coarse[i] * recipe.blotches + medium[i] * recipe.blotches * 0.38;
    const detail = grain * recipe.aggregate * 0.55 + fine[i] * recipe.aggregate * 0.23 + pebble;
    const value = broad + detail;
    heights[i] = detail / 255;
    const index = i * 4;
    for (let channel = 0; channel < 3; channel++) color[index + channel] = clampByte(recipe.base[channel] + value);
    color[index + 3] = 255;
    const rough = clampByte(recipe.roughness + broad * 0.55 + grain * 14 - pebble * 0.65);
    roughness[index] = roughness[index + 1] = roughness[index + 2] = rough;
    roughness[index + 3] = 255;
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const heightAt = (px: number, py: number) => heights[((py + size) % size) * size + (px + size) % size];
      const dx = (heightAt(x + 1, y) - heightAt(x - 1, y)) * recipe.normalStrength;
      const dy = (heightAt(x, y + 1) - heightAt(x, y - 1)) * recipe.normalStrength;
      const magnitude = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      normal[i] = clampByte(((-dx / magnitude) * 0.5 + 0.5) * 255);
      normal[i + 1] = clampByte(((dy / magnitude) * 0.5 + 0.5) * 255);
      normal[i + 2] = clampByte(((1 / magnitude) * 0.5 + 0.5) * 255);
      normal[i + 3] = 255;
    }
  }
  return { size, color, roughness, normal };
}
