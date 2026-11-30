import { Random } from "../graphics/random.ts";

/**
 * Road paint is never a clean rectangle. This builds the mask that erodes the
 * edges of lane markings and chips them where tyres cross them: everything the
 * material needs to stop looking like a printed diagram and start looking like
 * paint that has been driven over.
 *
 * Kept renderer-free so it can be tested, and periodic so a marking can tile it.
 */
export interface PaintWearOptions {
  /** Mean coverage before chipping, 0..1. */
  coverage?: number;
  /** How much of the paint is eaten away at the edges, 0..1. */
  chips?: number;
}

export function paintWearPixels(size: number, seed = 2211, options: PaintWearOptions = {}): Uint8ClampedArray {
  if (!Number.isInteger(size) || size < 8 || size > 512) throw new Error("Paint wear size must be an integer between 8 and 512");
  const coverage = options.coverage ?? 0.9;
  const chips = options.chips ?? 0.34;
  if (!Number.isFinite(coverage) || coverage <= 0 || coverage > 1) throw new Error("Coverage must be in (0, 1]");
  if (!Number.isFinite(chips) || chips < 0 || chips > 1) throw new Error("Chips must be in [0, 1]");

  const random = new Random(seed);
  const coarse = new Float32Array(size * size);
  const fine = new Float32Array(size * size);
  const speck = new Float32Array(size * size);
  for (let i = 0; i < speck.length; i++) speck[i] = random.next();
  const lattice = (cells: number) => {
    const values = new Float32Array(cells * cells);
    for (let i = 0; i < values.length; i++) values[i] = random.next();
    return values;
  };
  const sample = (values: Float32Array, cells: number, x: number, y: number, index: number) => {
    const gx = (x * cells) / size;
    const gy = (y * cells) / size;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const fx = gx - x0;
    const fy = gy - y0;
    const at = (dx: number, dy: number) => values[((y0 + dy) % cells) * cells + ((x0 + dx) % cells)];
    const top = at(0, 0) * (1 - fx) + at(1, 0) * fx;
    const bottom = at(0, 1) * (1 - fx) + at(1, 1) * fx;
    void index;
    return top * (1 - fy) + bottom * fy;
  };
  const coarseCells = 6;
  const fineCells = 18;
  const coarseValues = lattice(coarseCells);
  const fineValues = lattice(fineCells);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      coarse[i] = sample(coarseValues, coarseCells, x, y, i);
      fine[i] = sample(fineValues, fineCells, x, y, i);
    }
  }

  const output = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      // The mask falls away towards the edge of a marking, so the bar has a
      // ragged silhouette instead of a ruler line.
      const edge = Math.min(x, y, size - 1 - x, size - 1 - y) / (size / 2);
      // Only the outermost sliver of a marking erodes: the mask is stretched
      // along the whole bar, so a wide ramp would fade metres off each end.
      const edgeFade = Math.min(1, Math.max(0, edge * 7));
      const wear = coarse[i] * 0.72 + fine[i] * 0.28;
      // Chips are hard-edged pinholes rather than soft blobs, and the border of
      // a marking wears through far more often than the middle of it.
      const chipChance = chips * (edgeFade < 0.7 ? 0.22 : 0.09);
      const chip = speck[i] < chipChance ? 0.1 : 1;
      const value = Math.max(0, Math.min(1, (coverage + (wear - 0.5) * 0.35) * edgeFade * chip));
      // Paint is white; the mask carries the coverage. `alphaMap` reads green.
      const byte = Math.round(255 * value);
      const at = i * 4;
      output[at] = byte;
      output[at + 1] = byte;
      output[at + 2] = byte;
      output[at + 3] = 255;
    }
  }
  return output;
}
