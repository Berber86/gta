import test from "node:test";
import assert from "node:assert/strict";
import {
  createPedestrians,
  createSidewalkSegments,
  nearestPedestrians,
  pedestrianPosition,
  shopBandsFor,
  shopBehind,
  walkingSchedule,
} from "../src/game/cityLife/pedestrians.ts";
import { CROSS_HALF, CROSS_STREETS, ROAD_END, ROAD_START, SIDE_STREETS } from "../src/game/world.ts";
import {
  advanceCrossTraffic,
  crossStreetPhase,
  signalPhase,
  SIGNAL_PERIOD,
} from "../src/game/trafficSignals.ts";

test("sidewalk segments cover both sides of every avenue without entering intersections", () => {
  const segments = createSidewalkSegments();
  assert.ok(segments.length >= 36);
  for (const avenue of SIDE_STREETS) {
    for (const side of [-1, 1]) {
      assert.ok(segments.some((segment) => segment.avenue === avenue && segment.side === side));
    }
  }
  for (const segment of segments) {
    assert.ok(segment.minZ < segment.maxZ);
    assert.ok(segment.minZ >= ROAD_END && segment.maxZ <= ROAD_START);
    assert.ok(Math.abs(segment.x - segment.avenue) >= 7);
    assert.ok(Math.abs(segment.x - segment.avenue) <= 11);
    for (const crossing of CROSS_STREETS) {
      assert.ok(segment.maxZ <= crossing - CROSS_HALF || segment.minZ >= crossing + CROSS_HALF);
    }
  }
});

test("population and clothing are reproducible but change with the seed", () => {
  const first = createPedestrians();
  assert.deepEqual(first, createPedestrians());
  assert.notDeepEqual(first, createPedestrians(4));
  assert.ok(first.length > 50);
  assert.equal(new Set(first.map((person) => person.id)).size, first.length);
  assert.ok(new Set(first.map((person) => person.shirt)).size >= 5);
  assert.ok(new Set(first.map((person) => person.skin)).size >= 3);
  assert.ok(first.every((person) => person.speed > 0 && person.height > 1));
});

test("every pedestrian remains on a sidewalk even after long periods", () => {
  for (const person of createPedestrians()) {
    for (const time of [0, 1, 12, 30, 120, 1000, 10000]) {
      const point = pedestrianPosition(person, time);
      assert.ok(point.z >= person.segment.minZ - 1e-9 && point.z <= person.segment.maxZ + 1e-9);
      // People keep their own line inside the pavement, but never leave it.
      assert.ok(Math.abs(point.x - person.segment.x) <= 1.9, `x ${point.x} for ${person.segment.x}`);
      assert.ok(point.direction === -1 || point.direction === 1);
      // Gait is now a stride phase in radians, not a sine of it.
      assert.ok(point.gait >= 0 && point.gait < Math.PI * 2 + 1e-9);
      assert.ok(Number.isFinite(point.walkingTime));
    }
  }
});

test("turnaround at end of a sidewalk is continuous", () => {
  const person = { ...createPedestrians()[0], initialDistance: 2, speed: 1, direction: 1 as const, walkSeconds: 10000, pauseSeconds: 0, scheduleOffset: 0 };
  const length = person.segment.maxZ - person.segment.minZ;
  const time = length - 2;
  const before = pedestrianPosition(person, time - 0.01);
  const at = pedestrianPosition(person, time);
  const after = pedestrianPosition(person, time + 0.01);
  assert.equal(before.direction, 1);
  assert.equal(after.direction, -1);
  assert.ok(Math.abs(at.z - person.segment.maxZ) < 1e-9);
  assert.ok(Math.abs(before.z - after.z) < 1e-9);
});

test("walking schedule stops without teleporting, then resumes", () => {
  const before = walkingSchedule(9.99, 10, 3, 0);
  const paused = walkingSchedule(11, 10, 3, 0);
  const late = walkingSchedule(12.99, 10, 3, 0);
  const after = walkingSchedule(13.01, 10, 3, 0);
  assert.equal(before.waiting, false);
  assert.equal(paused.waiting, true);
  assert.equal(late.walkingTime, 10);
  assert.equal(after.waiting, false);
  assert.ok(Math.abs(after.walkingTime - 10.01) < 1e-9);
  assert.equal(walkingSchedule(-1, 10, 3, 0).walkingTime, 0);
  assert.equal(walkingSchedule(NaN, 10, 3, 0).waiting, false);
});

test("paused pedestrians keep their position and do not animate limbs", () => {
  const source = createPedestrians()[0];
  const person = { ...source, walkSeconds: 5, pauseSeconds: 2, scheduleOffset: 0 };
  const first = pedestrianPosition(person, 5.2);
  const second = pedestrianPosition(person, 6.8);
  assert.equal(first.waiting, true);
  assert.equal(first.z, second.z);
  // A waiting person is not frozen: the rig holds the legs in a relaxed stance and
  // animates the head, so the phase they stopped on is kept rather than zeroed.
  assert.equal(first.gait, second.gait);
  assert.equal(first.walkingTime, second.walkingTime);
});

