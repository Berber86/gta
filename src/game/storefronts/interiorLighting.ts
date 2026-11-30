import * as THREE from "three";
import type { ShopKind } from "./layout.ts";
import type { InteriorRoom } from "./interior";

/**
 * Baked light for a shop interior.
 *
 * The scene lights a room with a single point light and no shadows, so every
 * surface came out evenly lit: the floor ran into the walls with no darkening,
 * the corner behind the counter was as bright as the middle of the room, and
 * the stock looked drawn on rather than standing in a space. That flatness is
 * most of the difference between a room and a picture of one.
 *
 * The shading is computed once, per vertex, while a section is tessellated — a
 * few hundred thousand multiply-adds that cost nothing at run time — and baked
 * into the vertex colours the section already carries. Nothing new is uploaded,
 * no material changes, and it works on the same merged meshes that make the
 * interiors cheap in the first place.
 *
 * Three things are baked:
 *
 *  - **Room occlusion.** A point gets darker the closer it is to a wall, the
 *    floor or the ceiling, which is what tells the eye how big a room is. The
 *    frontage is left out on purpose: that end is glass, and light comes in
 *    through it.
 *  - **Furniture occlusion.** The floor under the counter and the wall behind
 *    the shelving sit in the shade of the thing in front of them.
 *  - **Coloured light.** The pendants are warm and the window is cold, so the
 *    bar comes out amber and the front of the room cool blue — the colour
 *    split the reference screenshots live on.
 */

/** A point light the room really has, in world space. */
export interface RoomLight {
  x: number;
  y: number;
  z: number;
  /** Linear RGB. */
  colour: [number, number, number];
  /** Multiplier on the light at zero distance. */
  strength: number;
  /** Metres at which the light has fallen to nothing. */
  range: number;
  /** Told apart for the tests and the debug renderer. */
  kind: "lamp" | "lit" | "window";
}

/**
 * The height of everything standing in the room, sampled on a grid.
 *
 * Per-piece boxes were not enough: the counter is built from fourteen thin
 * boards and a slab, and no single one of them is large enough to cast a
 * shadow, so the floor under the bar came out as bright as the floor in front
 * of it. A height field does not care how a thing is built — it only knows how
 * tall the room is at each square metre — so a counter is a counter, a shelf is
 * a shelf, and the shade under both falls out of the same code.
 */
export interface HeightField {
  /** World corner the grid starts at, and the size of one cell in metres. */
  x0: number;
  z0: number;
  cell: number;
  cols: number;
  rows: number;
  /** Height above the floor at each cell's centre. */
  heights: Float32Array;
  /** Which way the frontage faces; the grid's x axis runs in from it. */
  direction: -1 | 1;
}

/** Everything the shading of one room needs, computed once. */
export interface LightingContext {
  room: InteriorRoom;
  lights: RoomLight[];
  field: HeightField;
  /** Metres from the frontage to the back wall. */
  depth: number;
  /** Half the room's width, for the side walls. */
  halfWidth: number;
  ceiling: number;
}

/**
 * How each trade is lit. A café burns filaments; a florist wants the street's
 * cold white on the flowers; a chemist is lit to look clinical, not cosy; a
 * tailor lights the cloth and nothing else. Six rooms that all glow the same
 * amber are six copies of one shop.
 */
export interface LightPreset {
  /** The colour of a lamp in this room. */
  filament: [number, number, number];
  /** How hard the lamps work. */
  lampStrength: number;
  /** Ambient in the room, as linear RGB. */
  ambient: [number, number, number];
  /** Daylight through the glass, and how much of it there is. */
  daylight: [number, number, number];
  daylightStrength: number;
  /** Small sources: a fridge, a neon sign, a bulb in a case. */
  litStrength: number;
}

/**
 * Filaments are warm, but a room lit by four of them is not a room lit by a
 * sodium lamp. The first pass at these presets used a filament of 1.0/0.78/0.50
 * and an ambient of 1.0/0.93/0.82 on top of it, and the two added: measured
 * against the reference interior, the plaster came out at R/B = 3.2 where the
 * same plaster in the reference sits at 1.6, and half the highlights in the
 * room were clipped. The saturation now comes from a *slightly* warm filament
 * against a *neutral* ambient, which is how a real window-lit café looks: warm
 * where a bulb is close, neutral where the glass wins.
 */
