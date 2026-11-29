import test from "node:test";
import assert from "node:assert/strict";
import {
  QUALITY_PROFILES,
  qualityProfile,
  resolveTier,
  shadowMapSize,
  startingTier,
  stepDown,
  stepUp,
  type QualityTier,
} from "../src/game/performance/qualityProfile.ts";
import { DynamicResolution, PIXEL_BUDGETS, pixelRatioFor } from "../src/game/performance/dynamicResolution.ts";
import { requestedPixelRatio, fitPixelRatio } from "../src/game/performance/quality.ts";
import { groupZ, sectionVisible } from "../src/game/performance/cullingRules.ts";

const tiers: QualityTier[] = ["low", "medium", "high"];

test("profiles get monotonically cheaper from high to low", () => {
  const low = qualityProfile("low"), medium = qualityProfile("medium"), high = qualityProfile("high");
  assert.ok(low.palmFronds < medium.palmFronds && medium.palmFronds < high.palmFronds);
  assert.ok(low.clouds <= medium.clouds && medium.clouds <= high.clouds);
  assert.ok(low.pedestrians < medium.pedestrians && medium.pedestrians < high.pedestrians);
  assert.ok(low.shadowScale < medium.shadowScale && medium.shadowScale < high.shadowScale);
  assert.ok(low.pointLights.streetLamps < medium.pointLights.streetLamps);
  assert.equal(high.ao, true);
  assert.equal(low.ao, false);
  for (const tier of tiers) {
    const profile = QUALITY_PROFILES[tier];
    assert.equal(profile.tier, tier);
    assert.ok(profile.bloom > 0 && profile.bloom <= 1);
    assert.ok(profile.shadowUpdatesPerSecond > 0 && profile.shadowUpdatesPerSecond <= 60);
    assert.ok(profile.palmFronds >= 6);
  }
});

test("tiers step one level at a time and never leave the range", () => {
  assert.equal(stepDown("high"), "medium");
  assert.equal(stepDown("medium"), "low");
  assert.equal(stepDown("low"), "low");
  assert.equal(stepUp("low"), "medium");
  assert.equal(stepUp("medium"), "high");
  assert.equal(stepUp("high"), "high");
  assert.equal(startingTier(true), "medium");
  assert.equal(startingTier(false), "high");
  assert.equal(resolveTier("high", true, "low"), "high");
  assert.equal(resolveTier("performance", false, "high"), "low");
  assert.equal(resolveTier("auto", true, "low"), "low");
});

test("shadow map sizes stay powers of two and shrink with the tier", () => {
  const high = shadowMapSize(qualityProfile("high"));
  const medium = shadowMapSize(qualityProfile("medium"));
  const low = shadowMapSize(qualityProfile("low"));
  assert.equal(high, 2048);
  assert.ok(medium < high && low < medium);
  for (const size of [high, medium, low]) {
    assert.equal(Math.log2(size) % 1, 0);
    assert.ok(size >= 256 && size <= 2048);
  }
});

test("pixel budget caps the drawing buffer instead of trusting device ratio", () => {
  const phone = pixelRatioFor(2.5, 1080, 2400, { maxPixels: PIXEL_BUDGETS.medium, minRatio: 0.5, maxRatio: 2.5 });
  assert.ok(phone < 1.2);
  const small = pixelRatioFor(1.5, 320, 180, { maxPixels: PIXEL_BUDGETS.high, minRatio: 0.5, maxRatio: 1.5 });
  assert.equal(small, 1.5);
  assert.equal(pixelRatioFor(0.1, 100, 100, { maxPixels: PIXEL_BUDGETS.low, minRatio: 0.5, maxRatio: 2 }), 0.5);
  assert.equal(pixelRatioFor(5, 100, 100, { maxPixels: PIXEL_BUDGETS.low, minRatio: 0.5, maxRatio: 1.25 }), 1.25);
  assert.ok(PIXEL_BUDGETS.low < PIXEL_BUDGETS.medium && PIXEL_BUDGETS.medium < PIXEL_BUDGETS.high);
});

test("dynamic resolution ignores startup noise and reacts to sustained slowness", () => {
  const controller = new DynamicResolution(2, { maxPixels: 4_000_000, minRatio: 0.5, maxRatio: 2 });
  for (let i = 0; i < 5; i++) assert.equal(controller.update(0.2), null);
  assert.equal(controller.current(), 2);
  for (let i = 0; i < 30; i++) controller.update(1 / 60);
  let changed: number | null = null;
  for (let i = 0; i < 90 && changed === null; i++) changed = controller.update(1 / 20);
  assert.ok(changed !== null && changed < 2);
  for (let i = 0; i < 2000; i++) controller.update(1 / 5);
  assert.ok(controller.current() >= 0.5);
  assert.equal(controller.update(NaN), null);
});

test("dynamic resolution climbs back when frames are fast again", () => {
  const controller = new DynamicResolution(0.6, { maxPixels: 4_000_000, minRatio: 0.5, maxRatio: 2 });
  for (let i = 0; i < 20; i++) controller.update(1 / 120);
  let raised: number | null = null;
  for (let i = 0; i < 120 && raised === null; i++) raised = controller.update(1 / 120);
  assert.ok(raised !== null && raised > 0.6);
});

test("existing resolution limits still bound the requested ratio", () => {
  assert.equal(requestedPixelRatio("balanced", 3), 1.25);
  assert.equal(requestedPixelRatio("sharp", 1), 1);
  const fitted = fitPixelRatio(2.5, 4096, 4096, { maxTextureSize: 4096, maxRenderbufferSize: 4096, maxViewportWidth: 4096, maxViewportHeight: 4096 });
  assert.ok(fitted <= 1);
});

test("section culling follows the camera heading, not the world axis", () => {
  // Camera drives down the boulevard (looks toward -z): ahead is smaller z.
  assert.equal(sectionVisible(-100, 0, -1, 300, true), true);
  assert.equal(sectionVisible(100, 0, -1, 300, true), false);
  // Turned around: the same sections swap.
  assert.equal(sectionVisible(100, 0, 1, 300, true), true);
  assert.equal(sectionVisible(-100, 0, 1, 300, true), false);
  // A small margin behind the camera is kept so turning does not pop.
  assert.equal(sectionVisible(40, 0, -1, 300, true), true);
  // Distance always wins.
  assert.equal(sectionVisible(-400, 0, -1, 300, true), false);
  assert.equal(sectionVisible(-100, 0, -1, 300, false), true);
  assert.equal(sectionVisible(Number.NaN, 0, -1, 300, true), false);
  // Batch sections run along negative z and must map to real coordinates.
  assert.equal(groupZ(0, 100), 50);
  assert.equal(groupZ(1, 100), 150);
  assert.equal(groupZ(Number.NaN, 100), 0);
});
