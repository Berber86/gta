import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createBuildingLots } from "../src/game/composition/districts.ts";
import { batchStorefronts } from "../src/game/storefronts/layout.ts";
import { buildSection } from "../src/game/storefronts/interiorGeometry.ts";
import type { InteriorRoom } from "../src/game/storefronts/interior.ts";
import {
  LIGHT_PRESETS,
  bakeShading,
  buildHeightField,
  depthFromFrontage,
  falloff,
  furnitureShade,
  heightAt,
  lightingFor,
  lightColours,
  lightingSummary,
  presetFor,
  roomLights,
  roomTerm,
  shadeAt,
} from "../src/game/storefronts/interiorLighting.ts";

/**
 * The rooms the street actually has, in the order the batcher builds them, so a
 * change that only works for the café gets caught here.
 */
const batches = batchStorefronts(createBuildingLots(), 220, 60);
const rooms = batches.interiors.flatMap((batch) => batch.rooms);
const cafe =
  rooms.find((room) => room.fixtures.some((fixture) => fixture.tint === "#c9c0ae")) ?? rooms[0];

/** A point in the room's own frame: `u` in from the glass, `v` along it. */
function at(room: InteriorRoom, u: number, y: number, v: number) {
  return {
    x: room.centerX + room.direction * (room.depth / 2) - room.direction * u,
    y,
    z: room.centerZ + v,
  };
}

/** The shade of an upward-facing floor point. */
function floorShade(room: InteriorRoom, u: number, v: number): number {
  const point = at(room, u, room.floorY + 0.006, v);
  return shadeAt(lightingFor(room), point.x, point.y, point.z, 0, 1, 0)[0];
}

test("a room is lit by its pendants, anything it marks lit, and the street", () => {
  assert.ok(rooms.length > 40, `only ${rooms.length} rooms`);
  for (const room of rooms) {
    const lights = roomLights(room);
    const windows = lights.filter((light) => light.kind === "window");
    assert.equal(windows.length, 1, "every room sees the street through one window light");
    const window = windows[0]!;
    assert.ok(window.range > room.depth, "the daylight has to reach the back wall");
    assert.ok(window.colour[2] > window.colour[0], "daylight is cool, not warm");
    for (const lamp of lights.filter((light) => light.kind === "lamp")) {
      assert.ok(lamp.range > 2 && lamp.range < 8, `a pendant reaches ${lamp.range} m`);
      assert.ok(lamp.colour[0] > lamp.colour[2], "a filament is warm, not blue");
    }
    assert.equal(
      lights.filter((light) => light.kind === "lit").length,
      room.fixtures.filter((fixture) => fixture.lit).length,
      "every lit piece is a small light of its own",
    );
  }
});

test("falloff and the room term both run one way only", () => {
  for (const range of [1.5, 4.6, 9]) {
    let previous = falloff(0, range);
    assert.ok(previous > 0.99, "a light is full strength at its source");
    for (let d = 0.1; d < range; d += 0.1) {
      const value = falloff(d, range);
      assert.ok(value <= previous + 1e-9, `falloff rose at ${d} m`);
      previous = value;
    }
    assert.equal(falloff(range, range), 0, "a light reaches nothing at its range");
    assert.equal(falloff(range * 2, range), 0, "and nothing past it");
  }
  let last = roomTerm(0);
  assert.ok(last < 0.8, `a surface against a wall is ${last}, not near black`);
  for (let d = 0.1; d < 3; d += 0.1) {
    const value = roomTerm(d);
    assert.ok(value >= last - 1e-9, `the room term fell at ${d} m`);
    last = value;
  }
  assert.ok(roomTerm(3) > 0.98, "in the open, the walls stop shading anything");
});

test("a room is darker where it meets its walls, and lit in the open", () => {
  for (const room of rooms.slice(0, 24)) {
    const context = lightingFor(room);
    const open = at(room, room.depth * 0.5, room.floorY + 0.006, 0);
    const corner = at(room, room.depth * 0.5, room.floorY + 0.006, room.width / 2 - 0.12);
    const openShade = shadeAt(context, open.x, open.y, open.z, 0, 1, 0)[0];
    const cornerShade = shadeAt(context, corner.x, corner.y, corner.z, 0, 1, 0)[0];
    assert.ok(
      cornerShade < openShade,
      `the floor by the wall (${cornerShade.toFixed(2)}) is not darker than the middle (${openShade.toFixed(2)})`,
    );
    assert.ok(cornerShade > 0.2, "and it is not black either");
  }
});