export const LIGHT_PRESETS: Record<ShopKind, LightPreset> = {
  cafe: {
    filament: [1.0, 0.86, 0.66],
    lampStrength: 0.52,
    ambient: [1.0, 0.98, 0.94],
    daylight: [0.82, 0.90, 1.0],
    daylightStrength: 0.5,
    litStrength: 0.22,
  },
  diner: {
    filament: [1.0, 0.88, 0.72],
    lampStrength: 0.54,
    ambient: [1.0, 0.99, 0.96],
    daylight: [0.86, 0.91, 1.0],
    daylightStrength: 0.46,
    litStrength: 0.24,
  },
  market: {
    filament: [1.0, 0.93, 0.82],
    lampStrength: 0.44,
    ambient: [1.0, 1.0, 0.98],
    daylight: [0.90, 0.94, 1.0],
    daylightStrength: 0.6,
    litStrength: 0.18,
  },
  books: {
    filament: [1.0, 0.86, 0.7],
    lampStrength: 0.46,
    ambient: [0.98, 0.95, 0.9],
    daylight: [0.84, 0.89, 0.97],
    daylightStrength: 0.38,
    litStrength: 0.16,
  },
  florist: {
    filament: [0.99, 0.93, 0.82],
    lampStrength: 0.34,
    ambient: [0.95, 0.99, 0.98],
    daylight: [0.88, 0.96, 1.0],
    daylightStrength: 0.84,
    litStrength: 0.14,
  },
  tailor: {
    filament: [1.0, 0.89, 0.74],
    lampStrength: 0.5,
    ambient: [0.99, 0.97, 0.94],
    daylight: [0.86, 0.91, 0.99],
    daylightStrength: 0.44,
    litStrength: 0.2,
  },
};

/** The preset a room is lit with; an unknown trade gets the neutral one. */
export function presetFor(room: InteriorRoom): LightPreset {
  return LIGHT_PRESETS[room.kind] ?? LIGHT_PRESETS.market;
}

/** Below this clamp a surface is black, above it the colour washes out. */
const MIN_SHADE = 0.42;
/**
 * The old clamp was 1.55, and a lit wall against a lamp could reach it: the
 * vertex colour multiplied the plaster texture by more than one, which is a
 * pixel that can no longer hold its hue. Clamping at 1.18 keeps the brightest
 * corner of a room inside the range the tone mapper was set up for.
 */
export const MAX_SHADE = 1.18;

/** How far a light reaches when the room does not say otherwise. */
const LAMP_RANGE = 4.6;
const LIT_RANGE = 2.2;
const WINDOW_RANGE_SCALE = 1.35;

/** The height field's resolution: a cell per 20 cm, plus a margin round the walls. */
const FIELD_CELL = 0.2;
const FIELD_MARGIN = 0.35;
/** How tall something has to be before it shades the floor beside it. */
const FIELD_MIN_HEIGHT = 0.16;
/**
 * Only furniture that stands on or near the floor goes into the field. Joists,
 * pendants, shelves and framed prints hang above it, and rasterising them would
 * fill the grid with a ceiling three metres high and put the whole room in its
 * own shade.
 */
const FIELD_MAX_BOTTOM = 1.35;
/** How dark the shade under something gets, and over what rise it fades in. */
const FIELD_SHADE = 0.30;
const FIELD_RISE = 0.42;

const clamp01 = (value: number): number => (value < 0 ? 0 : value > 1 ? 1 : value);
const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

/** Quadratic falloff to nothing at `range`, the way a room light behaves. */
export function falloff(distance: number, range: number): number {
  if (distance >= range) return 0;
  const t = 1 - distance / range;
  return t * t;
}

/**
 * Monotone falloff for occlusion: no shade right under, full shade at a wall.
 *
 * The lift off the floor used to stop at 0.78, so the one surface in the room
 * with no baked occlusion at all was still darkened by a fifth, and every wall
 * met every floor and ceiling in the same hard band. Going down to 0.62 and
 * easing the rise over a longer reach gives the rooms the soft gradient the
 * reference has, from a bright ceiling into a floor that sits in its own shade.
 */
export function roomTerm(distance: number, reach = 1.15): number {
  return 0.62 + 0.38 * smoothstep(0, reach * 1.15, Math.max(0, distance));
}

const hexCache = new Map<string, [number, number, number]>();
function rgb(hex: string): [number, number, number] {
  const cached = hexCache.get(hex);
  if (cached) return cached;
  const colour = new THREE.Color(hex);
  const value: [number, number, number] = [colour.r, colour.g, colour.b];
  hexCache.set(hex, value);
  return value;
}

