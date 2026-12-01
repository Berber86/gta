import { Random } from "../graphics/random.ts";
import type { ShopKind, Storefront } from "./layout.ts";
import type { ShopkeeperSpec } from "./shopkeepers.ts";

/**
 * A shop you can walk into. The frontage is a real doorway now, so behind it
 * there has to be a room: floor, ceiling, walls and the fittings of the trade,
 * planned from the same seed as the frontage so the bakery reads as a bakery
 * from the pavement and from behind the counter alike.
 */

/**
 * What a piece is drawn as. The three solids cover everything structural; the
 * named props are the small meshes in `props.ts`, so a croissant in a case is a
 * croissant rather than an ellipsoid with the right colour.
 */
export type InteriorShape =
  | "box"
  | "sphere"
  | "cylinder"
  | "croissant"
  | "baguette"
  | "danish"
  | "cake"
  | "muffin"
  | "mug"
  | "tumbler"
  | "bowl"
  | "loaf"
  | "apple"
  | "cabbage"
  | "plate"
  | "jar"
  | "bucket";

export interface InteriorFixture {
  shape: InteriorShape;
  /** Centre of the piece, in world space. */
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  /** Rotation about the vertical, radians. */
  yaw: number;
  tint: string;
  /** Stops the player walking through it. */
  solid: boolean;
  /** Glows on its own, like a display fridge or a neon sign. */
  lit?: boolean;
  /**
   * A board this piece carries: a chalk menu, a hanging sign, a price card.
   * The piece itself is the slate; the writing is a quad from `boards.ts`.
   */
  board?: "menu" | "open" | "card";
  /**
   * Cut from glass: a pastry case, a fridge door. Glazing is merged into its own
   * piece of the section, so it is drawn as one transparent mesh and whatever
   * stands behind it still shows through.
   */
  glass?: boolean;
  /** Surface finish hint for merged interior material batching. */
  finish?: "metal";
  /** Logical role marker (e.g. "barista" delegates rendering to HeroBarista). */
  role?: "barista";
}

export interface InteriorRoom {
  /** What the shop sells: a café is lit like a café, a chemist like a chemist. */
  kind: ShopKind;
  centerX: number;
  centerZ: number;
  /** Extent along the frontage. */
  width: number;
  /** Extent into the building. */
  depth: number;
  height: number;
  floorY: number;
  direction: -1 | 1;
  floorTint: string;
  wallTint: string;
  /**
   * The painted band on the back wall, in the trade's own colour. It belongs to
   * the shell rather than to the furnishings: seen down the street through a
   * window, the band is the shop.
   */
  band: { tint: string; y: number; height: number; width: number };
  fixtures: InteriorFixture[];
  /** Pendant lamps, hung from the ceiling. */
  lamps: Array<{ x: number; y: number; z: number }>;
  /** Optional sculpted hero barista placement behind the counter. */
  barista?: { x: number; y: number; z: number; yaw: number };
  /** Pooled animated shopkeeper standing behind the counter. */
  shopkeeper?: ShopkeeperSpec;
}

/** How far a shop reaches back into its building, and how tall the room is. */
export const SHOP_ROOM = {
  depth: 4.6,
  height: 3.25,
  /** Pier left at each end of the frontage. */
  inset: 0.42,
} as const;

const FLOORS: Record<string, string[]> = {
  // A café floor is light oak boards, not dark timber: the tint multiplies the
  // plank texture, and the old browns turned it into one flat slab.
  cafe: ["#a88358", "#9c774e", "#b08c60"],
  market: ["#9a958c", "#8f8b84", "#a39d92"],
  books: ["#6f5136", "#7a5a3c", "#64482f"],
  florist: ["#8d8a80", "#7f7c74", "#999488"],
  diner: ["#8f8f93", "#9b9a9d", "#84868c"],
  tailor: ["#6b5a48", "#755f4a", "#5f5040"],
};

const PLASTER = ["#cbbfa9", "#c3b7a1", "#d2c6b0", "#bdb29e"];
/**
 * Goods on a shelf are packaging, not paint: kraft, cream, sage, navy, oxblood
 * and ochre. The old palette was picked to be distinguishable at forty metres,
 * and at four it looked like a box of building blocks.
 */
const GOODS = ["#a8815a", "#d3c5a8", "#6d7c62", "#42525f", "#7c4a41", "#b18c3f", "#8c8578"];
const PRODUCE = ["#c9702a", "#7f9c34", "#b8352f"];
const SPINES = ["#8c3b34", "#3f5d6b", "#7a4a3a", "#55603f", "#6d4b6a", "#8a7440", "#b0a48c"];
const FLOWERS = ["#c94f5a", "#e08a3c", "#d9c249", "#b45c9a", "#e6e0d2"];
const CLOTH = ["#7a4a5a", "#41586b", "#6b6a4a", "#8a6a4a", "#5a5a6b"];
/** Coffee bags: kraft, cream, house green, navy and oxblood, with their labels. */
const BAGS = ["#b08a5e", "#d8cbb0", "#40564a", "#3d4b57", "#7d4038"];
const BAG_LABELS = ["#3f5a49", "#33564a", "#e3d9c2", "#e3d9c2", "#e3d9c2"];
const RUGS = ["#5c4436", "#40484f", "#5d4a4a", "#3f4a42"];

/**
 * The painted band on the back wall of each trade. Seen from the pavement this
 * is most of what a shop window shows: from eye height the sill and the depth
 * of the room hide the floor and everything standing on it, so without
 * something at 1.5 m the window is a beige panel.
 */
const FEATURE_WALL: Record<string, string> = {
  cafe: "#4b6656",
  market: "#7a5a3a",
  books: "#3b4a5c",
  florist: "#4c6a48",
  diner: "#8d3a34",
  tailor: "#4d4257",
};

/** Do two pieces of furniture overlap when seen from above? */
function overlaps(a: InteriorFixture, b: InteriorFixture, slack = 0.02): boolean {
  // `width` runs along the frontage-to-back axis of the room, `depth` along it.
  const ax = a.width / 2;
  const az = a.depth / 2;
  const bx = b.width / 2;
  const bz = b.depth / 2;
  // Footprints are axis-aligned in the shop's own frame, so a box test is
  // enough: it only has to be honest about "is there anything underneath".
  return Math.abs(a.x - b.x) < ax + bx + slack && Math.abs(a.z - b.z) < az + bz + slack;
}

/**
 * True when a piece has something to hold it up: the floor, another piece whose
 * top it sits on, the back wall it is mounted on, or a cord up to the ceiling.
 * Goods that hover are the fastest way to make a room read as a render, so the
 * test suite holds every planned room to this.
 */
