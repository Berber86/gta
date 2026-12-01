import { SIDE_STREETS } from "../world.ts";
import { Random } from "../graphics/random.ts";
import { planForecourt, type ForecourtPart } from "./forecourt.ts";
import { planInterior, SHOP_ROOM, type InteriorRoom } from "./interior.ts";
import type { BuildingInput } from "../architecture/design.ts";
import { dressHeroShop, heroShopIndex } from "./heroShop.ts";

export type ShopKind = "cafe" | "market" | "books" | "florist" | "diner" | "tailor";
export type ShopMaterial =
  | "frame"
  | "stone"
  | "brass"
  | "door"
  | "awning-red"
  | "awning-green"
  | "awning-blue"
  | "awning-cream"
  /** The striped cloth of the one frontage dressed by hand. */
  | "awning-hero";
export type PanelKind =
  | "window"
  | "sign"
  | "glass"
  | "valance"
  | "shutter"
  | "hero-sign"
  | "hero-valance"
  | "hero-blade"
  | "trade-blade";

/**
 * How far each layer of a frontage stands off the wall plane, in metres.
 *
 * The old layout had the painted display at 12 mm and the facade panel -- the
 * one the punched storeys are cut into -- at 12 mm as well, so the two surfaces
 * were coplanar and the vitrines shimmered from across the street. Every layer
 * here is at least 25 mm clear of its neighbours, which is well outside a
 * 24-bit depth buffer's step at the distance the avenue is viewed from, and the
 * order is the order you would build it in: wall, panel, painted room, mullions,
 * glass, stone surround.
 */
/** How far a lit window throws light across the paving, and where it is drawn. */
const LIGHT_POOL = { depth: 1.85, height: 0.1535 } as const;

export const FRONTAGE_DEPTH = {
  /** Painted interior behind the glass. */
  display: 0.075,
  /** Fascia board with the shop name. */
  sign: 0.1,
  /** Glazed door leaf. */
  door: 0.17,
  /** Big shopfront pane, split around the door. */
  glass: 0.195,
  /** Mullions and the window head/sill, in the plane of the glass. */
  frame: 0.22,
  /** Jambs and transoms that hold the leaf. */
  surround: 0.25,
  /** Back of the stone surround, clear of the facade panel it is cut into. */
  surroundBack: 0.06,
  /** Brassware, thresholds and brackets that stand proud of the frame. */
  proud: 0.28,
  /** Inner edge of the awning, right where it meets the wall. */
  awning: 0.03,
} as const;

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

/** The name on the fascia, which is what a shop is called on the street. */
export function shopName(shop: Pick<Storefront, "style" | "styleIndex" | "signIndex">): { name: string; subtitle: string } {
  const variants = SHOP_SIGNS[shop.styleIndex];
  const sign = variants?.[shop.signIndex] ?? variants?.[0];
  return sign ?? { name: shop.style.name, subtitle: shop.style.subtitle };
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
  /** Roll about the avenue axis, radians, already signed for the street side. */
  pitch?: number;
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
  /** Optional explicit Y rotation in radians (defaults to direction * PI / 2). */
  yaw?: number;
}

/** Warm light spilling from a lit shopfront onto the paving in front of it. */
export interface LightPool {
  x: number;
  y: number;
  z: number;
  /** Along the frontage. */
  width: number;
  /** Out into the pavement. */
  depth: number;
  /** 0..1: a shuttered bay spills a fraction of what an open one does. */
  strength: number;
  /** Which way the light falls, so the gradient starts at the wall. */
  direction: -1 | 1;
}