/** How far into the room a world x sits, measured from the frontage. */
export function depthFromFrontage(room: InteriorRoom, x: number): number {
  return (room.centerX + room.direction * (room.depth / 2) - x) * room.direction;
}

/**
 * The lights a room has: the pendants hung in the plan, anything marked lit, and
 * the street coming in through the glass. The shop's own point light is not in
 * here — it moves with the player and is added by the scene, so this bakes only
 * what is part of the room.
 */
export function roomLights(room: InteriorRoom): RoomLight[] {
  const preset = presetFor(room);
  const lights: RoomLight[] = [];
  for (const lamp of room.lamps) {
    lights.push({
      x: lamp.x,
      y: lamp.y,
      z: lamp.z,
      colour: preset.filament,
      strength: preset.lampStrength,
      range: LAMP_RANGE,
      kind: "lamp",
    });
  }
  for (const piece of room.fixtures) {
    // A lit piece is a small source of its own colour: a neon sign, a fridge,
    // a bulb under a shade.
    if (!piece.lit) continue;
    const colour = rgb(piece.tint);
    const scale = Math.max(piece.width, piece.depth, piece.height);
    lights.push({
      x: piece.x,
      y: piece.y,
      z: piece.z,
      colour,
      strength: preset.litStrength + Math.min(0.3, scale * 0.25),
      range: LIT_RANGE,
      kind: "lit",
    });
  }
  // Daylight: one broad source standing at the shop window, so the front of the
  // room is cool and the back of it is not.
  lights.push({
    x: room.centerX + room.direction * (room.depth / 2 - 0.35),
    y: room.floorY + 1.75,
    z: room.centerZ,
    colour: preset.daylight,
    strength: preset.daylightStrength,
    range: room.depth * WINDOW_RANGE_SCALE + 1.4,
    kind: "window",
  });
  return lights;
}

/**
 * Rasterise the room's furniture into a height field, one cell per 20 cm.
 * Glass and anything lit are left out: a pane is not solid, and a bulb does not
 * cast the shade of a cabinet.
 */
export function buildHeightField(room: InteriorRoom): HeightField {
  const depth = room.depth + FIELD_MARGIN * 2;
  const width = room.width + FIELD_MARGIN * 2;
  const cols = Math.max(1, Math.ceil(depth / FIELD_CELL));
  const rows = Math.max(1, Math.ceil(width / FIELD_CELL));
  const cell = FIELD_CELL;
  const x0 = room.centerX + room.direction * (room.depth / 2) + (room.direction > 0 ? FIELD_MARGIN : -FIELD_MARGIN);
  const z0 = room.centerZ - width / 2;
  const heights = new Float32Array(cols * rows);

  const toCol = (x: number) => Math.floor(((room.direction > 0 ? x0 - x : x - x0) + 0) / cell);
  const toRow = (z: number) => Math.floor((z - z0) / cell);

  for (const piece of room.fixtures) {
    if (piece.glass || piece.lit) continue;
    if (piece.y - piece.height / 2 > room.floorY + FIELD_MAX_BOTTOM) continue;
    const top = piece.y + piece.height / 2 - room.floorY;
    if (top < FIELD_MIN_HEIGHT) continue;
    // The grid's x axis runs in from the frontage, and `direction` flips which
    // world x that is: for a shop facing the other way the two edges come out
    // the other way round. Taking them in the order they arrive left the loop
    // with a first cell past its last one, so *every* room on the far side of
    // the boulevard baked with an empty height field -- no furniture shade at
    // all, and a floor as bright under the counter as in front of it.
    const edgeA = Math.max(0, Math.min(cols - 1, toCol(piece.x + piece.width / 2)));
    const edgeB = Math.max(0, Math.min(cols - 1, toCol(piece.x - piece.width / 2)));
    const c0 = Math.min(edgeA, edgeB);
    const c1 = Math.max(edgeA, edgeB);
    const r0 = Math.max(0, Math.min(rows - 1, toRow(piece.z - piece.depth / 2)));
    const r1 = Math.max(0, Math.min(rows - 1, toRow(piece.z + piece.depth / 2)));
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        const index = row * cols + col;
        if (heights[index] < top) heights[index] = top;
      }
    }
  }
  return { x0, z0, cell, cols, rows, heights, direction: room.direction };
}

