import type { ShopMaterial, StoreBox, StorePanel, Storefront } from "./layout.ts";
import { FIGURE, figureParts, placeFurniture, stoolParts } from "./furniture.ts";
import type { ForecourtPart } from "./forecourt.ts";
import type { InteriorFixture, InteriorShape } from "./interior.ts";

/**
 * One frontage in the city is dressed by hand.
 *
 * The procedural shops are honest but generic: a plinth, a pane, a sign and an
 * awning, repeated forty times. The first café on the boulevard is the one the
 * player walks past in the first ten seconds, so it gets the details a real
 * coffee shop has and the generator has no business inventing for every unit --
 * a painted stall riser with a brass kick, transom lights, gooseneck lamps over
 * the fascia, a mat at the door, an espresso bar with a machine, a pastry case,
 * stools and a chalk menu.
 *
 * Everything here is measured in the shop's own frame: `u` runs in from the
 * glass, `v` along the frontage from its centre, and the frontage itself is
 * built at `wallX + direction * offset`.
 */

/** Pavement a shop stands on; a part never goes below this. */
const PAVEMENT_TOP = 0.15;

/** Materials the shopfront painter knows: keep to these. */
const TIMBER: ShopMaterial = "awning-green";
const METAL: ShopMaterial = "brass";
const STONE: ShopMaterial = "stone";
const FRAME: ShopMaterial = "frame";

/**
 * Pick the shop to dress: the roomiest café you can walk into nearest the start
 * of the boulevard. It is deterministic, so the same shop is dressed every run.
 */
export function heroShopIndex(shops: readonly Storefront[]): number {
  let best = -1;
  let bestZ = -Infinity;
  for (let i = 0; i < shops.length; i++) {
    const shop = shops[i];
    if (!shop.walkIn) continue;
    if (shop.style.kind !== "cafe") continue;
    // The boulevard frontage, not a café down a side street.
    if (Math.abs(shop.wallX) > 14) continue;
    // Wide enough for a bar, a case and a row of stools.
    if (shop.width < 9) continue;
    if (shop.centerZ > bestZ) {
      bestZ = shop.centerZ;
      best = i;
    }
  }
  return best;
}

/** Glass runs of this frontage, recomputed the way the generator laid them out. */
function glassRuns(shop: Storefront): Array<[number, number]> {
  const inset = 0.135;
  const left = shop.centerZ - shop.width / 2;
  const right = shop.centerZ + shop.width / 2;
  const doorGap = 1.25 / 2 + 0.06;
  const runs: Array<[number, number]> = [];
  for (const [from, to] of [
    [left + inset, shop.doorZ - doorGap],
    [shop.doorZ + doorGap, right - inset],
  ] as const) {
    if (to - from >= 0.25) runs.push([from, to]);
  }
  return runs;
}

