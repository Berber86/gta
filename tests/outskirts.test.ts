import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { distanceFromCity, outskirtsHeight, isOutskirtsBuildingSite, houseWindowBands, HOUSE_WINDOW_BANDS } from '../src/game/outskirts.ts';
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


test('distant houses carry windows on every wall, outward and clear of the walls', () => {
  const house = { x: 200, y: 3, z: -180, w: 12, d: 10, h: 7 };
  const bands = houseWindowBands(house);
  assert.equal(bands.length, HOUSE_WINDOW_BANDS);
  assert.equal(new Set(bands.map((band) => band.rotation)).size, 4);
  // A strip sits just outside its wall, never inside the volume.
  for (const band of bands) {
    const outsideX = Math.abs(band.x - house.x) - house.w / 2;
    const outsideZ = Math.abs(band.z - house.z) - house.d / 2;
    const outside = Math.max(outsideX, outsideZ);
    assert.ok(Math.abs(outside - 0.03) < 1e-9, `band at ${band.x},${band.z} is not on a wall`);
    assert.ok(band.y > house.y && band.y < house.y + house.h);
    assert.ok(band.width > 0 && band.width <= Math.max(house.w, house.d));
  }
  // Two storeys, not one band per house.
  assert.equal(new Set(bands.map((band) => band.y)).size, 2);
});