/** Bilinear sample of the height field, clamped to its edge. */
export function heightAt(field: HeightField, x: number, z: number): number {
  const direction = field.direction;
  const u = ((direction > 0 ? field.x0 - x : x - field.x0) / field.cell) - 0.5;
  const v = ((z - field.z0) / field.cell) - 0.5;
  const clamp = (value: number, max: number) => (value < 0 ? 0 : value > max ? max : value);
  const cu = clamp(u, field.cols - 1);
  const cv = clamp(v, field.rows - 1);
  const c0 = Math.floor(cu);
  const r0 = Math.floor(cv);
  const c1 = Math.min(field.cols - 1, c0 + 1);
  const r1 = Math.min(field.rows - 1, r0 + 1);
  const fx = cu - c0;
  const fz = cv - r0;
  const at = (col: number, row: number) => field.heights[row * field.cols + col];
  const top = at(c0, r0) * (1 - fx) + at(c1, r0) * fx;
  const bottom = at(c0, r1) * (1 - fx) + at(c1, r1) * fx;
  return top * (1 - fz) + bottom * fz;
}

/**
 * How much light reaches a point from the room's own furniture: nothing under a
 * counter, full light in the open.
 */
export function furnitureShade(field: HeightField, room: InteriorRoom, x: number, y: number, z: number): number {
  const rise = heightAt(field, x, z) - (y - room.floorY);
  if (rise <= 0) return 1;
  return 1 - FIELD_SHADE * smoothstep(0, FIELD_RISE, rise);
}

/** Bundle everything the shading of a room needs. */
export function lightingFor(room: InteriorRoom): LightingContext {
  return {
    room,
    lights: roomLights(room),
    field: buildHeightField(room),
    depth: room.depth,
    halfWidth: room.width / 2,
    ceiling: room.floorY + room.height,
  };
}

/**
 * How much of the room's light reaches a point: a product of the distance to
 * the four surfaces that block it. The frontage is deliberately missing, since
 * that end is a sheet of glass.
 */
export function occlusionAt(
  context: LightingContext,
  x: number,
  y: number,
  z: number,
  ny = 0,
  nx = 0,
  nz = 0,
): number {
  const { room, halfWidth, ceiling } = context;
  const into = depthFromFrontage(room, x);
  const lateral = Math.abs(z - room.centerZ);
  const aboveFloor = y - room.floorY;

  // A surface lying parallel to a wall is not in that wall's shadow — it is the
  // wall, or the shelving against it — so each wall shuts off for the surfaces
  // that face the same way it does.
  const againstBack = Math.abs(nx) > 0.5;
  const againstSide = Math.abs(nz) > 0.5;
  let shade = 1;
  if (!againstSide) shade *= roomTerm(halfWidth - lateral);
  if (!againstBack) shade *= roomTerm(room.depth - into);
  // The floor and the ceiling shade the walls that meet them, not themselves.
  const vertical = 1 - Math.min(1, Math.abs(ny));
  shade *= 1 - (1 - roomTerm(aboveFloor, 0.8)) * vertical;
  shade *= 1 - (1 - roomTerm(ceiling - y, 0.7)) * vertical;
  shade *= furnitureShade(context.field, context.room, x, y, z);
  return shade;
}

/**
 * The baked colour multiplier at a point with a surface normal. Ambient is
 * occluded; every light in the room is added on top, coloured and warm.
 */
export function shadeAt(
  context: LightingContext,
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
): [number, number, number] {
  const occlusion = occlusionAt(context, x, y, z, ny, nx, nz);
  const ambient = presetFor(context.room).ambient;
  let r = ambient[0] * occlusion;
  let g = ambient[1] * occlusion;
  let b = ambient[2] * occlusion;

  for (const light of context.lights) {
    const dx = light.x - x;
    const dy = light.y - y;
    const dz = light.z - z;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4;
    const fade = falloff(distance, light.range);
    if (fade <= 0) continue;
    const facing = (nx * dx + ny * dy + nz * dz) / distance;
    // Wrapped diffuse: a surface turned away from a lamp still catches a little
    // of the room, which keeps the back of the shelving from going flat black.
    const wrap = 0.22 + 0.78 * Math.max(0, facing);
    const gain = fade * wrap * light.strength;
    r += light.colour[0] * gain;
    g += light.colour[1] * gain;
    b += light.colour[2] * gain;
  }

  // Upward faces catch a little of the ceiling bounce, downward faces less.
  const bounce = ny * 0.05;
  r += bounce;
  g += bounce * 1.02;
  b += bounce * 1.08;

  return [
    Math.min(MAX_SHADE, Math.max(MIN_SHADE, r)),
    Math.min(MAX_SHADE, Math.max(MIN_SHADE, g)),
    Math.min(MAX_SHADE, Math.max(MIN_SHADE, b)),
  ];
}

