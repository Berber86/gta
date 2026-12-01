import type { ShopMaterial, StoreBox, StorePanel, Storefront } from "./layout.ts";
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
    // The hem under that awning is cut from the same two cloths and placed
    // flush at the front edge of the awning bar so the bar never smears across it.
    if (panel.kind === "valance") {
      return {
        ...panel,
        kind: "hero-valance" as const,
        x: panel.x + shop.direction * 0.082,
        y: panel.y + 0.016,
      };
    }
    if (panel.kind === "trade-blade") {
      return { ...panel, kind: "hero-blade" as const };
    }
    return panel;
  });
  const forecourt: ForecourtPart[] = [...shop.forecourt];
  // Drop the generic menu/open/card boards, overlapping generic floor rug,
  // counter-top appliances (replaced by bespoke Coast Coffee equipment), and
  // generic window-table props & chairs (replaced by sculpted bistro chairs).
  const fixtures: InteriorFixture[] = shop.interior.fixtures.filter((piece) => {
    if (piece.board === "menu" || piece.board === "open" || piece.board === "card") return false;
    if (piece.shape === "box" && piece.y < shop.interior.floorY + 0.02) return false;
    const u = (shop.wallX - piece.x) * shop.direction;
    const v = piece.z - shop.centerZ;
    if (u > 2.6 && piece.y > shop.interior.floorY + 1.05 && piece.y < 1.9 && v < -0.5) return false;
    if (u < 2.65 && (piece.y > shop.interior.floorY + 0.98 || piece.tint === "#5a422d" || piece.tint === "#2a2d30")) return false;
    if (u < 0.7 && piece.y > 2.4 && piece.tint === "#2f3234") return false;
    if (piece.shape === "cylinder" && piece.tint === "#4a3a2c") return false;
    return true;
  });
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
  place("box", counterU - 0.44, floorY + 0.245, -2.4, 0.05, 0.05, 3.2, "#c29a54", { finish: "metal" });
  for (const v of [-3.9, -0.9]) {
    place("box", counterU - 0.40, floorY + 0.245, v, 0.02, 0.02, 0.14, "#9d7942", { finish: "metal" });
    place("box", counterU - 0.36, floorY + 0.16, v, 0.10, 0.14, 0.05, "#9d7942", { finish: "metal" });
  }
  // A brass edge along the bar top, so the stone reads as a fitted top.
  place("box", counterU - 0.355, counterTop + 0.06, -2.4, 0.02, 0.03, 3.32, "#c29a54", { finish: "metal" });

  // Espresso machine: drip tray, brushed-chrome body, dual group heads with
  // brass-collared portafilters, steam wand, pressure gauge & cup warmer rail.
  place("box", counterU, barTop + 0.015, -3.05, 0.44, 0.03, 0.64, "#24282b", { finish: "metal" });
  for (let i = 0; i < 6; i++) {
    place("box", counterU - 0.10, barTop + 0.035, -3.32 + i * 0.11, 0.24, 0.012, 0.02, "#7e868c", { finish: "metal" });
  }
  place("box", counterU, barTop + 0.19, -3.05, 0.46, 0.31, 0.60, "#b3b9bd", { finish: "metal" });
  place("box", counterU - 0.235, barTop + 0.185, -3.05, 0.03, 0.24, 0.56, "#2b3033", { finish: "metal" });
  place("box", counterU, barTop + 0.355, -3.05, 0.40, 0.02, 0.56, "#c2c8cc", { finish: "metal" });
  for (const v of [-3.21, -2.89]) {
    place("cylinder", counterU - 0.26, barTop + 0.115, v, 0.10, 0.09, 0.10, "#b8bfc4", { finish: "metal" });
    place("box", counterU - 0.335, barTop + 0.075, v, 0.16, 0.035, 0.07, "#c29a54", { finish: "metal" });
    place("box", counterU - 0.435, barTop + 0.075, v, 0.10, 0.028, 0.03, "#20242a");
  }
  place("cylinder", counterU - 0.225, barTop + 0.215, -2.70, 0.055, 0.035, 0.055, "#d9dcdd", { finish: "metal" });
  place("cylinder", counterU - 0.255, barTop + 0.13, -2.72, 0.022, 0.20, 0.022, "#cfd5d8", { finish: "metal" });
  // Pressure dial perched on the left side of the espresso warmer deck
  place("cylinder", counterU - 0.14, barTop + 0.38, -2.84, 0.065, 0.03, 0.065, "#c29a54", { finish: "metal" });
  for (let i = 0; i < 4; i++) {
    place("cylinder", counterU, barTop + 0.39, -3.24 + i * 0.11, 0.07, 0.07, 0.07, "#f0ebe0");
  }
  // Till and espresso grinder with clear glass coffee-bean hopper
  place("box", counterU, barTop + 0.11, -2.72, 0.28, 0.22, 0.34, "#2f3234");
  place("box", counterU - 0.13, barTop + 0.13, -2.72, 0.06, 0.05, 0.24, "#8f9aa3");
  place("cylinder", counterU, barTop + 0.15, -2.05, 0.24, 0.30, 0.24, "#3b3f42", { finish: "metal" });
  place("cylinder", counterU, barTop + 0.31, -2.05, 0.11, 0.03, 0.11, "#b8bfc4", { finish: "metal" });
  place("cylinder", counterU, barTop + 0.405, -2.05, 0.20, 0.16, 0.20, "#dce9ea", { glass: true });
  place("cylinder", counterU, barTop + 0.38, -2.05, 0.16, 0.10, 0.16, "#3e2618");
  place("cylinder", counterU, barTop + 0.495, -2.05, 0.19, 0.02, 0.19, "#2d3135", { finish: "metal" });
  // Pastry case: walnut & brass base, slate riser, slim brass corner uprights,
  // and crystal-clear glazing showing golden baked pastries inside.
  const caseV = -1.35;
  place("box", counterU, barTop + 0.06, caseV, 0.56, 0.12, 1.10, "#6a4a34");
  place("box", counterU - 0.29, barTop + 0.135, caseV, 0.02, 0.035, 1.10, "#c29a54", { finish: "metal" });
  place("box", counterU + 0.18, barTop + 0.20, caseV, 0.16, 0.16, 0.96, "#5c412c");
  place("box", counterU - 0.02, barTop + 0.29, caseV, 0.44, 0.025, 0.94, "#36383a");
  place("box", counterU - 0.23, barTop + 0.295, caseV, 0.02, 0.02, 0.94, "#c29a54", { finish: "metal" });
  const glassTop = barTop + 0.12 + 0.46;
  place("box", counterU - 0.28, barTop + 0.12 + 0.23, caseV, 0.02, 0.46, 1.02, "#dce9ea", { glass: true });
  for (const side of [-1, 1]) {
    place("box", counterU - 0.03, barTop + 0.12 + 0.23, caseV + side * 0.51, 0.52, 0.46, 0.02, "#dce9ea", { glass: true });
    place("box", counterU - 0.28, barTop + 0.12 + 0.23, caseV + side * 0.51, 0.026, 0.46, 0.026, "#c29a54", { finish: "metal" });
  }
  place("box", counterU - 0.03, glassTop + 0.01, caseV, 0.54, 0.02, 1.04, "#dce9ea", { glass: true });
  // Two rows of bakes under it: croissants, danishes, muffins and glazed berry tartlets.
  const BAKES = ["#c08a4a", "#d9a45c", "#a9713c", "#8a5a34", "#e0b878"];
  for (let i = 0; i < 5; i++) {
    const lower = (["croissant", "danish", "muffin"] as const)[i % 3];
    place(lower, counterU - 0.03, barTop + 0.17, caseV - 0.40 + i * 0.20, 0.19, 0.11, 0.17, BAKES[i % BAKES.length]);
    const upper = (["danish", "muffin", "croissant"] as const)[i % 3];
    place(upper, counterU - 0.05, barTop + 0.33, caseV - 0.36 + i * 0.18, 0.17, 0.10, 0.15, BAKES[(i + 2) % BAKES.length]);
    // Glazed berry/cream patisserie domes perched on upper pastry trays
    place("sphere", counterU - 0.05, barTop + 0.39, caseV - 0.36 + i * 0.18, 0.075, 0.055, 0.075, i % 2 ? "#c44b48" : "#f2e7d0");
    if (i < 2) {
      place("sphere", counterU - 0.03, barTop + 0.23, caseV - 0.40 + i * 0.20, 0.07, 0.05, 0.07, "#d9a45c");
    }
  }
  // Chalk menu on the back wall, in the band above the top shelf, plus dark
  // walnut lower wainscot paneling and a brass picture-rail light over the slate.
  const board = room.depth;
  place("box", board - 0.025, floorY + 0.56, -2.4, 0.04, 1.12, 3.6, "#4a3220");
  place("box", board - 0.035, floorY + 1.13, -2.4, 0.055, 0.035, 3.64, "#c29a54", { finish: "metal" });
  place("box", board - 0.08, 2.50, -2.4, 0.20, 0.04, 1.96, "#8a6f52");
  for (let i = 0; i < 3; i++) {
    place("box", board - 0.12, 2.53, -3.10 + i * 0.06, 0.012, 0.012, 0.085, i === 1 ? "#e9e2ce" : "#d8d0b8");
  }
  // Two slats of frame, slate panel, and brass picture-rail lamp bar
  place("box", board - 0.06, 2.74, -2.4, 0.06, 0.42, 1.92, "#23262b");
  place("box", board - 0.10, 2.74, -2.4, 0.09, 0.34, 1.78, "#2c3036", { board: "menu" });
  place("box", board - 0.14, 3.01, -2.4, 0.14, 0.035, 1.15, "#c29a54", { finish: "metal" });
  place("box", board - 0.16, 2.985, -2.4, 0.06, 0.018, 1.05, "#ffe0a3", { lit: true });
  // The gantry behind the bar: one narrow shelf of cups, saucers and glasses
  // where the barista reaches for them, tucked cleanly between the wall shelves.
  const gantryU = 4.45;
  const gantryTop = 1.68;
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
      place("box", u, bottom - 0.045, v + side * (shelf.depth / 2 - 0.14), 0.30, 0.09, 0.05, "#c29a54", { finish: "metal" });
    }
    // Warm under-shelf light strip
    place("box", u - shelf.width / 2 + 0.02, bottom - 0.006, v, 0.02, 0.008, shelf.depth - 0.14, "#ffd79a", { lit: true });
  }

  // The window bays get a cake on a brass stand under a glass cloche in place of
  // the generic pastries the generator leaves there: at eye height on the
  // street, a cloche says "bakery" faster than any sign.
  for (let i = fixtures.length - 1; i >= 0; i--) {
    const piece = fixtures[i];
    const u = (wallX - piece.x) * direction;
    if (u < 0.9 && Math.abs(piece.z - centerZ) > 3.5 && piece.y > floorY + 0.63) {
      fixtures.splice(i, 1);
    }
  }
  for (const side of [-1, 1]) {
    const v = side * 4.0;
    place("cylinder", 0.60, floorY + 0.79, v, 0.30, 0.03, 0.30, "#c29a54", { finish: "metal" });
    place("cylinder", 0.60, floorY + 0.85, v, 0.06, 0.09, 0.06, "#c29a54", { finish: "metal" });
    place("cylinder", 0.60, floorY + 0.905, v, 0.32, 0.02, 0.32, "#d1aa62", { finish: "metal" });
    place("cylinder", 0.60, floorY + 0.965, v, 0.26, 0.10, 0.26, "#e2c79a");
    place("cylinder", 0.60, floorY + 1.03, v, 0.22, 0.03, 0.22, "#f4ede0");
    place("cylinder", 0.60, floorY + 1.095, v, 0.30, 0.10, 0.30, "#8a5a3f");
    place("cylinder", 0.60, floorY + 1.255, v, 0.34, 0.22, 0.34, "#dce9ea", { glass: true });
    place("sphere", 0.60, floorY + 1.39, v, 0.05, 0.05, 0.05, "#c29a54", { finish: "metal" });
  }

  // Two towers of takeaway cups on the end of the bar, where you are handed one.
  for (const [v, height] of [[-3.58, 4], [-3.46, 3]] as const) {
    for (let i = 0; i < height; i++) {
      place("cylinder", counterU + 0.14, barTop + 0.028 + i * 0.055, v, 0.10, 0.055, 0.10, i === height - 1 ? "#e9e2ce" : "#f0ebe0");
    }
  }
  // 4-legged bar stools with circular brass footrest rings & cognac-leather cushions.
  const doorV = doorZ - centerZ;
  for (const v of [-3.7, -1.5, -0.3]) {
    if (Math.abs(v - doorV) < 0.8) continue;
    stand("cylinder", 2.35, v, 0.04, 0.24, 0.04, "#2b2e31", { finish: "metal" });
    for (const [du, dv] of [[-0.12, -0.12], [0.12, -0.12], [-0.12, 0.12], [0.12, 0.12]] as const) {
      stand("cylinder", 2.35 + du, v + dv, 0.032, 0.66, 0.032, "#26292c", { solid: true, finish: "metal" });
    }
    place("cylinder", 2.35, floorY + 0.255, v, 0.30, 0.028, 0.30, "#c29a54", { finish: "metal" });
    place("cylinder", 2.35, floorY + 0.685, v, 0.36, 0.05, 0.36, "#5c3e27", { solid: true });
    place("cylinder", 2.35, floorY + 0.728, v, 0.33, 0.04, 0.33, "#8c4e2e");
  }
  // Sculpted bistro chairs replacing the stump cylinders around the window tables.
  const halfW = room.width / 2;
  for (const tableV of [halfW - 1.6, halfW - 3.7]) {
    for (const side of [-1, 1] as const) {
      const chairU = 1.75 + side * 0.68;
      // 4 slim dark wrought-iron legs
      for (const [du, dv] of [[-0.13, -0.13], [0.13, -0.13], [-0.13, 0.13], [0.13, 0.13]] as const) {
        stand("cylinder", chairU + du, tableV + dv, 0.028, 0.44, 0.028, "#24272a", { solid: true, finish: "metal" });
      }
      // Walnut seat + cognac cushion pad
      place("cylinder", chairU, floorY + 0.455, tableV, 0.38, 0.038, 0.38, "#6a472d", { solid: true });
      place("cylinder", chairU, floorY + 0.486, tableV, 0.33, 0.028, 0.33, "#8c4e2e");
      // Curved backrest uprights + walnut crest rail facing toward the table
      const backU = chairU + side * 0.165;
      for (const dv of [-0.11, 0.11]) {
        place("cylinder", backU, floorY + 0.66, tableV + dv, 0.026, 0.38, 0.026, "#24272a", { finish: "metal" });
      }
      place("box", backU, floorY + 0.80, tableV, 0.045, 0.14, 0.34, "#5c3e27");
    }
  }
  // Odds and ends on the bar: tip jar with coins, napkin holder, card reader,
  // and a freshly poured latte with crema on a small wooden board.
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
  barprop("cylinder", counterU + 0.14, -2.42, 0.06, 0.06, 0.06, "#c8a24a", { finish: "metal" });
  barprop("box", counterU + 0.12, -3.92, 0.16, 0.18, 0.15, "#4a3f38");
  barprop("box", counterU + 0.10, -3.92, 0.14, 0.12, 0.13, "#efe9db");
  barprop("box", counterU - 0.16, -2.30, 0.10, 0.09, 0.14, "#2c3033");
  barprop("box", counterU - 0.16, -3.52, 0.19, 0.018, 0.24, "#856241");
  place("cylinder", counterU - 0.16, barTop + 0.025, -3.52, 0.13, 0.015, 0.13, "#efe9db");
  place("mug", counterU - 0.16, barTop + 0.078, -3.52, 0.095, 0.09, 0.095, "#f3eee4");
  place("cylinder", counterU - 0.16, barTop + 0.118, -3.52, 0.072, 0.012, 0.072, "#a96d3c");
  // Ceramic creamer jug & espresso tamping mat beside the latte
  place("cylinder", counterU - 0.16, barTop + 0.055, -3.30, 0.068, 0.09, 0.068, "#f3eee4");
  place("box", counterU + 0.12, barTop + 0.008, -2.58, 0.18, 0.016, 0.22, "#24272a");

  // Layered botanical potted plants just inside the window, either side of the doorway.
  for (const side of [-1, 1]) {
    const v = doorV + side * 1.45;
    stand("cylinder", 0.80, v, 0.30, 0.34, 0.30, "#945a3d", { solid: true });
    place("cylinder", 0.80, floorY + 0.35, v, 0.25, 0.02, 0.25, "#3b2c20");
    place("cylinder", 0.80, floorY + 0.52, v, 0.045, 0.34, 0.045, "#594330");
    for (let i = 0; i < 6; i++) {
      const a = i * (Math.PI / 3);
      const yTier = floorY + 0.48 + (i % 3) * 0.08;
      place("box", 0.80 + Math.cos(a) * 0.08, yTier, v + Math.sin(a) * 0.08, 0.20, 0.032, 0.13, i % 2 ? "#446e3b" : "#568248", { yaw: a + 0.4 });
    }
    place("box", 0.80, floorY + 0.68, v, 0.17, 0.035, 0.14, "#679455", { yaw: 0.5 });
  }
  // Two framed prints on the side walls of the seating area.
  for (const side of [-1, 1]) {
    const v = side * 4.97;
    place("box", 2.30, floorY + 1.80, v, 0.54, 0.70, 0.06, "#3a332c");
    place("box", 2.30, floorY + 1.80, v - side * 0.038, 0.44, 0.58, 0.02, "#e9e1cf");
    place("box", 2.30, floorY + 1.90, v - side * 0.050, 0.30, 0.10, 0.01, "#8d6a4a");
  }

  // Stainless steel milk frothing pitcher and stack of saucers where the barista works.
  place("cylinder", counterU + 0.18, barTop + 0.10, -2.36, 0.11, 0.20, 0.11, "#cfd5d8", { finish: "metal" });
  for (let i = 0; i < 4; i++) {
    place("cylinder", counterU + 0.22, barTop + 0.015 + i * 0.022, -3.80, 0.15, 0.02, 0.15, "#efe9db");
  }

  // Bulkhead over the bar with recessed brass downlights.
  place("box", 4.05, floorY + 3.07, -2.4, 1.05, 0.20, 3.2, "#6b5a49");
  place("box", 3.53, floorY + 2.99, -2.4, 0.04, 0.05, 3.2, "#d8cdb6");
  for (const v of [-3.5, -2.4, -1.3]) {
    place("cylinder", 3.6, floorY + 2.955, v, 0.16, 0.05, 0.16, "#c29a54", { finish: "metal" });
    place("cylinder", 3.6, floorY + 2.92, v, 0.11, 0.02, 0.11, "#ffdfa8", { lit: true });
  }

  // A bread basket at the far end of each window plinth.
  for (const side of [-1, 1]) {
    const v = side * 4.34;
    place("cylinder", 0.60, floorY + 0.67, v, 0.26, 0.10, 0.26, "#a0773f");
    place("cylinder", 0.60, floorY + 0.725, v, 0.22, 0.02, 0.22, "#8a6234");
    place("baguette", 0.60, floorY + 0.775, v, 0.30, 0.075, 0.08, "#c49a58");
    for (const dv of [-0.075, 0.075]) {
      place("muffin", 0.60, floorY + 0.785, v + dv, 0.11, 0.10, 0.11, "#c08a4a");
    }
  }

  // A bench along the window wall, under the print.
  place("box", 2.30, floorY + 0.21, 4.45, 0.45, 0.42, 1.10, "#6a5741");
  place("box", 2.30, floorY + 0.47, 4.45, 0.46, 0.10, 1.12, "#8a5a3f");
  place("box", 2.30, floorY + 0.62, 4.93, 0.45, 0.55, 0.09, "#5f4e3e");
  for (const [v, tint] of [[4.18, "#c9b48a"], [4.74, "#a8563f"]] as const) {
    place("box", 2.30, floorY + 0.60, v, 0.40, 0.16, 0.26, tint);
  }

  // A runner along the bar under the stools.
  place("box", 2.62, floorY + 0.008, -2.35, 0.98, 0.016, 3.15, "#4a3f38");
  place("box", 2.62, floorY + 0.013, -3.86, 0.98, 0.006, 0.05, "#8a6a4a");

  // Table settings: saucer, cup, amber candle lantern, and bud vase with foliage.
  for (const table of shop.interior.fixtures) {
    if (table.shape !== "cylinder" || table.width < 0.6 || table.height > 0.08) continue;
    if (Math.abs(table.y - (floorY + 0.95)) > 0.12) continue;
    const u = (wallX - table.x) * direction;
    const v = table.z - centerZ;
    const top = table.y + table.height / 2;
    place("cylinder", u - 0.04, top + 0.01, v - 0.17, 0.14, 0.02, 0.14, "#efe9db");
    place("cylinder", u - 0.04, top + 0.05, v - 0.17, 0.09, 0.06, 0.09, "#f2ece0");
    // Amber glass candle lantern with warm flame core
    place("cylinder", u - 0.14, top + 0.012, v + 0.04, 0.10, 0.024, 0.10, "#c29a54", { finish: "metal" });
    place("cylinder", u - 0.14, top + 0.07, v + 0.04, 0.085, 0.10, 0.085, "#e6a45c", { glass: true });
    place("sphere", u - 0.14, top + 0.055, v + 0.04, 0.036, 0.045, 0.036, "#ffd27d", { lit: true });
    // Ceramic bud vase + botanical sprig
    place("cylinder", u + 0.12, top + 0.085, v + 0.15, 0.095, 0.17, 0.095, "#3f5a49");
    place("cylinder", u + 0.12, top + 0.22, v + 0.15, 0.018, 0.11, 0.018, "#4f7a3f");
    place("box", u + 0.14, top + 0.27, v + 0.15, 0.09, 0.018, 0.055, "#5d8c4b", { yaw: 0.5 });
    place("sphere", u + 0.12, top + 0.30, v + 0.15, 0.055, 0.05, 0.055, "#e2b25c");
  }

  // Ceiling joists across the room.
  for (const u of [1.15, 2.15, 3.15, 4.15]) {
    place("box", u, floorY + 3.34, 0, 0.12, 0.12, width - 0.9, "#4a3220");
  }

  // The barista's kit: folded towel, tamper, digital scale, gooseneck kettle & pour-over server.
  place("box", counterU + 0.30, barTop + 0.03, -3.05, 0.22, 0.06, 0.30, "#e4dccb");
  place("box", counterU + 0.30, barTop + 0.075, -3.05, 0.20, 0.03, 0.26, "#cfc6ae");
  place("cylinder", counterU + 0.26, barTop + 0.045, -2.58, 0.075, 0.09, 0.075, "#b8bfc4", { finish: "metal" });
  place("cylinder", counterU + 0.26, barTop + 0.115, -2.58, 0.028, 0.05, 0.028, "#2b3033");
  place("box", counterU + 0.28, barTop + 0.035, -2.34, 0.20, 0.07, 0.20, "#3a3f43");
  place("box", counterU + 0.28, barTop + 0.075, -2.34, 0.15, 0.012, 0.15, "#c9ced1", { finish: "metal" });
  // Brass gooseneck pour-over kettle & glass V60 server
  place("cylinder", counterU + 0.16, barTop + 0.07, -1.80, 0.13, 0.14, 0.13, "#c29a54", { finish: "metal" });
  place("cylinder", counterU + 0.16, barTop + 0.15, -1.80, 0.09, 0.025, 0.09, "#2b2f32", { finish: "metal" });
  place("cylinder", counterU - 0.12, barTop + 0.055, -1.80, 0.11, 0.11, 0.11, "#dce9ea", { glass: true });
  place("cylinder", counterU - 0.12, barTop + 0.035, -1.80, 0.09, 0.06, 0.09, "#3e2214");

  // Four brass-canopy & fluted-brass Edison pendants suspended evenly over the bar & pastry case.
  for (const v of [-3.70, -2.70, -1.70, -0.70]) {
    place("cylinder", counterU + 0.02, floorY + room.height - 0.015, v, 0.10, 0.03, 0.10, "#c29a54", { finish: "metal" });
    place("cylinder", counterU + 0.02, 2.90, v, 0.018, 1.26, 0.018, "#2a2825", { finish: "metal" });
    place("cylinder", counterU + 0.02, 2.27, v, 0.09, 0.07, 0.09, "#c29a54", { finish: "metal" });
    place("cylinder", counterU + 0.02, 2.21, v, 0.23, 0.05, 0.23, "#b89149", { finish: "metal" });
    place("cylinder", counterU + 0.02, 2.13, v, 0.19, 0.13, 0.19, "#f2e7d0", { glass: true });
    place("sphere", counterU + 0.02, 2.14, v, 0.068, 0.088, 0.068, "#ffd794", { lit: true });
  }

  // The barista behind the counter: logical fixtures keep collision/test
  // invariants intact while `role: "barista"` delegates rendering to HeroBarista.
  const personU = 3.98;
  const personV = -3.55;
  const SHIRT = "#e6dfcd";
  const APRON = "#2c4a3c";
  const TROUSER = "#33383d";
  const SKIN = "#c08a63";
  const HAIR = "#3b2b22";
  /** Height above the floor rather than above the pavement: a person, not stock. */
  const body = (
    shape: InteriorShape,
    u: number,
    y: number,
    v: number,
    w: number,
    h: number,
    d: number,
    tint: string,
  ): void => place(shape, u, floorY + y, v, w, h, d, tint, { role: "barista" });
  for (const side of [-1, 1]) {
    body("box", personU - 0.03, 0.045, personV + side * 0.11, 0.27, 0.09, 0.12, "#24272a");
    body("box", personU, 0.45, personV + side * 0.11, 0.15, 0.72, 0.13, TROUSER);
    body("box", personU, 1.11, personV + side * 0.27, 0.12, 0.46, 0.11, SHIRT);
    body("sphere", personU - 0.01, 0.86, personV + side * 0.27, 0.10, 0.10, 0.10, SKIN);
  }
  body("box", personU, 1.085, personV, 0.26, 0.55, 0.42, SHIRT);
  body("box", personU - 0.14, 1.13, personV, 0.02, 0.62, 0.36, APRON);
  body("box", personU - 0.14, 1.42, personV, 0.02, 0.04, 0.10, APRON);
  body("cylinder", personU, 1.40, personV, 0.09, 0.09, 0.09, SKIN);
  body("sphere", personU, 1.55, personV, 0.23, 0.24, 0.23, SKIN);
  body("sphere", personU + 0.03, 1.59, personV, 0.245, 0.20, 0.245, HAIR);
  body("box", personU, 1.665, personV, 0.26, 0.05, 0.26, APRON);
  // A cup on the bar in front of him: he is making something.
  place("mug", counterU, barTop + 0.05, -3.92, 0.10, 0.10, 0.10, "#efe9db");

  // An "open" board hung in the window on a cord, at eye height over the sill.
  place("cylinder", 0.62, 2.945, -0.55, 0.02, 0.91, 0.02, "#2f3234", { finish: "metal" });
  place("box", 0.62, 2.32, -0.55, 0.05, 0.34, 0.56, "#23262b", { board: "open" });
  // Layered corner indoor plant and welcome mat inside the door.
  stand("cylinder", 4.15, 4.30, 0.36, 0.40, 0.36, "#945a3d", { solid: true });
  place("cylinder", 4.15, floorY + 0.41, 4.30, 0.30, 0.02, 0.30, "#3b2c20");
  place("cylinder", 4.15, floorY + 0.62, 4.30, 0.055, 0.42, 0.055, "#594330");
  for (let i = 0; i < 8; i++) {
    const a = i * (Math.PI / 4);
    const yTier = floorY + 0.56 + (i % 3) * 0.10;
    place("box", 4.15 + Math.cos(a) * 0.11, yTier, 4.30 + Math.sin(a) * 0.11, 0.26, 0.036, 0.16, i % 2 ? "#426c38" : "#568248", { yaw: a + 0.35 });
  }
  place("box", 4.15, floorY + 0.82, 4.30, 0.20, 0.038, 0.17, "#679455", { yaw: 0.4 });
  place("box", 1.20, floorY + 0.015, -1.40, 1.70, 0.02, 1.20, "#4a3f38");

  const baristaPos = at(personU, personV);

  return {
    ...shop,
    boxes,
    panels,
    forecourt,
    interior: {
      ...room,
      fixtures,
      shopkeeper: undefined,
      barista: {
        x: baristaPos.x,
        y: floorY,
        z: baristaPos.z,
        yaw: (direction * Math.PI) / 2,
      },
    },
  };
}
