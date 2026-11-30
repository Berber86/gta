import test from "node:test";
import assert from "node:assert/strict";
import { createBuildingLots } from "../src/game/composition/districts.ts";
import { createStorefront } from "../src/game/storefronts/layout.ts";
import { planInterior, SHOP_ROOM } from "../src/game/storefronts/interior.ts";
import { buildSection } from "../src/game/storefronts/interiorGeometry.ts";

const entries = createBuildingLots()
  .map((building) => ({ building, shop: createStorefront(building) }))
  .filter((entry) => entry.shop);
const walkIn = entries.filter((entry) => entry.shop!.walkIn);

test("most shops can be walked into, and the shut ones cannot", () => {
  assert.ok(walkIn.length > 100, `only ${walkIn.length} shops are open`);
  const closed = entries.filter((entry) => !entry.shop!.walkIn);
  assert.ok(closed.length > 5, "a street where nothing is ever shut is a film set");
  for (const { shop } of closed) {
    assert.ok(shop!.panels.some((panel) => panel.kind === "shutter"), "a locked shop hides behind a shutter");
    assert.ok(shop!.panels.some((panel) => panel.kind === "window"), "a locked shop keeps its painted window");
  }
});

test("a room fits inside the building it is cut into", () => {
  for (const { building, shop } of walkIn) {
    const room = shop!.interior;
    assert.ok(room.depth >= 2.8 && room.depth <= SHOP_ROOM.depth, `room depth ${room.depth}`);
    assert.ok(room.depth <= building.d - 0.5, "the room would push out through the back of the building");
    assert.ok(room.width <= shop!.width, "the room is wider than its frontage");
    assert.ok(room.height > 2.6 && room.height < 4, `room height ${room.height}`);
    assert.equal(room.floorY, 0.15, "the floor has to meet the pavement");
    // The room starts at the shopfront and runs back into the building.
    const nearX = shop!.wallX;
    const farX = shop!.wallX - shop!.direction * room.depth;
    assert.ok(Math.abs(room.centerX - (nearX + farX) / 2) < 1e-9);
    assert.ok(Math.abs(room.centerZ - shop!.centerZ) < 1e-9);
    for (const piece of room.fixtures) {
      assert.ok([piece.x, piece.y, piece.z, piece.width, piece.height, piece.depth].every(Number.isFinite));
      assert.ok(piece.width > 0 && piece.height > 0 && piece.depth > 0);
      // Nothing pokes out through the shopfront wall or the back wall.
      const u = (shop!.wallX - piece.x) * shop!.direction;
      assert.ok(u + piece.width / 2 <= room.depth + 0.05, `${piece.tint} pokes through the back wall`);
      assert.ok(u - piece.width / 2 >= -0.05, `${piece.tint} sticks out into the pavement`);
      assert.ok(piece.y - piece.height / 2 >= room.floorY - 0.02, `${piece.tint} sinks through the floor`);
      assert.ok(piece.y + piece.height / 2 <= room.floorY + room.height + 0.02, `${piece.tint} pokes through the ceiling`);
      assert.ok(Math.abs(piece.z - room.centerZ) + piece.depth / 2 <= room.width / 2 + 0.06, `${piece.tint} is outside the room`);
    }
    assert.equal(room.lamps.length, 2);
    for (const lamp of room.lamps) assert.ok(lamp.y < room.floorY + room.height);
  }
});

test("the way in is clear and the room is furnished for its trade", () => {
  const counts = new Map<string, number>();
  for (const { shop } of walkIn) {
    const room = shop!.interior;
    const doorV = shop!.doorZ - shop!.centerZ;
    for (const piece of room.fixtures) {
      if (!piece.solid) continue;
      const u = (shop!.wallX - piece.x) * shop!.direction;
      const blocksDoorway = u - piece.width / 2 < 1.75 && Math.abs(piece.z - shop!.doorZ) < 1.0 + piece.depth / 2;
      assert.ok(!blocksDoorway, "a solid piece stands in the doorway");
    }
    // Something to look at in the window bay on each side of the door.
    const displays = room.fixtures.filter((piece) => {
      const u = (shop!.wallX - piece.x) * shop!.direction;
      return u < 1.2 && Math.abs(piece.z - doorV - shop!.centerZ) > 1.4;
    });
    assert.ok(displays.length > 0, "the window bay is empty");
    counts.set(shop!.style.kind, (counts.get(shop!.style.kind) ?? 0) + 1);
  }
  for (const kind of ["cafe", "market", "books", "florist", "diner", "tailor"]) {
    assert.ok((counts.get(kind) ?? 0) > 5, `only ${counts.get(kind) ?? 0} ${kind} rooms`);
  }
});

test("rooms are deterministic and their geometry merges", () => {
  const sample = walkIn.slice(0, 8).map((entry) => entry.shop!);
  const rooms = sample.map((shop) => shop.interior);
  const again = sample.map((shop, index) => planInterior(shop, index * 7919 + 13, shop.interior.depth));
  assert.notDeepEqual(again[0].fixtures, rooms[0].fixtures, "the seed has to change the room");
  for (const [index, shop] of sample.entries()) {
    assert.deepEqual(shop.interior, createStorefront(entries.find((entry) => entry.shop === shop)!.building)!.interior);
    assert.ok(shop.interior.fixtures.length > 8, `${shop.style.kind} has ${shop.interior.fixtures.length} pieces`);
    void index;
  }

  const built = buildSection(rooms);
  assert.ok(built.floors && built.walls && built.fixtures && built.lamps);
  for (const geometry of [built.floors!, built.walls!, built.fixtures!, built.lamps!]) {
    const position = geometry.getAttribute("position");
    const colour = geometry.getAttribute("color");
    assert.ok(position.count > 0);
    assert.equal(colour.count, position.count, "every vertex carries its tint");
    const array = position.array as Float32Array;
    for (let i = 0; i < array.length; i++) assert.ok(Number.isFinite(array[i]));
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    // The shell and the furniture cover every room in the section.
    if (geometry !== built.lamps) {
      for (const room of rooms) {
        assert.ok(box.min.x <= room.centerX && box.max.x >= room.centerX);
        assert.ok(box.min.z <= room.centerZ && box.max.z >= room.centerZ);
        if (geometry === built.walls) {
          // Walls and ceiling together span the room from floor to ceiling.
          assert.ok(box.min.y <= room.floorY + 0.2 && box.max.y >= room.floorY + room.height - 0.2);
        }
      }
    }
    geometry.dispose();
  }
});
