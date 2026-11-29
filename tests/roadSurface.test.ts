import test from "node:test";
import assert from "node:assert/strict";
import { ARTERIAL_ASPHALT, CROSS_ASPHALT, generateAsphaltPixels } from "../src/game/roadSurface/asphalt.ts";
import { batchRoadWear, createRoadWear } from "../src/game/roadSurface/wearLayout.ts";
import { CITY_HALF_WIDTH, CROSS_HALF, CROSS_STREETS, ROAD_END, ROAD_START, SIDE_STREETS } from "../src/game/world.ts";

test("asphalt generation is deterministic and varies between road types", () => {
  const first = generateAsphaltPixels(32, ARTERIAL_ASPHALT);
  const again = generateAsphaltPixels(32, ARTERIAL_ASPHALT);
  const cross = generateAsphaltPixels(32, CROSS_ASPHALT);
  assert.deepEqual(first, again);
  assert.notDeepEqual(first.color, cross.color);
  assert.notDeepEqual(first.normal, cross.normal);
  assert.notDeepEqual(first.roughness, cross.roughness);
});

test("asphalt maps have matching dimensions, opaque pixels and variation", () => {
  const size = 64;
  const maps = generateAsphaltPixels(size, ARTERIAL_ASPHALT);
  for (const data of [maps.color, maps.roughness, maps.normal]) {
    assert.equal(data.length, size * size * 4);
    const red = new Set<number>();
    for (let i = 0; i < data.length; i += 4) {
      assert.equal(data[i + 3], 255);
      red.add(data[i]);
    }
    assert.ok(red.size > 5);
  }
});

test("roughness map is grayscale and normal map points mainly outward", () => {
  const maps = generateAsphaltPixels(64, ARTERIAL_ASPHALT);
  for (let i = 0; i < maps.color.length; i += 4) {
    assert.equal(maps.roughness[i], maps.roughness[i + 1]);
    assert.equal(maps.roughness[i], maps.roughness[i + 2]);
    assert.ok(maps.normal[i + 2] > 240);
  }
});

test("generator handles small textures and rejects invalid sizes and recipes", () => {
  assert.equal(generateAsphaltPixels(8, CROSS_ASPHALT).color.length, 8 * 8 * 4);
  for (const invalid of [0, 7, 1.5, 1025, NaN, Infinity]) {
    assert.throws(() => generateAsphaltPixels(invalid, ARTERIAL_ASPHALT));
  }
  assert.throws(() => generateAsphaltPixels(32, { ...ARTERIAL_ASPHALT, normalStrength: NaN }));
});

test("texture normals respond to the supplied relief strength", () => {
  const flat = generateAsphaltPixels(32, { ...ARTERIAL_ASPHALT, normalStrength: 0 });
  for (let i = 0; i < flat.normal.length; i += 4) {
    assert.equal(flat.normal[i], 128);
    assert.equal(flat.normal[i + 1], 128);
    assert.equal(flat.normal[i + 2], 255);
  }
  const bumpy = generateAsphaltPixels(32, { ...ARTERIAL_ASPHALT, normalStrength: 3 });
  assert.notDeepEqual(flat.normal, bumpy.normal);
  assert.deepEqual(flat.color, bumpy.color);
  assert.deepEqual(flat.roughness, bumpy.roughness);
});

test("road details are deterministic, plentiful and use all wear types", () => {
  const wear = createRoadWear();
  assert.deepEqual(wear, createRoadWear());
  assert.notDeepEqual(wear, createRoadWear(42));
  assert.ok(wear.length > 250);
  assert.deepEqual([...new Set(wear.map((item) => item.kind))].sort(), ["crack", "patch", "seam", "stain", "tire"]);
  assert.ok(wear.some((item) => item.axis === "cross"));
  assert.ok(wear.some((item) => item.axis === "avenue"));
});

test("every avenue has wear on both sides of its centre line", () => {
  const wear = createRoadWear();
  for (const avenue of SIDE_STREETS) {
    const items = wear.filter((item) => item.axis === "avenue" && Math.abs(item.x - avenue) < 7);
    assert.ok(items.some((item) => item.x < avenue));
    assert.ok(items.some((item) => item.x > avenue));
    assert.ok(items.length > 30);
  }
});

