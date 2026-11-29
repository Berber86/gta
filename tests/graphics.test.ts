import test from "node:test";
import assert from "node:assert/strict";
import { ATMOSPHERES, getAtmosphere, normalizedDirection, weatherLighting } from "../src/game/graphics/atmosphere.ts";
import { Random } from "../src/game/graphics/random.ts";
import { createRainParticles, createRippleSeeds, createStarParticles, rippleAge } from "../src/game/graphics/particles.ts";
import { createPuddles } from "../src/game/graphics/puddles.ts";
import { closestStreetLights, createStreetLights, streetLightStrength } from "../src/game/graphics/streetLights.ts";
import { createDrainLayout, createRoadArrows, createSidewalkDebris, createSpeedSigns } from "../src/game/graphics/streetDetails.ts";
import { CROSS_STREETS, ROAD_END, ROAD_START, SIDE_STREETS } from "../src/game/world.ts";

test("atmosphere presets have usable directions and ordered fog", () => {
  for (const profile of Object.values(ATMOSPHERES)) {
    const direction = normalizedDirection(profile.sunDirection);
    assert.ok(Math.abs(Math.hypot(direction.x, direction.y, direction.z) - 1) < 1e-10);
    assert.ok(profile.fogNear > 0 && profile.fogNear < profile.fogFar);
    assert.ok(profile.sunIntensity > 0 && profile.exposure > 0);
  }
  assert.deepEqual(normalizedDirection({ x: 0, y: 0, z: 0 }), { x: 0, y: 1, z: 0 });
  assert.deepEqual(normalizedDirection({ x: NaN, y: 1, z: 0 }), { x: 0, y: 1, z: 0 });
});

test("rain reduces sunlight and visibility without mutating its preset", () => {
  for (const profile of Object.values(ATMOSPHERES)) {
    const snapshot = { ...profile };
    assert.equal(weatherLighting(profile, "clear"), profile);
    const rainy = weatherLighting(profile, "rain");
    assert.equal(rainy.id, profile.id);
    assert.ok(rainy.sunIntensity < profile.sunIntensity);
    assert.ok(rainy.fogFar <= profile.fogFar);
    assert.equal(rainy.stars, 0);
    assert.deepEqual(profile, snapshot);
  }
  assert.equal(getAtmosphere("night").streetLights, 1);
});

test("random values are deterministic and bounded", () => {
  const a = new Random(42);
  const b = new Random(42);
  for (let i = 0; i < 100; i++) {
    const value = a.next();
    assert.equal(value, b.next());
    assert.ok(value >= 0 && value < 1);
  }
  assert.equal(a.pick([]), undefined);
  assert.equal(a.chance(-1), false);
  assert.equal(a.chance(2), true);
});

test("rain particles have paired vertices and safe limits", () => {
  const rain = createRainParticles(100, 20, 12);
  assert.deepEqual(rain.positions, createRainParticles(100, 20, 12).positions);
  assert.equal(rain.positions.length, 600);
  for (let i = 0; i < rain.count; i++) {
    const first = i * 2;
    assert.deepEqual(Array.from(rain.positions.slice(first * 3, first * 3 + 3)), Array.from(rain.positions.slice((first + 1) * 3, (first + 1) * 3 + 3)));
    assert.equal(rain.speeds[first], rain.speeds[first + 1]);
    assert.equal(rain.tips[first], 0);
    assert.equal(rain.tips[first + 1], 1);
    assert.ok(rain.positions[first * 3 + 1] >= 0 && rain.positions[first * 3 + 1] < 12);
  }
  assert.equal(createRainParticles(Infinity, 1, 1).count, 0);
  assert.equal(createRainParticles(13000, 1, 1).count, 12000);
});

test("stars remain on the upper hemisphere and ripples cycle", () => {
  const stars = createStarParticles(100, 500);
  for (let i = 0; i < stars.count; i++) {
    const [x, y, z] = stars.positions.slice(i * 3, i * 3 + 3);
    assert.ok(y > 0);
    assert.ok(Math.abs(Math.hypot(x, y, z) - 500) < 0.001);
  }
  const seed = createRippleSeeds(1, 10)[0];
  assert.ok(rippleAge(-10, seed) >= 0 && rippleAge(-10, seed) < 1);
  assert.equal(rippleAge(NaN, seed), 0);
  assert.equal(createRippleSeeds(300, 1).length, 256);
});

test("puddles are deterministic, bounded and stay on asphalt", () => {
  const puddles = createPuddles();
  assert.deepEqual(puddles, createPuddles());
  assert.ok(puddles.length > 100);
  for (const puddle of puddles) {
    assert.ok(puddle.z > ROAD_END && puddle.z < ROAD_START);
    assert.ok(SIDE_STREETS.some((x) => Math.abs(puddle.x - x) < 7) || CROSS_STREETS.some((z) => Math.abs(puddle.z - z) < 8));
    assert.ok(puddle.width > 0 && puddle.length > 0);
  }
});

test("nearby lamp selection is sorted, capped and fades at its boundary", () => {
  const lights = createStreetLights();
  const selected = closestStreetLights(lights, 0, 0, 4, 75);
  assert.ok(selected.length > 0 && selected.length <= 4);
  assert.ok(selected.every((item, i) => i === 0 || item.distanceSquared >= selected[i - 1].distanceSquared));
  assert.deepEqual(closestStreetLights(lights, NaN, 0, 4, 75), []);
  assert.equal(streetLightStrength(0, 75), 1);
  assert.equal(streetLightStrength(75 ** 2, 75), 0);
  assert.ok(streetLightStrength(65 ** 2, 75) > 0 && streetLightStrength(65 ** 2, 75) < 1);
});

test("road furniture layouts are deterministic and avoid crossings", () => {
  assert.ok(createRoadArrows().length > 0);
  assert.ok(createSpeedSigns().length > 0);
  const drains = createDrainLayout();
  assert.ok(drains.length > 0);
  for (const drain of drains) assert.ok(CROSS_STREETS.every((z) => Math.abs(z - drain.z) >= 16));
  const debris = createSidewalkDebris();
  assert.deepEqual(debris, createSidewalkDebris());
  assert.notDeepEqual(debris, createSidewalkDebris(3));
  for (const piece of debris) assert.ok(CROSS_STREETS.every((z) => Math.abs(z - piece.z) >= 11));
});
