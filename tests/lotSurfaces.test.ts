import test from "node:test";
import assert from "node:assert/strict";
import {
  backyardTrees,
  courtyardFences,
  createLotSurfaces,
  createPavements,
  LOT_CORRIDORS,
  PAVEMENT_FAR,
  PAVEMENT_NEAR,
  parkingStalls,
  parkedCars,
  BODY_HALF_LENGTH,
  BODY_HALF_WIDTH,
  PALM_DEPTH,
  type LotSurface,
} from "../src/game/composition/lotSurfaces.ts";
import { LOT_PATTERNS, LOT_TILE_METRES, lotRepeat } from "../src/game/composition/lotTexturePatterns.ts";
import { CITY_HALF_WIDTH, CROSS_HALF, CROSS_STREETS, ROAD_END, ROAD_START, SIDE_STREETS } from "../src/game/world.ts";

import { createBuildingLots, overlapsPlaza, PLAZA_SITES } from "../src/game/composition/districts.ts";

const surfaces = createLotSurfaces();

test("courtyard surfaces cover every block on both sides and stay deterministic", () => {
  assert.deepEqual(surfaces, createLotSurfaces());
  assert.ok(surfaces.length >= 60);
  assert.equal(new Set(surfaces.map((surface) => surface.id)).size, surfaces.length);
  for (const kind of ["paving", "parking", "lawn", "alley"] as const) {
    assert.ok(surfaces.some((surface) => surface.kind === kind), kind);
  }
  for (const side of [-1, 1] as const) {
    assert.ok(surfaces.filter((surface) => surface.side === side).length >= 30);
  }
});

test("no courtyard surface intrudes into a drivable corridor or past the city edge", () => {
  for (const surface of surfaces) {
    assert.ok(surface.width > 0 && surface.length > 0);
    const near = Math.abs(surface.x) - surface.width / 2;
    const far = Math.abs(surface.x) + surface.width / 2;
    for (const avenue of SIDE_STREETS) {
      // A surface may sit before or after an avenue, never across it.
      const crosses = near < avenue + 10.3 && far > avenue - 10.3;
      assert.equal(crosses, false, `${surface.id} crosses ${avenue}`);
    }
    assert.ok(far <= CITY_HALF_WIDTH, surface.id);
  }
  // The paving band starts behind the pavement, not under it.
  const inner = surfaces.filter((surface) => surface.id.startsWith("inner"));
  for (const surface of inner) assert.ok(Math.abs(surface.x) - surface.width / 2 >= 10.3);
  assert.deepEqual(LOT_CORRIDORS.avenues, SIDE_STREETS);
});

test("courtyard bands abut without overlapping, so no two planes z-fight", () => {
  for (let i = 0; i < surfaces.length; i++) {
    for (let j = i + 1; j < surfaces.length; j++) {
      const a = surfaces[i], b = surfaces[j];
      if (a.side !== b.side) continue;
      const overlapX = Math.abs(a.x - b.x) < (a.width + b.width) / 2 - 1e-6;
      const overlapZ = Math.abs(a.z - b.z) < (a.length + b.length) / 2 - 1e-6;
      assert.equal(overlapX && overlapZ, false, `${a.id} overlaps ${b.id}`);
    }
  }
  // Six bands per block side: two paving strips, parking, lawn, alley and the edge row.
  const perBlock = new Map<string, number>();
  for (const surface of surfaces) {
    const key = `${surface.block}:${surface.side}`;
    perBlock.set(key, (perBlock.get(key) ?? 0) + 1);
  }
  assert.deepEqual([...new Set(perBlock.values())], [6]);
  // The band between the street row and the mid-block row is paved, not empty.
  const inner = surfaces.filter((surface) => surface.id.startsWith("inner"));
  assert.ok(inner.every((surface) => surface.kind === "paving"));
  assert.ok(inner.every((surface) => Math.abs(surface.x) - surface.width / 2 >= 30.7));
});

test("courtyard fences only stand in the gaps between buildings", () => {
  const lots = createBuildingLots();
  for (const fence of courtyardFences()) {
    for (const lot of lots) {
      const crossesX = Math.abs(fence.x - lot.x) < 0.2 + lot.d / 2;
      const crossesZ = Math.abs(fence.z - lot.z) < fence.length / 2 + lot.w / 2;
      assert.equal(crossesX && crossesZ, false, `fence ${fence.x},${fence.z} cuts ${lot.x},${lot.z}`);
    }
    assert.ok(fence.length >= 2.5 && fence.length <= 12);
  }
});

