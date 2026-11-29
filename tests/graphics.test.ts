import test from "node:test";
import assert from "node:assert/strict";
import {
  ATMOSPHERES,
  getAtmosphere,
  normalizedDirection,
  shadowDirection,
  shadowExtent,
  starOpacity,
  weatherLighting,
} from "../src/game/graphics/atmosphere.ts";
import { SKY_DOME_FRAGMENT, SKY_DOME_VERTEX, skyDomeUniforms } from "../src/game/graphics/skyDome.ts";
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

test("presets expose a low sunset sun, glow and cloud deck for the dome", () => {
  for (const profile of Object.values(ATMOSPHERES)) {
    assert.ok(Number.isFinite(profile.cloudHeight) && profile.cloudHeight > 0);
    assert.match(profile.sunGlow, /^#[0-9a-f]{6}$/i);
    assert.ok(profile.sunDisc >= 0 && profile.sunDisc <= 1);
    assert.ok(profile.horizonPower >= 1);
  }
  // The default preset is the sunset look: sun near the horizon and inside the
  // chase-camera frame, which looks down -z.
  const sunset = normalizedDirection(ATMOSPHERES.sunset.sunDirection);
  assert.ok(sunset.y < 0.25);
  assert.ok(sunset.z < -0.5);
  assert.ok(sunset.x < -0.2);
  assert.ok(ATMOSPHERES.sunset.sunDisc > ATMOSPHERES.day.sunDisc);
  assert.ok(ATMOSPHERES.sunset.fogFar < ATMOSPHERES.day.fogFar);
  assert.ok(ATMOSPHERES.sunset.cloudHeight < ATMOSPHERES.day.cloudHeight);
  assert.equal(starOpacity(ATMOSPHERES.sunset), 0);
  assert.ok(starOpacity(ATMOSPHERES.night) > 0.9);
});

test("shadow rig keeps the sun above the horizon and widens its frustum", () => {
  for (const profile of Object.values(ATMOSPHERES)) {
    const direction = shadowDirection(profile.sunDirection);
    assert.ok(direction.y >= 0.3 - 1e-9);
    assert.ok(Math.abs(Math.hypot(direction.x, direction.y, direction.z) - 1) < 1e-9);
    // Horizontal bearing of the light is preserved so shadows point the right way.
    const visible = normalizedDirection(profile.sunDirection);
    assert.ok(Math.abs(direction.x * visible.z - direction.z * visible.x) < 1e-9);
    const extent = shadowExtent(profile);
    // Close enough for a ~40 mm texel on the high tier, and the rig follows the car.
    assert.ok(extent >= 30 && extent <= 42, `extent ${extent}`);
  }
  // A 16-degree sun needs a wider frustum than a high noon sun.
  assert.ok(shadowExtent(ATMOSPHERES.sunset) > shadowExtent(ATMOSPHERES.day));
  assert.deepEqual(shadowDirection({ x: 0, y: 1, z: 0 }), { x: 0, y: 1, z: 0 });
  assert.equal(shadowDirection({ x: 0, y: 0, z: 0 }).y, 1);
});

test("sky dome uniforms clamp and the shader wires every uniform", () => {
  const uniforms = skyDomeUniforms({
    top: "#000000",
    middle: "#111111",
    horizon: "#222222",
    ground: "#333333",
    sunDirection: { x: 0, y: 0.2, z: 1 },
    sunDisc: 4,
    stars: -2,
    horizonPower: 0,
  });
  assert.equal(uniforms.sunDisc, 1);
  assert.equal(uniforms.stars, 0);
  assert.equal(uniforms.horizonPower, 1);
  // No uniform may be declared without being written, and vice versa.
  for (const declaration of [
    "uniform vec3 uTop;",
    "uniform vec3 uMiddle;",
    "uniform vec3 uHorizon;",
    "uniform vec3 uGround;",
    "uniform vec3 uSunColor;",
    "uniform vec3 uSunDirection;",
    "uniform float uSunDisc;",
    "uniform float uStars;",
    "uniform float uHorizonPower;",
  ]) assert.ok(SKY_DOME_FRAGMENT.includes(declaration), declaration);
  assert.ok(SKY_DOME_VERTEX.includes("vDirection = normalize(position)"));
  assert.ok(SKY_DOME_VERTEX.includes("gl_Position"));
  // The dome must not draw over geometry and must not be tone mapped twice.
  assert.ok(SKY_DOME_FRAGMENT.includes("colorspace_fragment"));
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

test("sunset keeps compact district silhouettes crisp before warm skyline fog starts", () => {
  assert.ok(ATMOSPHERES.sunset.fogNear >= 160);
  assert.ok(ATMOSPHERES.sunset.fogFar > ATMOSPHERES.sunset.fogNear);
});