export function isSupported(piece: InteriorFixture, pieces: readonly InteriorFixture[], room: InteriorRoom): boolean {
  const ceiling = room.floorY + room.height;
  const bottom = piece.y - piece.height / 2;
  const top = piece.y + piece.height / 2;
  if (bottom <= room.floorY + 0.05) return true;
  if (top >= ceiling - 0.06) return true;
  // Mounted flat on the wall at the back of the room: `u` runs in from the
  // frontage, so the far face of the piece is u + its thickness.
  const along = (room.centerX + room.direction * (room.depth / 2) - piece.x) * room.direction;
  if (along + piece.width / 2 >= room.depth - 0.04) return true;
  // Mounted flat on one of the side walls, where `v` runs: the outer face of the
  // piece is depth / 2 from the room's centre line.
  const across = Math.abs(piece.z - room.centerZ);
  if (across + piece.depth / 2 >= room.width / 2 - 0.04) return true;
  for (const other of pieces) {
    if (other === piece) continue;
    const otherTop = other.y + other.height / 2;
    const otherBottom = other.y - other.height / 2;
    if (!overlaps(other, piece)) continue;
    // Standing on it, or set into it: the other piece's body reaches the
    // underside of this one.
    if (otherTop >= bottom - 0.02 && otherBottom <= bottom + 0.06) return true;
    // Hung from a cord: the cord ends where this piece begins and reaches the ceiling.
    if (other.shape === "cylinder" && other.width <= 0.06 && otherTop >= ceiling - 0.06 && otherBottom <= top + 0.03) return true;
    // Hung on a garment rack rail: the rail sits over the piece and is metal.
    if (other.finish === "metal" && other.height <= 0.06 && otherBottom <= top + 0.04 && otherTop >= top - 0.02) return true;
  }
  return false;
}

/**
 * One room per shop, laid out in the shop's own frame: `u` runs in from the
 * frontage, `v` along it from the middle of the frontage.
 */