test("wear stays on asphalt and avoids road paint and junctions", () => {
  for (const item of createRoadWear()) {
    assert.ok([item.x, item.z, item.width, item.length, item.opacity, item.tint].every(Number.isFinite));
    assert.ok(item.width > 0 && item.length > 0);
    assert.ok(item.opacity > 0 && item.opacity <= 1);
    assert.ok(item.tint > 0 && item.tint <= 1);
    if (item.axis === "avenue") {
      const avenue = SIDE_STREETS.find((x) => Math.abs(item.x - x) < 7)!;
      const offset = Math.abs(item.x - avenue);
      assert.ok(offset - item.width / 2 > 0.2);
      assert.ok(offset + item.width / 2 < 6.6);
      assert.ok(Math.abs(offset - 3.5) > item.width / 2);
      assert.ok(item.z - item.length / 2 >= ROAD_END);
      assert.ok(item.z + item.length / 2 <= ROAD_START);
      for (const cross of CROSS_STREETS) assert.ok(Math.abs(item.z - cross) >= CROSS_HALF + 6.5 + item.length / 2 - 1e-9);
    } else {
      const cross = CROSS_STREETS.find((z) => Math.abs(item.z - z) < CROSS_HALF)!;
      const offset = Math.abs(item.z - cross);
      assert.ok(offset - item.width / 2 > 0.2);
      assert.ok(offset + item.width / 2 < CROSS_HALF);
      assert.ok(Math.abs(item.x) + item.length / 2 <= CITY_HALF_WIDTH);
      for (const avenue of SIDE_STREETS) assert.ok(Math.abs(item.x - avenue) >= CROSS_HALF + 6.5 + item.length / 2 - 1e-9);
    }
  }
});

test("weather details do not occupy zebra crossing corridors", () => {
  for (const item of createRoadWear()) {
    if (item.axis === "avenue") {
      for (const cross of CROSS_STREETS) {
        for (const side of [-1, 1]) {
          const crossingZ = cross + side * (CROSS_HALF + 2.2);
          assert.ok(Math.abs(item.z - crossingZ) > item.length / 2 + 1.6);
        }
      }
    } else {
      for (const avenue of SIDE_STREETS) {
        for (const side of [-1, 1]) {
          const crossingX = avenue + side * 10.2;
          assert.ok(Math.abs(item.x - crossingX) > item.length / 2 + 1.6);
        }
      }
    }
  }
});

test("section batches contain every item once with matching material", () => {
  const items = createRoadWear();
  const batches = batchRoadWear(items);
  assert.equal(batches.reduce((total, batch) => total + batch.items.length, 0), items.length);
  assert.equal(new Set(batches.map((batch) => batch.key)).size, batches.length);
  for (const batch of batches) {
    assert.ok(batch.items.every((item) => item.kind === batch.kind));
    assert.ok(batch.items.every((item) => Math.floor(item.z / 100) === batch.section));
    assert.equal(batch.key, `${batch.section}:${batch.kind}`);
  }
  assert.equal(new Set(batches.flatMap((batch) => batch.items)).size, items.length);
  assert.deepEqual(batchRoadWear(items), batchRoadWear(items));
});

test("empty batches are safe and invalid section sizes are rejected", () => {
  assert.deepEqual(batchRoadWear([]), []);
  for (const size of [0, -1, NaN, Infinity]) assert.throws(() => batchRoadWear([], size));
});

import { createManholes } from "../src/game/roadSurface/manholes.ts";

test("utility covers are deterministic, on asphalt and away from intersections", () => {
  const covers = createManholes();
  assert.deepEqual(covers, createManholes());
  assert.notDeepEqual(covers, createManholes(71));
  assert.ok(covers.length > 50);
  for (const cover of covers) {
    assert.ok(cover.radius >= 0.37 && cover.radius <= 0.45);
    assert.ok(cover.shade >= 0.75 && cover.shade <= 1);
    assert.ok(cover.z > ROAD_END && cover.z < ROAD_START);
    const onAvenue = SIDE_STREETS.some((x) => Math.abs(cover.x - x) < 6.6);
    const onCross = CROSS_STREETS.some((z) => Math.abs(cover.z - z) < CROSS_HALF - cover.radius);
    assert.ok(onAvenue || onCross);
    if (onAvenue) assert.ok(CROSS_STREETS.every((z) => Math.abs(cover.z - z) > CROSS_HALF + 5));
    if (onCross) assert.ok(SIDE_STREETS.every((x) => Math.abs(cover.x - x) > 14));
  }
});

test("asphalt maps carry high-frequency grit and dark seam structures", () => {
  for (const recipe of [ARTERIAL_ASPHALT, CROSS_ASPHALT]) {
    const maps = generateAsphaltPixels(128, recipe);
    const values: number[] = [];
    for (let i = 0; i < maps.color.length; i += 4) values.push(maps.color[i]);
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
    // Grit + blotches + seams + patches must keep real contrast, not flat paint.
    assert.ok(Math.sqrt(variance) > 9, `expected grit variation, got std ${Math.sqrt(variance).toFixed(2)}`);
    const base = recipe.base[0];
    const darkSeamPixels = values.filter((v) => v < base - 18).length;
    assert.ok(darkSeamPixels > 20, `expected dark seam pixels, got ${darkSeamPixels}`);
  }
});
