import { SIDE_STREETS } from "../world.ts";
import { Random } from "../graphics/random.ts";
import type { BuildingInput } from "../architecture/design.ts";

export type ShopKind = "cafe" | "market" | "books" | "florist" | "diner" | "tailor";
export type ShopMaterial = "frame" | "stone" | "brass" | "door" | "awning-red" | "awning-green" | "awning-blue" | "awning-cream";
export type PanelKind = "window" | "sign" | "glass";

export interface ShopStyle {
  kind: ShopKind;
  name: string;
  subtitle: string;
  /** Other shopfronts of the same trade; six names for a whole city repeats. */
  alternates?: readonly { name: string; subtitle: string }[];
  awning: ShopMaterial;
  background: string;
  foreground: string;
  accent: string;
}

export const SHOP_STYLES: readonly ShopStyle[] = [
  { kind: "cafe", name: "COAST COFFEE", subtitle: "COFFEE & BAKES", awning: "awning-green", background: "#34433c", foreground: "#f0e4c7", accent: "#cda970" },
  { kind: "market", name: "PACIFIC MARKET", subtitle: "GROCERIES & MORE", awning: "awning-red", background: "#513831", foreground: "#f6e7d3", accent: "#cda273" },
  { kind: "books", name: "CORNER BOOKS", subtitle: "BOOKS & JOURNALS", awning: "awning-blue", background: "#303f4a", foreground: "#f1e7cf", accent: "#cbb284" },
  { kind: "florist", name: "PALM & PETAL", subtitle: "FLOWERS DAILY", awning: "awning-green", background: "#395044", foreground: "#f5e8d1", accent: "#d39f89" },
  { kind: "diner", name: "SUNSET DINER", subtitle: "BREAKFAST ALL DAY", awning: "awning-red", background: "#63443a", foreground: "#fbebd5", accent: "#e8ba75" },
  { kind: "tailor", name: "THE ATELIER", subtitle: "TAILOR & CLOTHIER", awning: "awning-cream", background: "#424148", foreground: "#f5e9d4", accent: "#cfb894" },
];

/** Three fascia names per trade: enough that no name repeats within a block. */
export const SHOP_SIGNS: readonly { name: string; subtitle: string }[][] = [
  [{ name: "COAST COFFEE", subtitle: "COFFEE & BAKES" }, { name: "SUNSET ESPRESSO", subtitle: "ROASTERY & BAR" }, { name: "PIER 9 CAFE", subtitle: "COLD BREW & TOAST" }],
  [{ name: "PACIFIC MARKET", subtitle: "GROCERIES & MORE" }, { name: "GOLDEN GROCER", subtitle: "FRUIT & PRODUCE" }, { name: "CANYON DELI", subtitle: "DELI & LARDER" }],
  [{ name: "CORNER BOOKS", subtitle: "BOOKS & JOURNALS" }, { name: "PAGE & INK", subtitle: "NEW & SECONDHAND" }, { name: "THE READING ROOM", subtitle: "BOOKS & PRINTS" }],
  [{ name: "PALM & PETAL", subtitle: "FLOWERS DAILY" }, { name: "CACTUS & CO", subtitle: "PLANTS & POTS" }, { name: "BLOOM AVENUE", subtitle: "FLORIST & GIFTS" }],
  [{ name: "SUNSET DINER", subtitle: "BREAKFAST ALL DAY" }, { name: "THE BLVD GRILL", subtitle: "BURGERS & SHAKES" }, { name: "MEL'S COUNTER", subtitle: "PIE & COFFEE" }],
  [{ name: "THE ATELIER", subtitle: "TAILOR & CLOTHIER" }, { name: "VELVET & THREAD", subtitle: "BESPOKE SUITING" }, { name: "GOLDEN NEEDLE", subtitle: "ALTERATIONS" }],
];