test("nearest population is limited, sorted and excludes distant people", () => {
  const people = createPedestrians();
  const anchor = pedestrianPosition(people[0], 0);
  const selected = nearestPedestrians(people, 0, anchor.x, anchor.z, 50, 4);
  assert.ok(selected.length > 0 && selected.length <= 4);
  const distances = selected.map((person) => {
    const point = pedestrianPosition(person, 0);
    return Math.hypot(point.x - anchor.x, point.z - anchor.z);
  });
  assert.ok(distances.every((distance, index) => distance <= 50 && (index === 0 || distances[index - 1] <= distance)));
  assert.deepEqual(nearestPedestrians(people, 0, NaN, 0, 50, 5), []);
  assert.deepEqual(nearestPedestrians(people, 0, 0, 0, 0, 5), []);
  assert.deepEqual(nearestPedestrians(people, 0, 0, 0, 50, 0), []);
});

test("cross traffic never gets green while avenue traffic has green or yellow", () => {
  for (let intersection = 0; intersection < CROSS_STREETS.length; intersection++) {
    for (let time = 0; time < SIGNAL_PERIOD * 2; time += 0.25) {
      const avenue = signalPhase(time, intersection);
      const cross = crossStreetPhase(time, intersection);
      if (avenue !== "red") assert.equal(cross, "red");
      if (cross !== "red") assert.equal(avenue, "red");
    }
  }
  assert.equal(crossStreetPhase(NaN, 0), "red");
  assert.equal(crossStreetPhase(0, Infinity), "red");
});

test("cross traffic brakes before red and resumes on green", () => {
  let position = -40;
  let speed = 12;
  for (let i = 0; i < 160; i++) {
    const result = advanceCrossTraffic(1, position, 1, speed, 12, 0.05, [0], 0);
    position = result.z;
    speed = result.speed;
  }
  assert.ok(position <= -11.5 + 1e-6);
  assert.ok(speed < 0.2);
  for (let i = 0; i < 100; i++) {
    const result = advanceCrossTraffic(32, position, 1, speed, 12, 0.05, [0], 0);
    position = result.z;
    speed = result.speed;
  }
  assert.ok(position > 0);
  assert.ok(speed > 5);
});

test("cross traffic does not reverse after entering a junction", () => {
  const result = advanceCrossTraffic(0, -5, 1, 8, 10, 0.1, [0], 0);
  assert.ok(result.z > -5);
  assert.ok(result.speed > 0);
});

test("cross traffic remains at the stop line at several frame rates and both directions", () => {
  for (const direction of [-1, 1] as const) {
    for (const dt of [1 / 20, 1 / 30, 1 / 60, 1 / 120]) {
      let position = -direction * 39;
      let speed = 11;
      for (let time = 0; time < 10; time += dt) {
        const result = advanceCrossTraffic(0, position, direction, speed, 11, dt, [0], 0);
        position = result.z;
        speed = result.speed;
      }
      assert.ok(-position * direction >= 11.5 - 1e-6);
      assert.ok(speed < 0.2);
    }
  }
});

test("zero or invalid time steps do not move cross traffic", () => {
  assert.deepEqual(advanceCrossTraffic(0, 10, 1, 5, 10, 0, [0], 0), { z: 10, speed: 5 });
  assert.deepEqual(advanceCrossTraffic(0, 10, 1, 5, 10, NaN, [0], 0), { z: 10, speed: 5 });
});

import { findLeadVehicle, followingSpeed, isSpawnClear, limitFollowingMovement, recyclingTarget, type RoadVehicle } from "../src/game/cityLife/trafficFlow.ts";

function vehicle(changes: Partial<RoadVehicle> = {}): RoadVehicle {
  return { x: 1.75, z: -20, axis: "z", dir: -1, speed: 10, baseSpeed: 12, ...changes };
}

test("lead vehicle selection filters lanes and picks the closest ahead", () => {
  const follower = vehicle();
  const nearest = vehicle({ z: -29, speed: 0 });
  const others = [
    follower,
    vehicle({ z: -40 }),
    vehicle({ z: -25, x: 5.25 }),
    vehicle({ z: -22, dir: 1 }),
    vehicle({ z: -19 }),
    nearest,
  ];
  const lead = findLeadVehicle(follower, others)!;
  assert.equal(lead.vehicle, nearest);
  assert.equal(lead.distance, 9);
  assert.equal(findLeadVehicle(follower, others, 8), null);
});

test("following responds to gaps and cannot pass a stationary vehicle", () => {
  const follower = vehicle();
  const leader = vehicle({ z: -28, speed: 0 });
  const lead = findLeadVehicle(follower, [leader])!;
  assert.ok(followingSpeed(follower, lead) < follower.baseSpeed);
  const limited = limitFollowingMovement(follower, -26, 12, lead);
  assert.equal(limited.position, -22);
  assert.equal(limited.speed, 0);
  assert.equal(followingSpeed(follower, null), follower.baseSpeed);
  assert.equal(followingSpeed(follower, { vehicle: leader, distance: 6 }), 0);
});

