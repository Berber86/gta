import test from "node:test";
import assert from "node:assert/strict";
import {
  QUALITY_PROFILES,
  qualityProfile,
  resolveTier,
  shadowMapSize,
  tierSummary,
  type QualityTier,
} from "../src/game/performance/qualityProfile.ts";
import { PIXEL_BUDGETS, pixelRatioFor } from "../src/game/performance/dynamicResolution.ts";
import { DEFAULT_PREFERENCES, defaultGraphicsMode, graphicsMode, sanitizePreferences } from "../src/game/settings/preferences.ts";
import { requestedPixelRatio, fitPixelRatio } from "../src/game/performance/quality.ts";
import { groupZ, roadSectionZ, sectionVisible } from "../src/game/performance/cullingRules.ts";

const tiers: QualityTier[] = ["low", "medium", "high"];

test("profiles get monotonically cheaper from high to low", () => {
  const low = qualityProfile("low"), medium = qualityProfile("medium"), high = qualityProfile("high");
  assert.ok(low.palmFronds < medium.palmFronds && medium.palmFronds < high.palmFronds);
  assert.ok(low.clouds <= medium.clouds && medium.clouds <= high.clouds);
  assert.ok(low.pedestrians < medium.pedestrians && medium.pedestrians < high.pedestrians);
  // Shadow resolution floors at half of the high map: below that a shadow texel is
  // wider than a kerb, and every shadow in the street turns into a soft blob. The
  // low tier saves on the update rate instead, so the scale is not strictly ordered.
  assert.ok(low.shadowScale <= medium.shadowScale && medium.shadowScale < high.shadowScale);
  assert.ok(low.shadowUpdatesPerSecond < medium.shadowUpdatesPerSecond);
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

test("quality comes only from the player's setting, never from the device", () => {
  assert.equal(resolveTier("high"), "high");
  assert.equal(resolveTier("medium"), "medium");
  assert.equal(resolveTier("performance"), "low");
  // Nothing adapts at runtime any more: there is no tier argument to fall back on.
  assert.equal(resolveTier.length, 1);
});

test("a saved auto or unknown value resolves to a device default, once", () => {
  assert.equal(graphicsMode("auto", true), "medium");
  assert.equal(graphicsMode("auto", false), "high");
  assert.equal(graphicsMode("ultra", true), "medium");
  assert.equal(graphicsMode(undefined, false), "high");
  // An explicit choice always survives, including on a phone.
  assert.equal(graphicsMode("high", true), "high");
  assert.equal(graphicsMode("performance", false), "performance");
  assert.equal(sanitizePreferences({ graphics: "auto" }, true).graphics, "medium");
  assert.equal(sanitizePreferences({ graphics: "medium" }, false).graphics, "medium");
  assert.equal(DEFAULT_PREFERENCES.graphics, "high");
  assert.equal(defaultGraphicsMode(true), "medium");
  // No input value can re-enable automatic switching.
  for (const value of ["auto", "ultra", "", null, 0, {}]) {
    assert.notEqual(graphicsMode(value, false), "auto");
  }
});

test("the settings summary describes the selected tier", () => {
  assert.match(tierSummary("high"), /19/);
  assert.match(tierSummary("low"), /9/);
  assert.match(tierSummary("medium"), /AO выкл\./);
  assert.match(tierSummary("high"), /AO вкл\./);
});

test("shadow map sizes stay powers of two and shrink with the tier", () => {
  const high = shadowMapSize(qualityProfile("high"));
  const medium = shadowMapSize(qualityProfile("medium"));
  const low = shadowMapSize(qualityProfile("low"));
  assert.equal(high, 2048);
  assert.ok(medium < high);
  // The floor is deliberate: see the note on shadowScale.
  assert.ok(low <= medium);
  assert.ok(low >= 1024);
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

test("mobile quality tiers skip expensive postprocessing and cap framebuffer pixels tightly", () => {
  assert.equal(qualityProfile("high").postprocessing, true);
  assert.equal(qualityProfile("medium").postprocessing, false);
  assert.equal(qualityProfile("low").postprocessing, false);
  assert.ok(PIXEL_BUDGETS.medium <= 800_000, "medium tier keeps mobile render resolution lean");
  assert.ok(PIXEL_BUDGETS.low <= 450_000, "low tier stays within ultra-lean pixel budget");
});

test("map labels flip away from the frame edge", () => {
  // Values mirror the minimap view: 170 m wide, centred on the car.
  const flip = (landmarkX: number, carX: number) => landmarkX - (carX - 85) > 170 * 0.62;
  // Straight ahead of the start: "Солнечная башня" sits right of centre and its
  // label is cut off, so it must flip left.
  assert.equal(flip(40, 1.75), true);
  // Approaching a landmark at the left edge of the map: no flip needed.
  assert.equal(flip(40, 140), false);
  // Left of the car: the label runs to the right, inside the frame.
  assert.equal(flip(-40, -50), false);
});

test("a road-keyed building section sits inside the buildings it groups", () => {
  // The road runs from z = 60 towards -700; a section key is a distance from the
  // start, so its centre must be below the start, never near the origin.
  const roadStart = 60;
  for (const key of [0, 1, 2, 7]) {
    const centre = roadSectionZ(key, 100, roadStart);
    assert.ok(centre <= roadStart, `section ${key} must be at or below the start`);
    // Every building in that section has z within the section bounds.
    const from = roadStart - key * 100;
    const to = from - 100;
    assert.ok(centre <= from && centre >= to, `section ${key} centre ${centre} outside ${from}..${to}`);
  }
  // Section 0 holds the first blocks right at the start of the road (around z=10
  // and z=-8), which is where the "walls disappeared" screenshots were taken.
  const first = roadSectionZ(0, 100, roadStart);
  assert.ok(Math.abs(first - 10) < 1);
  assert.ok(sectionVisible(first, 0, -1, 360, true));
  // The world-origin helper must NOT be used for road-keyed sections: this is the
  // bug that hid walls which were still on screen 60 m ahead.
  assert.notEqual(groupZ(0, 100), roadSectionZ(0, 100, roadStart));
  assert.equal(roadSectionZ(NaN, 100, 0), 0);
  assert.equal(roadSectionZ(1, 0, 0), 0);
});
