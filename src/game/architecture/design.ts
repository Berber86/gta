import { Random } from "../graphics/random.ts";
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

function modern(boxes: ArchitecturalBox[], b: BuildingInput, r: Random) {
  // Narrow fins and recessed blue panels produce a vertical glass-office rhythm.
  const piers = Math.max(3, Math.floor(b.w / 3.8));
  const span = b.w - 1.2;
  for (let i = 0; i < piers; i++) {
    const z = b.z - span / 2 + (i + 0.5) * span / piers;
    frontElement(boxes, b, z, (b.h + 3.8) / 2, Math.min(1.25, span / piers * 0.45), b.h - 4.1, "glass", "glazed-bay", 0.08);
  }
  frontPiers(boxes, b, 4, 0.13, "dark-metal", "vertical-mullion");
  for (let y = 6.4; y < b.h - 1; y += 6.4) {
    frontElement(boxes, b, b.z, y, b.w - 0.4, 0.13, "dark-metal", "floor-mullion");
  }
  band(boxes, b, b.h + 0.12, 0.24, "dark-metal", "modern-roof-edge", 0.1);
  const roofHeight = Math.min(3.5, Math.max(1.5, b.h * 0.16));
  box(boxes, "modern-penthouse", "glass", b.x, b.h + roofHeight / 2, b.z, b.d * 0.62, roofHeight, b.w * 0.62);
  box(boxes, "penthouse-cap", "dark-metal", b.x, b.h + roofHeight + 0.12, b.z, b.d * 0.64, 0.24, b.w * 0.64);
  if (r.chance(0.45)) box(boxes, "screen", "dark-metal", b.x, b.h + roofHeight + 0.65, b.z, b.d * 0.35, 1.1, 0.12);
}

function artDeco(boxes: ArchitecturalBox[], b: BuildingInput, r: Random) {
  frontPiers(boxes, b, 3.8, 0.35, "warm-stone", "deco-pier");
  for (let y = 6.4; y < b.h - 2; y += 9.6) {
    frontElement(boxes, b, b.z, y, b.w - 0.3, 0.22, "warm-stone", "deco-stringcourse");
  }
  band(boxes, b, b.h - 0.35, 0.42, "warm-stone", "deco-cornice", 0.05);
  const steps = b.h > 19 ? 3 : 2;
  for (let i = 0; i < steps; i++) {
    const factor = 0.8 - i * 0.19;
    const height = 0.9 + (steps - i) * 0.3;
    const base = b.h + i * 1.05;
    box(boxes, "deco-setback", "warm-stone", b.x, base + height / 2, b.z, b.d * factor, height, b.w * factor);
  }
  if (r.chance(0.4)) box(boxes, "deco-finial", "dark-metal", b.x, b.h + steps * 1.05 + 0.7, b.z, 0.18, 1.4, 0.18);
}

function masonry(boxes: ArchitecturalBox[], b: BuildingInput, r: Random) {
  const material = r.chance(0.5) ? "terracotta" : "warm-stone";
  band(boxes, b, b.h - 0.35, 0.52, material, "masonry-cornice", 0.03);
  frontElement(boxes, b, b.z, 3.65, b.w - 0.2, 0.25, material, "masonry-base-band");
  for (let y = 9.6; y < b.h - 2; y += 9.6) {
    frontElement(boxes, b, b.z, y, b.w - 0.3, 0.18, material, "masonry-band");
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
      frontElement(boxes, b, b.z + dz * (b.w / 2 - 0.45), (b.h + 3.2) / 2, 0.14, Math.max(0.5, b.h - 3.6), "dark-metal", "downspout", 0.14);
    }
  }
  const chimneyHeight = 1.5 + r.range(0, 1.2);
  for (const dz of [-1, 1]) {
    box(boxes, "chimney", material, b.x + b.d * 0.25, b.h + chimneyHeight / 2, b.z + dz * b.w * 0.28, 0.75, chimneyHeight, 0.8);
    box(boxes, "chimney-cap", "dark-metal", b.x + b.d * 0.25, b.h + chimneyHeight, b.z + dz * b.w * 0.28, 0.95, 0.15, 1);
  }
}

