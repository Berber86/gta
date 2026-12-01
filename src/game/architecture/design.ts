import { Random } from "../graphics/random.ts";
import { buildingTint } from "../buildingGeometry.ts";
import { streetFacingWall } from "../storefronts/layout.ts";
import type { BuildingDimensions } from "../buildingGeometry.ts";
import { STOREY, layoutFacadeWindows, usesFacadeDetail, type FacadeWindows } from "./facadeWindows.ts";

/** Architectural vocabulary is chosen per building, independently of its facade texture. */
export type BuildingStyle = "modern" | "art-deco" | "masonry" | "residential" | "industrial" | "civic";
export type ArchitecturalMaterial = "light-stone" | "warm-stone" | "dark-metal" | "glass" | "terracotta" | "concrete";

export interface BuildingInput extends BuildingDimensions {
  v: number;
}

export interface ArchitecturalBox {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  material: ArchitecturalMaterial;
  /** A semantic tag makes generation inspectable and testable. */
  role: string;
  /** Per-building tint, so two blocks of one style are not the same stone. */
  tint?: [number, number, number];
}

export interface BuildingDesign {
  style: BuildingStyle;
  seed: number;
  boxes: ArchitecturalBox[];
  /** Height of the highest solid detail, including rooftop silhouette. */
  top: number;
}

export const BUILDING_STYLES: readonly BuildingStyle[] = [
  "civic",
  "modern",
  "masonry",
  "residential",
  "industrial",
  "art-deco",
];

/** Stable across reloads and independent of iteration order. */
export function buildingSeed(building: BuildingInput): number {
  const x = Math.round(building.x * 100);
  const z = Math.round(building.z * 100);
  return (Math.imul(x, 73856093) ^ Math.imul(z, 19349663) ^ Math.imul(building.v + 1, 83492791)) >>> 0;
}

export function styleForBuilding(building: BuildingInput): BuildingStyle {
  const variant = Number.isFinite(building.v) ? Math.abs(Math.trunc(building.v)) : 0;
  return BUILDING_STYLES[variant % BUILDING_STYLES.length];
}

function box(
  boxes: ArchitecturalBox[],
  role: string,
  material: ArchitecturalMaterial,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  depth: number,
) {
  if (width <= 0 || height <= 0 || depth <= 0) return;
  boxes.push({ role, material, x, y, z, width, height, depth });
}

/** Thin horizontal slab contained within the original footprint. */
function band(boxes: ArchitecturalBox[], b: BuildingInput, y: number, height: number, material: ArchitecturalMaterial, role: string, inset = 0) {
  box(boxes, role, material, b.x, y, b.z, b.d - inset * 2 + 0.1, height, b.w - inset * 2 + 0.1);
}

/** A projecting facade element, clamped to the building footprint. */
function frontElement(
  boxes: ArchitecturalBox[],
  b: BuildingInput,
  z: number,
  y: number,
  width: number,
  height: number,
  material: ArchitecturalMaterial,
  role: string,
  thickness = 0.18,
) {
  const side = Math.sign(b.x) || 1;
  box(boxes, role, material, b.x - side * (b.d / 2 + thickness / 2 + 0.015), y, z, thickness, height, width);
}

function frontPiers(boxes: ArchitecturalBox[], b: BuildingInput, spacing: number, width: number, material: ArchitecturalMaterial, role: string) {
  const count = Math.max(2, Math.floor(b.w / spacing));
  const usable = Math.max(0, b.w - width - 0.5);
  for (let i = 0; i <= count; i++) {
    const z = b.z - usable / 2 + usable * i / count;
    const height = Math.max(0.4, b.h - 4.1);
    frontElement(boxes, b, z, 3.5 + height / 2, width, height, material, role);
  }
}

/** Clear gaps between the modelled openings, including the two end piers. */
function pierGaps(windows: FacadeWindows): { z: number; gap: number }[] {
  const row = windows.rhythm.firstSill;
  const openings = windows.openings
    .filter((opening) => Math.abs(opening.y - row) < 1e-6)
    .sort((a, b) => a.z - b.z);
  const gaps: { z: number; gap: number }[] = [];
  let edge = windows.zStart;
  for (const opening of openings) {
    const left = opening.z - opening.width / 2;
    gaps.push({ z: (edge + left) / 2, gap: left - edge });
    edge = opening.z + opening.width / 2;
  }
  gaps.push({ z: (edge + windows.zEnd) / 2, gap: windows.zEnd - edge });
  return gaps;
}

