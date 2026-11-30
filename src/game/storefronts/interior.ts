import { Random } from "../graphics/random.ts";
import type { ShopKind, Storefront } from "./layout.ts";
import { placeFurniture, stoolParts, tableParts } from "./furniture.ts";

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
  | "bucket"
  | "coffeeBag"
  | "bagLabel"
  | "figureTorso"
  | "figureLimb"
  | "figureHead"
  | "figureShoe"
  | "figureCap";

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
  /**
   * Tilt about the shop's depth axis, and about the frontage. A stool's legs
   * splay, a hung board leans off the wall, and a sign hangs a few degrees off
   * plumb: a room built entirely out of axis-aligned boxes reads as a diagram.
   * Both default to zero, so a piece that does not say otherwise stands square.
   */
  pitch?: number;
  roll?: number;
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
  const bag = (u: number, y: number, v: number, tall: number, paper: string, label: string) => {
    // The pouch itself: a kraft block that leans in to a crimped seal.
    place("coffeeBag", u, y + tall / 2, v, 0.26, tall, 0.21, paper);
    // The printed label on the belly, faced to the street, on the front of the
    // paper rather than floating in front of it. A label is paper on paper: a
    // pale plate with the ink of the print block inside it.
    place("bagLabel", u - 0.128, y + tall * 0.5, v, 0.006, tall * 0.44, 0.15, label);
    // A print block inside the label, so the pouch reads as branded from three
    // metres rather than as a coloured box with a pale sticker.
    place("bagLabel", u - 0.133, y + tall * 0.53, v, 0.003, tall * 0.2, 0.075, "#4a4438");
    place("bagLabel", u - 0.134, y + tall * 0.38, v, 0.002, tall * 0.035, 0.11, "#4a4438");
    // The crimped seal across the crown.
    place("box", u, y + tall - 0.012, v, 0.19, 0.022, 0.13, "#5c4c3c");
  };

  /**
   * A bunch in a vase: a mound of foliage with blooms set into it, one tone per
   * bunch and a few neighbours for variety. Three spheres stacked on the same
   * point was what a "bouquet" used to be.
   */
  const bouquet = (u: number, v: number, base: number, seedOffset: number) => {
    const tone = FLOWERS[random.integer(0, FLOWERS.length)];
    place("sphere", u, base + 0.13, v, 0.3, 0.24, 0.3, "#4f7a3f");
    for (let b = 0; b < 5; b++) {
      const angle = (b / 5) * Math.PI * 2 + seedOffset;
      const tint = b % 3 === 0 ? FLOWERS[(seedOffset + b) % FLOWERS.length] : tone;
      place("sphere", u + Math.cos(angle) * 0.11, base + 0.24 + (b % 2) * 0.05, v + Math.sin(angle) * 0.11, 0.14, 0.15, 0.14, tint);
    }
  };

  if (kind === "cafe") {
    const run = Math.min(3.2, width - 2.6);
    stand("box", depth - 1.35, -halfW + run / 2 + 1.0, 0.62, 1.04, run, "#6a4a34", { solid: true });
    stand("box", depth - 1.35, -halfW + 1.45, 0.48, 0.42, 0.54, "#3b3f42"); // espresso machine
    for (let i = 0; i < 3; i++) stand("cylinder", depth - 1.35, -halfW + 2.1 + i * 0.24, 0.1, 0.14, 0.1, "#e6e1d4");
    // Two tables by the window: a turned column on a wide foot, with a top that
    // has an edge, and a stool on each side of it.
    for (const v of [halfW - 1.55, halfW - 3.65]) {
      placeFurniture(tableParts(0.93, 0.36, "#8a6743", "#2f3234"), at, floorY, (piece) => fixtures.push(piece), { u: 1.78, v });
      for (const side of [-1, 1]) {
        placeFurniture(stoolParts("#8a6743", "#2f3234", "#b08c50"), at, floorY, (piece) => fixtures.push(piece), { u: 1.78, v: v + side * 0.72 });
      }
    }
    // A chalkboard reads as a hole in the wall; keep it slate grey so the menu
    // still reads once the shop lights are on.
    // The board hangs on the plaster and the cups stand on a shelf under it;
    // both used to hang a third of a metre off the wall with nothing behind.
    place("box", depth - 0.03, 2.2, 0, 0.06, 0.86, Math.min(1.6, width - 2), "#3b4038");
    // The menu is written on a slate hung inside that frame, at the atlas's own
    // two-to-one shape, so the lettering is not stretched into thin chalk.
    place("box", depth - 0.05, 2.2, 0, 0.04, 0.6, Math.min(1.2, width - 2.2), "#2c3036", { board: "menu" });
    place("box", depth - 0.17, 2.56, -halfW + 1.62, 0.3, 0.05, 1.26, "#8a6f52");
    for (let i = 0; i < 4; i++) place("box", depth - 0.17, 2.635, -halfW + 1.16 + i * 0.32, 0.2, 0.1, 0.22, "#cbb083");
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
    stand("box", depth - 0.85, -halfW + 1.6, 0.55, 1.0, 2.4, "#6f6a62", { solid: true });
    place("box", depth - 0.85, floorY + 1.12, -halfW + 1.6, 0.3, 0.26, 0.3, "#2c3034"); // till
    // The glowing fridge is a cabinet standing against the back wall, not a
    // lit panel hanging in mid-air.
    stand("box", depth - 0.42, 1.5, 0.6, 1.78, 1.0, "#cfd8d4", { solid: true, lit: true });
    for (let i = 0; i < 3; i++) {
      const v = halfW - 0.9 - i * 0.6;
      stand("box", 1.2, v, 0.46, 0.36, 0.46, "#9c7a4e", { solid: true });
      // Four fruits in a heap. Three spheres at the same point with different
      // tints were fighting for the same pixels.
      for (let j = 0; j < 4; j++) {
        const angle = (j / 4) * Math.PI * 2;
        // Apples and cabbages, so the heap reads as produce rather than as a
        // cluster of balls in four colours.
        const shape = j % 2 === 0 ? "apple" : "cabbage";
        place(shape, 1.2 + Math.cos(angle) * 0.1, floorY + 0.55, v + Math.sin(angle) * 0.1, 0.15, 0.15, 0.15, PRODUCE[j % PRODUCE.length]);
      }
    }
  } else if (kind === "books") {
    const bays = 3;
    const bayWidth = (width - 1.8) / bays;
    for (let bay = 0; bay < bays; bay++) {
      const v = -halfW + 0.9 + bay * bayWidth + bayWidth / 2;
      shelving(depth - 0.45, v, bayWidth - 0.12, 2.25, 4, "#5a4029");
      // Spines fill the plank, with the odd gap and a couple of leaners, so a
      // bay reads as stock rather than a row of coloured blocks.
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
    stand("box", 2.0, halfW - 2.0, 0.9, 0.76, 1.5, "#6c4f36", { solid: true });
    for (const dv of [-0.6, 0.6]) stand("box", 1.3, halfW - 2.0 + dv, 0.42, 0.45, 0.42, "#4a3a2c", { solid: true });
    for (let i = 0; i < 4; i++) place("box", 2.0, floorY + 0.8, halfW - 2.45 + i * 0.12, 0.22, 0.07, 0.3, SPINES[i]);
  } else if (kind === "florist") {
    stand("box", depth - 1.0, -halfW + 1.9, 0.9, 0.92, 2.6, "#6b5238", { solid: true });
    for (let i = 0; i < 4; i++) {
      const u = 1.4 + (i % 2) * 0.7;
      const v = -halfW + 0.85 + Math.floor(i / 2) * 2.0;
      stand("bucket", u, v, 0.34, 0.34, 0.34, "#7d8a80", { solid: true });
      bouquet(u, v, floorY + 0.34, i);
    }
    // Hanging baskets get a cord up to the ceiling: three green balls at eye
    // level with nothing holding them was the worst float in the game.
    for (let i = 0; i < 3; i++) {
      const u = 2.2 + (i % 2) * 0.7;
      const v = -halfW + 1.1 + i * ((width - 2.2) / 2);
      const hanger = floorY + height - 2.55;
      place("cylinder", u, 2.55 + hanger / 2, v, 0.02, hanger, 0.02, "#3b3730");
      place("sphere", u, 2.35, v, 0.34, 0.4, 0.34, "#4f7a3f");
    }
    for (let i = 0; i < 3; i++) stand("box", depth - 0.5, -halfW + 0.8 + i * 0.9, 0.3, 0.24, 0.3, "#8f7b5e");
  } else if (kind === "diner") {
    const run = Math.min(3.6, width - 1.4);
    const counterV = -halfW + 0.6 + run / 2;
    stand("box", 1.9, counterV, 0.7, 1.02, run, "#8d3a34", { solid: true });
    place("box", 1.9, floorY + 1.05, counterV, 0.62, 0.06, run, "#d9cdb6");
    // The card by the till: today's plate, written on the same slate as the menu.
    place("box", 1.72, floorY + 1.02, counterV + run / 2 - 0.34, 0.04, 0.26, 0.2, "#23262b", { board: "card" });
    stand("plate", 1.72, counterV - run / 2 + 0.42, 0.26, 0.035, 0.26, "#e8e2d2");
    for (let i = 0; i < 4; i++) {
      const v = counterV - run / 2 + 0.6 + (i * (run - 1.2)) / 3;
      stand("cylinder", 1.05, v, 0.34, 0.64, 0.34, "#b8443c", { solid: true });
      stand("cylinder", 1.05, v, 0.1, 0.6, 0.1, "#5a5f62");
    }
    for (const price of [0, 1]) {
      const v = halfW - 1.5 - price * 1.9;
      stand("box", depth - 1.5, v, 0.72, 0.72, 1.25, "#8f6a46", { solid: true });
      for (const du of [-0.66, 0.66]) {
        stand("box", depth - 1.5 + du, v, 0.44, 0.44, 1.25, "#7a3a34", { solid: true });
        stand("box", depth - 1.5 + du, v, 0.1, 0.88, 1.25, "#6d332e");
      }
    }
    place("box", depth - 0.03, 2.3, 0, 0.06, 0.7, Math.min(2.2, width - 2), "#d4503f", { lit: true });
    // Bare bulbs hung on flex from the ceiling, rather than floating in the air.
    for (let i = 0; i < 3; i++) {
      const v = -1.2 + i * 1.2;
      place("cylinder", 2.1, (2.68 + floorY + height) / 2, v, 0.018, floorY + height - 2.68, 0.018, "#2c2c2c");
      place("sphere", 2.1, 2.62, v, 0.12, 0.12, 0.12, "#fff0c8", { lit: true });
    }
  } else {
    stand("box", depth - 1.15, -halfW + 1.7, 1.0, 0.88, 2.2, "#6d5a44", { solid: true });
    for (let i = 0; i < 5; i++) {
      place("box", depth - 1.15, floorY + 0.99, -halfW + 0.85 + i * 0.36, 0.24, 0.22, 1.3, CLOTH[random.integer(0, CLOTH.length)]);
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
    place("cylinder", 1.5, 1.42, halfW - 1.7, 0.34, 0.62, 0.26, "#c9bda6", { solid: true });
    place("sphere", 1.5, 1.86, halfW - 1.7, 0.22, 0.24, 0.22, "#c9bda6");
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
      // A pouch is wider than it is tall, like the bags on a roaster's shelf.
      const tall = 0.19 + random.next() * 0.09;
      if (kind === "cafe") {
        // House coffee on the shelf behind the bar: paper bags, each with its
        // own label, so the wall reads as a roastery rather than as stock cubes.
        const pick = random.integer(0, BAGS.length);
        bag(depth - 0.12, y + 0.025, v, tall + 0.06, BAGS[pick], BAG_LABELS[pick]);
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
      // A stack of cups and a jar, standing on the plinth: the old three
      // spheres floated a hand's width above it, over the doorway.
      for (let i = 0; i < 3; i++) place("cylinder", 0.6, top + 0.03 + i * 0.052, v - 0.3, 0.11, 0.05, 0.11, "#efe9db");
      // A glass canister of biscuits: a cylinder, so the section's pane count
      // stays one shape per glass piece.
      place("cylinder", 0.6, top + 0.13, v + 0.05, 0.16, 0.24, 0.16, "#dce9ea", { glass: true });
      place("cylinder", 0.6, top + 0.26, v + 0.05, 0.17, 0.03, 0.17, "#8a6f52");
      place("muffin", 0.6, top + 0.07, v + 0.3, 0.14, 0.13, 0.14, "#c08a4a");
    } else if (kind === "market") {
      for (let i = 0; i < 5; i++) place("sphere", 0.6, top + 0.1, v - 0.36 + i * 0.18, 0.18, 0.16, 0.18, PRODUCE[i % PRODUCE.length]);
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
      place("sphere", 0.6, top + 0.32, v + 0.3, 0.22, 0.2, 0.22, "#4f7a3f");
    } else if (kind === "diner") {
      place("cylinder", 0.6, top + 0.15, v, 0.4, 0.3, 0.4, "#d9c8a4");
      // Two buns on the plate, side by side rather than one inside the other.
      for (let i = 0; i < 2; i++) place("sphere", 0.6, top + 0.34, v - 0.1 + i * 0.2, 0.18, 0.12, 0.18, "#c9803f");
    } else {
      for (let i = 0; i < 4; i++) place("box", 0.6, top + 0.06 + i * 0.1, v, 0.34, 0.09, 0.6, CLOTH[i % CLOTH.length]);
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
  };
}
