import { test } from "node:test";
import { strict as assert } from "node:assert";
import {
  DEFAULT_PREFERENCES,
  VEHICLE_COLORS,
  cameraDistance,
  displaySpeed,
  sanitizePreferences,
} from "../src/game/settings/preferences.ts";

test("missing preferences use defaults", () => {
  assert.deepEqual(sanitizePreferences(null), DEFAULT_PREFERENCES);
  assert.deepEqual(sanitizePreferences(undefined), DEFAULT_PREFERENCES);
  assert.deepEqual(sanitizePreferences({}), DEFAULT_PREFERENCES);
});

test("valid preferences survive sanitization", () => {
  const preferences = {
    timeOfDay: "night",
    weather: "rain",
    graphics: "performance",
    resolution: "maximum",
    camera: "far",
    unit: "mph",
    steering: 1.2,
    showFps: false,
    showTouchControls: false,
    vehicleColor: VEHICLE_COLORS[1].value,
  };
  assert.deepEqual(sanitizePreferences(preferences), preferences);
});

test("invalid and non-finite settings are replaced safely", () => {
  const preferences = sanitizePreferences({
    graphics: "ultra",
    camera: "unknown",
    unit: "knots",
    steering: NaN,
    showFps: "false",
    showTouchControls: null,
    vehicleColor: "url(javascript:bad)",
  });
  assert.deepEqual(preferences, DEFAULT_PREFERENCES);
});

test("steering is clamped to a safe range", () => {
  assert.equal(sanitizePreferences({ steering: -30 }).steering, 0.6);
  assert.equal(sanitizePreferences({ steering: 99 }).steering, 1.4);
  assert.equal(sanitizePreferences({ steering: 0.9 }).steering, 0.9);
});

test("speed units are converted and rounded", () => {
  assert.equal(displaySpeed(100, "kmh"), 100);
  assert.equal(displaySpeed(100, "mph"), 62);
  assert.equal(displaySpeed(-10, "kmh"), 0);
  assert.equal(displaySpeed(NaN, "mph"), 0);
});

test("camera presets have increasing distance", () => {
  assert.ok(cameraDistance("near") < cameraDistance("standard"));
  assert.ok(cameraDistance("standard") < cameraDistance("far"));
});


test("old saved preferences get the sharp resolution default", () => {
  const settings = sanitizePreferences({ graphics: "performance", weather: "rain" });
  assert.equal(settings.resolution, "sharp");
  assert.equal(settings.graphics, "performance");
  assert.equal(settings.weather, "rain");
});

test("resolution settings accept only the supported values", () => {
  for (const resolution of ["balanced", "sharp", "maximum"] as const) {
    assert.equal(sanitizePreferences({ resolution }).resolution, resolution);
  }
  for (const resolution of ["native", "", null, NaN, 100, {}, false]) {
    assert.equal(sanitizePreferences({ resolution }).resolution, DEFAULT_PREFERENCES.resolution);
  }
});