/**
 * Split air conditioners and their brackets onto the piers. The old code hung
 * them on the painted window grid, which after the openings became real put a
 * condenser halfway through a pane.
 */
function airConditioners(boxes: ArchitecturalBox[], b: BuildingInput, windows: FacadeWindows, r: Random, material: ArchitecturalMaterial) {
  const rows = Math.max(1, Math.round((windows.openings[windows.openings.length - 1].y - windows.rhythm.firstSill) / STOREY) + 1);
  const piers = pierGaps(windows).filter((pier) => pier.gap >= 1.2);
  if (!piers.length) return;
  for (let row = 0; row < rows; row++) {
    if (!r.chance(0.4)) continue;
    const pier = piers[r.integer(0, piers.length)];
    const width = Math.min(0.74, pier.gap - 0.34);
    const sill = windows.rhythm.firstSill + row * STOREY;
    const y = sill - 0.32;
    if (width < 0.4 || y < 2.8) continue;
    frontElement(boxes, b, pier.z, y, width, 0.48, material, "ac-unit", 0.22);
    frontElement(boxes, b, pier.z, y - 0.26, width * 0.84, 0.06, "dark-metal", "ac-bracket", 0.26);
  }
}

/** A jittered value: the style sets the mean, the building's seed sets the rest. */
function near(r: Random, value: number, spread: number, floor = 0.02): number {
  return Math.max(floor, value * (1 - spread + r.next() * spread * 2));
}

/**
 * Ground floor for a building that does not get a shopfront: a recessed door
 * with a step, a canopy, and the ground-floor windows either side of it.
 *
 * The punched storeys start at the first sill, so without this every block
 * deeper than the shopfront line stood on four metres of blank wall.
 */
function groundFloor(boxes: ArchitecturalBox[], b: BuildingInput, r: Random) {
  const reach = Math.max(0.8, b.w / 2 - 1.1);
  const doorZ = b.z + (r.next() - 0.5) * 2 * reach;
  const glass: ArchitecturalMaterial = "glass";
  // Framed entrance: full-height dark leaf, glazed transom fanlight, dressed jambs & handle
  frontElement(boxes, b, doorZ, 1.12, 1.04, 2.08, "dark-metal", "entrance-door", 0.045);
  frontElement(boxes, b, doorZ, 2.28, 1.04, 0.24, glass, "entrance-transom", 0.045);
  for (const side of [-1, 1] as const) {
    frontElement(boxes, b, doorZ + side * 0.57, 1.22, 0.11, 2.44, "light-stone", "entrance-jamb", 0.09);
  }
  frontElement(boxes, b, doorZ, 2.15, 1.06, 0.05, "light-stone", "entrance-transom-bar", 0.08);
  frontElement(boxes, b, doorZ + 0.36, 1.04, 0.06, 0.24, "warm-stone", "entrance-handle", 0.075);
  frontElement(boxes, b, doorZ, 2.50, 1.54, 0.18, "light-stone", "entrance-head", 0.15);
  frontElement(boxes, b, doorZ, 0.1, 1.62, 0.2, "light-stone", "entrance-step", 0.24);
  if (r.chance(0.6)) {
    frontElement(boxes, b, doorZ, 2.86, 1.9, 0.12, "dark-metal", "entrance-canopy", 0.26);
  }
  if (r.chance(0.4)) {
    frontElement(boxes, b, doorZ + (r.chance(0.5) ? 1 : -1) * 1.05, 2.15, 0.16, 0.28, "warm-stone", "entrance-lamp", 0.16);
  }
  const bays = Math.max(1, Math.floor((b.w - 3) / 3.2));
  for (let i = 0; i < bays; i++) {
    const z = b.z - b.w / 2 + 1.6 + (i + 0.5) * ((b.w - 3.2) / bays);
    if (Math.abs(z - doorZ) < 1.9) continue;
    const winW = Math.min(1.5, (b.w / bays) * 0.4);
    frontElement(boxes, b, z, 1.75, winW, 1.35, glass, "ground-window", 0.045);
    frontElement(boxes, b, z, 1.75, 0.055, 1.33, "dark-metal", "ground-mullion", 0.065);
    frontElement(boxes, b, z, 1.94, winW, 0.05, "dark-metal", "ground-transom", 0.065);
    for (const side of [-1, 1] as const) {
      frontElement(boxes, b, z + side * (winW / 2 - 0.03), 1.75, 0.06, 1.35, "dark-metal", "ground-stile", 0.065);
    }
    frontElement(boxes, b, z, 2.52, Math.min(1.7, (b.w / bays) * 0.46), 0.14, "light-stone", "ground-lintel", 0.11);
    frontElement(boxes, b, z, 1.02, Math.min(1.7, (b.w / bays) * 0.46), 0.12, "light-stone", "ground-sill", 0.16);
  }
}

