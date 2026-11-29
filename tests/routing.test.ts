import { test } from "node:test";
import { strict as assert } from "node:assert";
import {
  distance,
  findRoute,
  formatDistance,
  nearestRoadPoint,
  nextManeuver,
  pathDistance,
  simplifyPath,
} from "../src/game/navigation/routing.ts";
import { DESTINATIONS } from "../src/game/navigation/destinations.ts";
import { isDriveable, SIDE_STREETS, CROSS_STREETS } from "../src/game/world.ts";

test("nearest road chooses an avenue for a car near its lane", () => {
  assert.deepEqual(nearestRoadPoint({ x: 4, z: -90 }), { x: 0, z: -90 });
  assert.deepEqual(nearestRoadPoint({ x: 74, z: -90 }), { x: 78, z: -90 });
  assert.deepEqual(nearestRoadPoint({ x: -75, z: -300 }), { x: -78, z: -300 });
});

test("nearest road chooses cross streets when closer", () => {
  assert.deepEqual(nearestRoadPoint({ x: 40, z: -129 }), { x: 40, z: -130 });
  assert.deepEqual(nearestRoadPoint({ x: -40, z: -389 }), { x: -40, z: -390 });
});

test("nearest road clamps projections to the finite network", () => {
  const point = nearestRoadPoint({ x: 0, z: 900 });
  assert.deepEqual(point, { x: 0, z: 60 });
  const other = nearestRoadPoint({ x: 0, z: -900 });
  assert.deepEqual(other, { x: 0, z: -700 });
});

test("a direct route stays on the same avenue", () => {
  const route = findRoute({ x: 0, z: 0 }, { x: 0, z: -200 });
  assert.ok(route);
  assert.equal(route.distance, 200);
  assert.deepEqual(route.points, [{ x: 0, z: 0 }, { x: 0, z: -200 }]);
});

test("a route between avenues uses a real intersection", () => {
  const route = findRoute({ x: 0, z: 0 }, { x: 78, z: -260 });
  assert.ok(route);
  assert.equal(route.distance, 338);
  assert.deepEqual(route.points[0], { x: 0, z: 0 });
  assert.deepEqual(route.points.at(-1), { x: 78, z: -260 });
  for (let i = 1; i < route.points.length; i++) {
    const a = route.points[i - 1];
    const b = route.points[i];
    assert.ok(a.x === b.x || a.z === b.z);
    assert.equal(isDriveable((a.x + b.x) / 2, (a.z + b.z) / 2), true);
  }
});

test("routing is symmetric in distance", () => {
  const a = { x: -78, z: -620 };
  const b = { x: 78, z: -40 };
  const forward = findRoute(a, b);
  const backward = findRoute(b, a);
  assert.ok(forward && backward);
  assert.equal(forward.distance, backward.distance);
});

test("same-point routes have no phantom distance", () => {
  const route = findRoute({ x: 0, z: -130 }, { x: 0, z: -130 });
  assert.ok(route);
  assert.equal(route.distance, 0);
  assert.equal(route.points.length, 1);
});

test("every predefined destination lies on a driveable road and can be reached", () => {
  for (const destination of DESTINATIONS) {
    assert.ok(isDriveable(destination.x, destination.z), destination.id);
    const route = findRoute({ x: 1.75, z: 0 }, destination);
    assert.ok(route, destination.id);
    assert.ok(Number.isFinite(route.distance), destination.id);
  }
});

test("all intersections can route to each other without disconnected segments", () => {
  for (const startX of SIDE_STREETS) {
    for (const startZ of CROSS_STREETS) {
      for (const endX of SIDE_STREETS) {
        for (const endZ of CROSS_STREETS) {
          const route = findRoute({ x: startX, z: startZ }, { x: endX, z: endZ });
          assert.ok(route);
          assert.ok(Math.abs(route.distance - Math.abs(startX - endX) - Math.abs(startZ - endZ)) < 0.01);
        }
      }
    }
  }
});

test("non-finite coordinates do not produce a route", () => {
  assert.equal(findRoute({ x: NaN, z: 0 }, { x: 0, z: 0 }), null);
  assert.equal(findRoute({ x: 0, z: 0 }, { x: Infinity, z: 0 }), null);
});

test("simplification removes duplicates and straight points but preserves reversals", () => {
  assert.deepEqual(simplifyPath([
    { x: 0, z: 0 },
    { x: 0, z: 0 },
    { x: 0, z: -5 },
    { x: 0, z: -10 },
    { x: 3, z: -10 },
    { x: 0, z: -10 },
  ]), [
    { x: 0, z: 0 },
    { x: 0, z: -10 },
    { x: 3, z: -10 },
    { x: 0, z: -10 },
  ]);
});

test("path length accumulates each segment", () => {
  assert.equal(distance({ x: 0, z: 0 }, { x: 3, z: 4 }), 5);
  assert.equal(pathDistance([{ x: 0, z: 0 }, { x: 3, z: 4 }, { x: 3, z: 9 }]), 10);
  assert.equal(pathDistance([]), 0);
});

test("turn instructions correctly distinguish left and right", () => {
  const left = nextManeuver({
    points: [{ x: 0, z: 0 }, { x: 0, z: -130 }, { x: -78, z: -130 }],
    distance: 208,
  });
  const right = nextManeuver({
    points: [{ x: 0, z: 0 }, { x: 0, z: -130 }, { x: 78, z: -130 }],
    distance: 208,
  });
  assert.equal(left?.kind, "left");
  assert.equal(right?.kind, "right");
  assert.equal(left?.distance, 130);
});

test("lane offset does not create a fake turn", () => {
  const route = findRoute({ x: 1.75, z: 0 }, { x: 1.75, z: -195 });
  assert.ok(route);
  assert.equal(nextManeuver(route)?.kind, "arrive");
});

test("distance labels use metres and kilometres", () => {
  assert.equal(formatDistance(53), "50 м");
  assert.equal(formatDistance(1500), "1.5 км");
  assert.equal(formatDistance(Infinity), "—");
});
