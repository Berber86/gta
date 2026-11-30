import { Random } from "../graphics/random.ts";
import type { Storefront } from "./layout.ts";

/**
 * A shop you can walk into. The frontage is a real doorway now, so behind it
 * there has to be a room: floor, ceiling, walls and the fittings of the trade,
 * planned from the same seed as the frontage so the bakery reads as a bakery
 * from the pavement and from behind the counter alike.
 */

export type InteriorShape = "box" | "sphere" | "cylinder";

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
}

export interface InteriorRoom {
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
  cafe: ["#8a6a4a", "#7d6146", "#94714f"],
  market: ["#9a958c", "#8f8b84", "#a39d92"],
  books: ["#6f5136", "#7a5a3c", "#64482f"],
  florist: ["#8d8a80", "#7f7c74", "#999488"],
  diner: ["#8f8f93", "#9b9a9d", "#84868c"],
  tailor: ["#6b5a48", "#755f4a", "#5f5040"],
};

const PLASTER = ["#cbbfa9", "#c3b7a1", "#d2c6b0", "#bdb29e"];
const GOODS = ["#c2503f", "#d08a3c", "#c9b64a", "#5f8a4a", "#4e7391", "#8a5a8f", "#d8cfbc"];
const PRODUCE = ["#c9702a", "#7f9c34", "#b8352f"];
const SPINES = ["#8c3b34", "#3f5d6b", "#7a4a3a", "#55603f", "#6d4b6a", "#8a7440", "#b0a48c"];
const FLOWERS = ["#c94f5a", "#e08a3c", "#d9c249", "#b45c9a", "#e6e0d2"];
const CLOTH = ["#7a4a5a", "#41586b", "#6b6a4a", "#8a6a4a", "#5a5a6b"];
const RUGS = ["#5c4436", "#40484f", "#5d4a4a", "#3f4a42"];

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

  if (kind === "cafe") {
    const run = Math.min(3.2, width - 2.6);
    stand("box", depth - 1.35, -halfW + run / 2 + 1.0, 0.62, 1.04, run, "#6a4a34", { solid: true });
    stand("box", depth - 1.35, -halfW + 1.45, 0.48, 0.42, 0.54, "#3b3f42"); // espresso machine
    for (let i = 0; i < 3; i++) stand("cylinder", depth - 1.35, -halfW + 2.1 + i * 0.24, 0.1, 0.14, 0.1, "#e6e1d4");
    for (const v of [halfW - 1.6, halfW - 3.7]) {
      stand("cylinder", 1.75, v, 0.12, 0.92, 0.12, "#2f3234");
      place("cylinder", 1.75, floorY + 0.95, v, 0.74, 0.05, 0.74, "#7d5f42", { solid: true });
      for (const du of [-0.66, 0.66]) {
        stand("cylinder", 1.75 + du, v, 0.34, 0.46, 0.34, "#4a3a2c", { solid: true });
      }
    }
    // A chalkboard reads as a hole in the wall; keep it slate grey so the menu
    // still reads once the shop lights are on.
    place("box", depth - 0.34, 2.2, 0, 0.06, 0.86, Math.min(1.6, width - 2), "#3b4038");
    for (let i = 0; i < 4; i++) place("box", depth - 0.36, 2.75 - 0.16, -halfW + 1.1 + i * 0.34, 0.2, 0.1, 0.24, "#cbb083");
  } else if (kind === "market") {
    for (const v of [-halfW + 1.5, halfW - 1.5]) {
      stand("box", 2.2, v, 0.62, 1.55, 2.4, "#8d8579", { solid: true });
      for (let shelf = 0; shelf < 3; shelf++) {
        for (let i = 0; i < 5; i++) {
          place("box", 2.2, floorY + 0.34 + shelf * 0.46, v - 1 + i * 0.5, 0.22, 0.22, 0.3, GOODS[random.integer(0, GOODS.length)]);
        }
      }
    }
    stand("box", depth - 0.85, -halfW + 1.6, 0.55, 1.0, 2.4, "#6f6a62", { solid: true });
    place("box", depth - 0.85, floorY + 1.12, -halfW + 1.6, 0.3, 0.26, 0.3, "#2c3034"); // till
    place("box", depth - 0.22, 1.9, 1.5, 0.12, 1.7, 0.9, "#cfd8d4", { lit: true }); // glowing fridge
    for (let i = 0; i < 3; i++) {
      const v = halfW - 0.9 - i * 0.6;
      stand("box", 1.2, v, 0.46, 0.36, 0.46, "#9c7a4e", { solid: true });
      for (let j = 0; j < 3; j++) place("sphere", 1.2, floorY + 0.5, v, 0.16, 0.14, 0.16, PRODUCE[j]);
    }
  } else if (kind === "books") {
    const bays = 3;
    const bayWidth = (width - 1.8) / bays;
    for (let bay = 0; bay < bays; bay++) {
      const v = -halfW + 0.9 + bay * bayWidth + bayWidth / 2;
      stand("box", depth - 0.55, v, 0.34, 2.25, bayWidth - 0.1, "#5a4029", { solid: true });
      for (let row = 0; row < 4; row++) {
        for (let i = 0; i < 8; i++) {
          place("box", depth - 0.74, floorY + 0.42 + row * 0.52, v - bayWidth / 2 + 0.16 + i * 0.15, 0.18, 0.34, 0.05, SPINES[random.integer(0, SPINES.length)]);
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
      stand("cylinder", u, v, 0.34, 0.34, 0.34, "#7d8a80", { solid: true });
      for (let b = 0; b < 3; b++) place("sphere", u, floorY + 0.55, v, 0.22, 0.3, 0.22, FLOWERS[random.integer(0, FLOWERS.length)]);
    }
    for (let i = 0; i < 3; i++) {
      const v = -halfW + 1.1 + i * ((width - 2.2) / 2);
      place("sphere", 2.2 + (i % 2) * 0.7, 2.35, v, 0.34, 0.4, 0.34, "#4f7a3f");
    }
    for (let i = 0; i < 3; i++) stand("box", depth - 0.5, -halfW + 0.8 + i * 0.9, 0.3, 0.24, 0.3, "#8f7b5e");
  } else if (kind === "diner") {
    const run = Math.min(3.6, width - 1.4);
    const counterV = -halfW + 0.6 + run / 2;
    stand("box", 1.9, counterV, 0.7, 1.02, run, "#8d3a34", { solid: true });
    place("box", 1.9, floorY + 1.05, counterV, 0.62, 0.06, run, "#d9cdb6");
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
    place("box", depth - 0.34, 2.3, 0, 0.06, 0.7, Math.min(2.2, width - 2), "#d4503f", { lit: true });
    for (let i = 0; i < 3; i++) place("sphere", 2.1, 2.62, -1.2 + i * 1.2, 0.12, 0.12, 0.12, "#fff0c8", { lit: true });
  } else {
    stand("box", depth - 1.15, -halfW + 1.7, 1.0, 0.88, 2.2, "#6d5a44", { solid: true });
    for (let i = 0; i < 5; i++) {
      place("box", depth - 1.15, floorY + 0.99, -halfW + 0.85 + i * 0.36, 0.24, 0.22, 1.3, CLOTH[random.integer(0, CLOTH.length)]);
    }
    for (let i = 0; i < 2; i++) {
      const v = halfW - 1.25 - i * 0.95;
      stand("box", depth - 0.42, v, 0.4, 2.1, 0.72, "#584434", { solid: true });
      for (let b = 0; b < 3; b++) place("box", depth - 0.24, floorY + 0.5 + b * 0.5, v, 0.16, 0.34, 0.5, CLOTH[(b + i) % CLOTH.length]);
    }
    // Mannequin on a stand, near the window.
    stand("cylinder", 1.5, halfW - 1.7, 0.3, 0.06, 0.3, "#3a3a3c");
    stand("cylinder", 1.5, halfW - 1.7, 0.08, 1.0, 0.08, "#3a3a3c");
    place("cylinder", 1.5, 1.42, halfW - 1.7, 0.34, 0.62, 0.26, "#c9bda6", { solid: true });
    place("sphere", 1.5, 1.86, halfW - 1.7, 0.22, 0.24, 0.22, "#c9bda6");
  }

  // Goods in the window bay: what you see from the pavement, standing just
  // behind the glass on their own plinths, clear of the way in.
  const doorV = shop.doorZ - shop.centerZ;
  for (const side of [-1, 1] as const) {
    const v = side * (halfW - 1.0);
    if (Math.abs(v - doorV) < 1.5) continue;
    stand("box", 0.6, v, 0.46, 0.44, 1.05, "#6a5741", { solid: true });
    const top = floorY + 0.44;
    if (kind === "cafe") {
      for (let i = 0; i < 3; i++) place("sphere", 0.6, top + 0.13, v - 0.32 + i * 0.32, 0.24, 0.26, 0.24, "#d8b070");
    } else if (kind === "market") {
      for (let i = 0; i < 5; i++) place("sphere", 0.6, top + 0.1, v - 0.36 + i * 0.18, 0.18, 0.16, 0.18, PRODUCE[i % PRODUCE.length]);
    } else if (kind === "books") {
      for (let i = 0; i < 6; i++) place("box", 0.6, top + 0.05 + i * 0.05, v - 0.3 + (i % 3) * 0.28, 0.3, 0.05, 0.24, SPINES[i % SPINES.length]);
    } else if (kind === "florist") {
      stand("cylinder", 0.6, v - 0.25, 0.28, 0.3, 0.28, "#7d8a80");
      for (let i = 0; i < 3; i++) place("sphere", 0.6, top + 0.28, v - 0.25, 0.2, 0.26, 0.2, FLOWERS[i]);
      stand("cylinder", 0.6, v + 0.3, 0.24, 0.24, 0.24, "#5f6b63");
    } else if (kind === "diner") {
      place("cylinder", 0.6, top + 0.15, v, 0.4, 0.3, 0.4, "#d9c8a4");
      for (let i = 0; i < 2; i++) place("sphere", 0.6, top + 0.34, v, 0.18, 0.12, 0.18, "#c9803f");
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
  const walkableFixtures = fixtures.filter((piece) => !piece.solid || clearOfDoor(piece));

  const lamps = [-1, 1].map((side) => ({
    ...at(depth * 0.42, side * Math.min(halfW - 1.2, 2.2)),
    y: floorY + height - 0.55,
  }));

  return {
    centerX: shop.wallX - direction * (depth / 2),
    centerZ: shop.centerZ,
    width,
    depth,
    height,
    floorY,
    direction,
    floorTint: FLOORS[kind][random.integer(0, FLOORS[kind].length)],
    wallTint: PLASTER[random.integer(0, PLASTER.length)],
    fixtures: walkableFixtures,
    lamps,
  };
}
