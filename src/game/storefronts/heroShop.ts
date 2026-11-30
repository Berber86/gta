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
    // The hem under that awning is cut from the same two cloths.
    if (panel.kind === "valance") return { ...panel, kind: "hero-valance" as const };
    return panel;
  });
  const forecourt: ForecourtPart[] = [...shop.forecourt];
  const fixtures: InteriorFixture[] = [...shop.interior.fixtures];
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
    solid = false,
  ): void => {
    const { x, z } = at(u, v);
    fixtures.push({ shape, x, y, z, width: w, height: h, depth: d, yaw: 0, tint, solid });
  };
  const stand = (shape: InteriorShape, u: number, v: number, w: number, h: number, d: number, tint: string, solid = false) =>
    place(shape, u, floorY + h / 2, v, w, h, d, tint, solid);

  // The existing counter runs along v -4.0..-0.8 at u 3.25, its top at 1.19.
  const counterU = 3.25;
  const counterTop = floorY + 1.04;
  // Stone top, a touch proud of the timber carcase.
  place("box", counterU, counterTop + 0.035, -2.4, 0.70, 0.07, 3.34, "#c9c0ae");
  const barTop = counterTop + 0.07;
  // Espresso machine: body, front fascia, group heads, cups.
  place("box", counterU, barTop + 0.16, -3.05, 0.50, 0.32, 0.62, "#8a9096");
  place("box", counterU - 0.24, barTop + 0.15, -3.05, 0.04, 0.24, 0.56, "#5c6167");
  for (const v of [-3.20, -2.90]) {
    place("cylinder", counterU - 0.27, barTop + 0.06, v, 0.09, 0.10, 0.09, "#3f4449");
    place("cylinder", counterU - 0.27, barTop + 0.15, v, 0.05, 0.08, 0.05, "#2b2f33");
  }
  for (let i = 0; i < 4; i++) {
    place("cylinder", counterU, barTop + 0.36, -3.24 + i * 0.11, 0.07, 0.07, 0.07, "#e6e1d4");
  }
  // Till and grinder, because a bar with only a machine on it is a museum.
  place("box", counterU, barTop + 0.11, -2.72, 0.28, 0.22, 0.34, "#2f3234");
  place("box", counterU - 0.13, barTop + 0.13, -2.72, 0.06, 0.05, 0.24, "#8f9aa3");
  place("cylinder", counterU, barTop + 0.15, -2.05, 0.24, 0.30, 0.24, "#3b3f42");
  place("cylinder", counterU, barTop + 0.31, -2.05, 0.10, 0.04, 0.10, "#8a9096");
  // Pastry case: timber base, glass body, two rows of bakes.
  place("box", counterU, barTop + 0.06, -1.35, 0.56, 0.12, 1.10, "#6a4a34");
  place("box", counterU, barTop + 0.35, -1.35, 0.50, 0.46, 1.02, "#dfe4e4");
  for (let i = 0; i < 4; i++) {
    place("box", counterU, barTop + 0.14, -1.72 + i * 0.24, 0.16, 0.08, 0.16, "#c9903f");
    place("box", counterU, barTop + 0.44, -1.72 + i * 0.24, 0.16, 0.08, 0.16, "#d8a45a");
  }
  // Chalk menu on the back wall, above the shelving and the painted band.
  place("box", room.depth - 0.06, 2.55, -2.4, 0.06, 0.78, 1.66, "#23262b");
  place("box", room.depth - 0.10, 2.55, -2.4, 0.08, 0.66, 1.50, "#2c3036");
  for (let line = 0; line < 6; line++) {
    place("box", room.depth - 0.12, 2.78 - line * 0.09, -2.4, 0.10, 0.028, 1.1 - (line % 3) * 0.18, "#cfc6ae");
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
  for (const v of [-3.7, -1.5, -0.3]) {
    if (Math.abs(v - doorV) < 0.8) continue;
    stand("cylinder", 2.35, v, 0.07, 0.66, 0.07, "#2f3234", true);
    place("cylinder", 2.35, floorY + 0.70, v, 0.34, 0.07, 0.34, "#7d5f42", true);
  }
  // The barista. A bar with a machine on it and nobody behind it is a display
  // case; one figure in a shop apron, turned to the door, is what makes the
  // room read as working from across the street.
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
  ): void => place(shape, u, floorY + y, v, w, h, d, tint);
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
  body("cylinder", counterU, barTop - floorY + 0.05, -3.92, 0.09, 0.10, 0.09, "#efe9db");

  // An "open" board hung in the window on a cord, at eye height over the sill.
  place("cylinder", 0.62, 2.945, -0.55, 0.02, 0.91, 0.02, "#2f3234");
  place("box", 0.62, 2.32, -0.55, 0.05, 0.34, 0.56, "#23262b");
  for (let line = 0; line < 3; line++) {
    place("box", 0.60, 2.40 - line * 0.08, -0.55, 0.06, 0.025, 0.34 - line * 0.06, "#e6e1d4");
  }
  // A plant in the corner and a mat inside the door.
  stand("cylinder", 4.15, 4.30, 0.34, 0.40, 0.34, "#8a5a3f", true);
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
