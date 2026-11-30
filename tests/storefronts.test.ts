import test from "node:test";
import assert from "node:assert/strict";
import {
  SHOP_SIGNS,
  SHOP_STYLES,
  batchStorefronts,
  createStorefront,
  signIndexFor,
  storefrontSeed,
  streetFacingWall,
} from "../src/game/storefronts/layout.ts";
import type { BuildingInput } from "../src/game/architecture/design.ts";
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

test("storefront glass stands clear of the display it covers", () => {
  for (const side of [-1, 1] as const) {
    const shop = createStorefront(building(side))!;
    const display = shop.panels.filter((panel) => panel.kind === "window");
    const glass = shop.panels.filter((panel) => panel.kind === "glass");
    assert.equal(display.length, 1);
    assert.equal(glass.length, 1);
    const [back, pane] = [display[0], glass[0]];
    const depth = (pane.x - back.x) * shop.direction;
    assert.ok(depth >= 0.12 && depth <= 0.25, `glass sits ${depth} m proud of the display`);
    assert.ok(Math.abs(pane.width - back.width) < 1e-9 && Math.abs(pane.height - back.height) < 1e-9);
    assert.equal(pane.y, back.y);
    assert.equal(pane.z, back.z);
    // The glass must not swallow the fascia band above it.
    assert.ok(pane.y + pane.height / 2 < 2.97, "glass stops under the sign rail");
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
  for (const role of ["entrance", "door-jamb", "door-stile", "door-rail-top", "door-kickplate", "door-transom", "door-handle", "threshold", "awning", "awning-valance", "awning-bracket", "window-mullion", "window-sill", "end-pier"]) {
    assert.ok(roles.has(role), `missing ${role}`);
  }
  assert.equal(shop.panels.filter((panel) => panel.kind === "window").length, 1);
  assert.equal(shop.panels.filter((panel) => panel.kind === "sign").length, 1);
  assert.equal(shop.boxes.filter((box) => box.role === "door-jamb").length, 2);
  assert.equal(shop.boxes.filter((box) => box.role === "end-pier").length, 2);
});

test("doors have clear jambs and are not intersected by window mullions", () => {
  for (let i = 0; i < 40; i++) {
    const shop = createStorefront(building(i % 2 ? 1 : -1, -i * 17, 8 + i % 16))!;
    const door = shop.boxes.find((item) => item.role === "entrance")!;
    assert.equal(door.z, shop.doorZ);
    const jambs = shop.boxes.filter((item) => item.role === "door-jamb");
    assert.ok(jambs[0].z < door.z && jambs[1].z > door.z);
    for (const mullion of shop.boxes.filter((item) => item.role === "window-mullion")) {
      assert.ok(Math.abs(mullion.z - door.z) > door.depth / 2);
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

test("batches retain every part grouped by material and section", () => {
  const inputs = [building(1, -20), building(-1, -30), building(1, -220)];
  const shops = inputs.map((input) => createStorefront(input)!);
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
  assert.ok(new Set(result.boxes.map((batch) => batch.section)).size > 1);
});

test("batching deduplicates adjacent identical tenant styles on the same street side", () => {
  const sameSideInputs = Array.from({ length: 16 }, (_, i) => building(1, -10 - i * 20));
  const result = batchStorefronts(sameSideInputs);
  const signs = result.panels
    .filter((b) => b.kind === "sign")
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
  assert.deepEqual(batchStorefronts([]), { boxes: [], panels: [], count: 0 });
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
      assert.ok(shop.boxes.some((box) => box.role === "blade-bracket"), "it is bracketed to the wall");
    }
  }
});
