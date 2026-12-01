import { Random } from "../graphics/random.ts";
import type { Storefront } from "./layout.ts";

/**
 * The goods a shop puts out on the pavement: buckets of flowers outside the
 * florist, produce crates outside the market, a trestle of books outside the
 * bookshop, an A-board outside the places people walk into. All of it sits on
 * the brick band against the frontage, clear of the door.
 */
export type ForecourtKind = "crate" | "bucket" | "bloom" | "produce" | "table" | "board";
export type ForecourtShape = "box" | "cylinder" | "sphere";

export interface ForecourtPart {
  id: string;
  kind: ForecourtKind;
  shape: ForecourtShape;
  x: number;
  y: number;
  z: number;
  /** Across the pavement, up, and along the frontage. */
  width: number;
  height: number;
  depth: number;
  /** Roll about the avenue axis, radians. */
  roll: number;
  tint: string;
}

/** Top of the paving slab; a shop puts nothing out below this. */
const PAVEMENT_TOP = 0.15;
/**
 * Centre of the goods, measured off the wall. They hug the shopfront so the
 * middle of the pavement stays clear for people walking past.
 */
const STAND_OFF = 0.55;
/** The door needs a metre of clear pavement either side of the jamb. */
const DOOR_CLEARANCE = 1.05;

const FLOWERS = ["#c94f5a", "#e08a3c", "#d9c249", "#b45c9a", "#e6e0d2", "#a8483f"];
const PRODUCE = ["#c9702a", "#7f9c34", "#b8352f", "#d8a83a", "#5c7f3a"];
const BOOKS = ["#3f5d6b", "#7a4a3a", "#55603f", "#6d4b6a", "#8a7440"];
const WOOD = "#8a623e";

function clearOfDoor(z: number, doorZ: number, half: number): boolean {
  return Math.abs(z - doorZ) > DOOR_CLEARANCE + half;
}

/**
 * One shop's pavement display. Returned as primitives rather than as a model so
 * the whole street can be drawn as three instanced meshes.
 */