function residential(boxes: ArchitecturalBox[], b: BuildingInput, r: Random) {
  frontElement(boxes, b, b.z, 3.8, b.w - 0.3, 0.25, "light-stone", "residential-base");
  // Inset vertical strips suggest stairwells without hiding the existing windows.
  const columns = b.w > 16 ? 2 : 1;
  for (let i = 0; i < columns; i++) {
    const z = b.z - b.w * 0.25 + (columns === 1 ? b.w * 0.25 : i * b.w * 0.5);
    frontElement(boxes, b, z, (b.h + 4) / 2, 0.35, Math.max(0.5, b.h - 4.3), "light-stone", "stairwell-pier");
  }
  if (b.w > 9) {
    frontElement(boxes, b, b.z - (b.w / 2 - 0.45), (b.h + 3.2) / 2, 0.14, Math.max(0.5, b.h - 3.6), "dark-metal", "downspout", 0.14);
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
  band(boxes, b, b.h - 0.22, 0.38, "light-stone", "residential-cornice", 0.02);
  band(boxes, b, b.h + 0.18, 0.16, "dark-metal", "residential-coping", 0.01);
  const penthouseHeight = r.range(2.0, 3.2);
  box(boxes, "residential-penthouse", "concrete", b.x + b.d * 0.08, b.h + penthouseHeight / 2, b.z, b.d * 0.56, penthouseHeight, b.w * 0.52);
  box(boxes, "penthouse-roof", "light-stone", b.x + b.d * 0.08, b.h + penthouseHeight, b.z, b.d * 0.59, 0.22, b.w * 0.55);
}

function industrial(boxes: ArchitecturalBox[], b: BuildingInput, r: Random) {
  frontPiers(boxes, b, 5, 0.28, "concrete", "industrial-column");
  for (let y = 6.4; y < b.h - 1; y += 6.4) {
    frontElement(boxes, b, b.z, y, b.w - 0.3, 0.28, "concrete", "industrial-beam");
  }
  band(boxes, b, b.h - 0.2, 0.3, "dark-metal", "industrial-roof-edge", 0.03);
  const vents = b.w > 15 ? 3 : 2;
  for (let i = 0; i < vents; i++) {
    const z = b.z - b.w * 0.28 + (i * b.w * 0.56 / (vents - 1));
    const height = r.range(0.7, 1.3);
    box(boxes, "vent-housing", "dark-metal", b.x, b.h + height / 2, z, b.d * 0.35, height, 1.1);
    box(boxes, "vent-cap", "concrete", b.x, b.h + height, z, b.d * 0.38, 0.12, 1.25);
  }
}

function civic(boxes: ArchitecturalBox[], b: BuildingInput, r: Random) {
  frontPiers(boxes, b, 4.5, 0.5, "light-stone", "civic-pilaster");
  frontElement(boxes, b, b.z, 4.1, b.w - 0.2, 0.38, "light-stone", "civic-entablature");
  band(boxes, b, b.h - 0.3, 0.55, "light-stone", "civic-cornice", 0.02);
  const pedimentWidth = Math.min(b.w * 0.6, 9);
  const tiers = 3;
  for (let i = 0; i < tiers; i++) {
    box(boxes, "civic-crown", "light-stone", b.x - Math.sign(b.x) * b.d * 0.18, b.h + 0.35 + i * 0.55, b.z, b.d * 0.42, 0.7, pedimentWidth * (1 - i * 0.23));
  }
  if (r.chance(0.5)) box(boxes, "civic-marker", "warm-stone", b.x, b.h + 2.2, b.z, 0.5, 1.1, 0.5);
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
  switch (style) {
    case "modern": modern(boxes, b, random); break;
    case "art-deco": artDeco(boxes, b, random); break;
    case "masonry": masonry(boxes, b, random); break;
    case "residential": residential(boxes, b, random); break;
    case "industrial": industrial(boxes, b, random); break;
    case "civic": civic(boxes, b, random); break;
  }
  return { style, seed, boxes, top: boxes.reduce((top, item) => Math.max(top, item.y + item.height / 2), b.h) };
}

/** Roof additions replace the old generic tank/air-conditioner on these buildings. */
export function usesOriginalRoof(building: BuildingInput): boolean {
  return styleForBuilding(building) === "masonry";
}

export interface ArchitectureBatch {
  key: string;
  section: number;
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
        batch = { key, section, material: detail.material, boxes: [] };
        batches.set(key, batch);
      }
      batch.boxes.push(detail);
    }
  }
  return [...batches.values()].sort((a, b) => a.section - b.section || a.material.localeCompare(b.material));
}
