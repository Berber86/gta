import test from "node:test";
import assert from "node:assert/strict";
import { createStreetClutter, type Furniture, type ParkedCar, type Pole, type WireSpan } from "../src/game/graphics/streetClutter.ts";
import { CROSS_STREETS, CROSS_HALF, ROAD_END, ROAD_START, SIDE_STREETS } from "../src/game/world.ts";

function nearest(values: readonly number[], value: number) {
  return values.reduce((best, other) => (Math.abs(other - value) < Math.abs(best - value) ? other : best), values[0]);
}

function onAvenueX(x: number, lo: number, hi: number) {
  return SIDE_STREETS.some((avenue) => {
    const offset = Math.abs(x - avenue);
    return offset >= lo && offset <= hi;
  });
}

function clearOfCrossings(z: number, margin: number) {
  return CROSS_STREETS.every((cross) => Math.abs(z - cross) > CROSS_HALF + margin);
}

test("street clutter layout is reproducible and changes with the seed", () => {
  assert.deepEqual(createStreetClutter(), createStreetClutter());
  assert.notDeepEqual(createStreetClutter(), createStreetClutter(7));
});

test("utility poles stand on sidewalks, clear of crossings", () => {
  const { poles } = createStreetClutter();
  assert.ok(poles.length > 80, `expected a dense pole grid, got ${poles.length}`);
  for (const pole of poles) {
    assert.ok(onAvenueX(pole.x, 7.45, 7.65), `pole x ${pole.x}`);
    assert.ok(clearOfCrossings(pole.z, 6), `pole z ${pole.z}`);
    // Sidewalk blocks extend 20 m past both road ends.
    assert.ok(pole.z <= ROAD_START + 20 && pole.z >= ROAD_END - 20);
    assert.ok(pole.height > 8 && pole.height < 10);
  }
});

test("wires connect finite endpoints and sag downwards", () => {
  const { wires } = createStreetClutter();
  assert.ok(wires.length > 250, `expected many spans, got ${wires.length}`);
  for (const wire of wires) {
    assert.ok([wire.ax, wire.ay, wire.az, wire.bx, wire.by, wire.bz].every(Number.isFinite));
    assert.ok(wire.ay > 3 && wire.by > 3, "wires stay high above the road");
    assert.ok(wire.sag > 0 && wire.sag <= 2.5);
    assert.ok(wire.segments >= 5);
  }
});

test("parked cars stay in parking strips and out of intersections", () => {
  const { cars } = createStreetClutter();
  assert.ok(cars.length > 300, `expected a busy parking lane, got ${cars.length}`);
  for (const car of cars) {
    const onAvenue = onAvenueX(car.x, 6.15, 6.45);
    const onCross = CROSS_STREETS.some((cross) => Math.abs(car.z - cross) >= 5.7 && Math.abs(car.z - cross) <= 6.1)
      && SIDE_STREETS.every((avenue) => Math.abs(car.x - avenue) > 13);
    assert.ok(onAvenue || onCross, `car outside parking strips ${car.x},${car.z}`);
    if (onAvenue) assert.ok(clearOfCrossings(car.z, 14), `car too close to crossing ${car.z}`);
    assert.ok(car.scale > 0.9 && car.scale < 1.05);
  }
});

test("furniture stays on sidewalks and shelves clear of drivable lanes", () => {
  const { furniture } = createStreetClutter();
  assert.ok(furniture.length > 200, `expected crowded sidewalks, got ${furniture.length}`);
  const kinds = new Set<string>();
  for (const item of furniture) {
    kinds.add(item.kind);
    const onAvenueWalk = onAvenueX(item.x, 7.25, 10.85);
    const onCrossWalk = CROSS_STREETS.some((cross) => Math.abs(item.z - cross) >= 8.5 && Math.abs(item.z - cross) <= 9.2)
      && SIDE_STREETS.every((avenue) => Math.abs(item.x - avenue) > 13);
    assert.ok(onAvenueWalk || onCrossWalk, `furniture off the sidewalk ${item.kind} ${item.x},${item.z}`);
    if (onAvenueWalk) assert.ok(clearOfCrossings(item.z, 8), `furniture too close to crossing ${item.z}`);
  }
  assert.ok(kinds.size >= 6, "varied furniture kinds");
});

test("parking ticks mark bays without entering crossings", () => {
  const { ticks } = createStreetClutter();
  assert.ok(ticks.length > 1200, `expected dense bay markings, got ${ticks.length}`);
  for (const tick of ticks) {
    const onAvenue = onAvenueX(tick.x, 6.2, 6.4);
    const onCross = CROSS_STREETS.some((cross) => Math.abs(tick.z - cross) >= 5.75 && Math.abs(tick.z - cross) <= 6.05);
    assert.ok(onAvenue || onCross);
  }
});

test("no parked car collides with a pole or furniture piece", () => {
  const clutter = createStreetClutter();
  const furnitureHalf: Record<string, [number, number]> = {
    bench: [0.3, 0.85], bin: [0.34, 0.34], hydrant: [0.2, 0.2], meter: [0.12, 0.12],
    mailbox: [0.33, 0.36], bollard: [0.12, 0.12], planter: [0.58, 0.58], newsbox: [0.28, 0.25],
  };
  const obstacles: Array<{ x: number; z: number; hx: number; hz: number }> = [
    ...clutter.poles.map((p: Pole) => ({ x: p.x, z: p.z, hx: 0.2, hz: 0.2 })),
    ...clutter.furniture.map((f: Furniture) => {
      const [hx, hz] = furnitureHalf[f.kind];
      const turned = Math.abs(Math.sin(f.yaw)) > 0.7;
      return { x: f.x, z: f.z, hx: turned ? hz : hx, hz: turned ? hx : hz };
    }),
  ];
  for (const car of clutter.cars as readonly ParkedCar[]) {
    const carHx = 0.95 * car.scale;
    const carHz = 2.42 * car.scale;
    for (const obstacle of obstacles) {
      const overlapX = carHx + obstacle.hx - Math.abs(car.x - obstacle.x);
      const overlapZ = carHz + obstacle.hz - Math.abs(car.z - obstacle.z);
      assert.ok(overlapX <= 0.05 || overlapZ <= 0.05, `car overlaps obstacle at ${car.x},${car.z}`);
    }
  }
});

test("wire spans never drop below the height of a delivery van", () => {
  for (const wire of createStreetClutter().wires as readonly WireSpan[]) {
    const lowest = Math.min(wire.ay, wire.by) - wire.sag;
    assert.ok(lowest > 3.5, `wire dips to ${lowest}`);
  }
});