test("parking stalls fit inside their court and are spaced for a car", () => {
  const courts = surfaces.filter((surface) => surface.kind === "parking");
  assert.ok(courts.length > 0);
  const stalls = courts.flatMap(parkingStalls);
  assert.ok(stalls.length > 100);
  for (const stall of stalls) {
    const court = courts.find((candidate) => Math.abs(stall.x - candidate.x) <= candidate.width / 2 + 1e-9 && Math.abs(stall.z - candidate.z) <= candidate.length / 2 + 1e-9);
    assert.ok(court, `${stall.x},${stall.z}`);
  }
  const along = stalls.filter((stall) => Math.abs(stall.x - courts[0].x) > 1);
  // Stalls are 3.1 m apart, which leaves room for a door to open.
  for (let i = 1; i < along.length; i++) assert.ok(Math.abs(along[i].z - along[i - 1].z) >= 3);
  assert.deepEqual(parkingStalls(courts[0]), parkingStalls(courts[0]));
  assert.deepEqual(parkingStalls({ ...courts[0], kind: "lawn" } as LotSurface), []);
});

test("back-yard trees sit on lawns and fences close the courtyards", () => {
  const lawns = surfaces.filter((surface) => surface.kind === "lawn");
  const trees = backyardTrees();
  assert.ok(trees.length >= lawns.length);
  assert.deepEqual(trees, backyardTrees());
  for (const tree of trees) {
    assert.ok(lawns.some((lawn) => Math.abs(tree.x - lawn.x) <= lawn.width / 2 && Math.abs(tree.z - lawn.z) <= lawn.length / 2));
    assert.ok(tree.scale > 0.5 && tree.scale < 1.5);
  }
  const fences = courtyardFences();
  assert.ok(fences.length > 0);
  assert.deepEqual(fences, courtyardFences());
  for (const fence of fences) {
    assert.equal(fence.side === -1 || fence.side === 1, true);
    assert.ok(fence.length > 0);
    // Fences stand off the pavement, inside the block.
    for (const avenue of SIDE_STREETS) assert.ok(Math.abs(Math.abs(fence.x) - avenue) > 10.3);
  }
});

test("surface textures tile by real metres rather than by eyeballed repeats", () => {
  for (const kind of Object.keys(LOT_TILE_METRES) as Array<keyof typeof LOT_TILE_METRES>) {
    assert.equal(typeof LOT_PATTERNS[kind], "function");
    assert.ok(LOT_TILE_METRES[kind] > 0);
    const [rx, ry] = lotRepeat(kind, LOT_TILE_METRES[kind] * 4, LOT_TILE_METRES[kind] * 6);
    assert.equal(rx, 4);
    assert.ok(ry >= 1 && ry <= 40);
    // A long strip is tiled along its length, not clamped to one tile.
    assert.ok(lotRepeat(kind, LOT_TILE_METRES[kind], 200)[1] > 2);
    // Degenerate sizes fall back to a single tile instead of NaN repeats.
    assert.deepEqual(lotRepeat(kind, NaN, -5), [1, 1]);
    assert.deepEqual(lotRepeat(kind, 0, 0), [1, 1]);
  }
});