export function planForecourt(shop: Storefront, seed: number): ForecourtPart[] {
  const random = new Random(seed ^ 0x5f3a);
  const parts: ForecourtPart[] = [];
  const half = shop.width / 2;
  const xAt = (offset: number) => shop.wallX + shop.direction * offset;
  const kind = shop.style.kind;

  // A stand has to be on this shop's frontage and out of the doorway; if the
  // first candidate lands on the door it slides along the wall until it clears.
  const placeable = (z: number): boolean =>
    Math.abs(z - shop.centerZ) <= half - 0.7 && clearOfDoor(z, shop.doorZ, 0.45);
  const nudge = (z: number): number | null => {
    for (const shift of [0, 1.6, -1.6, 3.2, -3.2]) if (placeable(z + shift)) return z + shift;
    return null;
  };

  const slots: number[] = [];
  for (const end of [-1, 1] as const) {
    const z = nudge(shop.centerZ + end * (half - 0.85));
    if (z === null) continue;
    if (slots.some((existing) => Math.abs(existing - z) < 2.2)) continue;
    slots.push(z);
  }
  // A wide shop gets a third stand in the middle of the run.
  if (shop.width > 15) {
    const z = nudge(shop.centerZ + random.signed(1.2));
    if (z !== null && slots.every((existing) => Math.abs(existing - z) >= 2.4)) slots.push(z);
  }

  let index = 0;
  for (const z of slots) {
    const id = `${kind}-${seed}-${index++}`;
    const jitter = random.signed(0.25);
    const x = xAt(STAND_OFF + random.signed(0.05));
    const zz = z + jitter;

    if (kind === "florist") {
      const bucketHeight = 0.3;
      parts.push({
        id: `${id}-bucket`,
        kind: "bucket",
        shape: "cylinder",
        x,
        y: PAVEMENT_TOP + bucketHeight / 2,
        z: zz,
        width: 0.3,
        height: bucketHeight,
        depth: 0.3,
        roll: 0,
        tint: random.chance(0.5) ? "#7d8a80" : "#5f6b63",
      });
      const bunches = random.integer(2, 4);
      for (let i = 0; i < bunches; i++) {
        const angle = (i / bunches) * Math.PI * 2 + random.signed(0.4);
        parts.push({
          id: `${id}-bloom-${i}`,
          kind: "bloom",
          shape: "sphere",
          x: x + Math.cos(angle) * 0.07,
          y: PAVEMENT_TOP + bucketHeight + random.range(0.1, 0.2),
          z: zz + Math.sin(angle) * 0.07,
          width: random.range(0.18, 0.26),
          height: random.range(0.2, 0.3),
          depth: random.range(0.18, 0.26),
          roll: 0,
          tint: FLOWERS[random.integer(0, FLOWERS.length)],
        });
      }
    } else if (kind === "market") {
      const crates = random.integer(1, 3);
      for (let i = 0; i < crates; i++) {
        const y = PAVEMENT_TOP + 0.11 + i * 0.22;
        parts.push({
          id: `${id}-crate-${i}`,
          kind: "crate",
          shape: "box",
          x,
          y,
          z: zz + random.signed(0.08),
          width: 0.44,
          height: 0.2,
          depth: 0.38,
          roll: 0,
          tint: i === 0 ? WOOD : "#9a7350",
        });
        const fruit = random.integer(3, 5);
        for (let f = 0; f < fruit; f++) {
          parts.push({
            id: `${id}-produce-${i}-${f}`,
            kind: "produce",
            shape: "sphere",
            x: x + random.signed(0.14),
            y: y + 0.16,
            z: zz + random.signed(0.12),
            width: 0.15,
            height: 0.14,
            depth: 0.15,
            roll: 0,
            tint: PRODUCE[random.integer(0, PRODUCE.length)],
          });
        }
      }
    } else if (kind === "books") {
      // A trestle table with two towers of books on it.
      const top = PAVEMENT_TOP + 0.68;
      for (const end of [-1, 1] as const) {
        parts.push({
          id: `${id}-leg-${end}`,
          kind: "table",
          shape: "box",
          x,
          y: PAVEMENT_TOP + 0.33,
          z: zz + end * 0.34,
          width: 0.46,
          height: 0.66,
          depth: 0.05,
          roll: 0,
          tint: WOOD,
        });
      }
      parts.push({
        id: `${id}-table`,
        kind: "table",
        shape: "box",
        x,
        y: top,
        z: zz,
        width: 0.56,
        height: 0.05,
        depth: 0.84,
        roll: 0,
        tint: "#6f4c30",
      });
      for (let stack = 0; stack < 2; stack++) {
        const books = random.integer(2, 4);
        const zz2 = zz - 0.2 + stack * 0.4;
        for (let b = 0; b < books; b++) {
          parts.push({
            id: `${id}-book-${stack}-${b}`,
            kind: "table",
            shape: "box",
            x: x + random.signed(0.03),
            y: top + 0.05 + b * 0.045,
            z: zz2 + random.signed(0.02),
            width: 0.34 - b * 0.02,
            height: 0.04,
            depth: 0.26,
            roll: 0,
            tint: BOOKS[random.integer(0, BOOKS.length)],
          });
        }
      }
    } else {
      // An A-board: two leaves leaning together into an A-frame (/\) with a dark slate face and chalk header.
      const height = random.range(0.64, 0.78);
      const pitch = 0.19;
      for (const face of [-1, 1] as const) {
        parts.push({
          id: `${id}-board-${face}`,
          kind: "board",
          shape: "box",
          x: x + face * 0.068,
          y: PAVEMENT_TOP + height / 2,
          z: zz,
          width: 0.032,
          height,
          depth: 0.48,
          // +X leaf leans -X at top (+pitch around Z); -X leaf leans +X at top (-pitch around Z)
          roll: face * pitch,
          tint: "#6d5034",
        });
      }
      // Dark slate inset + chalk writing lines on the street-facing leaf
      const streetRoll = shop.direction * pitch;
      const slateY = height * 0.56;
      const slateOff = (slateY - height / 2) * Math.sin(pitch);
      parts.push({
        id: `${id}-slate`,
        kind: "board",
        shape: "box",
        x: x + shop.direction * (0.068 - slateOff + 0.017),
        y: PAVEMENT_TOP + slateY,
        z: zz,
        width: 0.008,
        height: height * 0.62,
        depth: 0.39,
        roll: streetRoll,
        tint: "#242c30",
      });
      for (let line = 0; line < 3; line++) {
        const lineY = height * (0.69 - line * 0.11);
        const lineOff = (lineY - height / 2) * Math.sin(pitch);
        parts.push({
          id: `${id}-chalk-${line}`,
          kind: "board",
          shape: "box",
          x: x + shop.direction * (0.068 - lineOff + 0.022),
          y: PAVEMENT_TOP + lineY,
          z: zz,
          width: 0.004,
          height: line === 0 ? 0.026 : 0.016,
          depth: line === 0 ? 0.28 : 0.22 - line * 0.03,
          roll: streetRoll,
          tint: line === 0 ? "#e8e1cc" : "#c8c2af",
        });
      }
    }
  }
  return parts;
}