function modern(boxes: ArchitecturalBox[], b: BuildingInput, r: Random) {
  // Narrow fins and recessed blue panels produce a vertical glass-office rhythm.
  const piers = Math.max(3, Math.floor(b.w / near(r, 3.8, 0.14)));
  const span = b.w - near(r, 1.2, 0.3);
  const bayWidth = span / piers;
  for (let i = 0; i < piers; i++) {
    const z = b.z - span / 2 + (i + 0.5) * bayWidth;
    frontElement(boxes, b, z, (b.h + 3.8) / 2, Math.min(near(r, 1.25, 0.12), bayWidth * 0.45), b.h - near(r, 4.1, 0.2), "glass", "glazed-bay", near(r, 0.08, 0.3));
  }
  frontPiers(boxes, b, near(r, 4, 0.12), near(r, 0.13, 0.2, 0.06), "dark-metal", "vertical-mullion");
  const bay = near(r, 6.4, 0.08, 3);
  for (let y = bay; y < b.h - 1; y += bay) {
    frontElement(boxes, b, b.z, y, b.w - 0.4, near(r, 0.13, 0.25), "dark-metal", "floor-mullion");
  }
  band(boxes, b, b.h + 0.12, near(r, 0.24, 0.25), "dark-metal", "modern-roof-edge", near(r, 0.1, 0.6));
  const roofHeight = Math.min(3.6, Math.max(1.4, near(r, b.h * 0.16, 0.2)));
  const inset = near(r, 0.62, 0.12, 0.4);
  box(boxes, "modern-penthouse", "glass", b.x, b.h + roofHeight / 2, b.z, b.d * inset, roofHeight, b.w * near(r, 0.62, 0.12, 0.35));
  box(boxes, "penthouse-cap", "dark-metal", b.x, b.h + roofHeight + 0.12, b.z, b.d * (inset + 0.02), 0.24, b.w * near(r, 0.64, 0.12, 0.3));
  if (r.chance(0.55)) {
    box(boxes, "screen", "dark-metal", b.x, b.h + roofHeight + near(r, 0.7, 0.2), b.z + (r.next() - 0.5) * b.w * 0.3, b.d * near(r, 0.35, 0.3), near(r, 1.1, 0.3), 0.12);
  }
  // A rooftop plant box on some towers.
  if (r.chance(0.35)) {
    box(boxes, "roof-plant", "concrete", b.x - Math.sign(b.x) * b.d * 0.12, b.h + near(r, 0.9, 0.3) / 2, b.z - b.w * 0.22, b.d * near(r, 0.22, 0.25), near(r, 0.9, 0.3), b.w * near(r, 0.18, 0.25));
  }
}

function artDeco(boxes: ArchitecturalBox[], b: BuildingInput, r: Random) {
  frontPiers(boxes, b, near(r, 3.8, 0.1), near(r, 0.35, 0.22, 0.18), "warm-stone", "deco-pier");
  const spacing = near(r, 9.6, 0.12, 7);
  for (let y = 6.4; y < b.h - 2; y += spacing) {
    frontElement(boxes, b, b.z, y, b.w - 0.3, near(r, 0.22, 0.25), "warm-stone", "deco-stringcourse");
  }
  band(boxes, b, b.h - near(r, 0.35, 0.25), near(r, 0.46, 0.3), "warm-stone", "deco-cornice", near(r, 0.05, 0.8));
  const steps = b.h > 19 ? (r.chance(0.5) ? 3 : 4) : (r.chance(0.4) ? 2 : 3);
  for (let i = 0; i < steps; i++) {
    const factor = 0.82 - i * near(r, 0.19, 0.12, 0.09);
    const height = near(r, 0.9 + (steps - i) * 0.3, 0.2);
    const base = b.h + i * near(r, 1.05, 0.15);
    box(boxes, "deco-setback", "warm-stone", b.x, base + height / 2, b.z, b.d * factor, height, b.w * factor);
  }
  if (r.chance(0.45)) {
    box(boxes, "deco-finial", "dark-metal", b.x, b.h + steps * 1.05 + near(r, 0.7, 0.3), b.z, 0.18, near(r, 1.4, 0.3), 0.18);
  }
  // Vertical fluting down two of the piers, the way a deco tower is drawn.
  if (r.chance(0.5)) {
    const z = b.z + (r.next() - 0.5) * b.w * 0.6;
    frontElement(boxes, b, z, (b.h + 4) / 2, near(r, 0.42, 0.3, 0.2), b.h - 4.4, "warm-stone", "deco-fluting", 0.05);
  }
}