/** Dress the hero shop: same shop, with the frontage and the room finished. */
export function dressHeroShop(shop: Storefront): Storefront {
  // Ids are derived from the shop itself, so dressing it twice gives the same
  // street back.
  let counter = 0;
  const part = (
    parts: ForecourtPart[],
    kind: ForecourtPart["kind"],
    shape: ForecourtPart["shape"],
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    tint: string,
  ): void => {
    counter += 1;
    parts.push({
      id: `hero-${centerZ.toFixed(2)}-${counter}`,
      kind, shape, x, y, z, width, height, depth, roll: 0, tint,
    });
  };
  // The awning is re-covered in the café's own cloth: green and cream panels cut
  // to match the paint on the fascia, instead of the plain woven canvas the
  // generator hangs on every other shop.
  const boxes: StoreBox[] = shop.boxes.map((box) =>
    box.role === "awning" || box.role === "awning-bar" ? { ...box, material: "awning-hero" as const } : box,
  );
  const signWidth = Math.min(shop.width - 0.5, 8.2);
  const panels: StorePanel[] = shop.panels.map((panel) => {
    // The generic fascia becomes the hand-drawn one, a touch wider and standing
    // a centimetre proud of the board it replaces.
    if (panel.kind === "sign") {
      return {
        ...panel,
        kind: "hero-sign" as const,
        width: signWidth,
        // The canvas is drawn at 2048 x 160, so the board is cut to the same
        // 12.8 : 1 rather than stretching the lettering across a wider one.
        height: Math.min(0.66, signWidth / 12.8),
        x: panel.x + shop.direction * 0.012,
      };
    }
    // The hem under that awning is cut from the same two cloths.
    if (panel.kind === "valance") return { ...panel, kind: "hero-valance" as const };
    return panel;
  });
  const forecourt: ForecourtPart[] = [...shop.forecourt];
  // The generic café already wrote a menu on the back wall; this room gets its
  // own, drawn in more detail, so the generated one is dropped — two boards on
  // one wall advertising the same coffee was the first thing the render showed.
  const fixtures: InteriorFixture[] = shop.interior.fixtures.filter((piece) => piece.board !== "menu");
  const { centerZ, width, doorZ, wallX, direction } = shop;
  const xAt = (offset: number) => wallX + direction * offset;

  const box = (
    material: ShopMaterial,
    role: string,
    offset: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    pitch = 0,
  ): void => {
    if (w <= 0 || h <= 0 || d <= 0) return;
    boxes.push({ material, role, x: xAt(offset), y, z, width: w, height: h, depth: d, pitch });
  };

  // --- The frontage ---------------------------------------------------------
  // A stall riser: real shopfronts stand on a painted timber apron, and the
  // bare stone plinth read as a concrete kerb under a sheet of glass.
  box(TIMBER, "stall-riser", 0.31, 0.245, centerZ, 0.05, 0.39, width - 0.55);
  box(TIMBER, "stall-cap", 0.33, 0.455, centerZ, 0.09, 0.03, width - 0.5);
  box(METAL, "stall-kick", 0.345, 0.07, centerZ, 0.02, 0.06, width - 0.55);
  // Pilasters framing the shop, so the run of glass has jambs.
  for (const side of [-1, 1]) {
    box(TIMBER, "front-pilaster", 0.30, 1.55, centerZ + side * (width / 2 - 0.19), 0.06, 2.62, 0.34);
  }
  // Transom lights: a bar across each pane at 2.42 m, the way a glazier splits
  // a tall window instead of ordering a single 2.4 m sheet.
  for (const [from, to] of glassRuns(shop)) {
    box(FRAME, "transom", 0.215, 2.42, (from + to) / 2, 0.13, 0.05, to - from - 0.06);
  }
  // Gooseneck lamps over the fascia, the pair that makes a café read as one.
  for (const side of [-1, 1]) {
    const z = centerZ + side * (width / 2 - 1.5);
    box(FRAME, "lamp-arm", 0.30, 3.93, z, 0.46, 0.05, 0.05);
    box(FRAME, "lamp-neck", 0.51, 3.88, z, 0.05, 0.14, 0.05);
    box(METAL, "lamp-shade", 0.51, 3.78, z, 0.20, 0.10, 0.20);
    box(STONE, "lamp-base", 0.12, 3.96, z, 0.10, 0.10, 0.10);
  }
  // A stone cornice over the fascia, so the shop does not end in a raw edge
  // against the wall above it.
  box(STONE, "fascia-cornice", 0.14, 3.78, centerZ, 0.46, 0.10, width + 0.1);
  box(STONE, "fascia-drip", 0.32, 3.71, centerZ, 0.10, 0.05, width + 0.1);
  // Tie-backs: the awning canvas ends in cheeks rather than in mid-air.
  for (const side of [-1, 1]) {
    box(TIMBER, "awning-cheek", 0.52, 2.94, centerZ + side * (width / 2 - 0.24), 0.86, 0.30, 0.05, 0);
  }
  // A lantern on each pilaster: the pair you see switched on from down the street.
  for (const side of [-1, 1]) {
    const z = centerZ + side * (width / 2 - 0.19);
    box(FRAME, "lantern-bracket", 0.36, 2.62, z, 0.16, 0.04, 0.04);
    box(METAL, "lantern-body", 0.44, 2.48, z, 0.16, 0.24, 0.16);
    box(METAL, "lantern-cap", 0.44, 2.62, z, 0.20, 0.04, 0.20);
    box(METAL, "lantern-foot", 0.44, 2.35, z, 0.12, 0.03, 0.12);
  }
  // Brassware at the threshold: a stop for the leaf and a strip you cross.
  box(METAL, "door-stop", 0.05, 0.09, doorZ + 1.32, 0.10, 0.12, 0.06);
  box(METAL, "threshold-strip", 0.30, 0.155, doorZ, 0.16, 0.02, 1.22);
  // A mat at the door, lying on the pavement.
  box(TIMBER, "door-mat", 0.62, PAVEMENT_TOP + 0.015, doorZ, 0.92, 0.03, 1.36);
  // A brass finger plate where the open leaf rests against the window.
  box(METAL, "leaf-plate", -0.30, 1.18, doorZ + 1.06, 0.03, 0.26, 0.10);

  // --- Pavement -------------------------------------------------------------
  // Two planters flank the door: box hedging in a painted tub, kept clear of
  // the doorway so the way in stays walkable.
  // Both tubs sit on the glass side of the door, clear of the doorway and of
  // the A-board the generator already put at the end of the frontage.
  for (const z of [doorZ + 1.65, doorZ + 3.35]) {
    const x = xAt(0.56);
    part(forecourt, "bucket", "cylinder", x, PAVEMENT_TOP + 0.23, z, 0.42, 0.46, 0.42, "#7d6a52");
    part(forecourt, "bloom", "sphere", x, PAVEMENT_TOP + 0.62, z, 0.5, 0.42, 0.5, "#47603f");
    part(forecourt, "bloom", "sphere", x, PAVEMENT_TOP + 0.82, z, 0.34, 0.3, 0.34, "#53714a");
  }

  // Window boxes along the sill, geraniums and box, the way every café on a
  // seaside boulevard hangs something over its glass.
  const FOLIAGE = ["#4c6a48", "#5b7a4e", "#a8493f", "#c95e5e", "#4c6a48"];
  let bloom = 0;
  for (const [from, to] of glassRuns(shop)) {
    const length = Math.min(1.2, to - from - 0.3);
    if (length < 0.6) continue;
    const z = (from + to) / 2;
    part(forecourt, "crate", "box", xAt(0.42), 0.53, z, 0.26, 0.22, length, "#5f6b57");
    const count = Math.max(3, Math.round(length / 0.28));
    for (let i = 0; i < count; i++) {
      const at = z - length / 2 + 0.14 + i * ((length - 0.28) / Math.max(1, count - 1));
      part(forecourt, "bloom", "sphere", xAt(0.42), 0.70, at, 0.2, 0.18, 0.2, FOLIAGE[bloom++ % FOLIAGE.length]);
    }
  }

  // --- The room -------------------------------------------------------------
  const room = shop.interior;
  const floorY = room.floorY;
  const at = (u: number, v: number) => ({ x: wallX - direction * u, z: centerZ + v });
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
  ): void => {
    const { x, z } = at(u, v);
    fixtures.push({ shape, x, y, z, width: w, height: h, depth: d, yaw: 0, tint, solid: false, ...extra });
  };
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

  // The existing counter runs along v -4.0..-0.8 at u 3.25, its top at 1.19.
  const counterU = 3.25;
  const counterTop = floorY + 1.04;
  // Stone top, a touch proud of the timber carcase.
  place("box", counterU, counterTop + 0.035, -2.4, 0.70, 0.07, 3.34, "#c9c0ae");
  const barTop = counterTop + 0.07;
  // The counter front: vertical boards in two tones with a brass foot rail on
  // standoffs, the way a bar is built rather than cut from one slab.
  for (let i = 0; i < 14; i++) {
    const v = -4.0 + 0.12 + i * 0.24;
    place("box", counterU - 0.355, floorY + 0.55, v, 0.02, 0.86, 0.225, i % 2 ? "#8a6743" : "#7b5b3c");
  }
  place("box", counterU - 0.355, floorY + 0.115, -2.4, 0.03, 0.14, 3.3, "#4a3a2c");
  // A foot rail is a bar, not a post: the fixtures pivot about the vertical, so
  // it is cut as a long brass bar rather than a lying-down cylinder.
  place("box", counterU - 0.44, floorY + 0.245, -2.4, 0.05, 0.05, 3.2, "#b08c50");
  for (const v of [-3.9, -0.9]) {
    place("box", counterU - 0.40, floorY + 0.245, v, 0.02, 0.02, 0.14, "#8a6a3d");
    place("box", counterU - 0.36, floorY + 0.16, v, 0.10, 0.14, 0.05, "#8a6a3d");
  }
  // A brass edge along the bar top, so the stone reads as a fitted top.
  place("box", counterU - 0.355, counterTop + 0.06, -2.4, 0.02, 0.03, 3.32, "#b08c50");

  // Espresso machine: drip tray, body, group heads with their portafilters, the
  // steam wand, a gauge and cups warming on the rail. A grey box on a bar is a
  // shop that has never pulled a shot.
  place("box", counterU, barTop + 0.015, -3.05, 0.44, 0.03, 0.64, "#24282b");
  for (let i = 0; i < 6; i++) {
    place("box", counterU - 0.10, barTop + 0.035, -3.32 + i * 0.11, 0.24, 0.012, 0.02, "#3b4145");
  }
  place("box", counterU, barTop + 0.19, -3.05, 0.46, 0.31, 0.60, "#b3b9bd");
  place("box", counterU - 0.235, barTop + 0.185, -3.05, 0.03, 0.24, 0.56, "#2b3033");
  place("box", counterU, barTop + 0.355, -3.05, 0.40, 0.02, 0.56, "#9aa1a6");
  for (const v of [-3.21, -2.89]) {
    place("cylinder", counterU - 0.26, barTop + 0.115, v, 0.10, 0.09, 0.10, "#8d9499");
    place("box", counterU - 0.335, barTop + 0.075, v, 0.16, 0.035, 0.07, "#3a3f43");
    place("box", counterU - 0.435, barTop + 0.075, v, 0.10, 0.028, 0.03, "#20242a");
  }
  place("cylinder", counterU - 0.225, barTop + 0.215, -2.70, 0.055, 0.035, 0.055, "#d9dcdd");
  place("cylinder", counterU - 0.255, barTop + 0.13, -2.72, 0.022, 0.20, 0.022, "#c9ced1");
  for (let i = 0; i < 4; i++) {
    place("cylinder", counterU, barTop + 0.39, -3.24 + i * 0.11, 0.07, 0.07, 0.07, "#e6e1d4");
  }
  // Till and grinder, because a bar with only a machine on it is a museum.
  place("box", counterU, barTop + 0.11, -2.72, 0.28, 0.22, 0.34, "#2f3234");
  place("box", counterU - 0.13, barTop + 0.13, -2.72, 0.06, 0.05, 0.24, "#8f9aa3");
  place("cylinder", counterU, barTop + 0.15, -2.05, 0.24, 0.30, 0.24, "#3b3f42");
  place("cylinder", counterU, barTop + 0.31, -2.05, 0.10, 0.04, 0.10, "#8a9096");
  // Pastry case: a timber base, a stepped riser inside and real glazing — three
  // panes and a lid merged into the section's clear piece — with the bakes on
  // show through it. It used to be an opaque pale box, which read as a fridge
  // that had been switched off.
  const caseV = -1.35;
  place("box", counterU, barTop + 0.06, caseV, 0.56, 0.12, 1.10, "#6a4a34");
  place("box", counterU - 0.29, barTop + 0.135, caseV, 0.02, 0.035, 1.10, "#b08c50");
  place("box", counterU + 0.18, barTop + 0.20, caseV, 0.16, 0.16, 0.96, "#5c412c");
  place("box", counterU - 0.02, barTop + 0.29, caseV, 0.44, 0.025, 0.94, "#8a6743");
  const glassTop = barTop + 0.12 + 0.46;
  place("box", counterU - 0.28, barTop + 0.12 + 0.23, caseV, 0.02, 0.46, 1.02, "#dce9ea", { glass: true });
  for (const side of [-1, 1]) {
    place("box", counterU - 0.03, barTop + 0.12 + 0.23, caseV + side * 0.51, 0.52, 0.46, 0.02, "#dce9ea", { glass: true });
  }
  place("box", counterU - 0.03, glassTop + 0.01, caseV, 0.54, 0.02, 1.04, "#dce9ea", { glass: true });
  // Two rows of bakes under it: croissants, danishes and buns, none of them the
  // same size as its neighbour.
  const BAKES = ["#c08a4a", "#d9a45c", "#a9713c", "#8a5a34", "#e0b878"];
  for (let i = 0; i < 5; i++) {
    // Actual pastries in the case: a croissant is a swept tube, a danish a
    // folded square, a muffin a tin with a dome over it. They were ellipsoids.
    const lower = (["croissant", "danish", "muffin"] as const)[i % 3];
    place(lower, counterU - 0.03, barTop + 0.17, caseV - 0.40 + i * 0.20, 0.19, 0.11, 0.17, BAKES[i % BAKES.length]);
    const upper = (["danish", "muffin", "croissant"] as const)[i % 3];
    place(upper, counterU - 0.05, barTop + 0.33, caseV - 0.36 + i * 0.18, 0.17, 0.10, 0.15, BAKES[(i + 2) % BAKES.length]);
  }
  // Chalk menu on the back wall, in the band above the top shelf: hung lower it
  // disappeared behind the bags, which made the best sign in the room invisible.
  // The slate is a fixture like any other; the writing on it is one of the
  // painted boards, at 1.78 m wide it gets about 570 pixels per metre, so a
  // price is legible from the middle of the floor and the heading from the door.
  const board = room.depth;
  // A chalk ledge under the board with the sticks still on it: the board is
  // written by hand every morning, so the chalk lives where it is used.
  place("box", board - 0.08, 2.50, -2.4, 0.20, 0.04, 1.96, "#8a6f52");
  for (let i = 0; i < 3; i++) {
    place("box", board - 0.12, 2.53, -3.10 + i * 0.06, 0.012, 0.012, 0.085, i === 1 ? "#e9e2ce" : "#d8d0b8");
  }
  // Two slats of frame, then the slate panel itself, which carries the menu.
  place("box", board - 0.06, 2.74, -2.4, 0.06, 0.42, 1.92, "#23262b");
  place("box", board - 0.10, 2.74, -2.4, 0.09, 0.34, 1.78, "#2c3036", { board: "menu" });
  // The gantry behind the bar: one narrow shelf of cups, saucers and glasses
  // where the barista reaches for them, which is the clutter that makes a bar
  // look used rather than staged.
  // It hangs in the band between the two rows of bags, high enough to be seen
  // over the pastry case from the shop floor rather than only from the bar.
  const gantryU = 4.46;
  const gantryTop = 1.96;
  place("box", gantryU, gantryTop - 0.025, -3.3, 0.30, 0.05, 2.1, "#8a6f52");
  for (let i = 0; i < 3; i++) {
    place("cylinder", gantryU, gantryTop + 0.009 + i * 0.018, -4.18, 0.15, 0.016, 0.15, "#efe9db");
    place("cylinder", gantryU, gantryTop + 0.026 + i * 0.048, -3.94, 0.11, 0.046, 0.11, "#f2ece0");
  }
  for (let i = 0; i < 4; i++) {
    place("cylinder", gantryU + 0.02, gantryTop + 0.062, -3.58 + i * 0.13, 0.084, 0.124, 0.084, "#dce9ea", { glass: true });
  }
  // A jar of beans and a pair of bowls at the far end.
  place("cylinder", gantryU, gantryTop + 0.11, -2.86, 0.17, 0.22, 0.17, "#dce9ea", { glass: true });
  place("box", gantryU, gantryTop + 0.003, -2.86, 0.15, 0.10, 0.15, "#4a3527");
  place("cylinder", gantryU, gantryTop + 0.235, -2.86, 0.16, 0.03, 0.16, "#3a3f43");
  for (const v of [-2.52, -2.30]) {
    place("bowl", gantryU, gantryTop + 0.04, v, 0.19, 0.09, 0.19, "#e6dfcd");
  }
  // Brass brackets under the shelves: a plank screwed to a painted wall reads as
  // a shelf from three metres away, and a pair of brackets reads as joinery.
  for (const shelf of shop.interior.fixtures) {
    if (shelf.shape !== "box" || shelf.tint !== "#8a6f52") continue;
    if (shelf.height > 0.08 || shelf.width > 0.4) continue;
    const u = (wallX - shelf.x) * direction;
    const v = shelf.z - centerZ;
    const bottom = shelf.y - shelf.height / 2;
    for (const side of [-1, 1]) {
      place("box", u, bottom - 0.045, v + side * (shelf.depth / 2 - 0.14), 0.30, 0.09, 0.05, "#b08c50");
    }
    // A warm strip under the front lip of each shelf, so the bags on it are
    // lit from above instead of sitting in the shadow of the plank they stand
    // on. Drawn as light, not paint.
    place("box", u - shelf.width / 2 + 0.02, bottom - 0.006, v, 0.02, 0.008, shelf.depth - 0.14, "#c99a5c", { lit: true });
  }

  // The window bays get a cake on a brass stand under a glass cloche in place of
  // the three loose buns the generator leaves there: at eye height on the
  // street, a cloche says "bakery" faster than any sign.
  for (let i = fixtures.length - 1; i >= 0; i--) {
    const piece = fixtures[i];
    if (piece.shape === "sphere" && piece.tint === "#d8b070" && Math.abs(piece.z - centerZ) > 3.5) {
      fixtures.splice(i, 1);
    }
  }
  for (const side of [-1, 1]) {
    const v = side * 4.0;
    place("cylinder", 0.60, floorY + 0.79, v, 0.30, 0.03, 0.30, "#b08c50");
    place("cylinder", 0.60, floorY + 0.85, v, 0.06, 0.09, 0.06, "#b08c50");
    place("cylinder", 0.60, floorY + 0.905, v, 0.32, 0.02, 0.32, "#c9a05e");
    place("cylinder", 0.60, floorY + 0.965, v, 0.26, 0.10, 0.26, "#e2c79a");
    place("cylinder", 0.60, floorY + 1.03, v, 0.22, 0.03, 0.22, "#f4ede0");
    place("cylinder", 0.60, floorY + 1.095, v, 0.30, 0.10, 0.30, "#8a5a3f");
    place("cylinder", 0.60, floorY + 1.255, v, 0.34, 0.22, 0.34, "#dce9ea", { glass: true });
    // The knob on top of the cloche: a small brass ball, not a bun.
    place("sphere", 0.60, floorY + 1.385, v, 0.045, 0.045, 0.045, "#b08c50");
  }

  // Two towers of takeaway cups on the end of the bar, where you are handed one.
  for (const [v, height] of [[-3.58, 4], [-3.46, 3]] as const) {
    for (let i = 0; i < height; i++) {
      place("cylinder", counterU + 0.14, barTop + 0.028 + i * 0.055, v, 0.10, 0.055, 0.10, i === height - 1 ? "#e9e2ce" : "#f0ebe0");
    }
  }
  // Cups hanging over the bar on their own hooks.
  for (let i = 0; i < 4; i++) {
    const v = -3.30 + i * 0.34;
    place("cylinder", 2.55, 2.95, v, 0.02, 0.90, 0.02, "#2f3234");
    place("cylinder", 2.55, 2.42, v, 0.13, 0.13, 0.13, "#e6e1d4");
  }
  // Stools at the bar, none of them in the line you walk in on: the door is
  // off-centre on this frontage, and a stool in the doorway is furniture you
  // bump into every time you come back with a coffee.
  const doorV = doorZ - centerZ;
  const build = (piece: InteriorFixture) => fixtures.push(piece);
  for (const v of [-3.7, -1.5, -0.3]) {
    if (Math.abs(v - doorV) < 0.8) continue;
    // Four splayed legs, a brass foot ring and a jointed seat: the same stool
    // the window tables get, so the bar and the floor match.
    placeFurniture(stoolParts("#8a6743", "#2f3234", "#b08c50"), at, floorY, build, { u: 2.35, v });
  }
  // Odds and ends on the bar: a tip jar with coins in it, napkins in a holder
  // and the card reader, which is what a counter looks like when it is worked.
  const barprop = (
    shape: InteriorShape,
    u: number,
    v: number,
    w: number,
    h: number,
    d: number,
    tint: string,
    extra: Partial<InteriorFixture> = {},
  ) => place(shape, u, barTop + h / 2, v, w, h, d, tint, extra);
  barprop("cylinder", counterU + 0.14, -2.42, 0.13, 0.20, 0.13, "#d8e4e2", { glass: true });
  barprop("cylinder", counterU + 0.14, -2.42, 0.06, 0.06, 0.06, "#c8a24a");
  barprop("box", counterU + 0.12, -3.92, 0.16, 0.18, 0.15, "#4a3f38");
  barprop("box", counterU + 0.10, -3.92, 0.14, 0.12, 0.13, "#efe9db");
  barprop("box", counterU - 0.16, -2.30, 0.10, 0.09, 0.14, "#2c3033");

  // A pair of pots just inside the window, either side of the way in.
  for (const side of [-1, 1]) {
    const v = doorV + side * 1.45;
    stand("cylinder", 0.80, v, 0.27, 0.34, 0.27, "#8a5a3f", { solid: true });
    place("sphere", 0.80, floorY + 0.52, v, 0.34, 0.34, 0.34, "#4f7a3f");
    place("sphere", 0.80, floorY + 0.70, v, 0.22, 0.20, 0.22, "#5b8a4a");
  }
  // Two framed prints on the side walls of the seating area: a room this wide
  // has something hung in it, and the bare plaster read as unfinished from the
  // pavement.
  for (const side of [-1, 1]) {
    const v = side * 4.97;
    place("box", 2.30, floorY + 1.80, v, 0.54, 0.70, 0.06, "#3a332c");
    place("box", 2.30, floorY + 1.80, v - side * 0.038, 0.44, 0.58, 0.02, "#e9e1cf");
    place("box", 2.30, floorY + 1.90, v - side * 0.050, 0.30, 0.10, 0.01, "#8d6a4a");
  }

  // A jug of milk and a stack of saucers where the barista works.
  place("cylinder", counterU + 0.18, barTop + 0.10, -2.36, 0.11, 0.20, 0.11, "#eef1ee");
  for (let i = 0; i < 4; i++) {
    place("cylinder", counterU + 0.22, barTop + 0.015 + i * 0.022, -3.80, 0.15, 0.02, 0.15, "#efe9db");
  }

  // A bulkhead over the bar with three downlights in it: the shop has a ceiling
  // plane above the counter instead of one flat lid, and the lights are what
  // throws the counter into relief when the room light is low.
  place("box", 4.05, floorY + 3.07, -2.4, 1.05, 0.20, 3.2, "#6b5a49");
  place("box", 3.53, floorY + 2.99, -2.4, 0.04, 0.05, 3.2, "#d8cdb6");
  for (const v of [-3.5, -2.4, -1.3]) {
    place("cylinder", 3.6, floorY + 2.955, v, 0.16, 0.05, 0.16, "#b08c50");
    place("cylinder", 3.6, floorY + 2.92, v, 0.12, 0.02, 0.12, "#ffe6bd");
  }

  // The pool each pendant throws on the stone: a flat disc of light rather than
  // a real light, which costs nothing and shows the counter is lit from above.
  for (const v of [-3.55, -2.40, -1.25]) {
    place("cylinder", counterU + 0.02, barTop + 0.004, v, 0.62, 0.004, 0.62, "#f0c184", { lit: true });
    place("cylinder", counterU + 0.02, barTop + 0.003, v, 0.94, 0.003, 0.94, "#8a6a44", { lit: true });
  }

  // A bread basket at the far end of each window plinth, so the display is a
  // window of things rather than one object on a dark box.
  for (const side of [-1, 1]) {
    const v = side * 4.34;
    place("cylinder", 0.60, floorY + 0.67, v, 0.26, 0.10, 0.26, "#a0773f");
    place("cylinder", 0.60, floorY + 0.725, v, 0.22, 0.02, 0.22, "#8a6234");
    // A baguette lying across the basket with rolls either side of it.
    place("baguette", 0.60, floorY + 0.775, v, 0.30, 0.075, 0.08, "#c49a58");
    for (const dv of [-0.075, 0.075]) {
      place("muffin", 0.60, floorY + 0.785, v + dv, 0.11, 0.10, 0.11, "#c08a4a");
    }
  }

  // A bench along the window wall, under the print: one round table and a
  // couple of stools seat two, and a coffee shop on a boulevard seats four.
  place("box", 2.30, floorY + 0.21, 4.45, 0.45, 0.42, 1.10, "#6a5741");
  place("box", 2.30, floorY + 0.47, 4.45, 0.46, 0.10, 1.12, "#8a5a3f");
  place("box", 2.30, floorY + 0.62, 4.93, 0.45, 0.55, 0.09, "#5f4e3e");
  for (const [v, tint] of [[4.18, "#c9b48a"], [4.74, "#a8563f"]] as const) {
    place("box", 2.30, floorY + 0.60, v, 0.40, 0.16, 0.26, tint);
  }

  // A runner along the bar: a strip of dark floor under the stools, where a
  // thousand feet have stood, which also stops the oak running dead straight
  // into the counter.
  place("box", 2.62, floorY + 0.008, -2.35, 0.98, 0.016, 3.15, "#4a3f38");
  place("box", 2.62, floorY + 0.013, -3.86, 0.98, 0.006, 0.05, "#8a6a4a");

  // Every table in the room is set for someone: a saucer and a cup on one side,
  // a stem in a bottle on the other. Empty tables read as a shop that is shut.
  // The tables are found rather than assumed, because the generator puts one on
  // one side of the frontage and stools on the other.
  for (const table of shop.interior.fixtures) {
    if (table.shape !== "cylinder" || table.width < 0.6 || table.height > 0.08) continue;
    if (Math.abs(table.y - (floorY + 0.95)) > 0.12) continue;
    const u = (wallX - table.x) * direction;
    const v = table.z - centerZ;
    const top = table.y + table.height / 2;
    place("cylinder", u - 0.02, top + 0.01, v - 0.16, 0.14, 0.02, 0.14, "#efe9db");
    place("cylinder", u - 0.02, top + 0.05, v - 0.16, 0.09, 0.06, 0.09, "#f2ece0");
    place("cylinder", u + 0.02, top + 0.09, v + 0.14, 0.11, 0.18, 0.11, "#3f5a49");
    place("cylinder", u + 0.02, top + 0.24, v + 0.14, 0.02, 0.12, 0.02, "#4f7a3f");
    place("sphere", u + 0.02, top + 0.33, v + 0.14, 0.07, 0.06, 0.07, "#d9a45c");
  }

  // Ceiling joists across the room: four dark beams under the plaster, which is
  // what a shop fitted into an old building has, and what stops the ceiling
  // reading as a flat lid when you look up from the bar.
  for (const u of [1.15, 2.15, 3.15, 4.15]) {
    place("box", u, floorY + 3.34, 0, 0.12, 0.12, width - 0.9, "#5a4b3c");
  }

  // The barista's kit where he works: a folded towel behind the machine, a
  // tamper and a scale on the back of the bar. Small, and the difference
  // between a counter that is used and one that is photographed.
  place("box", counterU + 0.30, barTop + 0.03, -3.05, 0.22, 0.06, 0.30, "#e4dccb");
  place("box", counterU + 0.30, barTop + 0.075, -3.05, 0.20, 0.03, 0.26, "#cfc6ae");
  place("cylinder", counterU + 0.26, barTop + 0.045, -2.58, 0.075, 0.09, 0.075, "#8f9aa3");
  place("cylinder", counterU + 0.26, barTop + 0.115, -2.58, 0.028, 0.05, 0.028, "#2b3033");
  place("box", counterU + 0.28, barTop + 0.035, -2.34, 0.20, 0.07, 0.20, "#3a3f43");
  place("box", counterU + 0.28, barTop + 0.075, -2.34, 0.15, 0.012, 0.15, "#c9ced1");

  // Three brass pendants over the bar. The shop's own lamps sit up in the
  // ceiling plane, so the stone top read as a flat grey band; light hanging
  // within arm's reach of the counter is what makes a bar look lit.
  for (const v of [-3.55, -2.40, -1.25]) {
    place("cylinder", counterU + 0.02, 2.72, v, 0.024, 0.94, 0.024, "#2f3234");
    place("cylinder", counterU + 0.02, 2.20, v, 0.30, 0.16, 0.30, "#b08c50");
    place("cylinder", counterU + 0.02, 2.115, v, 0.26, 0.02, 0.26, "#e8d3a6");
    // The bulb is inside the shade, not hanging out of it: a bright sphere in
    // the open read as an orange ball floating over the counter.
    place("sphere", counterU + 0.02, 2.145, v, 0.085, 0.07, 0.085, "#ffe6bd", { lit: true });
  }

  // The barista. A bar with a machine on it and nobody behind it is a display
  // case; one figure in a shop apron, turned to the door, is what makes the
  // room read as working from across the street.
  //
  // He is a lofted figure rather than a stack of boxes: a torso with a waist,
  // arms and legs as tapered limbs, a jawed head with ears and hair, a cap and
  // an apron tied at the waist. He stands on the far side of the bar, turned
  // three-quarters towards the door, with his hands where the machine is.
  const personU = 4.0;
  const personV = -2.62;
  placeFurniture(
    figureParts({
      skin: "#c08a63",
      shirt: "#efe9db",
      apron: "#2c4a3c",
      trousers: "#33383d",
      shoes: "#232628",
      hair: "#3b2b22",
      cap: "#2f4a35",
      withApron: true,
    }),
    at,
    floorY,
    (piece) => fixtures.push(piece),
    { u: personU, v: personV },
  );
  // A folded towel over the shoulder, which is what a bar apron is wiped on.
  place("box", personU, floorY + 1.36, personV + 0.16, 0.16, 0.05, 0.18, "#dfd7c4");
  place("box", personU, floorY + 1.33, personV + 0.16, 0.14, 0.02, 0.16, "#c9bfa8");
  // A short beard along the jaw and a moustache over the lip, laid on the
  // face rather than floating in front of it. A clean sphere across the middle
  // of the head was the first thing this figure got wrong.
  place("sphere", personU - 0.052, floorY + FIGURE.chin + 0.018, personV, 0.055, 0.05, 0.115, "#3b2b22");
  place("box", personU - 0.098, floorY + FIGURE.chin + 0.062, personV, 0.014, 0.012, 0.062, "#3b2b22");
  for (const side of [-1, 1]) {
    place("sphere", personU - 0.028, floorY + FIGURE.chin + 0.07, personV + side * 0.062, 0.05, 0.085, 0.03, "#3b2b22");
  }
  // A cup on the bar in front of him: he is making something.
  place("mug", counterU, barTop + 0.05, -3.92, 0.10, 0.10, 0.10, "#efe9db");

  // An "open" board hung in the window on a cord, at eye height over the sill —
  // the one board that is meant to be read from the pavement.
  place("cylinder", 0.62, 2.945, -0.55, 0.02, 0.91, 0.02, "#2f3234");
  place("box", 0.62, 2.32, -0.55, 0.05, 0.34, 0.56, "#23262b", { board: "open" });
  // A plant in the corner and a mat inside the door.
  stand("cylinder", 4.15, 4.30, 0.34, 0.40, 0.34, "#8a5a3f", { solid: true });
  place("sphere", 4.15, floorY + 0.40 + 0.21, 4.30, 0.52, 0.46, 0.52, "#4c6a48");
  place("box", 1.20, floorY + 0.015, -1.40, 1.70, 0.02, 1.20, "#4a3f38");

  return {
    ...shop,
    boxes,
    panels,
    forecourt,
    interior: { ...room, fixtures },
  };
}