test("the wall darkens where it meets the floor and clears further up", () => {
  for (const room of rooms.slice(0, 16)) {
    const context = lightingFor(room);
    const base = at(room, room.depth - 0.02, room.floorY + 0.12, 0);
    const mid = at(room, room.depth - 0.02, room.floorY + 1.6, 0);
    const baseShade = shadeAt(context, base.x, base.y, base.z, -room.direction, 0, 0)[0];
    const midShade = shadeAt(context, mid.x, mid.y, mid.z, -room.direction, 0, 0)[0];
    assert.ok(baseShade < midShade, `the skirting (${baseShade.toFixed(2)}) is not darker than the wall (${midShade.toFixed(2)})`);
  }
});

test("the end of the room by the glass is the brightest part of the floor", () => {
  for (const room of rooms.slice(0, 16)) {
    const context = lightingFor(room);
    const front = at(room, 0.4, room.floorY + 0.006, 0);
    const back = at(room, room.depth * 0.92, room.floorY + 0.006, 0);
    const frontShade = shadeAt(context, front.x, front.y, front.z, 0, 1, 0);
    const backShade = shadeAt(context, back.x, back.y, back.z, 0, 1, 0);
    const sum = (c: [number, number, number]) => c[0] + c[1] + c[2];
    assert.ok(sum(frontShade) > sum(backShade), "the shop window is not the light source it claims to be");
    assert.ok(sum(frontShade) / sum(backShade) > 1.04, "the falloff into the room is too flat to see");
  }
});

test("the height field knows what stands in the room and what hangs above it", () => {
  for (const room of rooms.slice(0, 24)) {
    const field = buildHeightField(room);
    assert.ok(field.cols > 4 && field.rows > 4, "a field with no cells shades nothing");
    assert.ok(field.cell <= 0.25, "a 20 cm grid is the most a shop can carry");
    let tallest = 0;
    for (const height of field.heights) tallest = Math.max(tallest, height);
    assert.ok(tallest > 0.5, "nothing in the room is tall enough to shade the floor");
    assert.ok(tallest < room.height, "the joists and pendants belong to the room, not the furniture");
    // Well outside the walls the field is empty.
    const outside = room.centerZ + room.width / 2 + 2;
    assert.equal(heightAt(field, room.centerX, outside), 0, "the field leaks past the shop");
  }
});

test("the floor under the counter sits in the counter's shade", () => {
  const field = buildHeightField(cafe);
  const context = lightingFor(cafe);
  // The café's bar runs along one side of the room; the open floor is the other.
  const underCounter = at(cafe, cafe.depth * 0.72, cafe.floorY + 0.006, -cafe.width * 0.26);
  const open = at(cafe, cafe.depth * 0.72, cafe.floorY + 0.006, cafe.width * 0.2);
  const under = furnitureShade(field, cafe, underCounter.x, underCounter.y, underCounter.z);
  const beside = furnitureShade(field, cafe, open.x, open.y, open.z);
  assert.ok(under < beside, `the floor under the bar (${under.toFixed(2)}) is as lit as the open floor (${beside.toFixed(2)})`);
  const shaded = shadeAt(context, underCounter.x, underCounter.y, underCounter.z, 0, 1, 0);
  const lit = shadeAt(context, open.x, open.y, open.z, 0, 1, 0);
  assert.ok(shaded[0] < lit[0], "the baked shade does not follow the height field");
});

test("baking writes finite colours and leaves a mesh without colours alone", () => {
  const context = lightingFor(cafe);
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  geometry.setAttribute(
    "color",
    new THREE.BufferAttribute(new Float32Array(geometry.getAttribute("position").count * 3).fill(1), 3),
  );
  geometry.translate(cafe.centerX, cafe.floorY + 1, cafe.centerZ);
  const vertices = bakeShading(geometry, context);
  assert.ok(vertices > 0, "nothing was shaded");
  const colour = geometry.getAttribute("color");
  for (let i = 0; i < colour.count; i++) {
    for (const channel of [colour.getX(i), colour.getY(i), colour.getZ(i)]) {
      assert.ok(Number.isFinite(channel), "a baked colour is not a number");
      assert.ok(channel > 0.1 && channel < 2, `a baked colour of ${channel} is out of range`);
    }
  }
  const bare = new THREE.BoxGeometry(1, 1, 1);
  assert.equal(bakeShading(bare, context), 0, "a mesh with no colours cannot be shaded");
});