function masonry(boxes: ArchitecturalBox[], b: BuildingInput, r: Random) {
  const material = r.chance(0.5) ? "terracotta" : "warm-stone";
  const cornice = near(r, 0.52, 0.35, 0.3);
  band(boxes, b, b.h - cornice * 0.7, cornice, material, "masonry-cornice", near(r, 0.03, 1.6, 0));
  frontElement(boxes, b, b.z, 3.65, b.w - 0.2, near(r, 0.25, 0.25), material, "masonry-base-band");
  const spacing = near(r, 9.6, 0.14, 7.5);
  for (let y = spacing; y < b.h - 2; y += spacing) {
    frontElement(boxes, b, b.z, y, b.w - 0.3, near(r, 0.18, 0.3), material, "masonry-band");
  }
  const count = Math.max(2, Math.floor(b.w / 4));
  // A street-wall building gets its sills modelled with its openings, so the
  // painted box would only ever be a second, misaligned sill under the first.
  const windows = usesFacadeDetail(b) ? layoutFacadeWindows(b, "masonry") : null;
  if (windows) {
    airConditioners(boxes, b, windows, r, "dark-metal");
  } else {
    for (let i = 0; i < count; i++) {
      const z = b.z - b.w / 2 + (i + 0.5) * b.w / count;
      for (let y = 6.4; y < b.h - 1; y += 3.2) {
        frontElement(boxes, b, z, y - 0.5, Math.min(1.7, b.w / count * 0.65), 0.12, "light-stone", "window-sill");
        if (r.chance(0.18)) {
          frontElement(boxes, b, z + 0.35, y - 0.16, 0.72, 0.48, "dark-metal", "ac-unit", 0.2);
        }
      }
    }
  }
  for (const dz of [-1, 1]) {
    if (b.w > 9) {
      frontElement(boxes, b, b.z + dz * (b.w / 2 - 0.45), (b.h + 3.2) / 2, near(r, 0.14, 0.2, 0.08), Math.max(0.5, b.h - 3.6), "dark-metal", "downspout", near(r, 0.14, 0.25));
    }
  }
  const chimneyHeight = near(r, 1.5 + r.range(0, 1.2), 0.3);
  const chimneys = r.chance(0.45) ? 3 : 2;
  for (let i = 0; i < chimneys; i++) {
    const dz = i === 2 ? 0 : (i === 0 ? -1 : 1) * near(r, 0.28, 0.2, 0.1);
    const z = b.z + dz * b.w;
    box(boxes, "chimney", material, b.x + b.d * near(r, 0.25, 0.4), b.h + chimneyHeight / 2, z, near(r, 0.75, 0.2, 0.45), chimneyHeight, near(r, 0.8, 0.2, 0.5));
    box(boxes, "chimney-cap", "dark-metal", b.x + b.d * near(r, 0.25, 0.4), b.h + chimneyHeight, z, near(r, 0.95, 0.2, 0.6), 0.15, near(r, 1, 0.2, 0.6));
  }
}