/** Which of the (up to three) fascia names a shop uses. */
export function signIndexFor(seed: number, styleIndex: number): number {
  const variants = SHOP_SIGNS[styleIndex]?.length ?? 1;
  if (variants < 2) return 0;
  // A full 32-bit mix, so the name does not move in step with the trade: the
  // shop seed is a plain imul hash of the lot coordinate and its low bits are
  // correlated along a street.
  let h = (seed ^ Math.imul(styleIndex + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h % variants;
}

export interface StoreBox {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  material: ShopMaterial;
  role: string;
}

export interface StorePanel {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  /** Positive X or negative X, towards the street. */
  direction: -1 | 1;
  style: number;
  kind: PanelKind;
  /** Fascia name variant, for the sign panels. */
  sign?: number;
}

export interface Storefront {
  style: ShopStyle;
  styleIndex: number;
  wallX: number;
  direction: -1 | 1;
  width: number;
  doorZ: number;
  /** Fascia name variant used by this frontage. */
  signIndex: number;
  boxes: StoreBox[];
  panels: StorePanel[];
}

/** Only buildings adjacent to an avenue get shopfronts; back lots remain intact. */
export function streetFacingWall(building: BuildingInput): { wallX: number; direction: -1 | 1; road: number } | null {
  if (![building.x, building.z, building.w, building.d, building.h].every(Number.isFinite)) return null;
  if (building.w < 8 || building.d < 4 || building.h < 5) return null;
  let best: { wallX: number; direction: -1 | 1; road: number; distance: number } | null = null;
  for (const road of SIDE_STREETS) {
    const delta = road - building.x;
    const direction: -1 | 1 = delta < 0 ? -1 : 1;
    const wallX = building.x + direction * building.d / 2;
    const distance = Math.abs(wallX - road);
    // Reject buildings whose wall would cross a street centre or whose lot is set back.
    if (Math.sign(road - wallX) !== direction || distance < 10.9 || distance > 12.5) continue;
    if (!best || distance < best.distance) best = { wallX, direction, road, distance };
  }
  return best ? { wallX: best.wallX, direction: best.direction, road: best.road } : null;
}

export function storefrontSeed(building: BuildingInput): number {
  return (Math.imul(Math.round(building.x * 100), 234749) ^ Math.imul(Math.round(building.z * 100), 92821) ^ 0x4f827) >>> 0;
}

function addBox(boxes: StoreBox[], material: ShopMaterial, role: string, x: number, y: number, z: number, width: number, height: number, depth: number) {
  if (width <= 0 || height <= 0 || depth <= 0) return;
  boxes.push({ material, role, x, y, z, width, height, depth });
}

/** Create a complete frontage; the apparent interior is a painted display, not a room. */
export function createStorefront(building: BuildingInput): Storefront | null {
  const facing = streetFacingWall(building);
  if (!facing) return null;
  const random = new Random(storefrontSeed(building));
  const styleIndex = random.integer(0, SHOP_STYLES.length);
  const style = SHOP_STYLES[styleIndex];
  const direction = facing.direction;
  const wall = facing.wallX;
  const width = building.w - 0.65;
  const left = building.z - width / 2;
  const right = building.z + width / 2;
  const doorWidth = 1.25;
  const doorOffset = random.chance(0.5) ? -0.22 : 0.22;
  const doorZ = building.z + width * doorOffset;
  const boxes: StoreBox[] = [];
  const panels: StorePanel[] = [];
  const xAt = (offset: number) => wall + direction * offset;

  // The display is a shallow opaque plane in front of the existing wall. The
  // window illustration gives depth without pretending there is a 3D interior.
  // The display sits almost on the wall and the glass stands 15 cm in front of
  // it, so the panes have parallax behind the reflection instead of being a
  // painted slab glued to the masonry.
  const signIndex = signIndexFor(storefrontSeed(building), styleIndex);
  panels.push({ x: xAt(0.012), y: 1.67, z: building.z, width, height: 2.52, direction, style: styleIndex, kind: "window" });
  panels.push({ x: xAt(0.155), y: 1.67, z: building.z, width, height: 2.52, direction, style: styleIndex, kind: "glass" });
  panels.push({ x: xAt(0.045), y: 3.31, z: building.z, width: Math.min(width - 0.6, 7.4), height: 0.64, direction, style: styleIndex, kind: "sign", sign: signIndex });

  // Frame and plinth stop the glass image looking like a flat black slab.
  addBox(boxes, "stone", "plinth", xAt(0.10), 0.28, building.z, 0.20, 0.28, width);
  addBox(boxes, "stone", "header", xAt(0.12), 2.99, building.z, 0.24, 0.16, width);
  for (const z of [left, right]) {
    addBox(boxes, "stone", "end-pier", xAt(0.12), 1.70, z, 0.24, 2.75, 0.23);
  }
  addBox(boxes, "frame", "window-top", xAt(0.08), 2.91, building.z, 0.12, 0.08, width - 0.2);
  addBox(boxes, "frame", "window-sill", xAt(0.10), 0.44, building.z, 0.17, 0.10, width - 0.2);

  // Divide the frontage at intervals while avoiding an awkward bar in the door.
  const bayCount = Math.max(2, Math.floor(width / 2.7));
  for (let i = 1; i < bayCount; i++) {
    const z = left + width * i / bayCount;
    if (Math.abs(z - doorZ) < doorWidth * 0.65) continue;
    addBox(boxes, "frame", "window-mullion", xAt(0.085), 1.69, z, 0.13, 2.43, 0.07);
  }
  // A glazed-door insert sits in front of the display with slim metal stiles,
  // kickplate, transom and brass pull handle, letting the interior read through.
  addBox(boxes, "door", "entrance", xAt(0.07), 1.42, doorZ, 0.03, 2.28, doorWidth);
  for (const sign of [-1, 1]) {
    addBox(boxes, "frame", "door-jamb", xAt(0.13), 1.43, doorZ + sign * doorWidth / 2, 0.18, 2.35, 0.08);
    addBox(boxes, "frame", "door-stile", xAt(0.075), 1.42, doorZ + sign * (doorWidth * 0.45), 0.06, 2.26, 0.09);
  }
  addBox(boxes, "frame", "door-rail-top", xAt(0.075), 2.51, doorZ, 0.06, 0.10, doorWidth);
  addBox(boxes, "frame", "door-kickplate", xAt(0.075), 0.38, doorZ, 0.06, 0.24, doorWidth);
  addBox(boxes, "frame", "door-transom", xAt(0.13), 2.57, doorZ, 0.18, 0.08, doorWidth);
  addBox(boxes, "frame", "door-crossbar", xAt(0.13), 1.05, doorZ, 0.18, 0.07, doorWidth);
  addBox(boxes, "brass", "door-handle", xAt(0.17), 1.27, doorZ + doorWidth * 0.3, 0.09, 0.31, 0.045);
  addBox(boxes, "stone", "threshold", xAt(0.17), 0.17, doorZ, 0.30, 0.08, doorWidth + 0.12);

  // A shallow awning projects only toward the sidewalk. The palette is chosen
  // with the store, and the fascia is separate from the sign above it.
  addBox(boxes, style.awning, "awning", xAt(0.36), 2.93, building.z, 0.72, 0.12, width - 0.3);
  addBox(boxes, style.awning, "awning-valance", xAt(0.69), 2.82, building.z, 0.07, 0.22, width - 0.3);
  for (const bz of [left + 0.26, right - 0.26]) {
    addBox(boxes, "frame", "awning-bracket", xAt(0.24), 2.84, bz, 0.44, 0.05, 0.05);
  }
  // A blade sign projecting into the sidewalk air, mounted clear of the
  // openings so the frontage has depth when read along the avenue rather than
  // only face-on.
  const bladeZ = doorOffset > 0 ? left + 0.42 : right - 0.42;
  const bladeY = Math.min(4.24, Math.max(3.9, building.h - 1.3));
  addBox(boxes, "frame", "blade-sign", xAt(0.34), bladeY, bladeZ, 0.52, 1.02, 0.09);
  addBox(boxes, style.awning, "blade-face", xAt(0.60), bladeY, bladeZ, 0.03, 0.86, 0.10);
  addBox(boxes, "brass", "blade-cap", xAt(0.34), bladeY + 0.55, bladeZ, 0.54, 0.07, 0.11);
  addBox(boxes, "brass", "blade-bracket", xAt(0.16), bladeY + 0.50, bladeZ, 0.30, 0.06, 0.05);

  addBox(boxes, "stone", "sign-top", xAt(0.11), 3.68, building.z, 0.19, 0.12, width);
  addBox(boxes, "stone", "sign-bottom", xAt(0.11), 2.97, building.z, 0.19, 0.10, width);

  return { style, styleIndex, signIndex, wallX: wall, direction, width, doorZ, boxes, panels };
}

export interface StoreBoxBatch {
  key: string;
  section: number;
  material: ShopMaterial;
  boxes: StoreBox[];
}

export interface StorePanelBatch {
  key: string;
  section: number;
  style: number;
  kind: PanelKind;
  sign?: number;
  panels: StorePanel[];
}

export interface StoreBatches {
  boxes: StoreBoxBatch[];
  panels: StorePanelBatch[];
  count: number;
}

/** Batch by material and district rather than allocating a mesh for every frame. */
export function batchStorefronts(buildings: readonly BuildingInput[], sectionSize = 100): StoreBatches {
  if (!Number.isFinite(sectionSize) || sectionSize <= 0) throw new Error("Section size must be positive");
  const built: Array<{ building: BuildingInput; road: number; shop: Storefront }> = [];
  for (const building of buildings) {
    const facing = streetFacingWall(building);
    if (!facing) continue;
    const shop = createStorefront(building);
    if (!shop) continue;
    built.push({ building, road: facing.road, shop });
  }

  // Prevent consecutive buildings on the same street side from repeating the identical shop sign/awning.
  const bySide = new Map<string, typeof built>();
  for (const entry of built) {
    const sideKey = `${entry.road}:${entry.shop.direction}`;
    const list = bySide.get(sideKey) ?? [];
    list.push(entry);
    bySide.set(sideKey, list);
  }
  for (const list of bySide.values()) {
    list.sort((a, b) => b.building.z - a.building.z);
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1];
      const curr = list[i];
      if (Math.abs(prev.building.z - curr.building.z) >= 45) continue;
      if (curr.shop.styleIndex !== prev.shop.styleIndex) continue;
      const step = 1 + ((storefrontSeed(curr.building) >>> 4) % (SHOP_STYLES.length - 1));
      const nextIndex = (curr.shop.styleIndex + step) % SHOP_STYLES.length;
      const nextStyle = SHOP_STYLES[nextIndex];
      curr.shop = {
        ...curr.shop,
        styleIndex: nextIndex,
        style: nextStyle,
        boxes: curr.shop.boxes.map((b) =>
          b.role === "awning" || b.role === "awning-valance" ? { ...b, material: nextStyle.awning } : b
        ),
        panels: curr.shop.panels.map((p) => ({ ...p, style: nextIndex })),
      };
    }
  }

  const boxes = new Map<string, StoreBoxBatch>();
  const panels = new Map<string, StorePanelBatch>();
  let count = 0;
  for (const { building, shop } of built) {
    count++;
    const section = Math.floor(building.z / sectionSize);
    for (const item of shop.boxes) {
      const key = `${section}:${item.material}`;
      let batch = boxes.get(key);
      if (!batch) {
        batch = { key, section, material: item.material, boxes: [] };
        boxes.set(key, batch);
      }
      batch.boxes.push(item);
    }
    for (const item of shop.panels) {
      const key = `${section}:${item.style}:${item.kind}:${item.sign ?? 0}`;
      let batch = panels.get(key);
      if (!batch) {
        batch = { key, section, style: item.style, kind: item.kind, sign: item.sign ?? 0, panels: [] };
        panels.set(key, batch);
      }
      batch.panels.push(item);
    }
  }
  return {
    boxes: [...boxes.values()].sort((a, b) => a.key.localeCompare(b.key)),
    panels: [...panels.values()].sort((a, b) => a.key.localeCompare(b.key)),
    count,
  };
}