test("the same room bakes to the same light twice", () => {
  const first = buildSection([cafe]);
  const second = buildSection([cafe]);
  const a = first.floors!.getAttribute("color");
  const b = second.floors!.getAttribute("color");
  for (let i = 0; i < a.count; i++) {
    assert.equal(a.getX(i), b.getX(i), "the floor's light changed between two builds");
  }
  // The floor is not one flat colour any more.
  const values = new Set<number>();
  for (let i = 0; i < a.count; i++) values.add(Math.round(a.getX(i) * 1000) / 1000);
  assert.ok(values.size > 1, "the floor baked to a single flat value");
  for (const geometry of [...Object.values(first), ...Object.values(second)]) geometry?.dispose();
});

test("glass and anything lit are drawn as they are, not shaded", () => {
  const section = buildSection([cafe]);
  const glow = section.glow;
  assert.ok(glow, "the café has nothing lit in it");
  // A lit piece keeps the colour the plan painted it: the additive pass then
  // adds the same light whoever looks at it, and a bulb is never a grey box.
  const tints = cafe.fixtures
    .filter((fixture) => fixture.lit)
    .map((fixture) => new THREE.Color(fixture.tint));
  assert.ok(tints.length > 0, "the café is lit by nothing of its own");
  const colour = glow!.getAttribute("color");
  let matched = 0;
  for (let i = 0; i < colour.count; i++) {
    const r = colour.getX(i);
    const g = colour.getY(i);
    const b = colour.getZ(i);
    const near = tints.some((tint) => Math.abs(tint.r - r) < 0.02 && Math.abs(tint.g - g) < 0.02 && Math.abs(tint.b - b) < 0.02);
    assert.ok(near, `a lit piece was shaded: ${r.toFixed(2)} ${g.toFixed(2)} ${b.toFixed(2)}`);
    matched += 1;
  }
  assert.ok(matched > 0, "no lit vertices at all");
  for (const geometry of Object.values(section)) geometry?.dispose();
});

test("every surface in the street bakes to a sane number", () => {
  for (const room of rooms.slice(0, 18)) {
    const section = buildSection([room]);
    for (const [name, geometry] of Object.entries(section)) {
      if (!geometry || name === "glow" || name === "glazing" || name === "shadows") continue;
      const colour = geometry.getAttribute("color");
      if (!colour) continue;
      for (let i = 0; i < colour.count; i += 7) {
        const r = colour.getX(i);
        const g = colour.getY(i);
        const b = colour.getZ(i);
        assert.ok(Number.isFinite(r + g + b), `${name} has a non-finite vertex colour`);
        assert.ok(r >= 0 && g >= 0 && b >= 0, `${name} has a negative vertex colour`);
        assert.ok(r < 3 && g < 3 && b < 3, `${name} baked brighter than white`);
      }
    }
    for (const geometry of Object.values(section)) geometry?.dispose();
  }
});

test("baking a section is cheap enough to do while the street loads", () => {
  const started = performance.now();
  const section = buildSection(rooms.slice(0, 9));
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 900, `nine rooms took ${elapsed.toFixed(0)} ms to build and bake`);
  for (const geometry of Object.values(section)) geometry?.dispose();
});

test("depth is measured from the glass, whichever way the shop faces", () => {
  for (const room of rooms.slice(0, 20)) {
    const front = at(room, 0, room.floorY + 1, 0);
    const back = at(room, room.depth, room.floorY + 1, 0);
    assert.ok(Math.abs(depthFromFrontage(room, front.x)) < 0.001, "the frontage is not at zero");
    assert.ok(
      Math.abs(depthFromFrontage(room, back.x) - room.depth) < 0.001,
      "the back wall is not at the room's depth",
    );
  }
});

test("the summary names the lights a room has", () => {
  const summary = lightingSummary(cafe);
  assert.match(summary, /\d+ lamp/);
  assert.match(summary, /1 window/);
  assert.match(summary, /height field \d+x\d+/);
});

