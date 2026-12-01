import test from "node:test";
import assert from "node:assert/strict";
import { groupByGrid, groupBySection, visibleAtDistance } from "../src/game/performance/sections.ts";
import { requestedPixelRatio, fitPixelRatio, supportedAnisotropy, RESOLUTION_LIMITS } from "../src/game/performance/quality.ts";
import { RenderMetrics } from "../src/game/performance/metrics.ts";
import { heroBaristaRange, interiorDetailRange, INTERIOR_RANGE, poseUpdateInterval } from "../src/game/performance/cullingRules.ts";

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

test("resolution options are explicit and respect the physical display density", () => {
  assert.deepEqual(RESOLUTION_LIMITS, { balanced: 1.25, sharp: 1.75, maximum: 2.5 });
  assert.equal(requestedPixelRatio("sharp", 3), 1.75);
  assert.equal(requestedPixelRatio("maximum", 3), 2.5);
  assert.equal(requestedPixelRatio("balanced", 3), 1.25);
  assert.equal(requestedPixelRatio("sharp", 1), 1);
  assert.equal(requestedPixelRatio("sharp", NaN), 1);
  assert.equal(requestedPixelRatio("sharp", Infinity), 1);
});

test("render ratio fits every GPU limit and recalculates on rotation", () => {
  const limits = { maxTextureSize: 4096, maxRenderbufferSize: 4096, maxViewportWidth: 3000, maxViewportHeight: 2000 };
  const landscape = fitPixelRatio(2.5, 1800, 900, limits);
  const portrait = fitPixelRatio(2.5, 900, 1800, limits);
  assert.equal(landscape, 1.666);
  assert.equal(portrait, 1.111);
  assert.ok(landscape * 1800 <= 3000);
  assert.ok(portrait * 1800 <= 2000);
});

test("fit never enlarges the requested resolution or exceeds known framebuffer limits", () => {
  const limits = { maxTextureSize: 2048, maxRenderbufferSize: 4096, maxViewportWidth: 4096, maxViewportHeight: 4096 };
  assert.equal(fitPixelRatio(1, 1000, 500, limits), 1);
  assert.equal(fitPixelRatio(2, 1500, 500, limits), 1.365);
  assert.equal(fitPixelRatio(1.75, 0, 0, limits), 1.75);
  assert.equal(fitPixelRatio(NaN, 0, 0, limits), 1);
  assert.ok(fitPixelRatio(2, 1e9, 100, limits) * 1e9 <= 2048);
});

test("anisotropy respects hardware limits", () => {
  assert.equal(supportedAnisotropy(16), 8);
  assert.equal(supportedAnisotropy(4), 4);
  assert.equal(supportedAnisotropy(1), 1);
  assert.equal(supportedAnisotropy(0), 1);
  assert.equal(supportedAnisotropy(NaN), 1);
  assert.equal(supportedAnisotropy(16, 2), 2);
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

test("mobile interior culling and bone update intervals scale down with tier and distance", () => {
  assert.equal(interiorDetailRange("high"), INTERIOR_RANGE);
  assert.ok(interiorDetailRange("medium") <= 30 && interiorDetailRange("medium") >= 24);
  assert.ok(interiorDetailRange("low") <= 22 && interiorDetailRange("low") >= 16);

  assert.ok(heroBaristaRange("high") > heroBaristaRange("medium"));
  assert.ok(heroBaristaRange("medium") > heroBaristaRange("low"));

  assert.equal(poseUpdateInterval(25 ** 2, true), 0, "high tier always updates every frame");
  assert.equal(poseUpdateInterval(10 ** 2, false), 0, "close rigs update every frame even on mobile");
  assert.equal(poseUpdateInterval(18 ** 2, false), 0.05, "mid-range mobile rigs drop to 20 Hz");
  assert.equal(poseUpdateInterval(25 ** 2, false), 0.1, "far mobile rigs drop to 10 Hz");
});
