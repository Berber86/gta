import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { buildBuildingGeometry } from '../src/game/buildingGeometry.ts';

test('walls and roofs are batched without internal material groups', () => {
  const buildings = [{ x: 20, z: -30, d: 14.4, w: 21.6, h: 25.6 }, { x: -15, z: -60, d: 7.2, w: 7.2, h: 12.8 }];
  const { walls, roofs } = buildBuildingGeometry(buildings, 7.2, 12.8);
  assert.equal(walls.index?.count, 48);
  assert.equal(roofs.index?.count, 12);
  assert.equal(walls.groups.length, 0);
  const uv = walls.getAttribute('uv');
  // The first x-facing wall is 21.6m wide and two facade tiles high.
  assert.ok(Math.abs(uv.getX(1) - 3) < 1e-5);
  assert.ok(Math.abs(uv.getY(0) - 2) < 1e-5);
  // The z-facing wall of the same building uses its 14.4m depth.
  assert.ok(Math.abs(uv.getX(17) - 2) < 1e-5);
  walls.computeBoundingBox();
  assert.ok(walls.boundingBox!.min.x < -18.59 && walls.boundingBox!.max.x > 27.19);
  walls.dispose(); roofs.dispose();
});

test('invalid tile sizes are rejected', () => {
  assert.throws(() => buildBuildingGeometry([], 0, 12.8));
});
