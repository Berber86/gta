import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { buildBuildingGeometry, buildMonumentGeometry } from '../src/game/buildingGeometry.ts';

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

test("landmark volumes tile their facade by storey instead of stretching one tile", () => {
  const { walls, roof } = buildMonumentGeometry(4.4, 16.2, 4.4, 4.4, 7.2);
  // Four wall faces (8 triangles) and a separate cap (2 triangles).
  assert.equal(walls.index?.count, 24);
  assert.equal(roof.index?.count, 6);
  assert.equal(walls.groups.length, 0);
  const uv = walls.getAttribute("uv");
  const index = walls.getIndex()!;
  const used = new Set(Array.from({ length: index.count }, (_, i) => index.getX(i)));
  const vMax = Math.max(...[...used].map((i) => uv.getY(i)));
  const uMax = Math.max(...[...used].map((i) => uv.getX(i)));
  // 16.2 m at 7.2 m per repeat is 2.25 repeats, so the 4-storey tile repeats.
  assert.ok(Math.abs(vMax - 16.2 / 7.2) < 1e-6, `v ${vMax}`);
  assert.ok(Math.abs(uMax - 1) < 1e-6, `u ${uMax}`);
  walls.computeBoundingBox();
  assert.ok(Math.abs(walls.boundingBox!.max.y - 16.2) < 1e-6);
  walls.dispose(); roof.dispose();
  assert.throws(() => buildMonumentGeometry(0, 10, 4, 7.2, 12.8));
  assert.throws(() => buildMonumentGeometry(4, 10, 4, 7.2, 0));
});