test("pavement stops at every cross street and never lies on a roadway", () => {
  const strips = createPavements();
  assert.deepEqual(strips, createPavements());
  // Three avenues, two sides, one strip per clear block.
  assert.ok(strips.length >= 30);
  for (const strip of strips) {
    // A strip spans from the kerb to the building frontage, not into the lanes.
    // Measured outwards from the avenue centre, so side -1 is mirrored.
    const inner = Math.abs(strip.x - strip.avenue) - strip.width / 2;
    const outer = Math.abs(strip.x - strip.avenue) + strip.width / 2;
    assert.ok(inner >= PAVEMENT_NEAR - 1e-6, strip.id);
    assert.ok(outer <= PAVEMENT_FAR + 1e-6, strip.id);
    // No strip may cross an intersection: this is what put a paving slab across
    // the roadway before.
    const high = strip.z + strip.length / 2;
    const low = strip.z - strip.length / 2;
    for (const cross of CROSS_STREETS) {
      const crosses = high > cross + CROSS_HALF + 1e-6 && low < cross - CROSS_HALF - 1e-6;
      assert.equal(crosses, false, `${strip.id} crosses ${cross}`);
    }
  }
  assert.equal(PAVEMENT_FAR - PAVEMENT_NEAR > 3, true);
  // Every strip stops at a junction kerb or at the end of the road, with no gap
  // in between: the pavement runs the whole frontage, block by block.
  const edges = [
    ...CROSS_STREETS.flatMap((cross) => [cross + CROSS_HALF, cross - CROSS_HALF]),
  ].sort((a, b) => b - a);
  for (const avenue of SIDE_STREETS) for (const side of [-1, 1] as const) {
    const lanes = strips.filter((strip) => strip.avenue === avenue && strip.side === side);
    for (const strip of lanes) {
      const high = strip.z + strip.length / 2;
      const low = strip.z - strip.length / 2;
      // Both ends of a strip must land on a junction kerb (or the road end).
      const endsOnKerb = (value: number) => value >= ROAD_START - 1e-6
        || value <= ROAD_END + 1e-6
        || edges.some((edge) => Math.abs(edge - value) < 1e-6);
      assert.ok(endsOnKerb(high), `${strip.id} high end ${high}`);
      assert.ok(endsOnKerb(low), `${strip.id} low end ${low}`);
    }
  }
});

test("courtyards have parked cars, and no car leaves its own court", () => {
  const cars = parkedCars();
  // The courts had 808 stalls and not one car in them.
  assert.ok(cars.length > 60, `${cars.length} cars`);
  assert.deepEqual(parkedCars(), cars);
  const courts = surfaces.filter((surface) => surface.kind === "parking");
  for (const car of cars) {
    // A car is 4.7 m long; half of it has to stay inside the court, so it can
    // never poke through a fence or stand on the lawn behind it.
    const court = courts.find((candidate) =>
      Math.abs(car.x - candidate.x) + 1.2 <= candidate.width / 2 + 1e-9
      && Math.abs(car.z - candidate.z) + 2.4 <= candidate.length / 2 + 1e-9);
    assert.ok(court, `car at ${car.x.toFixed(1)},${car.z.toFixed(1)} is outside every court`);
  }
  // Most places stay empty: a full court is a car park, not a street.
  assert.ok(cars.length < surfaces.flatMap(parkingStalls).length * 0.35, `${cars.length} cars is too full`);
  assert.ok(new Set(cars.map((car) => car.color)).size > 4, "a court needs more than one colour of car");
  for (const car of cars) {
    assert.match(car.color, /^#[0-9a-f]{6}$/i);
    assert.ok(car.careless >= 0 && car.careless <= 1);
  }
});

test("palm rows stand on the paving slab, not on the kerb line or the roadway", () => {
  // Palms are placed at PALM_DEPTH off the avenue centre and drawn from that
  // base; 7.6 m put the trunk half a metre from the kerb, and y = 0 buried the
  // root ring 0.15 m inside the stone.
  assert.equal(PALM_DEPTH, (PAVEMENT_NEAR + PAVEMENT_FAR) / 2);
  assert.ok(PALM_DEPTH > PAVEMENT_NEAR && PALM_DEPTH < PAVEMENT_FAR);
  // Trunk radius plus root flare is 0.155 + 0.06 + 0.2 m at the widest.
  assert.ok(PALM_DEPTH - PAVEMENT_NEAR > 0.42, "the root flare must clear the kerb");
  assert.ok(PAVEMENT_FAR - PALM_DEPTH > 0.42, "and the shop fronts");
});

test("parking stalls and parked cars stay strictly outside reserved plazas", () => {
  const stalls = surfaces.flatMap(parkingStalls);
  for (const stall of stalls) {
    const footprint = { x: stall.x, z: stall.z, d: BODY_HALF_WIDTH * 2, w: BODY_HALF_LENGTH * 2 };
    for (const plaza of PLAZA_SITES) {
      assert.equal(overlapsPlaza(footprint, plaza, 0.8), false, `stall (${stall.x},${stall.z}) enters ${plaza.id}`);
    }
  }
  for (const car of parkedCars()) {
    const footprint = { x: car.x, z: car.z, d: BODY_HALF_WIDTH * 2, w: BODY_HALF_LENGTH * 2 };
    for (const plaza of PLAZA_SITES) {
      assert.equal(overlapsPlaza(footprint, plaza, 0.8), false, `parked car (${car.x},${car.z}) enters ${plaza.id}`);
    }
  }
});
