import test from "node:test";
import assert from "node:assert/strict";
import { ATMOSPHERES, weatherLighting, type TimeOfDay } from "../src/game/graphics/atmosphere.ts";
import { surfaceLighting } from "../src/game/graphics/surfaceLighting.ts";

const times: TimeOfDay[] = ["morning", "day", "sunset", "night"];

test("window and shop illumination respond to time and remain controlled", () => {
  const profiles = times.map((time) => surfaceLighting(time, "clear"));
  assert.ok(profiles[1].windowEmission < profiles[0].windowEmission);
  assert.ok(profiles[0].windowEmission < profiles[2].windowEmission);
  assert.ok(profiles[2].windowEmission < profiles[3].windowEmission);
  assert.ok(profiles[2].windowEmission <= 0.45, "sunset windows stay warm without blowing out");
  assert.ok(profiles[1].shopEmission < profiles[2].shopEmission);
  assert.ok(profiles[2].shopEmission < profiles[3].shopEmission);
  assert.ok(profiles[2].shopEmission <= 0.3, "sunset shop glow remains restrained");
  for (const look of profiles) {
    assert.ok(look.windowEmission >= 0 && look.windowEmission <= 2);
    assert.ok(look.shopEmission >= 0 && look.shopEmission <= 1);
  }
});

test("rain darkens and smooths both roads without making water metallic", () => {
  for (const time of times) {
    const dry = surfaceLighting(time, "clear");
    const wet = surfaceLighting(time, "rain");
    assert.equal(dry.asphaltTint, "#ffffff");
    assert.notEqual(wet.asphaltTint, dry.asphaltTint);
    assert.ok(wet.asphaltRoughness > 0 && wet.asphaltRoughness < dry.asphaltRoughness);
    assert.equal(wet.asphaltMetalness, 0);
    assert.ok(wet.asphaltEnvironment > dry.asphaltEnvironment);
    assert.ok(wet.reflectionSun < dry.reflectionSun);
    assert.ok(wet.reflectionSky < dry.reflectionSky);
    assert.equal(wet.windowEmission, dry.windowEmission);
  }
});

test("rain changes reflected sky and enables lamps without altering clear presets", () => {
  for (const time of times) {
    const original = structuredClone(ATMOSPHERES[time]);
    const rainy = weatherLighting(ATMOSPHERES[time], "rain");
    assert.notEqual(rainy.skyTop, original.skyTop);
    assert.notEqual(rainy.skyHorizon, original.skyHorizon);
    assert.ok(rainy.streetLights >= 0.25);
    assert.ok(rainy.streetLights >= original.streetLights);
    assert.deepEqual(ATMOSPHERES[time], original);
    assert.equal(weatherLighting(ATMOSPHERES[time], "clear"), ATMOSPHERES[time]);
  }
});

test("surface look has finite, physically bounded material settings for every mode", () => {
  for (const time of times) for (const weather of ["clear", "rain"] as const) {
    const look = surfaceLighting(time, weather);
    for (const value of Object.values(look)) if (typeof value === "number") assert.ok(Number.isFinite(value) && value >= 0);
    assert.ok(look.asphaltRoughness <= 1);
    assert.equal(look.asphaltMetalness <= 1, true);
    assert.match(look.asphaltTint, /^#[0-9a-f]{6}$/i);
    assert.deepEqual(look, surfaceLighting(time, weather));
  }
  // Clear-weather sunlit asphalt stays matte enough to avoid washed-out specular glare patches.
  for (const time of ["morning", "day", "sunset"] as const) {
    const dry = surfaceLighting(time, "clear");
    assert.ok(dry.asphaltRoughness >= 0.70, `${time} dry asphalt stays matte (${dry.asphaltRoughness})`);
    assert.ok(dry.asphaltEnvironment <= 1.10, `${time} dry asphalt env reflection stays controlled (${dry.asphaltEnvironment})`);
  }
});