test("lead handling also works along cross streets in either direction", () => {
  for (const dir of [-1, 1] as const) {
    const follower = vehicle({ axis: "x", dir, x: 0, z: -127.6 });
    const leader = vehicle({ axis: "x", dir, x: 10 * dir, z: -127.6, speed: 0 });
    const lead = findLeadVehicle(follower, [follower, leader])!;
    assert.equal(lead.distance, 10);
    const limited = limitFollowingMovement(follower, 7 * dir, 10, lead);
    assert.equal(limited.position, 4 * dir);
  }
});

test("traffic recycling waits until both player and lane are clear", () => {
  const npc = vehicle();
  const player = { x: 1.75, z: -690 };
  assert.equal(isSpawnClear(npc, -694, [npc], player), false);
  assert.equal(isSpawnClear(npc, -694, [npc], { x: 20, z: -690 }), true);
  const other = vehicle({ z: -690, dir: 1 });
  assert.equal(isSpawnClear(npc, -694, [npc, other], { x: 20, z: -690 }), false);
  assert.equal(isSpawnClear(npc, NaN, [npc], player), false);
});

test("traffic is recycled into a band around the player, never in view", () => {
  const head = ROAD_START - 6, tail = ROAD_END + 6;
  const common = { head, tail, behind: 190, ahead: 300 };
  // Driving towards -z means ahead is a smaller z. A car far behind the player
  // is moved to the far end of the band ahead of them.
  const moved = recyclingTarget({ ...common, position: -100, playerPosition: -300, dir: -1 });
  assert.ok(moved !== null && (moved - -300) * -1 > 190, "behind car must land ahead");
  // 310 m ahead is pulled back behind the player, out of sight.
  const pulled = recyclingTarget({ ...common, position: -660, playerPosition: -350, dir: -1 });
  assert.ok(pulled !== null && (pulled - -350) * -1 < 0);
  // Just inside the band nothing happens: the jump would be shorter than 40 m.
  assert.equal(recyclingTarget({ ...common, position: -640, playerPosition: -350, dir: -1 }), null);
  assert.equal(recyclingTarget({ ...common, position: -350, playerPosition: -300, dir: -1 }), null);
  // A target outside the road is refused rather than clamping traffic into a wall.
  // (Player near the end of the road: the chosen spot would be past the edge.)
  assert.equal(recyclingTarget({ ...common, position: -660, playerPosition: -680, dir: -1, ahead: 300 }), null);
  // Driving the other way is symmetric: a car behind in +z goes ahead in +z.
  const otherWay = recyclingTarget({ ...common, position: -100, playerPosition: 0, dir: 1 });
  assert.ok(otherWay === null || otherWay > 0);
  // Degenerate input never throws and never recycles.
  assert.equal(recyclingTarget({ ...common, position: NaN, playerPosition: 0, dir: -1 }), null);
  assert.equal(recyclingTarget({ ...common, position: -100, playerPosition: -300, dir: -1, behind: 0 }), null);
  assert.equal(recyclingTarget({ ...common, position: -100, playerPosition: -300, dir: -1, head: tail, tail: head }), null);
});

test("a pause in front of a shop becomes window shopping", () => {
  const people = createPedestrians(48301, "full");
  const bands = shopBandsFor("full");
  assert.ok(bands.length > 100, `only ${bands.length} shopfront bands`);

  let walking = 0;
  let paused = 0;
  let browsing = 0;
  for (const person of people) {
    for (let time = 0; time < 90; time += 0.4) {
      const point = pedestrianPosition(person, time);
      assert.ok(Number.isFinite(point.facing));
      if (!point.waiting) {
        walking += 1;
        // On the move the body points down the pavement, exactly as before.
        assert.equal(point.facing, point.direction === 1 ? 0 : Math.PI);
        assert.equal(point.browsing, false);
        continue;
      }
      paused += 1;
      if (!point.browsing) {
        assert.equal(point.facing, point.direction === 1 ? 0 : Math.PI, "a plain rest keeps facing the walk");
        continue;
      }
      browsing += 1;
      // Browsing means square to the frontage: within a quarter radian of it,
      // and turned towards the wall on this side of the pavement.
      const square = person.segment.side * Math.PI / 2;
      assert.ok(Math.abs(point.facing - square) <= 0.25, `facing ${point.facing.toFixed(2)} at a window`);
      assert.ok(point.z >= person.segment.minZ && point.z <= person.segment.maxZ);
      assert.equal(shopBehind(person.scope, person.segment.avenue, person.segment.side, point.z), true);
      assert.ok(person.segment.side * (point.x - person.segment.x) > 0.3, "browsing happens on the shop side of the walk");
    }
  }
  assert.ok(walking > paused, "people are mostly walking");
  assert.ok(browsing > 40, `only ${browsing} window-shopping samples`);
  assert.ok(browsing < paused * 0.6, "not every stop is a shop window");
});