function residential(boxes: ArchitecturalBox[], b: BuildingInput, r: Random) {
  frontElement(boxes, b, b.z, 3.8, b.w - 0.3, near(r, 0.25, 0.25), "light-stone", "residential-base");
  // Inset vertical strips suggest stairwells without hiding the existing windows.
  const columns = b.w > 16 ? 2 : 1;
  for (let i = 0; i < columns; i++) {
    const z = b.z - b.w * 0.25 + (columns === 1 ? b.w * 0.25 : i * b.w * 0.5);
    frontElement(boxes, b, z, (b.h + 4) / 2, near(r, 0.35, 0.28, 0.22), Math.max(0.5, b.h - 4.3), "light-stone", "stairwell-pier");
  }
  if (b.w > 9) {
    frontElement(boxes, b, b.z - (b.w / 2 - 0.45), (b.h + 3.2) / 2, near(r, 0.14, 0.25, 0.08), Math.max(0.5, b.h - 3.6), "dark-metal", "downspout", near(r, 0.14, 0.25));
  }
  const windows = usesFacadeDetail(b) ? layoutFacadeWindows(b, "residential") : null;
  if (windows) {
    airConditioners(boxes, b, windows, r, "concrete");
  } else {
    for (let y = 6.4; y < b.h - 1; y += 6.4) {
      if (r.chance(0.42)) {
        const z = b.z + (r.next() - 0.5) * Math.max(1, b.w - 2.6);
        frontElement(boxes, b, z, y - 0.2, 0.76, 0.46, "concrete", "ac-unit", 0.2);
      }
    }
  }
  const cornice = near(r, 0.38, 0.3, 0.24);
  band(boxes, b, b.h - cornice * 0.6, cornice, "light-stone", "residential-cornice", near(r, 0.02, 1.5, 0));
  band(boxes, b, b.h + 0.18, near(r, 0.16, 0.3), "dark-metal", "residential-coping", near(r, 0.01, 2, 0));
  const penthouseHeight = r.range(2.0, 3.4);
  const inset = near(r, 0.56, 0.14, 0.36);
  box(boxes, "residential-penthouse", "concrete", b.x + b.d * near(r, 0.08, 0.8), b.h + penthouseHeight / 2, b.z, b.d * inset, penthouseHeight, b.w * near(r, 0.52, 0.16, 0.3));
  box(boxes, "penthouse-roof", "light-stone", b.x + b.d * 0.08, b.h + penthouseHeight, b.z, b.d * (inset + 0.03), 0.22, b.w * near(r, 0.55, 0.16, 0.3));
}

function industrial(boxes: ArchitecturalBox[], b: BuildingInput, r: Random) {
  frontPiers(boxes, b, near(r, 5, 0.12), near(r, 0.28, 0.25, 0.16), "concrete", "industrial-column");
  const bay = near(r, 6.4, 0.1, 5);
  for (let y = bay; y < b.h - 1; y += bay) {
    frontElement(boxes, b, b.z, y, b.w - 0.3, near(r, 0.28, 0.25), "concrete", "industrial-beam");
  }
  band(boxes, b, b.h - near(r, 0.2, 0.3), near(r, 0.3, 0.3), "dark-metal", "industrial-roof-edge", near(r, 0.03, 1.5));
  const vents = b.w > 15 && r.chance(0.6) ? 3 : 2;
  for (let i = 0; i < vents; i++) {
    const z = b.z - b.w * 0.28 + (i * b.w * 0.56 / (vents - 1));
    const height = r.range(0.7, 1.4);
    box(boxes, "vent-housing", "dark-metal", b.x, b.h + height / 2, z, near(r, 0.35, 0.25), height, near(r, 1.1, 0.3, 0.7));
    box(boxes, "vent-cap", "concrete", b.x, b.h + height, z, near(r, 0.38, 0.25), 0.12, near(r, 1.25, 0.3, 0.8));
  }
  // A saw-tooth roof light strip on the wide sheds.
  if (b.w > 14 && r.chance(0.55)) {
    box(boxes, "roof-light", "glass", b.x - Math.sign(b.x) * b.d * 0.1, b.h + 0.55, b.z, b.d * 0.24, 0.6, b.w * near(r, 0.5, 0.3, 0.3));
  }
}

