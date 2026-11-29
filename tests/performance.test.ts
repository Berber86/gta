import test from "node:test";
import assert from "node:assert/strict";
import { groupByGrid, groupBySection, visibleAtDistance } from "../src/game/performance/sections.ts";
import { initialPixelRatio, stepPixelRatio } from "../src/game/performance/quality.ts";
import { RenderMetrics } from "../src/game/performance/metrics.ts";

test("instance sections keep every valid object exactly once", () => {
  const items = [{ x: 2, z: -101 }, { x: -7, z: -99 }, { x: 0, z: 0 }, { x: 8, z: 99 }, { x: 11, z: 100 }];
  const groups = groupBySection(items, 100);
  assert.deepEqual(groups.map((group) => group.section), [-2, -1, 0, 1]);
  assert.equal(groups.flatMap((group) => group.items).length, items.length);
  assert.deepEqual(new Set(groups.flatMap((group) => group.items)), new Set(items));
  assert.throws(() => groupBySection(items, 0));
  assert.throws(() => groupBySection(items, NaN));
});

test("two-dimensional scenery cells handle negative coordinates and do not duplicate items", () => {
  const items = [{ x: -1, z: -1 }, { x: 1, z: -1 }, { x: 1, z: 1 }, { x: 201, z: 1 }];
  const groups = groupByGrid(items, 200);
  assert.deepEqual(groups.map((group) => group.key).sort(), ["-1:-1", "0:-1", "0:0", "1:0"]);
  assert.deepEqual(new Set(groups.flatMap((group) => group.items)), new Set(items));
  assert.throws(() => groupByGrid(items, -1));
  assert.equal(groupByGrid([{ x: NaN, z: 1 }]).length, 0);
});

test("visibility uses hysteresis to avoid flicker at the range limit", () => {
  assert.equal(visibleAtDistance(false, 190 ** 2, 190, 210), true);
  assert.equal(visibleAtDistance(false, 200 ** 2, 190, 210), false);
  assert.equal(visibleAtDistance(true, 200 ** 2, 190, 210), true);
  assert.equal(visibleAtDistance(true, 211 ** 2, 190, 210), false);
  assert.equal(visibleAtDistance(true, NaN, 190, 210), false);
  assert.equal(visibleAtDistance(true, 0, 200, 190), false);
});

test("adaptive resolution stays bounded and can recover", () => {
  assert.equal(initialPixelRatio(true, 3), 1);
  assert.equal(initialPixelRatio(false, 3), 1.5);
  assert.equal(initialPixelRatio(false, NaN), 1);
  let ratio = 1;
  for (let i = 0; i < 10; i++) ratio = stepPixelRatio(ratio, "down", 1);
  assert.equal(ratio, 0.7);
  for (let i = 0; i < 10; i++) ratio = stepPixelRatio(ratio, "up", 1);
  assert.equal(ratio, 1);
  assert.equal(stepPixelRatio(1, "up", 1), 1);
  assert.equal(stepPixelRatio(NaN, "down", 1), 0.9);
});

test("diagnostics average render calls and triangles over a full interval", () => {
  const metrics = new RenderMetrics(1);
  assert.equal(metrics.add(0.25, { calls: 10, triangles: 100, geometries: 3, textures: 4 }), null);
  assert.equal(metrics.add(0.25, { calls: 20, triangles: 200, geometries: 3, textures: 4 }), null);
  assert.equal(metrics.add(0.25, { calls: 30, triangles: 300, geometries: 4, textures: 5 }), null);
  assert.deepEqual(metrics.add(0.25, { calls: 40, triangles: 400, geometries: 4, textures: 5 }), {
    fps: 4, frames: 4, seconds: 1, calls: 25, triangles: 250, geometries: 4, textures: 5,
  });
  assert.equal(metrics.add(0.25, { calls: 10, triangles: 100, geometries: 3, textures: 4 }), null);
});

test("a suspended tab discards its stale diagnostic sample window", () => {
  const metrics = new RenderMetrics(1);
  const sample = { calls: 10, triangles: 100, geometries: 3, textures: 4 };
  assert.equal(metrics.add(0.5, sample), null);
  assert.equal(metrics.add(4, sample), null);
  assert.equal(metrics.add(0.5, sample), null);
  assert.equal(metrics.add(0.5, sample)?.fps, 2);
});
