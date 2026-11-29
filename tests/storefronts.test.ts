import test from "node:test";
import assert from "node:assert/strict";
import {
  SHOP_STYLES,
  batchStorefronts,
  createStorefront,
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
