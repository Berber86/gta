import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { isDriveable, SIDE_STREETS, CROSS_STREETS, ROAD_START, ROAD_END, CITY_HALF_WIDTH, LANDMARKS } from '../src/game/world.ts';

test('all avenues and cross streets are connected across the city', () => {
  for (const x of SIDE_STREETS) {
    for (let z = ROAD_END + 3; z <= ROAD_START - 3; z += 2) assert.ok(isDriveable(x, z), `avenue ${x}, ${z}`);
  }
  for (const z of CROSS_STREETS) {
    for (let x = -CITY_HALF_WIDTH + 3; x <= CITY_HALF_WIDTH - 3; x += 2) assert.ok(isDriveable(x, z), `cross street ${x}, ${z}`);
  }
});

test('blocks and the outer map boundary are not driveable', () => {
  for (const landmark of LANDMARKS) assert.equal(isDriveable(landmark.x, landmark.z), false);
  assert.equal(isDriveable(CITY_HALF_WIDTH + 1, CROSS_STREETS[0]), false);
  assert.equal(isDriveable(0, ROAD_END - 1), false);
  assert.equal(isDriveable(0, ROAD_START + 1), false);
});