/**
 * Multiply a built piece of the room by its own light, in place. The geometry
 * is already in world space by the time it gets here, which is what makes this
 * a loop over vertices rather than a second transform pass.
 */
export function bakeShading(geometry: THREE.BufferGeometry, context: LightingContext): number {
  const position = geometry.getAttribute("position");
  const colour = geometry.getAttribute("color");
  if (!position || !colour) return 0;
  const normal = geometry.getAttribute("normal");
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const nx = normal ? normal.getX(i) : 0;
    const ny = normal ? normal.getY(i) : 1;
    const nz = normal ? normal.getZ(i) : 0;
    const shade = shadeAt(context, x, y, z, nx, ny, nz);
    colour.setXYZ(i, colour.getX(i) * shade[0], colour.getY(i) * shade[1], colour.getZ(i) * shade[2]);
  }
  colour.needsUpdate = true;
  return position.count;
}

/** A one-line summary of a room's light, for the tests and the probe scripts. */
export function lightingSummary(room: InteriorRoom): string {
  const context = lightingFor(room);
  const kinds = context.lights.reduce<Record<string, number>>((all, light) => {
    all[light.kind] = (all[light.kind] ?? 0) + 1;
    return all;
  }, {});
  const parts = Object.entries(kinds).map(([kind, count]) => `${count} ${kind}`);
  const field = context.field;
  return `${parts.join(", ")}; height field ${field.cols}x${field.rows} at ${field.cell} m`;
}

/** Exported for the probe scripts: the tint a light of this kind carries. */
export function lightColours(room: InteriorRoom): { lamp: [number, number, number]; window: [number, number, number] } {
  const preset = presetFor(room);
  return { lamp: preset.filament, window: preset.daylight };
}

/**
 * The one real light that follows the player into a shop, as numbers rather
 * than as a React component, so a test can hold it to the baked lighting.
 *
 * The room's shading is already baked into the vertex colours: the pendants,
 * the window and the street's bounce are all in there. This light exists only
 * to keep the counter and the player from being perfectly flat when they stand
 * inside, so it has to *add* to the bake without lifting the room past it.
 *
 * It used to be intensity 28 + emission * 34 at a distance of 10 m, hung 0.62 m
 * under the ceiling over the middle of the room. At the café's bar top, 1.4 m
 * from the bulb, that is an irradiance of ~11 — several times what the sun
 * gives the pavement outside, which is why the machine, the cups and the
 * barista's apron were all clipped to white and the plaster went orange. The
 * numbers below put ~1.2 at the surface directly under the light, which reads
 * as a lamp in the room instead of a flashgun.
 */
export interface ShopLampResponse {
  /** Point-light intensity in three's physical units (candela). */
  intensity: number;
  /** Where the light stops reaching, in metres. */
  distance: number;
  /** Its colour; a shade warmer than the baked ambient, never amber. */
  colour: string;
}

export function shopLampResponse(emission: number): ShopLampResponse {
  const level = Math.min(1, Math.max(0, emission));
  return {
    intensity: 3.2 + level * 3.4,
    distance: 7.5,
    // #ffd7a3 was 255/215/163, an amber that pushed every lit surface towards
    // orange on its own. #ffe6c8 keeps the warmth and loses the cast.
    colour: "#ffe6c8",
  };
}

/**
 * What a piece is made of.
 *
 * Every piece in a shop used to go into one merged mesh with one material —
 * roughness 0.72, metalness 0.06 — which is the average of a brass tap, a
 * marble top, a stoneware cup and painted timber, and looks like none of them.
 * The espresso machine came out as a white plastic crate: at metalness 0.06 the
 * environment barely registers and the light from the room's one lamp wraps it
 * evenly, so a brushed-steel body reads exactly like a melamine box.
 *
 * The room is still four draw calls, not forty: the pieces are merged per
 * finish instead of all together, and a trade that has no brass in it does not
 * pay for a brass mesh at all.
 */
export type InteriorFinish = "matte" | "wood" | "metal" | "stone" | "porcelain";

/**
 * The tint a piece was planned with, mapped to what it is made of.
 *
 * The plans describe goods by colour, not by substance, so this table is the
 * one place that knows a cup is glazed and a foot rail is brass. Anything not
 * listed is painted matte, which is the safe default: a wrong finish is obvious
 * on a brass rail and invisible on a paper bag.
 */
