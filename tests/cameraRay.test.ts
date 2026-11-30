import test from "node:test";
import assert from "node:assert/strict";
import { createBuildingLots } from "../src/game/composition/districts.ts";
import { createStorefront } from "../src/game/storefronts/layout.ts";
import { isWalkable } from "../src/game/player/walkable.ts";
import { clearAlongRay } from "../src/game/player/cameraRay.ts";

const blocked = (x: number, z: number) => !isWalkable(x, z, 0.24, null, "full");
const boom = Math.cos(0.32) * 3.4;

/**
 * A room 4.6 m deep and 9 m wide with a 1.25 m doorway in the middle of its
 * front wall, everything else solid: the shape the camera has to live in now
 * that shops can be entered.
 */
const ROOM = { near: 2.3, depth: -2.3, half: 4.5, door: 0.62 };
function shopBlocked(x: number, z: number) {
  const insideRoom = x <= ROOM.near && x >= ROOM.depth && Math.abs(z) <= ROOM.half;
  // The shopfront glass is only a frame's depth, which is exactly what a coarse
  // probe used to hop straight over.
  const inDoorway = x > ROOM.near && x <= ROOM.near + 0.34 && Math.abs(z) <= ROOM.door;
  const street = x > ROOM.near + 0.34 && x < 12 && Math.abs(z) < 20;
  return !(insideRoom || inDoorway || street);
}

test("the boom stops at the back wall of a room", () => {
  const distance = clearAlongRay(0, 2.5, -1, 0, boom, shopBlocked);
  assert.ok(distance > 0.5 && distance < 2.3, `boom ran ${distance} m into a 2.3 m room`);
});

test("the boom stays inside the shop instead of poking out through the window", () => {
  const distance = clearAlongRay(0, 2.5, 1, 0, boom, shopBlocked);
  assert.ok(distance < 2.3, `the camera is out in the street, ${distance} m from the player`);
  // The old check took the first clear fraction of four, which stepped clean
  // over the 0.34 m shopfront and parked the camera on the pavement.
  const naive = [1, 0.78, 0.56, 0.36].map((f) => boom * f).find((d) => !shopBlocked(d, 2.5));
  assert.ok(naive !== undefined && naive > 2.3, "the coarse probe still jumps the window");
});

test("the boom follows the player out through the open doorway", () => {
  const distance = clearAlongRay(1.6, 0, 1, 0, boom, shopBlocked);
  assert.equal(distance, boom, "the doorway is open, so the camera can hang back");
});

test("a wall right behind the player clamps the boom instead of collapsing it", () => {
  const distance = clearAlongRay(2.0, 2.5, 1, 0, boom, shopBlocked);
  assert.ok(distance >= 0.5 && distance < 1.2);
});

test("the march is well behaved at its edges", () => {
  const never = () => false;
  const always = () => true;
  assert.equal(clearAlongRay(0, 0, 1, 0, 3, never), 3);
  assert.equal(clearAlongRay(0, 0, 1, 0, 0, never), 0);
  assert.equal(clearAlongRay(0, 0, 1, 0, -2, never), 0);
  assert.equal(clearAlongRay(0, 0, 3, 4, 2, never), 2, "a direction that is not a unit vector still measures metres");
  assert.equal(clearAlongRay(0, 0, 1, 0, 3, always, { minimum: 0.6, margin: 0.2 }), 0.6);
  const atEnd = clearAlongRay(0, 0, 1, 0, 3, (x) => x > 2.99, { margin: 0.1 });
  assert.ok(atEnd <= 2.9 && atEnd > 2.5, `a wall at the boom's end gave ${atEnd}`);
});

test("in every real shop the camera lands where the player could stand", () => {
  const shops = createBuildingLots()
    .map((building) => createStorefront(building))
    .filter((shop) => shop?.walkIn);
  assert.ok(shops.length > 100, `only ${shops.length} shops to check`);
  let checked = 0;
  for (const shop of shops) {
    const room = shop!.interior;
    const spots = [
      { x: room.centerX, z: room.centerZ },
      { x: room.centerX - shop!.direction * (room.depth / 2 - 0.7), z: room.centerZ + room.width * 0.3 },
      { x: room.centerX + shop!.direction * (room.depth / 2 - 0.6), z: room.centerZ - room.width * 0.25 },
    ];
    for (const spot of spots) {
      for (let turn = 0; turn < 12; turn++) {
        const angle = (turn / 12) * Math.PI * 2;
        const distance = clearAlongRay(spot.x, spot.z, Math.sin(angle), Math.cos(angle), boom, blocked);
        if (distance <= 0.55) continue; // jammed against something, the clamp owns this
        const end = { x: spot.x + Math.sin(angle) * distance, z: spot.z + Math.cos(angle) * distance };
        if (blocked(spot.x, spot.z)) continue;
        assert.equal(
          blocked(end.x, end.z),
          false,
          `${shop!.style.kind} put the camera inside solid geometry at ${distance.toFixed(2)} m`,
        );
        checked++;
      }
    }
  }
  assert.ok(checked > 1000, `only ${checked} camera placements checked`);
});