export function planInterior(shop: Storefront, seed: number, roomDepth: number = SHOP_ROOM.depth): InteriorRoom {
  const random = new Random(seed ^ 0x2f7c1b);
  const direction = shop.direction;
  const width = Math.max(3.4, shop.width - SHOP_ROOM.inset * 2);
  const depth = Math.max(2.8, Math.min(roomDepth, SHOP_ROOM.depth));
  const height = SHOP_ROOM.height;
  const floorY = 0.15;
  const halfW = width / 2;
  const kind = shop.style.kind;
  const fixtures: InteriorFixture[] = [];

  const at = (u: number, v: number) => ({ x: shop.wallX - direction * u, z: shop.centerZ + v });
  /** A piece whose centre sits at world height `y`. */
  const place = (
    shape: InteriorShape,
    u: number,
    y: number,
    v: number,
    w: number,
    h: number,
    d: number,
    tint: string,
    extra: Partial<InteriorFixture> = {},
  ) => {
    const { x, z } = at(u, v);
    fixtures.push({ shape, x, y, z, width: w, height: h, depth: d, yaw: 0, tint, solid: false, ...extra });
  };
  /** A piece that stands on the floor. */
  const stand = (
    shape: InteriorShape,
    u: number,
    v: number,
    w: number,
    h: number,
    d: number,
    tint: string,
    extra: Partial<InteriorFixture> = {},
  ) => place(shape, u, floorY + h / 2, v, w, h, d, tint, extra);
  /**
   * An open shelving run: back panel, two ends and planks. Goods set into a
   * solid block are goods nobody can see - which is what the shelves used to
   * be - so the unit is built as a frame and the stock sits on the planks.
   */
  const shelving = (
    u: number,
    v: number,
    across: number,
    height: number,
    planks: number,
    tint: string,
    deep = 0.36,
  ) => {
    const board = 0.045;
    // Back panel against the wall side of the unit, ends capping both flanks.
    place("box", u + deep / 2 - board / 2, floorY + height / 2, v, board, height, across, tint);
    for (const side of [-1, 1]) {
      place("box", u, floorY + height / 2, v + side * (across / 2 - board / 2), deep, height, board, tint, { solid: true });
    }
    for (let i = 0; i <= planks; i++) {
      const y = floorY + 0.1 + (i * (height - 0.16)) / planks;
      place("box", u - 0.01, y, v, deep, board, across - board * 2, tint);
    }
  };
  /** Height of the top of a shelf plank, counting from the first one. */
  const shelfTop = (plank: number, height: number, planks: number) =>
    floorY + 0.1 + (plank * (height - 0.16)) / planks + 0.0225;

  /**
   * A bag on a shelf: a paper block standing on the plank with a printed label
   * faced to the street. A bare coloured box on a board is what a shop looks
   * like before anybody has stocked it.
   */
  const bag = (u: number, y: number, v: number, tall: number, paper: string, label: string, yaw = 0) => {
    place("box", u, y + tall / 2, v, 0.18, tall, 0.2, paper, { yaw });
    place("box", u - Math.cos(yaw) * 0.10, y + tall * 0.55, v + Math.sin(yaw) * 0.10, 0.02, tall * 0.42, 0.13, label, { yaw });
    // The folded seam across the top of the bag.
    place("box", u, y + tall - 0.012, v, 0.18, 0.024, 0.2, "#3a3229", { yaw });
  };

  /**
   * A bunch in a vase: layered botanical foliage blades with tight flower
   * clusters over a dark soil disc rather than oversized spheres.
   */
  const bouquet = (u: number, v: number, base: number, seedOffset: number) => {
    const tone = FLOWERS[random.integer(0, FLOWERS.length)];
    place("cylinder", u, base + 0.012, v, 0.28, 0.024, 0.28, "#3a2c22");
    for (let l = 0; l < 5; l++) {
      const a = (l / 5) * Math.PI * 2 + seedOffset * 0.7;
      place(
        "box",
        u + Math.cos(a) * 0.06,
        base + 0.08 + (l % 2) * 0.035,
        v + Math.sin(a) * 0.06,
        0.16,
        0.028,
        0.095,
        l % 2 === 0 ? "#4a773c" : "#3a612e",
        { yaw: a },
      );
    }
    for (let b = 0; b < 5; b++) {
      const angle = (b / 5) * Math.PI * 2 + seedOffset;
      const tint = b % 2 === 0 ? FLOWERS[(seedOffset + b) % FLOWERS.length] : tone;
      const r = b === 4 ? 0.015 : 0.078;
      place("cylinder", u + Math.cos(angle) * r, base + 0.115, v + Math.sin(angle) * r, 0.014, 0.09, 0.014, "#4b753a");
      place("sphere", u + Math.cos(angle) * r, base + 0.175 + (b % 2) * 0.028, v + Math.sin(angle) * r, 0.065, 0.062, 0.065, tint);
    }
  };

  /** Crafted shop counter with recessed toe-kick, vertical front slats & fitted worktop. */
  const paneledCounter = (
    u: number,
    v: number,
    w: number,
    h: number,
    d: number,
    bodyTint: string,
    slatTint: string,
    topTint: string,
  ) => {
    const bodyH = h - 0.05;
    stand("box", u, v, w, bodyH, d, bodyTint, { solid: true });
    place("box", u, floorY + bodyH + 0.025, v, w + 0.04, 0.05, d + 0.04, topTint);
    // Recessed dark kickplate & vertical front pilasters facing the shop floor (`-u`)
    place("box", u - w / 2 - 0.008, floorY + 0.055, v, 0.02, 0.11, d - 0.06, "#3a3028");
    const panels = Math.max(3, Math.floor((d - 0.2) / 0.34));
    const step = (d - 0.16) / panels;
    for (let i = 0; i < panels; i++) {
      place("box", u - w / 2 - 0.01, floorY + 0.14 + (bodyH - 0.16) / 2, v - d / 2 + 0.08 + (i + 0.5) * step, 0.02, bodyH - 0.18, step - 0.04, slatTint);
    }
  };

  let keeperSpec: ShopkeeperSpec | undefined;
  const setKeeper = (u: number, v: number) => {
    const clampedU = Math.min(depth - 0.38, Math.max(0.8, u));
    const clampedV = Math.max(-halfW + 0.45, Math.min(halfW - 0.45, v));
    const pos = at(clampedU, clampedV);
    keeperSpec = {
      x: pos.x,
      y: floorY,
      z: pos.z,
      yaw: (direction * Math.PI) / 2,
      kind,
      seed,
    };
  };

  if (kind === "cafe") {
    const run = Math.min(3.2, width - 2.6);
    const barU = depth - 1.35;
    const barV = -halfW + run / 2 + 1.0;
    const barTop = floorY + 1.04;
    paneledCounter(barU, barV, 0.62, 1.04, run, "#6a4a34", "#7b5940", "#b8aa94");
    // Espresso machine: dark drip tray, brushed steel body, front apron, brass portafilters & cup stack.
    const espV = -halfW + 1.45;
    place("box", barU, barTop + 0.014, espV, 0.42, 0.028, 0.56, "#24282b", { finish: "metal" });
    place("box", barU, barTop + 0.19, espV, 0.44, 0.32, 0.52, "#b3b9bd", { finish: "metal" });
    place("box", barU - 0.225, barTop + 0.18, espV, 0.03, 0.22, 0.48, "#2b3033", { finish: "metal" });
    for (const dv of [-0.14, 0.14]) {
      place("cylinder", barU - 0.25, barTop + 0.11, espV + dv, 0.08, 0.08, 0.08, "#b8bfc4", { finish: "metal" });
      place("box", barU - 0.31, barTop + 0.075, espV + dv, 0.13, 0.03, 0.055, "#c29a54", { finish: "metal" });
    }
    for (let i = 0; i < 3; i++) place("cylinder", barU, barTop + 0.385, espV - 0.14 + i * 0.13, 0.085, 0.07, 0.085, "#efe9db");
    // Burr grinder with glass bean hopper beside the espresso machine.
    if (run >= 1.6) {
      const grindV = -halfW + 1.98;
      place("cylinder", barU, barTop + 0.13, grindV, 0.20, 0.26, 0.20, "#3b3f42", { finish: "metal" });
      place("cylinder", barU, barTop + 0.34, grindV, 0.17, 0.15, 0.17, "#dce9ea", { glass: true });
      place("cylinder", barU, barTop + 0.32, grindV, 0.13, 0.09, 0.13, "#3e2618");
      place("cylinder", barU, barTop + 0.425, grindV, 0.16, 0.02, 0.16, "#2d3135", { finish: "metal" });
    }
    // Glazed pastry case & price card on the service end of the bar.
    if (run >= 2.2) {
      const caseV = -halfW + 1.0 + run - 0.52;
      place("box", barU, barTop + 0.04, caseV, 0.48, 0.08, 0.86, "#5c412c");
      place("box", barU - 0.24, barTop + 0.25, caseV, 0.02, 0.34, 0.84, "#dce9ea", { glass: true });
      place("box", barU - 0.02, barTop + 0.43, caseV, 0.46, 0.02, 0.86, "#dce9ea", { glass: true });
      for (const side of [-1, 1]) {
        place("box", barU - 0.02, barTop + 0.25, caseV + side * 0.42, 0.44, 0.34, 0.02, "#dce9ea", { glass: true });
        place("box", barU - 0.24, barTop + 0.25, caseV + side * 0.42, 0.024, 0.34, 0.024, "#c29a54", { finish: "metal" });
      }
      const bakes = ["croissant", "danish", "muffin"] as const;
      for (let i = 0; i < 3; i++) {
        place(bakes[i], barU - 0.03, barTop + 0.13, caseV - 0.26 + i * 0.26, 0.17, 0.10, 0.15, i === 1 ? "#c48844" : "#d8a862");
      }
      place("box", barU - 0.14, barTop + 0.12, caseV - 0.56, 0.04, 0.22, 0.18, "#23262b", { board: "card" });
    } else {
      for (let i = 0; i < 3; i++) place("cylinder", barU, barTop + 0.07, -halfW + 2.1 + i * 0.24, 0.1, 0.14, 0.1, "#e6e1d4");
    }
    for (const v of [halfW - 1.6, halfW - 3.7]) {
      if (v - 0.5 < -halfW + 0.3) continue;
      stand("cylinder", 1.75, v, 0.12, 0.92, 0.12, "#2f3234");
      place("cylinder", 1.75, floorY + 0.95, v, 0.74, 0.05, 0.74, "#7d5f42", { solid: true });
      // Table setting: porcelain cup & warm amber glass tea-light.
      place("cylinder", 1.72, floorY + 0.985, v - 0.14, 0.13, 0.018, 0.13, "#efe9db");
      place("mug", 1.72, floorY + 1.03, v - 0.14, 0.085, 0.075, 0.085, "#f3eee4");
      place("cylinder", 1.80, floorY + 1.02, v + 0.14, 0.08, 0.09, 0.08, "#e6a45c", { glass: true });
      place("sphere", 1.80, floorY + 1.01, v + 0.14, 0.035, 0.04, 0.035, "#ffd27d", { lit: true });
      // 4-legged bistro chairs with walnut seats & backrests.
      for (const side of [-1, 1] as const) {
        const chairU = 1.75 + side * 0.66;
        for (const [du, dv] of [[-0.12, -0.12], [0.12, -0.12], [-0.12, 0.12], [0.12, 0.12]] as const) {
          stand("cylinder", chairU + du, v + dv, 0.026, 0.44, 0.026, "#2a2d30", { solid: true, finish: "metal" });
        }
        place("cylinder", chairU, floorY + 0.458, v, 0.35, 0.036, 0.35, "#5a422d", { solid: true });
        place("box", chairU + side * 0.155, floorY + 0.66, v, 0.04, 0.36, 0.30, "#5a422d");
      }
    }
    // Framed chalk menu cleanly above the upper back-wall shelf.
    place("box", depth - 0.03, 2.58, 0, 0.06, 0.56, Math.min(1.6, width - 2), "#3b4038");
    place("box", depth - 0.05, 2.58, 0, 0.04, 0.40, Math.min(1.2, width - 2.2), "#2c3036", { board: "menu" });
    place("box", depth - 0.17, 2.56, -halfW + 1.62, 0.3, 0.05, 1.26, "#8a6f52");
    for (let i = 0; i < 4; i++) place("box", depth - 0.17, 2.635, -halfW + 1.16 + i * 0.32, 0.2, 0.1, 0.22, "#cbb083");
    setKeeper(depth - 0.58, barV);
  } else if (kind === "market") {
    for (const v of [-halfW + 1.5, halfW - 1.5]) {
      shelving(2.2, v, 2.4, 1.55, 3, "#8d8579", 0.62);
      for (let shelf = 1; shelf <= 3; shelf++) {
        const top = shelfTop(shelf, 1.55, 3);
        for (let i = 0; i < 5; i++) {
          place("box", 2.2 - 0.12, top + 0.11, v - 1 + i * 0.5, 0.22, 0.22, 0.3, GOODS[random.integer(0, GOODS.length)]);
        }
      }
    }
    const counterU = depth - 1.25;
    const counterV = -halfW + 1.6;
    const counterD = Math.min(2.4, width - 2.0);
    paneledCounter(counterU, counterV, 0.58, 1.0, counterD, "#6f6a62", "#7e7970", "#b8aa94");
    place("box", counterU, floorY + 1.13, counterV - counterD * 0.25, 0.3, 0.26, 0.3, "#2c3034"); // till
    // Brass produce scale with weighing bowl & apples.
    const scaleV = counterV + 0.15;
    place("cylinder", counterU, floorY + 1.03, scaleV, 0.18, 0.06, 0.18, "#3a3e42", { finish: "metal" });
    place("cylinder", counterU, floorY + 1.12, scaleV, 0.04, 0.14, 0.04, "#c29a54", { finish: "metal" });
    place("bowl", counterU, floorY + 1.21, scaleV, 0.22, 0.07, 0.22, "#b8bfc4", { finish: "metal" });
    place("apple", counterU, floorY + 1.26, scaleV, 0.10, 0.10, 0.10, "#b8352f");
    // Kraft paper grocery bags on the counter.
    for (let i = 0; i < 2; i++) {
      bag(counterU, floorY + 1.0, counterV + counterD * 0.28 + i * 0.22, 0.26, "#b08a5e", "#3f5a49", i * 0.18);
    }
    // Glass-fronted refrigerated drink cabinet against the back wall.
    const fridgeV = Math.min(1.5, halfW - 0.75);
    stand("box", depth - 0.38, fridgeV, 0.58, 1.82, 1.04, "#30353a", { solid: true });
    place("box", depth - 0.44, floorY + 1.66, fridgeV, 0.36, 0.04, 0.88, "#e4f1f0", { lit: true });
    for (let row = 0; row < 3; row++) {
      const sy = floorY + 0.34 + row * 0.44;
      place("box", depth - 0.44, sy, fridgeV, 0.44, 0.03, 0.92, "#4a5056");
      for (let b = 0; b < 4; b++) {
        place("cylinder", depth - 0.46, sy + 0.11, fridgeV - 0.32 + b * 0.21, 0.09, 0.19, 0.09, GOODS[(row + b) % GOODS.length]);
      }
    }
    place("box", depth - 0.68, floorY + 0.91, fridgeV, 0.025, 1.72, 0.96, "#dce9ea", { glass: true });
    place("box", depth - 0.70, floorY + 0.96, fridgeV - 0.40, 0.025, 0.42, 0.03, "#b8bfc4", { finish: "metal" });
    // Framed market board above the upper shelf.
    place("box", depth - 0.03, 2.56, counterV, 0.06, 0.44, Math.min(1.5, counterD - 0.4), "#4a3a2a");
    place("box", depth - 0.05, 2.56, counterV, 0.04, 0.34, Math.min(1.36, counterD - 0.52), "#2f4536");
    for (let i = 0; i < 3; i++) {
      const v = halfW - 0.9 - i * 0.6;
      stand("box", 1.2, v, 0.46, 0.36, 0.46, "#9c7a4e", { solid: true });
      for (let j = 0; j < 4; j++) {
        const angle = (j / 4) * Math.PI * 2;
        const shape = j % 2 === 0 ? "apple" : "cabbage";
        place(shape, 1.2 + Math.cos(angle) * 0.1, floorY + 0.55, v + Math.sin(angle) * 0.1, 0.15, 0.15, 0.15, PRODUCE[j % PRODUCE.length]);
      }
    }
    setKeeper(depth - 0.50, counterV);
  } else if (kind === "books") {
    const bays = 3;
    const bayWidth = (width - 1.8) / bays;
    for (let bay = 0; bay < bays; bay++) {
      const v = -halfW + 0.9 + bay * bayWidth + bayWidth / 2;
      shelving(depth - 0.45, v, bayWidth - 0.12, 2.25, 4, "#5a4029");
      // Brass bay index plate on top header rail.
      place("box", depth - 0.63, floorY + 2.22, v, 0.02, 0.06, 0.24, "#c29a54", { finish: "metal" });
      const perRow = Math.max(6, Math.floor((bayWidth - 0.3) / 0.075));
      for (let row = 1; row <= 4; row++) {
        const top = shelfTop(row, 2.25, 4);
        for (let i = 0; i < perRow; i++) {
          if (random.chance(0.06)) continue;
          const tall = 0.26 + random.next() * 0.12;
          place("box", depth - 0.52, top + tall / 2, v - bayWidth / 2 + 0.17 + i * 0.075, 0.18, tall, 0.06, SPINES[random.integer(0, SPINES.length)]);
        }
      }
    }
    // Warm brass picture-rail light illuminating the center bookcase.
    place("box", depth - 0.24, 2.58, 0, 0.18, 0.035, 1.10, "#c29a54", { finish: "metal" });
    place("box", depth - 0.28, 2.555, 0, 0.06, 0.02, 1.00, "#ffe0a3", { lit: true });
    // Reading & checkout table with classic green-shaded banker's lamp & books.
    const deskV = halfW - 2.0;
    paneledCounter(2.0, deskV, 0.9, 0.76, 1.5, "#6c4f36", "#7a5b3f", "#8a6747");
    for (const dv of [-0.6, 0.6]) {
      stand("box", 1.3, deskV + dv, 0.42, 0.41, 0.42, "#4a3a2c", { solid: true });
      place("box", 1.3, floorY + 0.43, deskV + dv, 0.44, 0.04, 0.44, "#6b4432", { solid: true });
    }
    const deskTop = floorY + 0.76;
    for (let i = 0; i < 4; i++) place("box", 2.0, deskTop + 0.035 + i * 0.06, deskV - 0.42, 0.22, 0.06, 0.3, SPINES[i]);
    // Open book & ceramic mug in center of reading table.
    place("box", 1.92, deskTop + 0.02, deskV + 0.05, 0.26, 0.04, 0.34, "#6d3b34");
    place("box", 1.92, deskTop + 0.045, deskV + 0.05, 0.22, 0.025, 0.30, "#efe8d8");
    place("mug", 2.05, deskTop + 0.045, deskV + 0.28, 0.085, 0.09, 0.085, "#e6dfd0");
    // Brass & emerald-glass banker's lamp.
    place("cylinder", 2.15, deskTop + 0.02, deskV + 0.50, 0.16, 0.04, 0.16, "#c29a54", { finish: "metal" });
    place("cylinder", 2.15, deskTop + 0.18, deskV + 0.50, 0.032, 0.28, 0.032, "#c29a54", { finish: "metal" });
    place("box", 2.10, deskTop + 0.32, deskV + 0.50, 0.14, 0.08, 0.24, "#3f6a47");
    place("sphere", 2.10, deskTop + 0.27, deskV + 0.50, 0.06, 0.05, 0.08, "#ffd996", { lit: true });
    // Framed literary print on the right side wall.
    place("box", 2.3, floorY + 1.80, halfW - 0.03, 0.56, 0.72, 0.05, "#3a332c");
    place("box", 2.3, floorY + 1.80, halfW - 0.06, 0.44, 0.58, 0.02, "#e9e1cf");
    place("box", 2.3, floorY + 1.84, halfW - 0.072, 0.28, 0.36, 0.012, "#3b4a5c");
    setKeeper(2.85, deskV);
  } else if (kind === "florist") {
    // Work counter with butcher-block top, till, wrapping roll, brass watering can & potted herb.
    const counterU = depth - 1.30;
    const counterV = -halfW + 1.9;
    const counterD = Math.min(2.6, width - 1.6);
    paneledCounter(counterU, counterV, 0.72, 0.94, counterD, "#6b5238", "#7c6043", "#9e7b54");
    const cTop = floorY + 0.94;
    place("box", counterU, cTop + 0.13, -halfW + 1.15, 0.32, 0.26, 0.32, "#2c3034");
    place("cylinder", counterU, cTop + 0.07, -halfW + 2.05, 0.14, 0.14, 0.42, "#c6ab82");
    place("box", counterU, cTop + 0.07, -halfW + 1.82, 0.16, 0.14, 0.03, "#4b4e52", { finish: "metal" });
    place("box", counterU, cTop + 0.07, -halfW + 2.28, 0.16, 0.14, 0.03, "#4b4e52", { finish: "metal" });
    // Brass watering can & shears on the counter.
    place("cylinder", counterU - 0.04, cTop + 0.10, -halfW + 2.54, 0.16, 0.20, 0.16, "#c29a54", { finish: "metal" });
    place("box", counterU - 0.16, cTop + 0.14, -halfW + 2.54, 0.14, 0.03, 0.03, "#c29a54", { finish: "metal", yaw: 0.25 });
    place("cylinder", counterU + 0.04, cTop + 0.08, -halfW + 2.86, 0.17, 0.16, 0.17, "#b0704e");
    for (let leaf = 0; leaf < 4; leaf++) {
      const a = (leaf / 4) * Math.PI * 2 + 0.4;
      place("box", counterU + 0.04 + Math.cos(a) * 0.04, cTop + 0.18 + (leaf % 2) * 0.02, -halfW + 2.86 + Math.sin(a) * 0.04, 0.14, 0.028, 0.08, leaf % 2 === 0 ? "#4b783c" : "#5a8846", { yaw: a });
    }
    // Lower dark-wood wainscot & framed botanical print on the back wall.
    place("box", depth - 0.025, floorY + 0.48, 0, 0.04, 0.96, Math.min(width - 0.6, 8.0), "#493828");
    place("box", depth - 0.03, 2.56, 0, 0.05, 0.56, 0.88, "#493828");
    place("box", depth - 0.055, 2.56, 0, 0.02, 0.44, 0.74, "#e8e0cf");
    place("box", depth - 0.068, 2.56, 0, 0.012, 0.30, 0.44, "#567d4b");

    for (let i = 0; i < 4; i++) {
      const u = 1.4 + (i % 2) * 0.7;
      const v = -halfW + 0.85 + Math.floor(i / 2) * 2.0;
      stand("bucket", u, v, 0.34, 0.34, 0.34, "#7d8a80", { solid: true });
      bouquet(u, v, floorY + 0.34, i);
    }
    // Hanging baskets: ceiling rose + sturdy visible brass rod + terracotta pot + fanned leaf sprays.
    for (let i = 0; i < 3; i++) {
      const u = 2.2 + (i % 2) * 0.7;
      const v = -halfW + 1.1 + i * ((width - 2.2) / 2);
      const potY = 2.40;
      const ceilingY = floorY + height;
      const rodH = ceilingY - potY;
      place("cylinder", u, ceilingY - 0.022, v, 0.13, 0.044, 0.13, "#3b3730");
      place("cylinder", u, potY + rodH / 2, v, 0.044, rodH, 0.044, "#8a734a", { finish: "metal" });
      place("cylinder", u, potY, v, 0.28, 0.16, 0.28, "#a66746");
      place("cylinder", u, potY + 0.085, v, 0.31, 0.032, 0.31, "#b87653");
      for (let leaf = 0; leaf < 5; leaf++) {
        const a = (leaf / 5) * Math.PI * 2 + i * 0.6;
        place("box", u + Math.cos(a) * 0.08, potY + 0.12 + (leaf % 2) * 0.035, v + Math.sin(a) * 0.08, 0.20, 0.032, 0.11, leaf % 2 === 0 ? "#48743a" : "#5a8846", { yaw: a });
      }
      place("sphere", u + 0.06, potY + 0.17, v - 0.05, 0.08, 0.075, 0.08, FLOWERS[i % FLOWERS.length]);
      place("sphere", u - 0.06, potY + 0.15, v + 0.06, 0.07, 0.065, 0.07, FLOWERS[(i + 2) % FLOWERS.length]);
    }
    // Tall potted corner indoor plant & tiered flower stands on the right flank, keeping counter walkway clear.
    stand("cylinder", depth - 0.55, halfW - 0.55, 0.34, 0.38, 0.34, "#945a3d", { solid: true });
    place("cylinder", depth - 0.55, floorY + 0.59, halfW - 0.55, 0.05, 0.44, 0.05, "#594330");
    for (let leaf = 0; leaf < 6; leaf++) {
      const a = (leaf / 6) * Math.PI * 2;
      place("box", depth - 0.55 + Math.cos(a) * 0.10, floorY + 0.62 + (leaf % 3) * 0.09, halfW - 0.55 + Math.sin(a) * 0.10, 0.24, 0.032, 0.14, leaf % 2 === 0 ? "#426c38" : "#568248", { yaw: a });
    }
    for (let i = 0; i < 3; i++) {
      const v = halfW - 1.25 - i * 0.70;
      if (v < -halfW + 3.4) continue;
      stand("box", depth - 0.55, v, 0.3, 0.24, 0.3, "#8f7b5e");
      place("cylinder", depth - 0.55, floorY + 0.32, v, 0.2, 0.16, 0.2, "#a66746");
      place("cylinder", depth - 0.55, floorY + 0.40, v, 0.22, 0.025, 0.22, "#b87653");
      for (let leaf = 0; leaf < 4; leaf++) {
        const a = (leaf / 4) * Math.PI * 2 + i * 0.6;
        place("box", depth - 0.55 + Math.cos(a) * 0.05, floorY + 0.45 + (leaf % 2) * 0.03, v + Math.sin(a) * 0.05, 0.14, 0.03, 0.09, leaf % 2 === 0 ? "#4b783c" : "#5a8846", { yaw: a });
      }
      place("sphere", depth - 0.55, floorY + 0.50, v, 0.08, 0.08, 0.08, FLOWERS[i % FLOWERS.length]);
    }
    setKeeper(depth - 0.52, -halfW + 1.75);
  } else if (kind === "diner") {
    const run = Math.min(3.6, width - 1.4);
    const counterV = -halfW + 0.6 + run / 2;
    paneledCounter(1.9, counterV, 0.7, 1.05, run, "#8d3a34", "#a3463f", "#d9cdb6");
    const cTop = floorY + 1.05;
    // The card by the till, plates, mug, pie cloche, chrome milkshake mixer & condiments.
    place("box", 1.72, floorY + 1.02, counterV + run / 2 - 0.34, 0.04, 0.26, 0.2, "#23262b", { board: "card" });
    stand("plate", 1.72, counterV - run / 2 + 0.42, 0.26, 0.035, 0.26, "#e8e2d2");
    place("mug", 1.74, cTop + 0.055, counterV - run / 2 + 0.72, 0.09, 0.11, 0.09, "#e8e2d2");
    // Pie stand & glass cloche.
    const pieV = counterV - 0.10;
    place("cylinder", 1.88, cTop + 0.025, pieV, 0.26, 0.05, 0.26, "#e8e2d2");
    place("cylinder", 1.88, cTop + 0.075, pieV, 0.21, 0.05, 0.21, "#d9a45c");
    place("cylinder", 1.88, cTop + 0.145, pieV, 0.27, 0.19, 0.27, "#dce9ea", { glass: true });
    place("sphere", 1.88, cTop + 0.25, pieV, 0.045, 0.045, 0.045, "#c29a54", { finish: "metal" });
    // Chrome milkshake mixer & steel cup.
    place("cylinder", 2.02, cTop + 0.16, counterV + 0.42, 0.14, 0.32, 0.14, "#b8bfc4", { finish: "metal" });
    place("cylinder", 1.96, cTop + 0.11, counterV + 0.42, 0.09, 0.16, 0.09, "#cfd5d8", { finish: "metal" });
    // Ketchup, mustard & napkin dispenser.
    place("cylinder", 1.72, cTop + 0.08, counterV + 0.72, 0.06, 0.16, 0.06, "#b8352f");
    place("cylinder", 1.72, cTop + 0.08, counterV + 0.80, 0.06, 0.16, 0.06, "#d4a63a");
    place("box", 1.72, cTop + 0.075, counterV + 0.94, 0.11, 0.15, 0.13, "#b8bfc4", { finish: "metal" });

    for (let i = 0; i < 4; i++) {
      const v = counterV - run / 2 + 0.6 + (i * (run - 1.2)) / 3;
      stand("cylinder", 1.05, v, 0.26, 0.04, 0.26, "#9aa1a6", { finish: "metal" });
      stand("cylinder", 1.05, v, 0.09, 0.60, 0.09, "#9aa1a6", { solid: true, finish: "metal" });
      place("cylinder", 1.05, floorY + 0.635, v, 0.36, 0.07, 0.36, "#b8443c", { solid: true });
    }
    for (const price of [0, 1]) {
      const v = halfW - 1.5 - price * 1.9;
      if (price === 1 && v < counterV + run / 2 + 0.35) continue;
      stand("box", depth - 1.5, v, 0.72, 0.72, 1.25, "#8f6a46", { solid: true });
      // Booth table settings: plates, glass tumblers & shakers.
      for (const dv of [-0.32, 0.32]) {
        place("plate", depth - 1.5, floorY + 0.74, v + dv, 0.22, 0.025, 0.22, "#e8e2d2");
        place("cylinder", depth - 1.66, floorY + 0.78, v + dv, 0.07, 0.12, 0.07, "#dce9ea", { glass: true });
      }
      place("cylinder", depth - 1.5, floorY + 0.76, v - 0.05, 0.04, 0.08, 0.04, "#b8bfc4", { finish: "metal" });
      place("cylinder", depth - 1.5, floorY + 0.76, v + 0.05, 0.04, 0.08, 0.04, "#b8bfc4", { finish: "metal" });
      for (const du of [-0.66, 0.66]) {
        stand("box", depth - 1.5 + du, v, 0.44, 0.44, 1.25, "#7a3a34", { solid: true });
        stand("box", depth - 1.5 + du, v, 0.1, 0.88, 1.25, "#6d332e");
      }
    }
    // Framed diner neon over the booths & chalk menu over the counter.
    const neonV = Math.max(0.9, halfW - 1.5);
    const neonD = Math.min(1.6, Math.max(0.8, width * 0.24));
    place("box", depth - 0.03, 2.58, neonV, 0.06, 0.48, neonD, "#23262b", { finish: "metal" });
    place("box", depth - 0.055, 2.58, neonV, 0.03, 0.34, neonD - 0.18, "#d4503f", { lit: true });
    if (run >= 2.0 && counterV + 0.62 < neonV - neonD / 2) {
      place("box", depth - 0.03, 2.56, counterV, 0.05, 0.42, 1.15, "#3b4038");
      place("box", depth - 0.05, 2.56, counterV, 0.04, 0.34, 1.06, "#2c3036", { board: "menu" });
    }
    // Bare bulbs hung on visible cord & brass socket from the ceiling.
    for (let i = 0; i < 3; i++) {
      const v = -1.2 + i * 1.2;
      place("cylinder", 2.1, (2.70 + floorY + height) / 2, v, 0.030, floorY + height - 2.70, 0.030, "#2c2c2c");
      place("cylinder", 2.1, 2.70, v, 0.08, 0.05, 0.08, "#8a734a", { finish: "metal" });
      place("sphere", 2.1, 2.62, v, 0.12, 0.12, 0.12, "#fff0c8", { lit: true });
    }
    setKeeper(Math.min(2.65, depth - 0.45), counterV);
  } else {
    const cutU = depth - 1.45;
    const cutV = -halfW + 1.7;
    paneledCounter(cutU, cutV, 0.90, 0.90, 2.2, "#6d5a44", "#7e6850", "#b8aa94");
    const cTop = floorY + 0.90;
    // Folded wool bolts neatly arranged on left half of the cutting table.
    for (let i = 0; i < 3; i++) {
      place("box", cutU, cTop + 0.09, cutV - 0.72 + i * 0.34, 0.46, 0.18, 0.28, CLOTH[i % CLOTH.length]);
    }
    // Brass tailoring shears, colorful thread spools & brass task lamp on the cutting table.
    place("box", cutU - 0.14, cTop + 0.015, cutV + 0.38, 0.22, 0.02, 0.06, "#c29a54", { finish: "metal", yaw: 0.35 });
    for (let s = 0; s < 4; s++) {
      place("cylinder", cutU + 0.12, cTop + 0.045, cutV + 0.22 + s * 0.11, 0.055, 0.09, 0.055, CLOTH[(s + 1) % CLOTH.length]);
    }
    place("cylinder", cutU + 0.16, cTop + 0.02, cutV + 0.80, 0.15, 0.04, 0.15, "#c29a54", { finish: "metal" });
    place("cylinder", cutU + 0.16, cTop + 0.17, cutV + 0.80, 0.03, 0.26, 0.03, "#c29a54", { finish: "metal" });
    place("cylinder", cutU + 0.08, cTop + 0.30, cutV + 0.80, 0.18, 0.10, 0.18, "#4d4257");
    place("sphere", cutU + 0.08, cTop + 0.25, cutV + 0.80, 0.055, 0.05, 0.055, "#ffd996", { lit: true });

    // Standing brushed-steel garment rack with hanging tailored jackets.
    const rackV = halfW - 1.25;
    if (rackV > cutV + 1.45) {
      for (const dv of [-0.55, 0.55]) {
        stand("box", 2.25, rackV + dv, 0.42, 0.035, 0.06, "#3a3d42", { finish: "metal" });
        stand("cylinder", 2.25, rackV + dv, 0.04, 1.56, 0.04, "#b8bfc4", { solid: true, finish: "metal" });
      }
      place("box", 2.25, floorY + 1.56, rackV, 0.04, 0.04, 1.12, "#b8bfc4", { finish: "metal" });
      const coats = ["#2f3b4a", "#4c4842", "#6d5640", "#3b3036"] as const;
      for (let c = 0; c < 4; c++) {
        place("box", 2.25, floorY + 1.14, rackV - 0.36 + c * 0.24, 0.38, 0.82, 0.10, coats[c]);
      }
    }
    // Framed atelier swatch board above the cutting table on the back wall.
    place("box", depth - 0.03, 2.56, cutV, 0.05, 0.52, 1.10, "#3a3028");
    place("box", depth - 0.052, 2.56, cutV, 0.02, 0.40, 0.96, "#dfd5c2");
    for (let sw = 0; sw < 4; sw++) {
      place("box", depth - 0.066, 2.56, cutV - 0.30 + sw * 0.20, 0.014, 0.22, 0.14, CLOTH[sw % CLOTH.length]);
    }
    for (let i = 0; i < 2; i++) {
      const v = halfW - 1.25 - i * 0.95;
      shelving(depth - 0.42, v, 0.72, 2.1, 3, "#584434", 0.4);
      for (let b = 1; b <= 3; b++) {
        place("box", depth - 0.48, shelfTop(b, 2.1, 3) + 0.17, v, 0.2, 0.34, 0.5, CLOTH[(b + i) % CLOTH.length]);
      }
    }
    // Mannequin on a stand, near the window.
    stand("cylinder", 1.5, halfW - 1.7, 0.3, 0.06, 0.3, "#3a3a3c");
    stand("cylinder", 1.5, halfW - 1.7, 0.08, 1.0, 0.08, "#3a3a3c");
    place("cylinder", 1.5, 1.36, halfW - 1.7, 0.30, 0.50, 0.24, "#c9bda6", { solid: true });
    place("cylinder", 1.5, 1.66, halfW - 1.7, 0.36, 0.18, 0.28, "#c9bda6");
    place("cylinder", 1.5, 1.80, halfW - 1.7, 0.10, 0.10, 0.10, "#8a734a", { finish: "metal" });
    place("sphere", 1.5, 1.88, halfW - 1.7, 0.08, 0.08, 0.08, "#8a734a", { finish: "metal" });
    setKeeper(depth - 0.52, cutV);
  }

  // What the window actually shows. From the pavement you look through the
  // glass at eye height: the sill hides the floor, the depth of the room hides
  // anything under a metre, so the wall between 1.2 and 2.3 m is the shop.
  const bandWidth = Math.max(3.2, Math.min(width - 1.2, 11));
  // The band is drawn as part of the room's walls (see buildSection), so it is
  // still there when the furnishings are culled at long range.
  // Two shelves of stock on it, lit by the lamps below.
  for (let shelf = 0; shelf < 2; shelf++) {
    const y = floorY + 1.32 + shelf * 0.62;
    place("box", depth - 0.12, y, 0, 0.18, 0.05, bandWidth - 0.2, kind === "cafe" ? "#a07a4a" : "#7a6248");
    const count = Math.max(3, Math.floor((bandWidth - 0.4) / 0.42));
    for (let i = 0; i < count; i++) {
      const v = -bandWidth / 2 + 0.22 + i * ((bandWidth - 0.44) / Math.max(1, count - 1));
      const tall = 0.16 + random.next() * 0.14;
      if (kind === "cafe") {
        // House coffee on the shelf behind the bar: paper bags, each with its
        // own label and slight hand-stocked angle, so the wall reads as a roastery.
        const pick = random.integer(0, BAGS.length);
        const yaw = i % 3 === 1 ? random.signed(0.14) : 0;
        bag(depth - 0.12, y + 0.025, v, tall + 0.06, BAGS[pick], BAG_LABELS[pick], yaw);
        continue;
      }
      if (kind === "florist") {
        const potTone = i % 3 === 0 ? "#a66746" : i % 3 === 1 ? "#7d8a80" : "#d3c5a8";
        const potH = 0.14 + (i % 2) * 0.05;
        place("cylinder", depth - 0.12, y + 0.025 + potH / 2, v, 0.16, potH, 0.16, potTone);
        place("cylinder", depth - 0.12, y + 0.025 + potH + 0.01, v, 0.18, 0.022, 0.18, potTone);
        if (i % 3 === 2) {
          place("cylinder", depth - 0.12, y + 0.025 + potH + 0.05, v, 0.09, 0.08, 0.09, potTone);
        } else {
          for (let lf = 0; lf < 3; lf++) {
            const a = (lf / 3) * Math.PI * 2 + i * 0.8;
            place("box", depth - 0.12 + Math.cos(a) * 0.03, y + 0.025 + potH + 0.05 + (lf % 2) * 0.02, v + Math.sin(a) * 0.03, 0.13, 0.028, 0.08, lf % 2 === 0 ? "#4b783c" : "#5a8846", { yaw: a });
          }
          if (i % 2 === 0) {
            place("sphere", depth - 0.12, y + 0.025 + potH + 0.09, v, 0.075, 0.075, 0.075, FLOWERS[i % FLOWERS.length]);
          }
        }
        continue;
      }
      if (kind === "market" && i % 2 === 0) {
        const bottleH = 0.22 + (i % 3) * 0.04;
        place("cylinder", depth - 0.12, y + 0.025 + bottleH / 2, v, 0.12, bottleH, 0.12, GOODS[(i + shelf) % GOODS.length]);
        place("cylinder", depth - 0.12, y + 0.025 + bottleH + 0.025, v, 0.055, 0.05, 0.055, "#d8cbb0");
        continue;
      }
      if (kind === "diner") {
        if (i % 2 === 0) {
          place("cylinder", depth - 0.12, y + 0.025 + 0.06, v, 0.18, 0.12, 0.18, "#e6dfd0");
        } else {
          place("cylinder", depth - 0.12, y + 0.025 + 0.075, v, 0.11, 0.15, 0.11, i % 4 === 1 ? "#b8443c" : "#d4a63a");
        }
        continue;
      }
      if (kind === "tailor") {
        if (i % 2 === 0) {
          place("cylinder", depth - 0.12, y + 0.025 + 0.09, v, 0.2, 0.18, 0.2, CLOTH[(i + shelf) % CLOTH.length]);
        } else {
          place("box", depth - 0.12, y + 0.025 + tall * 0.45, v, 0.18, tall * 0.9, 0.22, CLOTH[(i + shelf) % CLOTH.length]);
        }
        continue;
      }
      place("box", depth - 0.12, y + 0.025 + tall / 2, v, 0.18, tall, 0.2, GOODS[random.integer(0, GOODS.length)]);
    }
  }

  // Goods in the window bay: what you see from the pavement, standing just
  // behind the glass on their own plinths, clear of the way in.
  const doorV = shop.doorZ - shop.centerZ;
  for (const side of [-1, 1] as const) {
    const v = side * (halfW - 1.0);
    if (Math.abs(v - doorV) < 1.5) continue;
    // A 0.62 m plinth clears the 0.44 m sill from a standing eye on the
    // pavement: on the old low plinth the display sat below the sightline and
    // the window showed nothing but the back wall.
    stand("box", 0.6, v, 0.46, 0.62, 1.05, "#6a5741", { solid: true });
    const top = floorY + 0.62;
    if (kind === "cafe") {
      place("box", 0.6, top + 0.015, v, 0.34, 0.03, 0.90, "#8f6942");
      const pastries = ["croissant", "danish", "muffin"] as const;
      for (let i = 0; i < 3; i++) {
        place(pastries[i], 0.6, top + 0.09, v - 0.28 + i * 0.28, 0.20, 0.12, 0.18, i === 1 ? "#c48844" : "#d8a862");
      }
    } else if (kind === "market") {
      place("box", 0.6, top + 0.025, v, 0.34, 0.05, 0.90, "#9c7a4e");
      for (let i = 0; i < 4; i++) {
        place(i % 2 === 0 ? "apple" : "cabbage", 0.6, top + 0.11, v - 0.28 + i * 0.19, 0.16, 0.14, 0.16, PRODUCE[i % PRODUCE.length]);
      }
    } else if (kind === "books") {
      // Two piles of three, each book resting on the one under it. The old row
      // marched along the table while climbing in the air, and floated.
      for (let i = 0; i < 6; i++) {
        const pile = i % 2;
        const level = Math.floor(i / 2);
        place("box", 0.6, top + 0.025 + level * 0.05, v - 0.28 + pile * 0.56, 0.3, 0.05, 0.24, SPINES[i % SPINES.length]);
      }
    } else if (kind === "florist") {
      // Pots on the display table, not on the floor beside it.
      place("cylinder", 0.6, top + 0.15, v - 0.25, 0.28, 0.3, 0.28, "#7d8a80");
      bouquet(0.6, v - 0.25, top + 0.3, 1);
      place("cylinder", 0.6, top + 0.12, v + 0.3, 0.24, 0.24, 0.24, "#5f6b63");
      place("cylinder", 0.6, top + 0.25, v + 0.3, 0.26, 0.028, 0.26, "#728076");
      for (let leaf = 0; leaf < 4; leaf++) {
        const a = (leaf / 4) * Math.PI * 2 + 0.5;
        place("box", 0.6 + Math.cos(a) * 0.05, top + 0.30 + (leaf % 2) * 0.02, v + 0.3 + Math.sin(a) * 0.05, 0.16, 0.03, 0.09, leaf % 2 === 0 ? "#4f7a3f" : "#5e8d4c", { yaw: a });
      }
    } else if (kind === "diner") {
      place("plate", 0.6, top + 0.04, v, 0.34, 0.08, 0.34, "#e6dfd0");
      for (let i = 0; i < 2; i++) place("muffin", 0.6, top + 0.12, v - 0.08 + i * 0.16, 0.14, 0.11, 0.14, "#c9803f");
    } else {
      for (let i = 0; i < 4; i++) place("box", 0.6, top + 0.06 + i * 0.1, v, 0.34, 0.09, 0.6, CLOTH[i % CLOTH.length]);
    }
  }

  // Hanging "OPEN" sign in the window bay on cafés and diners.
  if (kind === "cafe" || kind === "diner") {
    const openV = doorV > 0 ? doorV - 1.15 : doorV + 1.15;
    if (Math.abs(openV) <= halfW - 0.55) {
      place("cylinder", 0.52, 2.945, openV, 0.02, 0.91, 0.02, "#2f3234", { finish: "metal" });
      place("box", 0.52, 2.32, openV, 0.05, 0.34, 0.56, "#23262b", { board: "open" });
    }
  }

  // A rug keeps the floor from reading as one flat slab.
  place(
    "box",
    depth * 0.55,
    floorY + 0.006,
    random.signed(Math.max(0.2, halfW * 0.3)),
    1.5,
    0.012,
    Math.min(2.4, width - 2.6),
    RUGS[random.integer(0, RUGS.length)],
  );

  // Nothing solid stands in the entry: a table or a crate a stride inside the
  // door is something the player walks into and cannot see coming.
  const clearOfDoor = (piece: InteriorFixture): boolean => {
    const u = (shop.wallX - piece.x) * shop.direction;
    const nearEntry = u - piece.width / 2 < 1.75;
    const acrossDoor = Math.abs(piece.z - shop.doorZ) < 1.0 + piece.depth / 2;
    return !(nearEntry && acrossDoor);
  };
  // The entry has to stay clear, but anything dropped for the doorway takes
  // what it was holding up with it: a counter that goes leaves its top slab,
  // a table leaves its croissants, a plant stand leaves its pot.
  const dropped = new Set<InteriorFixture>();
  for (const piece of fixtures) {
    if (piece.solid && !clearOfDoor(piece)) dropped.add(piece);
  }
  for (let pass = 0; pass < 2; pass++) {
    for (const piece of fixtures) {
      if (dropped.has(piece)) continue;
      const bottom = piece.y - piece.height / 2;
      // Anything standing on the floor stays where it is; only pieces held up
      // by a dropped one follow it out.
      if (bottom <= floorY + 0.05) continue;
      const held = fixtures.some((other) => dropped.has(other) && overlaps(other, piece) && other.y + other.height / 2 >= bottom - 0.02);
      if (held) dropped.add(piece);
    }
  }
  const walkableFixtures = fixtures.filter((piece) => !dropped.has(piece));

  const lamps = [-1, 1].map((side) => ({
    ...at(depth * 0.42, side * Math.min(halfW - 1.2, 2.2)),
    y: floorY + height - 0.55,
  }));

  return {
    kind,
    centerX: shop.wallX - direction * (depth / 2),
    centerZ: shop.centerZ,
    width,
    depth,
    height,
    floorY,
    direction,
    floorTint: FLOORS[kind][random.integer(0, FLOORS[kind].length)],
    wallTint: PLASTER[random.integer(0, PLASTER.length)],
    band: {
      tint: FEATURE_WALL[kind] ?? "#5a5346",
      // Floor to frieze, not a stripe at eye height: from the pavement the back
      // wall is what fills the window, and a wall of bare plaster reads as the
      // house behind the glass rather than as a shop.
      y: floorY + 1.80,
      height: 1.90,
      width: bandWidth,
    },
    fixtures: walkableFixtures,
    lamps,
    shopkeeper: keeperSpec,
  };
}
