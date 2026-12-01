import test from "node:test";
import assert from "node:assert/strict";
import {
  SHOP_SIGNS,
  SHOP_STYLES,
  batchStorefronts,
  createStorefront,
  shopDoorline,
  signIndexFor,
  storefrontSeed,
  streetFacingWall,
} from "../src/game/storefronts/layout.ts";
import { createBuildingLots } from "../src/game/composition/districts.ts";
import { dressHeroShop, heroShopIndex } from "../src/game/storefronts/heroShop.ts";
import type { BuildingInput } from "../src/game/architecture/design.ts";
import { PANEL_PROUD } from "../src/game/architecture/facadeGeometry.ts";
import { FRONTAGE_DEPTH } from "../src/game/storefronts/layout.ts";
import { SIDE_STREETS } from "../src/game/world.ts";

function building(side: -1 | 1, z = -50, width = 18): BuildingInput {
  const depth = 16;
  return { x: side * (11.3 + depth / 2), z, w: width, d: depth, h: 16, v: 1 };
}

test("stores are limited to facades close to an avenue", () => {
  assert.deepEqual(streetFacingWall(building(1)), { wallX: 11.3, direction: -1, road: 0 });
  assert.deepEqual(streetFacingWall(building(-1)), { wallX: -11.3, direction: 1, road: 0 });
  assert.equal(streetFacingWall({ ...building(1), x: 48 }), null);
  assert.equal(streetFacingWall({ ...building(1), x: 9 }), null);
  assert.equal(streetFacingWall({ ...building(1), w: 7.9 }), null);
  assert.equal(streetFacingWall({ ...building(1), z: NaN }), null);
});

test("nearest avenue orientation works away from the central boulevard", () => {
  const rightOfAvenue = { ...building(1), x: 78 + 11.3 + 8 };
  const leftOfAvenue = { ...building(1), x: 78 - 11.3 - 8 };
  assert.deepEqual(streetFacingWall(rightOfAvenue), { wallX: 89.3, direction: -1, road: 78 });
  assert.deepEqual(streetFacingWall(leftOfAvenue), { wallX: 66.7, direction: 1, road: 78 });
});

