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
  base: [61, 62, 63],
  aggregate: 38,
  blotches: 26,
  roughness: 210,
  normalStrength: 1.5,
};

export const CROSS_ASPHALT: AsphaltRecipe = {
  seed: 1179,
  base: [67, 65, 62],
  aggregate: 40,
  blotches: 28,
  roughness: 221,
  normalStrength: 1.7,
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
    const rough = clampByte(recipe.roughness + broad * 0.55 + grain * 13 - pebble * 0.25);
    roughness[index] = roughness[index + 1] = roughness[index + 2] = rough;
    roughness[index + 3] = 255;
  }

  // Tar seams and patched repairs: high-contrast structures at the 0.2-1 m
  // scale that keep reading as surface detail after minification.
  const dips = new Float32Array(size * size);
  const seams = Math.max(2, Math.round(size / 48));
  for (let s = 0; s < seams; s++) {
    let x = random.next() * size;
    let y = random.next() * size;
    let angle = random.next() * Math.PI * 2;
    const steps = Math.round(size * (0.5 + random.next() * 1.1));
    const halfWidth = 0.8 + random.next() * 1.4;
    for (let step = 0; step < steps; step++) {
      angle += (random.next() - 0.5) * 0.42;
      x += Math.cos(angle);
      y += Math.sin(angle);
      for (let w = -2; w <= 2; w++) {
        const fade = Math.max(0, 1 - Math.abs(w) / (halfWidth + 1));
        if (fade <= 0) continue;
        const px = ((Math.round(x + w * Math.sin(angle)) % size) + size) % size;
        const py = ((Math.round(y - w * Math.cos(angle)) % size) + size) % size;
        const at = py * size + px;
        const index = at * 4;
        const dip = 30 * fade;
        color[index] = clampByte(color[index] - dip);
        color[index + 1] = clampByte(color[index + 1] - dip);
        color[index + 2] = clampByte(color[index + 2] - dip);
        roughness[index] = roughness[index + 1] = roughness[index + 2] = clampByte(roughness[index] + 16 * fade);
        dips[at] = Math.max(dips[at], 0.12 * fade);
      }
    }
  }
  // Cap grooves so tangent normals stay outward-facing (z dominant).
  for (let i = 0; i < dips.length; i++) heights[i] -= Math.min(0.1, dips[i]);
  const patches = Math.max(1, Math.round(size / 96));
  for (let p = 0; p < patches; p++) {
    const cx = random.next() * size;
    const cy = random.next() * size;
    const halfW = size * (0.06 + random.next() * 0.12);
    const halfH = size * (0.05 + random.next() * 0.1);
    const delta = (random.next() < 0.5 ? -1 : 1) * (9 + random.next() * 9);
    for (let yy = -halfH; yy <= halfH; yy++) {
      for (let xx = -halfW; xx <= halfW; xx++) {
        const edge = Math.max(Math.abs(xx) / halfW, Math.abs(yy) / halfH);
        if (edge > 0.86 && random.next() > 0.55) continue;
        const px = ((Math.round(cx + xx) % size) + size) % size;
        const py = ((Math.round(cy + yy) % size) + size) % size;
        const index = (py * size + px) * 4;
        const strength = 1 - Math.max(0, edge - 0.86) * 3;
        color[index] = clampByte(color[index] + delta * strength);
        color[index + 1] = clampByte(color[index + 1] + delta * strength);
        color[index + 2] = clampByte(color[index + 2] + delta * strength);
        roughness[index] = roughness[index + 1] = roughness[index + 2] = clampByte(roughness[index] + delta * 0.8);
      }
    }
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