export const FINISH_BY_TINT: Record<string, InteriorFinish> = {
  // Brass: rails, brackets, lamps, cake stands, taps.
  "#b08c50": "metal",
  "#c8a24a": "metal",
  "#8a6a3d": "metal",
  "#c9a05e": "metal",
  "#c4a26a": "metal",
  // Steel and dark metal: the machine, the grinder, the till, the stools.
  "#b3b9bd": "metal",
  "#9aa1a6": "metal",
  "#8d9499": "metal",
  "#d9dcdd": "metal",
  "#c9ced1": "metal",
  "#8f9aa3": "metal",
  "#2b3033": "metal",
  "#3b4145": "metal",
  "#20242a": "metal",
  "#2f3234": "metal",
  "#24282b": "metal",
  "#3a3f43": "metal",
  "#8a9096": "metal",
  "#3b3f42": "metal",
  // Stone: the bar top and the window plinths.
  "#c9c0ae": "stone",
  "#cabfa9": "stone",
  "#cbb083": "stone",
  // Glazed porcelain and glassware that is not drawn as glazing: cups,
  // saucers, jugs, plates, jars, the stacks of takeaway lids.
  "#e6e1d4": "porcelain",
  "#efe9db": "porcelain",
  "#f2ece0": "porcelain",
  "#f0ebe0": "porcelain",
  "#e9e2ce": "porcelain",
  "#e3d9c2": "porcelain",
  "#f4ede0": "porcelain",
  "#e6dfcd": "porcelain",
  "#e4dccb": "porcelain",
  "#cfc6ae": "porcelain",
  "#c9b48a": "porcelain",
  // Timber: counters, shelves, tabletops, seats, crate work.
  "#6a4a34": "wood",
  "#8a6743": "wood",
  "#7b5b3c": "wood",
  "#8a6f52": "wood",
  "#a07a4a": "wood",
  "#7d5f42": "wood",
  "#6a5741": "wood",
  "#5a4b3c": "wood",
  "#8a5a3f": "wood",
  "#4a3527": "wood",
  "#4a3a2c": "wood",
  "#8a6234": "wood",
  "#a0773f": "wood",
  "#5f4e3e": "wood",
  "#6b5238": "wood",
  "#6d5a44": "wood",
  "#6c4f36": "wood",
  "#5a4029": "wood",
  "#6f6a62": "wood",
  "#584434": "wood",
  "#8f6a46": "wood",
  "#8d8579": "wood",
  "#6d5a44 ": "wood",
};

/** The finish a piece in a room is drawn with. */
export function finishForTint(tint: string): InteriorFinish {
  return FINISH_BY_TINT[tint] ?? "matte";
}

/** Material parameters per finish, so the meshes and their look stay together. */
export const FINISH_MATERIALS: Record<InteriorFinish, { roughness: number; metalness: number }> = {
  // Painted plaster, paper bags, cloth, chalkboard frames: nearly diffuse.
  matte: { roughness: 0.88, metalness: 0 },
  // Varnished timber: a soft sheen along the grain, no metal.
  wood: { roughness: 0.6, metalness: 0 },
  // Brass and brushed steel.
  metal: { roughness: 0.3, metalness: 0.82 },
  // Honed stone: smooth, still a dielectric.
  stone: { roughness: 0.42, metalness: 0 },
  // Glazed porcelain and glassware: the shiniest thing in the room.
  porcelain: { roughness: 0.2, metalness: 0.04 },
};

/**
 * The light a walk-in shop throws into the street.
 *
 * The street's own light rig is the sun and a hemisphere, and neither knows
 * anything about a room behind a pane: a café you can walk into was as dark on
 * the pavement as a shuttered bay, so the one thing the reference's screenshot
 * does — a pool of warm light on the paving in front of an open door — did not
 * happen anywhere in the city. This is the spill, in numbers, so the amount it
 * throws follows the same emissive clock the interiors do.
 *
 * A point light at the opening, a metre above the pavement, is enough: with the
 * room's glass and its own bake already there, the light's job is only to put a
 * warm edge on the sill, the door plate and the pavement in front of them.
 */
export interface ShopSpillResponse {
  intensity: number;
  distance: number;
  colour: string;
}

export function shopSpillResponse(emission: number): ShopSpillResponse {
  const level = Math.min(1, Math.max(0, emission));
  return {
    // Daylight already spills; at night the room is the only light on the
    // pavement, so it climbs with the emissive clock but never to a floodlight.
    intensity: 2.2 + level * 9,
    distance: 6.5,
    colour: "#ffd9a8",
  };
}