test("store types have distinct names, palettes and visual subjects", () => {
  assert.equal(SHOP_STYLES.length, 6);
  assert.equal(new Set(SHOP_STYLES.map((style) => style.kind)).size, 6);
  assert.equal(new Set(SHOP_STYLES.map((style) => style.name)).size, 6);
  assert.ok(new Set(SHOP_STYLES.map((style) => style.awning)).size >= 3);
  for (const style of SHOP_STYLES) {
    assert.ok(style.name.length > 3);
    assert.ok(style.subtitle.length > 3);
    assert.match(style.background, /^#[0-9a-f]{6}$/i);
    assert.match(style.foreground, /^#[0-9a-f]{6}$/i);
  }
});

test("each trade carries three fascia names and the city never repeats one", () => {
  assert.equal(SHOP_SIGNS.length, SHOP_STYLES.length);
  for (const [index, variants] of SHOP_SIGNS.entries()) {
    assert.equal(variants.length, 3);
    assert.equal(new Set(variants.map((variant) => variant.name)).size, 3);
    assert.equal(variants[0].name, SHOP_STYLES[index].name, "the first variant keeps the trade's own name");
    for (const variant of variants) {
      assert.ok(variant.name.length > 3 && variant.name.length <= 18, "fascia copy stays readable");
      assert.ok(variant.subtitle.length > 3);
    }
  }
  const all = SHOP_SIGNS.flat();
  assert.equal(new Set(all.map((variant) => variant.name)).size, 18);
});

test("sign variants are picked per building and spread along a block", () => {
  for (const styleIndex of [0, 1, 2, 3, 4, 5]) {
    const picks = new Set(Array.from({ length: 24 }, (_, i) => signIndexFor(1000 + i * 97, styleIndex)));
    assert.deepEqual([...picks].sort(), [0, 1, 2], "every name of a trade appears");
  }
  for (const seed of [-5, 0, 3.7, 1e9]) {
    for (const styleIndex of [0, 5]) {
      const index = signIndexFor(Number(seed), styleIndex);
      assert.ok(Number.isInteger(index) && index >= 0 && index < SHOP_SIGNS[styleIndex].length);
    }
  }
  // Shops on one block: the fascia copy differs between neighbours, not just
  // the trade, so a walk down the avenue does not repeat a name.
  const shops = Array.from({ length: 8 }, (_, i) => createStorefront(building(1, -10 - i * 20))!);
  const names = shops.map((shop) => SHOP_SIGNS[shop.styleIndex][shop.signIndex].name);
  assert.ok(new Set(names).size >= 6, `eight neighbouring shopfronts read ${new Set(names).size} names`);
  const longBlock = Array.from({ length: 120 }, (_, i) => createStorefront(building(i % 2 ? 1 : -1, -10 - i * 20))!)
    .map((shop) => SHOP_SIGNS[shop.styleIndex][shop.signIndex].name);
  assert.equal(new Set(longBlock).size, 18, "the avenue eventually shows every fascia name");
  let differing = 0;
  for (let i = 1; i < longBlock.length; i++) if (longBlock[i] !== longBlock[i - 1]) differing += 1;
  assert.ok(differing >= longBlock.length * 0.85, "neighbouring shopfronts rarely share a name");
  for (const shop of shops) {
    const signs = shop.panels.filter((panel) => panel.kind === "sign");
    assert.equal(signs.length, 1);
    assert.equal(signs[0].sign, shop.signIndex);
  }
});

test("storefront glass stands clear of the display, the panel and the door", () => {
  for (const side of [-1, 1] as const) {
    for (const width of [10, 16, 23]) {
      const shop = createStorefront(building(side, -40, width))!;
      const display = shop.panels.filter((panel) => panel.kind === "window");
      const glass = shop.panels.filter((panel) => panel.kind === "glass");
      // An open shop shows the room behind the pane; only a closed one keeps the
      // painted interior that used to stand in for it.
      if (shop.walkIn) assert.equal(display.length, 0, "an open shop is not a painting");
      else assert.equal(display.length, 1);
      assert.ok(glass.length >= 1 && glass.length <= 2, "the pane is split around the door");
      const back = display[0] ?? { x: shop.wallX + shop.direction * FRONTAGE_DEPTH.display };
      const door = shop.boxes.find((box) => box.role === "entrance");
      const doorHalf = (door?.depth ?? doorWidthOf(shop)) / 2;
      for (const pane of glass) {
        const depth = (pane.x - back.x) * shop.direction;
        assert.ok(depth >= 0.09 && depth <= 0.16, `glass sits ${depth.toFixed(3)} m proud of the display`);
        // The pane must be clear of the facade panel the punched storeys are cut
        // into: coplanar surfaces are what made the vitrines shimmer.
        const overPanel = FRONTAGE_DEPTH.glass - PANEL_PROUD;
        assert.ok(overPanel > 0.05, "pane clears the facade panel by more than a depth-buffer step");
        // Glass never covers the entrance.
        const doorZ = door?.z ?? shop.doorZ;
        assert.ok(pane.z + pane.width / 2 <= doorZ - doorHalf + 1e-9 || pane.z - pane.width / 2 >= doorZ + doorHalf - 1e-9, "door is an opening in the pane");
        assert.ok(pane.width > 0.2);
        // The pane is held inside the stone surround, not through it.
        assert.ok(pane.y + pane.height / 2 < 2.95 && pane.y - pane.height / 2 > 0.4);
      }
    }
  }
});

test("frontage layers keep an explicit, non-degenerate depth stack", () => {
  const { display, sign, door, glass, frame, surround, surroundBack, proud } = FRONTAGE_DEPTH;
  const stack = [display, sign, door, glass, frame, surround, proud].sort((a, b) => a - b);
  // Every layer needs a gap a depth buffer can resolve at street distance;
  // coplanar neighbours are what made the vitrines flicker.
  for (let i = 1; i < stack.length; i += 1) {
    assert.ok(stack[i] - stack[i - 1] >= 0.025 - 1e-9, `${stack[i - 1]} and ${stack[i]} are ${(stack[i] - stack[i - 1]).toFixed(3)} m apart`);
  }
  assert.ok(display - PANEL_PROUD >= 0.025, "the painted display clears the facade panel it is mounted on");
  assert.ok(surroundBack <= display - 0.015, "the stone bands tuck in behind the painted room");
  assert.ok(proud > surround, "the frame stands proud of the surround");

  for (const side of [-1, 1] as const) {
    for (const width of [10, 16, 23]) {
      const shop = createStorefront(building(side, -40, width))!;
      for (const box of shop.boxes) {
        const depth = (box.x - FRONTAGE_DEPTH.display * side * 0) * shop.direction;
        assert.ok(Number.isFinite(depth));
      }
      const glassBoxes = shop.boxes.filter((box) => box.role.includes("window-top") || box.role === "window-sill");
      assert.ok(glassBoxes.length > 0);
    }
  }
});

test("storefront generation is deterministic and varies across the street", () => {
  const inputs = Array.from({ length: 30 }, (_, i) => building(i % 2 ? 1 : -1, -20 - i * 17));
  for (const input of inputs) {
    assert.deepEqual(createStorefront(input), createStorefront({ ...input }));
    assert.equal(storefrontSeed(input), storefrontSeed({ ...input }));
  }
  assert.ok(new Set(inputs.map((input) => createStorefront(input)!.style.kind)).size >= 5);
});

test("frontages provide readable parts rather than a single blank block", () => {
  const shop = createStorefront(building(1))!;
  const roles = new Set(shop.boxes.map((box) => box.role));
  for (const role of ["door-jamb", "door-transom", "threshold", "awning", "awning-bar", "awning-bracket", "window-mullion", "window-sill", "end-pier"]) {
    assert.ok(roles.has(role), `missing ${role}`);
  }
  // A glazed leaf brings its own stiles and handle; an open shop has carried the
  // leaf back against the window.
  for (const role of ["door-stile", "door-rail-top", "door-kickplate", "door-handle", "door-crossbar"]) {
    assert.equal(roles.has(role), !shop.walkIn, `${role} belongs to a closed leaf`);
  }
  // A shop you can walk into has an open leaf; a shut one has glass in the door.
  assert.ok(roles.has(shop.walkIn ? "door-open" : "entrance"), "the doorway is either open or glazed");
  // The scalloped hem is cut canvas, so it is a textured panel rather than a box.
  const valance = shop.panels.filter((panel) => panel.kind === "valance");
  assert.equal(valance.length, 1);
  assert.equal(valance[0].direction, shop.direction);
  assert.ok(valance[0].width > 5 && valance[0].height > 0.2);
  assert.equal(shop.panels.filter((panel) => panel.kind === "window").length, shop.walkIn ? 0 : 1);
  assert.equal(shop.panels.filter((panel) => panel.kind === "sign").length, 1);
  assert.equal(shop.boxes.filter((box) => box.role === "door-jamb").length, 2);
  assert.equal(shop.boxes.filter((box) => box.role === "end-pier").length, 2);
});

/** Clear width of the doorway, which is fixed for every shopfront. */
const DOOR_WIDTH = 1.25;
const doorWidthOf = (_shop: unknown) => DOOR_WIDTH;

test("doors have clear jambs and are not intersected by window mullions", () => {
  for (let i = 0; i < 40; i++) {
    const shop = createStorefront(building(i % 2 ? 1 : -1, -i * 17, 8 + i % 16))!;
    const door = shop.boxes.find((item) => item.role === "entrance" || item.role === "door-open")!;
    assert.ok(door, "a shopfront needs a doorway");
    const doorZ = shop.doorZ;
    const half = doorWidthOf(shop) / 2;
    const jambs = shop.boxes.filter((item) => item.role === "door-jamb");
    assert.ok(jambs[0].z < doorZ && jambs[1].z > doorZ);
    for (const mullion of shop.boxes.filter((item) => item.role === "window-mullion")) {
      assert.ok(Math.abs(mullion.z - doorZ) > half);
    }
  }
});

test("signs and display planes face the street and sit in front of their wall", () => {
  for (const side of [-1, 1] as const) {
    const shop = createStorefront(building(side))!;
    for (const panel of shop.panels) {
      assert.equal(panel.direction, -side);
      assert.ok((panel.x - shop.wallX) * panel.direction > 0);
      assert.ok(panel.width > 0 && panel.width <= shop.width);
      assert.ok(panel.height > 0);
      assert.equal(panel.style, shop.styleIndex);
    }
  }
});

test("all parts remain finite, within the frontage and away from driving lanes", () => {
  for (const side of [-1, 1] as const) {
    for (const width of [8, 10, 16, 23]) {
      const input = building(side, -80, width);
      const shop = createStorefront(input)!;
      for (const box of shop.boxes) {
        assert.ok([box.x, box.y, box.z, box.width, box.height, box.depth].every(Number.isFinite));
        assert.ok(box.width > 0 && box.height > 0 && box.depth > 0);
        assert.ok(Math.abs(box.z - input.z) + box.depth / 2 <= input.w / 2 + 1e-9, box.role);
        assert.ok(box.y - box.height / 2 >= 0, box.role);
        const nearestRoad = Math.min(...SIDE_STREETS.map((road) => Math.abs(box.x - road) - box.width / 2));
        assert.ok(nearestRoad > 10.3, `${box.role} enters driving area`);
      }
    }
  }
});

test("every lit frontage throws its light onto the paving", () => {
  const shops = Array.from({ length: 40 }, (_, i) => createStorefront(building(i % 2 ? 1 : -1, -10 - i * 19, 8 + (i % 15)))!);
  for (const shop of shops) {
    assert.equal(shop.pools.length, 1, `${shop.style.kind} spills light in ${shop.pools.length} pieces`);
    const pool = shop.pools[0];
    assert.equal(pool.width, shop.width, "the pool has to run the whole frontage");
    assert.equal(pool.z, shop.centerZ);
    assert.ok(pool.depth > 1.5 && pool.depth < 2.2, `pool depth ${pool.depth}`);
    // Laid on the paving, just clear of the brick band so it cannot z-fight.
    assert.ok(pool.y > 0.1514 && pool.y < 0.156, `pool at ${pool.y}`);
    const offset = Math.abs(pool.x - shop.wallX);
    assert.ok(offset > 0.8 && offset + pool.depth / 2 > 1.6, "the pool reaches out from the wall");
    assert.equal(pool.direction, shop.direction);
    assert.ok(pool.strength > 0 && pool.strength <= 1);
    const shut = shop.panels.some((panel) => panel.kind === "shutter");
    if (shut) assert.ok(pool.strength < 0.5, "a shut bay is not as bright as an open one");
    else assert.equal(pool.strength, 1);
  }
});

test("a few shops are shut behind a tagged roller shutter", () => {
  const shops = Array.from({ length: 120 }, (_, i) => createStorefront(building(i % 2 ? 1 : -1, -10 - i * 19, 8 + (i % 15)))!);
  const shuttered = shops.filter((shop) => shop.panels.some((panel) => panel.kind === "shutter"));
  assert.ok(shuttered.length >= 6 && shuttered.length <= 45, `${shuttered.length} of 120 shops shut`);
  const variants = new Set<number>();
  for (const shop of shuttered) {
    const shutter = shop.panels.find((panel) => panel.kind === "shutter")!;
    assert.ok(shutter.height > 0.9 && shutter.height < 2.5, "a shutter that covers nothing or everything");
    assert.ok(shutter.y - shutter.height / 2 > 0.35, "the shutter hangs into the pavement");
    // The bay, not the doorway.
    assert.ok(Math.abs(shutter.z - shop.doorZ) > 0.8, "the shutter is pulled down over the door");
    assert.ok(Math.abs(shutter.z - shop.centerZ) + shutter.width / 2 <= shop.width / 2);
    // The hood sits over the opening it rolls out of.
    const hood = shop.boxes.find((box) => box.role === "shutter-hood");
    assert.ok(hood, "a shutter without its hood");
    assert.ok(Math.abs(hood!.z - shutter.z) < 0.2);
    assert.ok(hood!.y > shutter.y + shutter.height / 2 - 0.1);
    variants.add(shutter.sign ?? 0);
  }
  assert.ok(variants.size >= 2, "every shutter on the street is tagged the same");
  // A shop is either open or shut, never half-planned.
  for (const shop of shops) {
    const shutters = shop.panels.filter((panel) => panel.kind === "shutter");
    assert.ok(shutters.length <= 1, "two shutters on one frontage");
  }
});

test("no two awnings on a block are cut to the same measure", () => {
  const shops = Array.from({ length: 40 }, (_, i) => createStorefront(building(i % 2 ? 1 : -1, -10 - i * 19, 8 + (i % 15)))!);
  const awnings = shops.map((shop) => shop.boxes.find((box) => box.role === "awning")!);
  const reaches = new Set(awnings.map((box) => box.width.toFixed(2)));
  const falls = new Set(awnings.map((box) => Math.abs(box.pitch ?? 0).toFixed(3)));
  assert.ok(reaches.size >= 8, `only ${reaches.size} awning reaches on a long block`);
  assert.ok(falls.size >= 8, `only ${falls.size} awning falls on a long block`);
  for (const box of awnings) {
    assert.ok(box.width > 0.7 && box.width < 1, "the reach has to sit between 70 cm and a metre");
    assert.ok(box.pitch !== undefined && Math.abs(box.pitch) > 0.1 && Math.abs(box.pitch) < 0.3);
  }
  // The hem is a panel now, and it hangs from the bar at the outer edge.
  const valances = shops.map((shop) => shop.panels.find((panel) => panel.kind === "valance")!);
  assert.ok(new Set(valances.map((panel) => panel.height.toFixed(2))).size >= 4);
  for (const [index, valance] of valances.entries()) {
    const awning = awnings[index];
    const outer = Math.abs(awning.x) - awning.width / 2;
    assert.ok(Math.abs(Math.abs(valance.x) - outer) < 0.1, "the hem hangs off the bar");
    assert.ok(valance.y + valance.height / 2 <= awning.y + 0.04, "the hem starts at the front edge");
  }
});

test("shops put their goods on the brick band, clear of the door", () => {
  const inputs = Array.from({ length: 24 }, (_, i) => building(i % 2 ? 1 : -1, -10 - i * 19, 8 + (i % 15)));
  const shops = inputs.map((input) => createStorefront(input)!);
  const seen = new Set<string>();
  for (const [index, shop] of shops.entries()) {
    assert.deepEqual(shop.forecourt, createStorefront(inputs[index])!.forecourt);
    assert.ok(shop.forecourt.length > 0, `${shop.style.kind} puts nothing outside`);
    seen.add(shop.style.kind);
    for (const part of shop.forecourt) {
      assert.ok([part.x, part.y, part.z, part.width, part.height, part.depth, part.roll].every(Number.isFinite));
      assert.ok(part.width > 0 && part.height > 0 && part.depth > 0);
      // Standing on the paving, not floating and not in the roadway.
      assert.ok(part.y - part.height / 2 >= 0.1, `${part.kind} sinks into the paving`);
      const offset = Math.abs(part.x - shop.wallX);
      // Tight against the shopfront, leaving the middle of the pavement clear.
      assert.ok(offset + part.width / 2 < 1.0, `${part.kind} reaches into the walkway`);
      assert.ok(offset - part.width / 2 > 0.15, `${part.kind} is inside the shopfront`);
      // The entrance has to stay walkable.
      assert.ok(Math.abs(part.z - shop.doorZ) > 0.6, `${part.kind} blocks the door`);
      assert.ok(Math.abs(part.z - shop.centerZ) + part.depth / 2 <= shop.width / 2 + 1e-9, `${part.kind} hangs off the frontage`);
      assert.match(part.tint, /^#[0-9a-f]{6}$/);
    }
  }
  for (const kind of ["cafe", "market", "books", "florist", "diner", "tailor"]) {
    assert.ok(seen.has(kind), `no ${kind} frontage was generated`);
  }
});

test("batches retain every part grouped by material and section", () => {
  const inputs = [building(1, -20), building(-1, -30), building(1, -220)];
  const generated = inputs.map((input) => createStorefront(input)!);
  // The batcher dresses one frontage by hand, exactly as the street does.
  const hero = heroShopIndex(generated);
  const shops = generated.map((shop, i) => (i === hero ? dressHeroShop(shop) : shop));
  const result = batchStorefronts(inputs);
  assert.equal(result.count, inputs.length);
  assert.equal(result.boxes.flatMap((batch) => batch.boxes).length, shops.flatMap((shop) => shop.boxes).length);
  assert.equal(result.panels.flatMap((batch) => batch.panels).length, shops.flatMap((shop) => shop.panels).length);
  for (const batch of result.boxes) assert.ok(batch.boxes.every((item) => item.material === batch.material));
  for (const batch of result.panels) assert.ok(batch.panels.every((item) => item.kind === batch.kind && item.style === batch.style));
  for (const batch of result.panels) {
    if (batch.kind !== "sign") continue;
    for (const panel of batch.panels) {
      assert.equal(panel.sign, batch.sign, "a sign batch holds one name variant");
      assert.ok((panel.sign ?? 0) < SHOP_SIGNS[batch.style].length);
    }
  }
  assert.ok(result.panels.some((batch) => batch.kind === "glass"));
  assert.ok(result.panels.some((batch) => batch.kind === "valance"));
  assert.ok(new Set(result.boxes.map((batch) => batch.section)).size > 1);
  // Pavement displays travel with the section they stand in.
  assert.ok(result.props.length > 0);
  for (const batch of result.props) {
    assert.equal(batch.key, `${batch.section}:forecourt`);
    assert.ok(batch.parts.length > 0);
    assert.equal(batch.section, Math.floor(batch.parts[0].z / 100));
  }
});

test("batching deduplicates adjacent identical tenant styles on the same street side", () => {
  const sameSideInputs = Array.from({ length: 16 }, (_, i) => building(1, -10 - i * 20));
  const result = batchStorefronts(sameSideInputs);
  // The hand-dressed café carries its own fascia, but it is still a fascia.
  const signs = result.panels
    .filter((b) => b.kind === "sign" || b.kind === "hero-sign")
    .flatMap((b) => b.panels)
    .sort((a, b) => b.z - a.z);
  assert.equal(signs.length, sameSideInputs.length);
  for (let i = 1; i < signs.length; i++) {
    if (Math.abs(signs[i - 1].z - signs[i].z) < 45) {
      assert.notEqual(signs[i].style, signs[i - 1].style, "adjacent signs on same block differ");
    }
  }
});

test("batching filters ineligible buildings and rejects invalid section sizes", () => {
  const good = building(1);
  const bad = { ...good, x: 50 };
  assert.equal(batchStorefronts([bad, good]).count, 1);
  assert.deepEqual(batchStorefronts([]), { boxes: [], panels: [], props: [], pools: [], interiors: [], count: 0 });
  assert.throws(() => batchStorefronts([good], 0));
  assert.throws(() => batchStorefronts([good], NaN));
  assert.throws(() => batchStorefronts([good], Infinity));
  assert.deepEqual(batchStorefronts([good]), batchStorefronts([good]));
});

test("a blade sign projects into the sidewalk above the awning", () => {
  for (const side of [-1, 1] as const) {
    for (const h of [6, 12, 19.2]) {
      const shop = createStorefront({ ...building(side, -40, 16), h })!;
      const blade = shop.boxes.filter((box) => box.role === "blade-sign");
      assert.equal(blade.length, 1, "one blade per frontage");
      const [sign] = blade;
      const proud = (sign.x + (sign.width / 2) * shop.direction - shop.wallX) * shop.direction;
      assert.ok(proud >= 0.5 && proud <= 0.62, `blade reaches ${proud.toFixed(2)} m into the walkway`);
      const awning = shop.boxes.filter((box) => box.role === "awning");
      assert.ok(sign.y - sign.height / 2 > Math.max(...awning.map((box) => box.y + box.height / 2)), "blade clears the awning");
      assert.ok(sign.y + sign.height / 2 <= h, "blade stays under the roofline");
      assert.ok(sign.z - sign.depth / 2 >= -40 - shop.width / 2, "blade hangs inside the frontage");
      assert.ok(sign.z + sign.depth / 2 <= -40 + shop.width / 2);
      // Two arms, both reaching the masonry: one stub of bracket and a gap to
      // the wall is what made the blade read as a post standing in the air.
      const arms = shop.boxes.filter((box) => box.role === "blade-arm");
      assert.equal(arms.length, 2, "the sign hangs off two arms");
      for (const arm of arms) {
        const inner = (arm.x - (arm.width / 2) * shop.direction - shop.wallX) * shop.direction;
        assert.ok(inner <= 0.02, `arm stops ${inner.toFixed(2)} m short of the wall`);
      }
      const face = shop.boxes.find((box) => box.role === "blade-face");
      assert.ok(face && face.role !== "frame", "the blade carries a painted face, not bare frame");
    }
  }
});

test("the cheap door line the litter uses agrees with the shop it comes from", () => {
  const lots = createBuildingLots();
  let checked = 0;
  for (const building of lots) {
    const line = shopDoorline(building);
    const shop = createStorefront(building);
    if (!line || !shop) {
      assert.equal(line, null, "a frontage without a facing wall has no door line");
      assert.equal(shop, null);
      continue;
    }
    checked += 1;
    assert.equal(line.doorZ, shop.doorZ);
    assert.equal(line.wallX, shop.wallX);
    assert.equal(line.direction, shop.direction);
  }
  assert.ok(checked > 100, `only ${checked} frontages matched`);
});

test("every shopfront blade sign carries double-sided painted artwork instead of a blank box", () => {
  const lots = createBuildingLots();
  let bladeCount = 0;
  for (const building of lots) {
    const shop = createStorefront(building);
    if (!shop) continue;
    const blades = shop.panels.filter((panel) => panel.kind === "trade-blade");
    assert.equal(blades.length, 2, `${shop.name} needs front and back trade-blade panels`);
    const yaws = new Set(blades.map((b) => Math.round((b.yaw ?? 0) * 100)));
    assert.equal(yaws.size, 2, `${shop.name} trade-blade panels face opposite directions`);
    bladeCount += 1;
  }
  assert.ok(bladeCount > 100);
});

test("forecourt A-boards lean inward into an A-frame on both sides of the avenue", () => {
  const lots = createBuildingLots();
  for (const side of [-1, 1] as const) {
    const shop = lots
      .map((b) => createStorefront(b))
      .find((s) => s && s.direction === -side && s.forecourt.some((p) => p.kind === "board"))!;
    assert.ok(shop, `side ${side} should have at least one shop with a forecourt A-board`);
    const boards = shop.forecourt.filter((part) => part.kind === "board");
    const leaves = boards.filter((part) => part.id.includes("-board-"));
    assert.ok(leaves.length >= 2, `side ${side} should carry A-board leaves`);
    const leftLeaf = leaves.find((l) => l.id.endsWith("-board--1"))!;
    const rightLeaf = leaves.find((l) => l.id.endsWith("-board-1"))!;
    // Left leaf (-X) leans +X at top (negative Z-roll); right leaf (+X) leans -X at top (positive Z-roll)
    assert.ok(leftLeaf.roll < 0, `left leaf roll (${leftLeaf.roll}) must lean toward apex`);
    assert.ok(rightLeaf.roll > 0, `right leaf roll (${rightLeaf.roll}) must lean toward apex`);
    const slates = boards.filter((part) => part.id.includes("-slate"));
    const chalks = boards.filter((part) => part.id.includes("-chalk-"));
    assert.ok(slates.length >= 1 && chalks.length >= 3, "A-board renders dark slate inset and chalk lines");
  }
});