export interface Storefront {
  style: ShopStyle;
  styleIndex: number;
  wallX: number;
  direction: -1 | 1;
  width: number;
  /** Centre of the lot along the avenue; the frontage runs width/2 either side. */
  centerZ: number;
  doorZ: number;
  /** Fascia name variant used by this frontage. */
  signIndex: number;
  boxes: StoreBox[];
  panels: StorePanel[];
  /** Goods the shop puts out on the pavement. */
  forecourt: ForecourtPart[];
  /** A room behind the frontage the player can walk into. */
  interior: InteriorRoom;
  /** Shuttered shops are locked, so their rooms are never seen. */
  walkIn: boolean;
  /** Light spilling from the windows, laid on the paving. */
  pools: LightPool[];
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

function addBox(
  boxes: StoreBox[],
  material: ShopMaterial,
  role: string,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  pitch = 0,
) {
  if (width <= 0 || height <= 0 || depth <= 0) return;
  boxes.push({ material, role, x, y, z, width, height, depth, pitch });
}

/**
 * Where a shop's door lands, without planning the shop. This replays exactly
 * the two draws `createStorefront` makes before it lays out the frontage, so
 * the litter, the crowd and the paving can keep a threshold clear without
 * tessellating 142 interiors first. `tests/storefronts.test.ts` holds the two
 * in step.
 */
export function shopDoorline(building: BuildingInput): {
  wallX: number;
  direction: -1 | 1;
  doorZ: number;
  doorWidth: number;
  width: number;
} | null {
  const facing = streetFacingWall(building);
  if (!facing) return null;
  const random = new Random(storefrontSeed(building));
  random.integer(0, SHOP_STYLES.length);
  const doorOffset = random.chance(0.5) ? -0.22 : 0.22;
  const width = building.w - 0.65;
  return { wallX: facing.wallX, direction: facing.direction, doorZ: building.z + width * doorOffset, doorWidth: 1.25, width };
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
  // It sits behind the whole shopfront assembly now, with the pane 11 cm in
  // front of it, so the vitrine has parallax behind its reflection.
  const signIndex = signIndexFor(storefrontSeed(building), styleIndex);
  const pierWidth = 0.23;
  // The pane stops at the room's own edge. It used to run a hand's width past
  // it on each side, so every shop on the street had a strip of masonry showing
  // through the glass at both ends -- the wall of the house, right behind the
  // vitrine.
  const glassInset = SHOP_ROOM.inset + 0.02;
  // A painted interior is only needed where nobody can go in: a shop with a
  // real room behind the glass shows the room instead.
  let shuttered = false;
  panels.push({ x: xAt(FRONTAGE_DEPTH.display), y: 1.67, z: building.z, width, height: 2.52, direction, style: styleIndex, kind: "window" });
  // The pane is split around the door so the entrance is an opening in it
  // rather than a door seen through a sheet of glass.
  const glassHeight = 2.44;
  const glassY = 1.67;
  const doorGapLeft = doorZ - doorWidth / 2 - 0.06;
  const doorGapRight = doorZ + doorWidth / 2 + 0.06;
  const runs: Array<readonly [number, number]> = [];
  for (const [from, to] of [[left + glassInset, doorGapLeft], [doorGapRight, right - glassInset]] as const) {
    if (to - from < 0.25) continue;
    runs.push([from, to]);
    panels.push({
      x: xAt(FRONTAGE_DEPTH.glass),
      y: glassY,
      z: (from + to) / 2,
      width: to - from,
      height: glassHeight,
      direction,
      style: styleIndex,
      kind: "glass",
    });
  }
  // One shop in seven is shut behind a roller shutter, pulled part or all of
  // the way down over a single bay: a row where every unit is open and lit reads
  // as a film set rather than a street.
  const closed = Boolean(runs.length) && random.chance(0.15);
  if (closed) {
    shuttered = true;
    const run = runs[random.integer(0, runs.length)];
    const drop = random.range(0.45, 1);
    const height = glassHeight * drop;
    panels.push({
      x: xAt(FRONTAGE_DEPTH.proud + 0.04),
      y: glassY + glassHeight / 2 - height / 2,
      z: (run[0] + run[1]) / 2,
      width: run[1] - run[0] - 0.02,
      height,
      direction,
      style: styleIndex,
      kind: "shutter",
      sign: random.integer(0, 3),
      // The shutter box hoods the top of the opening.
    });
    addBox(boxes, "frame", "shutter-hood", xAt(FRONTAGE_DEPTH.proud + 0.02), glassY + glassHeight / 2 + 0.06, (run[0] + run[1]) / 2, 0.12, 0.16, run[1] - run[0] + 0.06);
  }
  // Open shops show their room through the glass; only shut ones keep the
  // painted interior that used to stand in for it.
  const displayIndex = panels.findIndex((panel) => panel.kind === "window");
  if (!shuttered && displayIndex >= 0) panels.splice(displayIndex, 1);
  const walkIn = !shuttered;

  panels.push({ x: xAt(FRONTAGE_DEPTH.sign), y: 3.34, z: building.z, width: Math.min(width - 0.6, 7.4), height: 0.56, direction, style: styleIndex, kind: "sign", sign: signIndex });

  // Frame and plinth stop the glass image looking like a flat black slab.
  addBox(boxes, "stone", "plinth", xAt(FRONTAGE_DEPTH.surroundBack + 0.11), 0.28, building.z, 0.22, 0.28, width);
  addBox(boxes, "stone", "header", xAt(FRONTAGE_DEPTH.surroundBack + 0.13), 2.99, building.z, 0.26, 0.16, width);
  for (const z of [left, right]) {
    addBox(boxes, "stone", "end-pier", xAt(FRONTAGE_DEPTH.surroundBack + 0.13), 1.70, z, 0.26, 2.75, pierWidth);
  }
  addBox(boxes, "frame", "window-top", xAt(FRONTAGE_DEPTH.frame), 2.91, building.z, 0.12, 0.08, width - 0.2);
  addBox(boxes, "frame", "window-sill", xAt(FRONTAGE_DEPTH.frame), 0.44, building.z, 0.17, 0.10, width - 0.2);

  // Divide the frontage at intervals while avoiding an awkward bar in the door.
  const bayCount = Math.max(2, Math.floor(width / 2.7));
  for (let i = 1; i < bayCount; i++) {
    const z = left + width * i / bayCount;
    if (Math.abs(z - doorZ) < doorWidth * 0.65) continue;
    addBox(boxes, "frame", "window-mullion", xAt(FRONTAGE_DEPTH.frame), 1.69, z, 0.13, 2.43, 0.07);
  }
  // A glazed-door insert sits in front of the display with slim metal stiles,
  // kickplate, transom and brass pull handle, letting the interior read through.
  if (walkIn) {
    // The door stands propped open against the jamb, so the doorway is a hole
    // you can walk through rather than a pane of glass you cannot.
    // Swung right back against the inside of the window, so the leaf lies flat
    // beside the opening instead of standing in it, and the way in stays clear.
    addBox(
      boxes,
      "door",
      "door-open",
      xAt(-0.34),
      1.42,
      doorZ + doorWidth / 2 + doorWidth * 0.48,
      0.05,
      2.26,
      doorWidth * 0.94,
    );
    addBox(boxes, "brass", "door-open-handle", xAt(-0.4), 1.27, doorZ + doorWidth * 0.92, 0.05, 0.28, 0.07);
  } else {
    addBox(boxes, "door", "entrance", xAt(FRONTAGE_DEPTH.door), 1.42, doorZ, 0.03, 2.28, doorWidth);
  }
  for (const sign of [-1, 1]) {
    addBox(boxes, "frame", "door-jamb", xAt(FRONTAGE_DEPTH.surround), 1.43, doorZ + sign * doorWidth / 2, 0.18, 2.35, 0.08);
    // Stiles, rails and a handle belong to a leaf. An open shop has carried its
    // leaf back against the window, so only the frame is left in the opening.
    if (!walkIn) addBox(boxes, "frame", "door-stile", xAt(FRONTAGE_DEPTH.frame - 0.01), 1.42, doorZ + sign * (doorWidth * 0.45), 0.06, 2.26, 0.09);
  }
  if (!walkIn) {
    addBox(boxes, "frame", "door-rail-top", xAt(FRONTAGE_DEPTH.frame - 0.01), 2.51, doorZ, 0.06, 0.10, doorWidth);
    addBox(boxes, "frame", "door-kickplate", xAt(FRONTAGE_DEPTH.frame - 0.01), 0.38, doorZ, 0.06, 0.24, doorWidth);
  }
  addBox(boxes, "frame", "door-transom", xAt(FRONTAGE_DEPTH.surround), 2.57, doorZ, 0.18, 0.08, doorWidth);
  // The mid-rail is part of a shut leaf. An open doorway with a bar across it at
  // waist height looks like something to duck under.
  if (!walkIn) addBox(boxes, "frame", "door-crossbar", xAt(FRONTAGE_DEPTH.surround), 1.05, doorZ, 0.18, 0.07, doorWidth);
  if (!walkIn) addBox(boxes, "brass", "door-handle", xAt(FRONTAGE_DEPTH.proud + 0.02), 1.27, doorZ + doorWidth * 0.3, 0.09, 0.31, 0.045);
  // The sill sits a centimetre over the pavement, so you cross it instead of
  // wading through a kerb-high block of stone.
  addBox(boxes, "stone", "threshold", xAt(FRONTAGE_DEPTH.proud), 0.12, doorZ, 0.30, 0.06, doorWidth + 0.12);

  // The awning is canvas on a frame, so it falls away from the wall instead of
  // sticking out level, with the valance hanging plumb off the front bar. The
  // palette is chosen with the store, and the fascia is separate from the sign
  // above it. Canvas is made to measure, so no two shops on a block match: the reach, the
  // fall and the depth of the hem all move shop by shop. The reach stays inside
  // a metre so the canvas never leans over the driving lane.
  const awningReach = random.range(0.74, 0.96);
  const awningDrop = awningReach * random.range(0.16, 0.26);
  const valanceDepth = random.range(0.2, 0.32);
  const awningHead = 3.02;
  const awningPitch = Math.atan2(awningDrop, awningReach);
  addBox(
    boxes,
    style.awning,
    "awning",
    xAt(FRONTAGE_DEPTH.awning + awningReach / 2),
    awningHead - awningDrop / 2,
    building.z,
    awningReach,
    0.06,
    width - 0.3,
    -direction * awningPitch,
  );
  // The valance is cut canvas, not a box: it hangs off the front bar with a
  // scalloped hem, so a texture with a transparent bottom edge.
  addBox(boxes, style.awning, "awning-bar", xAt(FRONTAGE_DEPTH.awning + awningReach - 0.04), awningHead - awningDrop, building.z, 0.06, 0.05, width - 0.3);
  panels.push({
    x: xAt(FRONTAGE_DEPTH.awning + awningReach - 0.08),
    y: awningHead - awningDrop - valanceDepth / 2,
    z: building.z,
    width: width - 0.3,
    height: valanceDepth,
    direction,
    style: styleIndex,
    kind: "valance",
  });
  // Brackets land under the canvas they carry rather than on a fixed line.
  const bracketY = awningHead - awningDrop * (0.28 / awningReach) - 0.035;
  for (const bz of [left + 0.26, right - 0.26]) {
    addBox(boxes, "frame", "awning-bracket", xAt(FRONTAGE_DEPTH.proud), bracketY, bz, 0.44, 0.05, 0.05);
  }
  // A blade sign projecting into the sidewalk air, mounted clear of the
  // openings so the frontage has depth when read along the avenue rather than
  // only face-on.
  // Hung off a pair of arms, not off nothing: with a single stub of bracket and
  // a gap to the wall the old blade read as a dark post standing in the air.
  const bladeZ = doorOffset > 0 ? left + 0.42 : right - 0.42;
  const bladeY = Math.min(4.16, Math.max(3.9, building.h - 1.3));
  // A dark board with a painted face: the face is thicker than the board, so it
  // shows on both sides with a 3 cm border of frame around it - the difference
  // between a sign and a black rectangle hanging off the wall.
  addBox(boxes, "frame", "blade-sign", xAt(0.36), bladeY, bladeZ, 0.50, 1.04, 0.06);
  addBox(boxes, style.awning, "blade-face", xAt(0.36), bladeY, bladeZ, 0.44, 0.96, 0.09);
  for (const [dz, yaw] of [[0.049, 0], [-0.049, Math.PI]] as const) {
    panels.push({
      x: xAt(0.36),
      y: bladeY,
      z: bladeZ + dz,
      width: 0.44,
      height: 0.96,
      direction,
      style: styleIndex,
      kind: "trade-blade",
      yaw,
    });
  }
  addBox(boxes, "brass", "blade-cap", xAt(0.36), bladeY + 0.56, bladeZ, 0.52, 0.06, 0.11);
  for (const dy of [0.5, -0.5]) {
    addBox(boxes, "frame", "blade-arm", xAt(0.31), bladeY + dy, bladeZ, 0.62, 0.045, 0.045);
  }
  // A strut back to the masonry catches the eye and explains the cantilever.
  addBox(
    boxes,
    "frame",
    "blade-strut",
    xAt(0.24),
    bladeY + 0.325,
    bladeZ,
    0.56,
    0.04,
    0.04,
    direction > 0 ? 0.63 : Math.PI - 0.63,
  );

  addBox(boxes, "stone", "sign-top", xAt(0.11), 3.68, building.z, 0.19, 0.12, width);
  addBox(boxes, "stone", "sign-bottom", xAt(0.11), 2.97, building.z, 0.19, 0.10, width);

  const forecourt = planForecourt(
    { style, styleIndex, signIndex, wallX: wall, direction, width, centerZ: building.z, doorZ, boxes, panels, forecourt: [], pools: [], walkIn: true, interior: null as unknown as InteriorRoom },
    storefrontSeed(building),
  );

  // Light from the window falls across the paving. A shut bay still spills
  // something through the gap under the shutter, but far less.
  // One pool per frontage, so the light runs unbroken from shop to shop instead
  // of stopping dead at the doorway.
  const shut = panels.some((panel) => panel.kind === "shutter");
  const pools: LightPool[] = [
    {
      x: xAt(LIGHT_POOL.depth / 2 + FRONTAGE_DEPTH.surroundBack),
      y: LIGHT_POOL.height,
      z: building.z,
      width,
      depth: LIGHT_POOL.depth,
      strength: shut ? 0.38 : 1,
      direction,
    },
  ];

  // The room cannot be deeper than the building it is cut into.
  const roomDepth = Math.max(2.8, Math.min(SHOP_ROOM.depth, building.d - 0.9));
  const interior = planInterior(
    {
      style, styleIndex, signIndex, wallX: wall, direction, width, centerZ: building.z, doorZ, boxes, panels,
      forecourt, pools, walkIn, interior: null as unknown as InteriorRoom,
    },
    storefrontSeed(building),
    roomDepth,
  );

  return { style, styleIndex, signIndex, wallX: wall, direction, width, centerZ: building.z, doorZ, boxes, panels, forecourt, pools, interior, walkIn };
}

export interface StoreBoxBatch {
  key: string;
  section: number;
  /** World z of the content itself, so culling does not trust the section centre. */
  from: number;
  to: number;
  material: ShopMaterial;
  boxes: StoreBox[];
}

export interface InteriorBatch {
  key: string;
  section: number;
  /** World z of the content itself, so culling does not trust the section centre. */
  from: number;
  to: number;
  rooms: InteriorRoom[];
}

export interface LightPoolBatch {
  key: string;
  section: number;
  /** World z of the content itself, so culling does not trust the section centre. */
  from: number;
  to: number;
  pools: LightPool[];
}

export interface ForecourtBatch {
  key: string;
  section: number;
  /** World z of the content itself, so culling does not trust the section centre. */
  from: number;
  to: number;
  parts: ForecourtPart[];
}

export interface StorePanelBatch {
  key: string;
  section: number;
  /** World z of the content itself, so culling does not trust the section centre. */
  from: number;
  to: number;
  style: number;
  kind: PanelKind;
  sign?: number;
  panels: StorePanel[];
}

export interface StoreBatches {
  boxes: StoreBoxBatch[];
  panels: StorePanelBatch[];
  props: ForecourtBatch[];
  pools: LightPoolBatch[];
  interiors: InteriorBatch[];
  count: number;
}

/**
 * The opening a walk-in shop needs in the building's street wall, in world z:
 * the whole shopfront bay, not just the doorway. The glass sits ~0.2 m proud of
 * the wall, so a door-sized hole left the room hidden behind masonry and the
 * vitrine showed a flat wall. Cut to the width of the room itself, so the reveal
 * at either end is closed by the room's own side wall.
 */
export interface WallOpening {
  zMin: number;
  zMax: number;
  height: number;
}

export function walkInOpenings<T extends BuildingInput>(buildings: readonly T[]): Map<T, WallOpening> {
  const openings = new Map<T, WallOpening>();
  for (const building of buildings) {
    if (!streetFacingWall(building)) continue;
    const shop = createStorefront(building);
    if (!shop || !shop.walkIn) continue;
    const room = shop.interior;
    openings.set(building, {
      zMin: shop.centerZ - room.width / 2,
      zMax: shop.centerZ + room.width / 2,
      // Up to the shopfront head; the room's own bulkhead (2.72) is just behind.
      height: 2.95,
    });
  }
  return openings;
}

/**
 * Extend a batch's world-z span. A batch is drawn or skipped as a whole, so it
 * has to know how far its own content reaches: on a phone the sections are
 * 220 m long, and a shop beside the player could sit 100 m from its section
 * centre and be culled as "behind the camera" the moment they turned round.
 */
function grow(batch: { from: number; to: number }, z: number, extent: number): void {
  if (!Number.isFinite(z)) return;
  const half = Number.isFinite(extent) ? Math.abs(extent) / 2 : 0;
  batch.from = Math.min(batch.from, z - half);
  batch.to = Math.max(batch.to, z + half);
}

/** Batch by material and district rather than allocating a mesh for every frame. */
export function batchStorefronts(
  buildings: readonly BuildingInput[],
  sectionSize = 100,
  /**
   * Rooms are cut finer than the street furniture: a room is only ever seen
   * through its own glass, so a 220 m interior section keeps forty shops' worth
   * of shelves on the GPU while the player stands in front of one of them.
   */
  interiorSectionSize = 60,
): StoreBatches {
  if (!Number.isFinite(sectionSize) || sectionSize <= 0) throw new Error("Section size must be positive");
  if (!Number.isFinite(interiorSectionSize) || interiorSectionSize <= 0) throw new Error("Interior section size must be positive");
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
      const recoloured: Storefront = {
        ...curr.shop,
        styleIndex: nextIndex,
        style: nextStyle,
        boxes: curr.shop.boxes.map((b) =>
          b.role === "awning" || b.role === "awning-bar" ? { ...b, material: nextStyle.awning } : b
        ),
        panels: curr.shop.panels.map((p) => ({ ...p, style: nextIndex })),
      };
      // The goods belong to the trade, so a shop that changes trade restocks.
      recoloured.forecourt = planForecourt(recoloured, storefrontSeed(curr.building));
      recoloured.interior = planInterior(recoloured, storefrontSeed(curr.building));
      curr.shop = recoloured;
    }
  }

  // One frontage on the boulevard is dressed by hand; the rest are generated.
  const hero = heroShopIndex(built.map((entry) => entry.shop));
  if (hero >= 0) built[hero].shop = dressHeroShop(built[hero].shop);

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
        batch = { key, section, from: Infinity, to: -Infinity, material: item.material, boxes: [] };
        boxes.set(key, batch);
      }
      batch.boxes.push(item);
      grow(batch, item.z, Math.max(item.width, item.depth));
    }
    for (const item of shop.panels) {
      const key = `${section}:${item.style}:${item.kind}:${item.sign ?? 0}`;
      let batch = panels.get(key);
      if (!batch) {
        batch = { key, section, from: Infinity, to: -Infinity, style: item.style, kind: item.kind, sign: item.sign ?? 0, panels: [] };
        panels.set(key, batch);
      }
      batch.panels.push(item);
      grow(batch, item.z, item.width);
    }
  }
  const props = new Map<string, ForecourtBatch>();
  for (const { building, shop } of built) {
    if (!shop.forecourt.length) continue;
    const section = Math.floor(building.z / sectionSize);
    const key = `${section}:forecourt`;
    let batch = props.get(key);
    if (!batch) {
      batch = { key, section, from: Infinity, to: -Infinity, parts: [] };
      props.set(key, batch);
    }
    batch.parts.push(...shop.forecourt);
    for (const part of shop.forecourt) grow(batch, part.z, Math.max(part.width, part.depth));
  }
  const poolBatches = new Map<string, LightPoolBatch>();
  for (const { building, shop } of built) {
    if (!shop.pools.length) continue;
    const section = Math.floor(building.z / sectionSize);
    const key = `${section}:pools`;
    let batch = poolBatches.get(key);
    if (!batch) {
      batch = { key, section, from: Infinity, to: -Infinity, pools: [] };
      poolBatches.set(key, batch);
    }
    batch.pools.push(...shop.pools);
    for (const pool of shop.pools) grow(batch, pool.z, pool.width);
  }
  const interiors = new Map<string, InteriorBatch>();
  for (const { building, shop } of built) {
    if (!shop.walkIn) continue;
    const section = Math.floor(building.z / interiorSectionSize);
    const key = `${section}:interiors`;
    let batch = interiors.get(key);
    if (!batch) {
      batch = { key, section, from: Infinity, to: -Infinity, rooms: [] };
      interiors.set(key, batch);
    }
    batch.rooms.push(shop.interior);
    grow(batch, shop.interior.centerZ, shop.interior.width);
  }
  const close = <T extends { from: number; to: number }>(list: T[]): T[] => {
    for (const batch of list) {
      if (!Number.isFinite(batch.from) || !Number.isFinite(batch.to)) {
        batch.from = 0;
        batch.to = 0;
      }
    }
    return list;
  };
  return {
    boxes: close([...boxes.values()]).sort((a, b) => a.key.localeCompare(b.key)),
    panels: close([...panels.values()]).sort((a, b) => a.key.localeCompare(b.key)),
    props: close([...props.values()]).sort((a, b) => a.key.localeCompare(b.key)),
    pools: close([...poolBatches.values()]).sort((a, b) => a.key.localeCompare(b.key)),
    interiors: close([...interiors.values()]).sort((a, b) => a.key.localeCompare(b.key)),
    count,
  };
}