test("every trade is lit like itself, not like the last shop on the street", () => {
  const kinds = [...new Set(rooms.map((room) => room.kind))];
  assert.ok(kinds.length >= 5, `only ${kinds.length} trades are lit`);
  const seen = new Map<string, string>();
  for (const kind of kinds) {
    const preset = LIGHT_PRESETS[kind];
    assert.ok(preset, `${kind} has no lighting`);
    const key = preset.filament.map((c) => c.toFixed(2)).join(",");
    assert.ok(!seen.has(key), `${kind} is lit exactly like ${seen.get(key)}`);
    seen.set(key, kind);
    const [r, g, b] = preset.filament;
    assert.ok(r >= g && g >= b, `${kind}'s lamps are not warm: ${key}`);
    // The lamps have to be strong enough to leave a pool of light on the
    // counter rather than a wash across the whole wall, and no stronger, or
    // every surface clips to white.
    assert.ok(preset.lampStrength > 0.3 && preset.lampStrength < 2.2, `${kind} has an odd lamp strength`);
    assert.ok(preset.daylightStrength > 0.2, `${kind} has no daylight at all`);
  }
  // The florist sees the street; the bookseller does not.
  assert.ok(
    LIGHT_PRESETS.florist.daylightStrength > LIGHT_PRESETS.books.daylightStrength,
    "a florist wants the light on the flowers, a bookshop does not",
  );
  assert.ok(
    LIGHT_PRESETS.cafe.filament[2] < LIGHT_PRESETS.market.filament[2],
    "a café burns warmer than a grocer's strip light",
  );
});

test("the trade decides the light a room is actually baked with", () => {
  for (const room of rooms.slice(0, 30)) {
    const preset = presetFor(room);
    assert.equal(preset, LIGHT_PRESETS[room.kind], "the room is not using its trade's preset");
    const lights = roomLights(room);
    const lamps = lights.filter((light) => light.kind === "lamp");
    // The pendants hung in the plan burn at the trade's own strength; the bulbs
    // in the fittings over the work are the same filament, closer to the stone,
    // and therefore brighter per metre.
    const pendants = room.lamps.map((lamp) =>
      lamps.find((light) => Math.abs(light.x - lamp.x) < 1e-9 && Math.abs(light.z - lamp.z) < 1e-9),
    );
    assert.ok(pendants.every(Boolean), "a pendant has no light");
    for (const lamp of pendants) {
      assert.deepEqual(lamp!.colour, preset.filament, "a pendant is not the trade's colour");
      assert.equal(lamp!.strength, preset.lampStrength, "a pendant is not the trade's strength");
    }
    for (const lamp of lamps) {
      assert.deepEqual(lamp.colour, preset.filament, "a lamp is not the trade's colour");
      assert.ok(lamp.strength <= preset.lampStrength, "a fitting burns hotter than the trade allows");
      assert.ok(lamp.strength > 0.2, "a lamp is barely lit");
    }
    const window = lights.find((light) => light.kind === "window");
    assert.ok(window, "no daylight");
    assert.deepEqual(window!.colour, preset.daylight);
  }
});

test("a florist's room bakes cooler than a bookshop's, room for room", () => {
  const mean = (kind: string) => {
    const sample = rooms.filter((room) => room.kind === kind).slice(0, 6);
    assert.ok(sample.length > 0, `no ${kind}s in the city`);
    let blue = 0;
    let red = 0;
    for (const room of sample) {
      const context = lightingFor(room);
      const point = at(room, room.depth * 0.5, room.floorY + 0.9, 0);
      const shade = shadeAt(context, point.x, point.y, point.z, 0, 0, 1);
      red += shade[0];
      blue += shade[2];
    }
    return blue / red;
  };
  const florist = mean("florist");
  const books = mean("books");
  assert.ok(florist > books, `the florist (${florist.toFixed(3)}) is not cooler than the bookshop (${books.toFixed(3)})`);
});

test("light colours expose the preset for the probes", () => {
  const colours = lightColours(cafe);
  assert.deepEqual(colours.lamp, LIGHT_PRESETS[cafe.kind].filament);
  assert.deepEqual(colours.window, LIGHT_PRESETS[cafe.kind].daylight);
});
