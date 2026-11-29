import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { distanceFromCity, outskirtsHeight, isOutskirtsBuildingSite } from '../src/game/outskirts.ts';
import { CITY_HALF_WIDTH, CROSS_STREETS, ROAD_END, ROAD_START, SIDE_STREETS } from '../src/game/world.ts';

test('terrain meets the flat city at every boundary and rises beyond the foreground', () => {
  for (const z of [ROAD_END, -320, ROAD_START]) {
    assert.equal(distanceFromCity(CITY_HALF_WIDTH, z), 0);
    assert.equal(outskirtsHeight(CITY_HALF_WIDTH, z), 0.015);
    assert.equal(outskirtsHeight(-CITY_HALF_WIDTH, z), 0.015);
  }
  for (const x of [-120, 0, 120]) {
    assert.equal(outskirtsHeight(x, ROAD_END), 0.015);
    assert.equal(outskirtsHeight(x, ROAD_START), 0.015);
  }
  assert.ok(outskirtsHeight(CITY_HALF_WIDTH + 420, -320) > 20);
});

test('scenery leaves road extensions clear and stays outside the city', () => {
  assert.equal(isOutskirtsBuildingSite(0, 0), false);
  for (const z of CROSS_STREETS) assert.equal(isOutskirtsBuildingSite(CITY_HALF_WIDTH + 40, z), false);
  for (const x of SIDE_STREETS) assert.equal(isOutskirtsBuildingSite(x, ROAD_START + 40), false);
  assert.equal(isOutskirtsBuildingSite(200, -180), true);
});
