import type { LotSurfaceKind } from "./lotSurfaces.ts";

/**
 * Canvas painters for courtyard surfaces. They are kept renderer-free so the
 * tiling maths can be unit tested; the React component only wraps them into
 * textures.
 */
export type LotPattern = (ctx: CanvasRenderingContext2D, size: number) => void;

/**
 * Metres covered by one texture tile. Long strips are tiled anisotropically by
 * `lotRepeat`, otherwise the repeat count would explode on 200 m alleys.
 */
export const LOT_TILE_METRES: Record<LotSurfaceKind, number> = {
  paving: 6,
  parking: 4,
  lawn: 5,
  alley: 4,
};

/** Patched concrete with expansion joints, mineral grit, and weeds in the seams. */
export const pavingPattern: LotPattern = (ctx, size) => {
  ctx.fillStyle = "#8c8577";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 60; i++) {
    const shade = 0.82 + ((i * 37) % 100) / 330;
    ctx.fillStyle = `rgba(${Math.round(140 * shade)},${Math.round(133 * shade)},${Math.round(120 * shade)},0.32)`;
    const x = (i * 97) % size;
    const y = (i * 61) % size;
    ctx.fillRect(x, y, 4 + (i % 7) * 3, 4 + (i % 5) * 3);
  }
  for (let i = 0; i < 320; i++) {
    ctx.fillStyle = i % 2 === 0 ? "rgba(255,248,236,0.08)" : "rgba(44,39,32,0.1)";
    ctx.fillRect((i * 113) % size, (i * 67) % size, 2, 2);
  }
  // Expansion joints break up the surface and give the eye a scale.
  ctx.strokeStyle = "rgba(62,56,48,0.48)";
  ctx.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    const at = (i / 4) * size;
    ctx.beginPath(); ctx.moveTo(at, 0); ctx.lineTo(at, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, at); ctx.lineTo(size, at); ctx.stroke();
  }
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = `rgba(86,110,62,${0.18 + ((i * 13) % 20) / 90})`;
    ctx.beginPath();
    ctx.arc((i * 53) % size, (i * 89) % size, 1 + (i % 4), 0, Math.PI * 2);
    ctx.fill();
  }
};

/** Asphalt for the parking court. */
export const parkingPattern: LotPattern = (ctx, size) => {
  ctx.fillStyle = "#4c4a48";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    const n = 60 + ((i * 29) % 60);
    ctx.fillStyle = `rgba(${n},${n},${n},0.45)`;
    ctx.fillRect((i * 71) % size, (i * 37) % size, 2, 2);
  }
};

/** Mown lawn with mowing stripes. */
export const lawnPattern: LotPattern = (ctx, size) => {
  ctx.fillStyle = "#5c7548";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? "rgba(120,154,84,0.12)" : "rgba(52,74,38,0.12)";
    ctx.fillRect(0, (i / 8) * size, size, size / 8);
  }
  for (let i = 0; i < 700; i++) {
    const shade = 0.7 + ((i * 17) % 60) / 100;
    ctx.fillStyle = `rgba(${Math.round(92 * shade)},${Math.round(122 * shade)},${Math.round(66 * shade)},0.55)`;
    const x = (i * 43) % size;
    const y = (i * 97) % size;
    ctx.fillRect(x, y, 1 + (i % 2), 3 + (i % 4));
  }
};

/** Service alley: weathered concrete slabs with drainage seams and oil stains. */
export const alleyPattern: LotPattern = (ctx, size) => {
  ctx.fillStyle = "#6d675c";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 280; i++) {
    ctx.fillStyle = i % 2 === 0 ? "rgba(255,248,236,0.06)" : "rgba(38,34,28,0.1)";
    ctx.fillRect((i * 83) % size, (i * 59) % size, 2, 2);
  }
  ctx.strokeStyle = "rgba(42,38,32,0.34)";
  ctx.lineWidth = 2;
  for (let i = 1; i < 4; i++) {
    const at = (i / 4) * size;
    ctx.beginPath(); ctx.moveTo(0, at); ctx.lineTo(size, at); ctx.stroke();
  }
  for (let i = 0; i < 22; i++) {
    ctx.fillStyle = `rgba(40,34,28,${0.08 + ((i * 7) % 12) / 100})`;
    ctx.beginPath();
    ctx.ellipse((i * 79) % size, (i * 47) % size, 6 + (i % 5) * 4, 4 + (i % 4) * 3, (i % 6) / 2, 0, Math.PI * 2);
    ctx.fill();
  }
};

export const LOT_PATTERNS: Record<LotSurfaceKind, LotPattern> = {
  paving: pavingPattern,
  parking: parkingPattern,
  lawn: lawnPattern,
  alley: alleyPattern,
};

/** Long strips get their own length tile so a 200 m alley is not 50 repeats. */
const LENGTH_TILE_METRES: Record<LotSurfaceKind, number> = {
  paving: 9,
  parking: 12,
  lawn: 10,
  alley: 16,
};

/** Texture repeats for a surface of a given size; always at least one tile. */
export function lotRepeat(kind: LotSurfaceKind, width: number, length: number): [number, number] {
  const tile = LOT_TILE_METRES[kind] ?? 6;
  const lengthTile = LENGTH_TILE_METRES[kind] ?? tile;
  const safe = (value: number, fallback: number) => (Number.isFinite(value) && value > 0 ? value : fallback);
  const across = Math.max(1, Math.round(safe(width, tile) / tile));
  const along = Math.max(1, Math.round(safe(length, lengthTile) / lengthTile));
  // Cap the repeat so a malformed size cannot ask the GPU for thousands of tiles.
  return [Math.min(across, 12), Math.min(along, 40)];
}
