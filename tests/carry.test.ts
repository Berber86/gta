import test from "node:test";
import assert from "node:assert/strict";
import {
  CARRYABLE_ITEMS,
  computeCarryDrop,
  findNearestCarryItem,
  useCarry,
  type CarryPosition,
} from "../src/game/items/carry.ts";
import { groundHeightAt } from "../src/game/player/walkable.ts";

function positionsNear(points: Record<string, { x: number; z: number }>): Record<string, CarryPosition> {
  const positions: Record<string, CarryPosition> = {};
  for (const spec of CARRYABLE_ITEMS) {
    const target = points[spec.id];
    const x = target?.x ?? spec.home.x;
    const z = target?.z ?? spec.home.z;
    positions[spec.id] = { x, y: groundHeightAt(x, z) + spec.restY, z, yaw: spec.home.yaw };
  }
  return positions;
}

test("carryable items registry is internally consistent", () => {
  assert.equal(new Set(CARRYABLE_ITEMS.map((item) => item.id)).size, CARRYABLE_ITEMS.length);
  assert.ok(CARRYABLE_ITEMS.length >= 6, "expected at least a beach ball and a cooler per castle");
  for (const spec of CARRYABLE_ITEMS) {
    assert.ok(spec.restY > 0, `${spec.id} rests above the ground`);
    assert.ok(spec.label.length > 0);
  }
});

test("nearest item is found within reach and ignores carried item", () => {
  const positions = positionsNear({
    "beach-ball-1": { x: 10, z: -10 },
    "beach-cooler-1": { x: 11, z: -10 },
  });
  assert.equal(findNearestCarryItem(positions, null, 10.4, -10.2, 2.1), "beach-ball-1");
  assert.equal(findNearestCarryItem(positions, "beach-ball-1", 10.4, -10.2, 2.1), "beach-cooler-1");
  assert.equal(findNearestCarryItem(positions, null, 40, 40, 2.1), null);
});

test("nearest item respects the max distance boundary", () => {
  const positions = positionsNear({ "beach-ball-1": { x: 100, z: 100 } });
  assert.equal(findNearestCarryItem(positions, null, 103.09, 100, 2.1), null);
  assert.equal(findNearestCarryItem(positions, null, 102.09, 100, 2.1), "beach-ball-1");
});

test("computeCarryDrop lands the item ahead of the player when the spot is free", () => {
  // heading 0 faces -Z
  const ahead = computeCarryDrop(0, 0, 0, () => true);
  assert.ok(Math.abs(ahead.x - 0) < 1e-9);
  assert.ok(Math.abs(ahead.z - -1.4) < 1e-9);
});

test("computeCarryDrop falls back to the player's feet when the spot is blocked", () => {
  const blocked = computeCarryDrop(5, 7, Math.PI / 2, () => false);
  assert.deepEqual(blocked, { x: 5, z: 7 });
});

test("pickup / dropCarried / reset round-trip moves the item and stows it away", () => {
  const before = useCarry.getState();
  const initial = before.positions["beach-ball-1"];
  assert.equal(before.carriedId, null);

  assert.equal(useCarry.getState().pickup("beach-ball-1"), true);
  assert.equal(useCarry.getState().carriedId, "beach-ball-1");
  // Picking a second item while one is in hand is rejected
  assert.equal(useCarry.getState().pickup("beach-cooler-1"), false);

  const dropped = useCarry.getState().dropCarried(50, 60, 0, "full", () => true);
  assert.equal(dropped, true);
  const after = useCarry.getState().positions["beach-ball-1"];
  assert.equal(useCarry.getState().carriedId, null);
  assert.ok(Math.abs(after.x - 50) < 1e-9);
  assert.ok(Math.abs(after.z - (60 - 1.4)) < 1e-9);
  assert.ok(Math.abs(after.y - (groundHeightAt(50, 58.6) + 0.22)) < 1e-9);
  assert.notDeepEqual(after, initial);

  useCarry.getState().reset();
  // After reset the item is back at its spawn spot (matches CARRYABLE_ITEMS home + ground height)
  const home = CARRYABLE_ITEMS.find((item) => item.id === "beach-ball-1")!.home;
  const resetPos = useCarry.getState().positions["beach-ball-1"];
  assert.ok(Math.abs(resetPos.x - home.x) < 1e-9);
  assert.ok(Math.abs(resetPos.z - home.z) < 1e-9);
  assert.equal(useCarry.getState().carriedId, null);
});