function civic(boxes: ArchitecturalBox[], b: BuildingInput, r: Random) {
  frontPiers(boxes, b, near(r, 4.5, 0.1), near(r, 0.5, 0.2, 0.3), "light-stone", "civic-pilaster");
  frontElement(boxes, b, b.z, 4.1, b.w - 0.2, near(r, 0.38, 0.2), "light-stone", "civic-entablature");
  band(boxes, b, b.h - near(r, 0.3, 0.3), near(r, 0.55, 0.22), "light-stone", "civic-cornice", near(r, 0.02, 1.5, 0));
  const pedimentWidth = Math.min(b.w * near(r, 0.6, 0.2, 0.42), 9.5);
  const tiers = b.h > 20 && r.chance(0.5) ? 4 : 3;
  for (let i = 0; i < tiers; i++) {
    box(boxes, "civic-crown", "light-stone", b.x - Math.sign(b.x) * b.d * 0.18, b.h + 0.35 + i * near(r, 0.55, 0.2), b.z, b.d * near(r, 0.42, 0.15), near(r, 0.7, 0.2, 0.4), pedimentWidth * (1 - i * near(r, 0.23, 0.2)));
  }
  if (r.chance(0.5)) box(boxes, "civic-marker", "warm-stone", b.x, b.h + near(r, 2.2, 0.2), b.z, near(r, 0.5, 0.3, 0.3), near(r, 1.1, 0.3, 0.5), near(r, 0.5, 0.3, 0.3));
  if (r.chance(0.4)) {
    // A flagpole row along the entablature of the grander civic blocks.
    for (const dz of [-0.3, 0.3]) {
      box(boxes, "civic-flagpole", "dark-metal", b.x - Math.sign(b.x) * (b.d / 2 - 0.3), Math.min(b.h, 14) / 2 + 3, b.z + dz * b.w, 0.09, Math.min(b.h, 14) - 3, 0.09);
    }
  }
}

/** Add coherent details to an existing mass, without touching roads or neighbouring plots. */
export function designBuilding(b: BuildingInput): BuildingDesign {
  const seed = buildingSeed(b);
  const style = styleForBuilding(b);
  const boxes: ArchitecturalBox[] = [];
  if (![b.x, b.z, b.w, b.d, b.h].every(Number.isFinite) || b.w < 4 || b.d < 4 || b.h < 5) {
    return { style, seed, boxes, top: Math.max(0, Number.isFinite(b.h) ? b.h : 0) };
  }
  const random = new Random(seed);
  // A shopfront already owns the ground floor where the plot meets an avenue.
  if (!streetFacingWall(b)) groundFloor(boxes, b, random);
  switch (style) {
    case "modern": modern(boxes, b, random); break;
    case "art-deco": artDeco(boxes, b, random); break;
    case "masonry": masonry(boxes, b, random); break;
    case "residential": residential(boxes, b, random); break;
    case "industrial": industrial(boxes, b, random); break;
    case "civic": civic(boxes, b, random); break;
  }
  // Every ornament of one building shares its stone tone; the tint rides along
  // as an instance colour, so batching is untouched.
  const tint = buildingTint(b);
  for (const item of boxes) item.tint = tint;
  return { style, seed, boxes, top: boxes.reduce((top, item) => Math.max(top, item.y + item.height / 2), b.h) };
}

/** Roof additions replace the old generic tank/air-conditioner on these buildings. */
export function usesOriginalRoof(building: BuildingInput): boolean {
  return styleForBuilding(building) === "masonry";
}

export interface ArchitectureBatch {
  key: string;
  section: number;
  /** World z of the ornaments themselves, for span-aware culling. */
  from: number;
  to: number;
  material: ArchitecturalMaterial;
  boxes: ArchitecturalBox[];
}

/** Short longitudinal batches retain frustum culling while sharing draw calls. */
export function batchArchitecture(buildings: readonly BuildingInput[], sectionSize = 100): ArchitectureBatch[] {
  if (!Number.isFinite(sectionSize) || sectionSize <= 0) throw new Error("Section size must be positive");
  const batches = new Map<string, ArchitectureBatch>();
  for (const building of buildings) {
    const section = Math.floor(building.z / sectionSize);
    for (const detail of designBuilding(building).boxes) {
      const key = `${section}:${detail.material}`;
      let batch = batches.get(key);
      if (!batch) {
        batch = { key, section, from: Infinity, to: -Infinity, material: detail.material, boxes: [] };
        batches.set(key, batch);
      }
      batch.boxes.push(detail);
      if (Number.isFinite(detail.z)) {
        const half = Math.abs(Math.max(detail.width, detail.depth)) / 2;
        batch.from = Math.min(batch.from, detail.z - half);
        batch.to = Math.max(batch.to, detail.z + half);
      }
    }
  }
  const list = [...batches.values()];
  for (const batch of list) {
    if (!Number.isFinite(batch.from) || !Number.isFinite(batch.to)) {
      batch.from = 0;
      batch.to = 0;
    }
  }
  return list.sort((a, b) => a.section - b.section || a.material.localeCompare(b.material));
}
