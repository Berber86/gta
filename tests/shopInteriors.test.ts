import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createBuildingLots } from "../src/game/composition/districts.ts";
import { createStorefront, shopName, walkInOpenings } from "../src/game/storefronts/layout.ts";
import { shopRoomAt } from "../src/game/player/walkable.ts";
import { buildBuildingGeometry } from "../src/game/buildingGeometry.ts";
import { isSupported, planInterior, SHOP_ROOM } from "../src/game/storefronts/interior.ts";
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

/** Every triangle of a built geometry, as three points plus its own normal. */
function triangles(geometry: import("three").BufferGeometry) {
  const position = geometry.getAttribute("position");
  const index = geometry.getIndex();
  const count = index ? index.count : position.count;
  const out: Array<{ points: Array<[number, number, number]>; normal: [number, number, number] }> = [];
  for (let i = 0; i < count; i += 3) {
    const points: Array<[number, number, number]> = [];
    for (let k = 0; k < 3; k++) {
      const at = index ? index.getX(i + k) : i + k;
      points.push([position.getX(at), position.getY(at), position.getZ(at)]);
    }
    const [a, b, c] = points;
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const normal: [number, number, number] = [
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    ];
    out.push({ points, normal });
  }
  return out;
}

/** Is this point on the street face covered by one of its own panels? */
const covers = (
  faces: Array<{ points: Array<[number, number, number]> }>,
  plane: number,
  z: number,
  y: number,
) => {
  const side = (a: [number, number], b: [number, number], c: [number, number]) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  return faces.some((face) => {
    if (!face.points.every((point) => Math.abs(point[0] - plane) < 1e-4)) return false;
    const [a, b, c] = face.points.map((point) => [point[2], point[1]] as [number, number]);
    const d1 = side(a, b, [z, y]);
    const d2 = side(b, c, [z, y]);
    const d3 = side(c, a, [z, y]);
    const all = [d1, d2, d3];
    return all.every((v) => v >= -1e-9) || all.every((v) => v <= 1e-9);
  });
};

test("every wall and ceiling faces into its own room", () => {
  const sample = walkIn.slice(0, 40);
  for (const { shop } of sample) {
    const room = shop!.interior;
    const built = buildSection([room]);
    for (const face of triangles(built.walls!)) {
      const centroid = face.points.reduce(
        (sum, point) => [sum[0] + point[0] / 3, sum[1] + point[1] / 3, sum[2] + point[2] / 3],
        [0, 0, 0],
      );
      const inward = [room.centerX - centroid[0], room.floorY + 1.6 - centroid[1], room.centerZ - centroid[2]];
      const dot = face.normal[0] * inward[0] + face.normal[1] * inward[1] + face.normal[2] * inward[2];
      // A panel wound the wrong way is invisible from inside the shop, so the
      // customer looks out through the wall. Every panel has to face the room.
      assert.ok(dot > 0, `${shop!.style.kind}: a shell panel faces away from the room (${dot.toFixed(3)})`);
    }
    // The shopfront end is the window: nothing solid below the head, or the
    // shop you were promised to walk into is a wall behind glass.
    const frontX = shop!.wallX;
    for (const face of triangles(built.walls!)) {
      const centroid = face.points.reduce(
        (sum, point) => [sum[0] + point[0] / 3, sum[1] + point[1] / 3, sum[2] + point[2] / 3],
        [0, 0, 0],
      );
      if (Math.abs(centroid[0] - frontX) > 0.12) continue;
      assert.ok(centroid[1] > room.floorY + 2.6, "the shopfront end is blocked below the head");
    }
    // The head over the shopfront has to span the whole width, or the room is
    // open to the sky down one side of the window.
    const headFaces = triangles(built.walls!);
    for (let v = -room.width / 2 + 0.3; v <= room.width / 2 - 0.3; v += 0.35) {
      assert.ok(
        covers(headFaces, frontX - room.direction * 0.05, room.centerZ + v, room.floorY + 3),
        `the head over the window has a hole at ${v.toFixed(2)} m across`,
      );
    }
    void room;
    built.floors?.dispose();
    built.walls?.dispose();
    built.fixtures?.dispose();
    built.lamps?.dispose();
  }
});

test("the masonry is cut open at every shop you can walk into", () => {
  const openings = walkInOpenings(entries.map((entry) => entry.building));
  assert.equal(openings.size, walkIn.length, "only the open shops get a doorway");
  for (const { building, shop } of walkIn) {
    const opening = openings.get(building)!;
    const room = shop!.interior;
    // The hole is the shopfront bay, not a doorway: the glass stands proud of
    // the wall, so anything narrower leaves the room hidden behind masonry.
    assert.ok(Math.abs((opening.zMin + opening.zMax) / 2 - shop!.centerZ) < 1e-9, "the opening is not centred on the shop");
    assert.ok(Math.abs(opening.zMax - opening.zMin - room.width) < 1e-9, "the opening should be the width of the room");
    assert.ok(opening.zMax - opening.zMin > shop!.width * 0.55, "the shopfront is mostly still bricked up");
    assert.ok(shop!.doorZ - 0.625 > opening.zMin && shop!.doorZ + 0.625 < opening.zMax, "the door is not inside the opening");
    // Tall enough for the window head, low enough to leave the fascia on the wall.
    assert.ok(opening.height > 2.8 && opening.height < shop!.interior.height + 0.4);
    assert.ok(opening.zMin > building.z - building.w / 2 && opening.zMax < building.z + building.w / 2);
  }
  for (const { building, shop } of entries.filter((entry) => !entry.shop!.walkIn)) {
    assert.equal(openings.get(building), undefined, `${shop!.style.kind} is shuttered and stays shuttered`);
  }

  const faceX = (b: { x: number; d: number }) => b.x + (b.x > 0 ? -b.d / 2 : b.d / 2);
  for (const { building, shop } of walkIn.slice(0, 12)) {
    const opening = openings.get(building)!;
    const cut = buildBuildingGeometry([{ ...building, opening }], 2.4, 3.2);
    const solid = buildBuildingGeometry([building], 2.4, 3.2);
    const plane = faceX(building);
    const doorZ = (opening.zMin + opening.zMax) / 2;
    const solidFaces = triangles(solid.walls);
    assert.ok(covers(solidFaces, plane, doorZ, 1.2), "the wall was solid before the cut");
    const cutFaces = triangles(cut.walls);
    assert.equal(covers(cutFaces, plane, doorZ, 1.2), false, "the doorway is still bricked up");
    // Standing in the doorway you can still walk in, and the head is above you.
    assert.equal(covers(cutFaces, plane, doorZ - 0.55, 0.9), false);
    assert.equal(covers(cutFaces, plane, doorZ + 0.55, 0.9), false);
    assert.ok(covers(cutFaces, plane, doorZ, opening.height + 0.35), "nothing tops the doorway off");
    // The rest of the street face is still there, both sides of the door.
    assert.ok(covers(cutFaces, plane, opening.zMin - 0.6, 1.2), "the pier left of the door went missing");
    assert.ok(covers(cutFaces, plane, opening.zMax + 0.6, 1.2), "the pier right of the door went missing");
    assert.ok(opening.zMin - 0.6 > building.z - building.w / 2);
    assert.ok(opening.zMax + 0.6 < building.z + building.w / 2);
    void shop;
    solid.walls.dispose(); solid.roofs.dispose(); cut.walls.dispose(); cut.roofs.dispose();
  }
});

test("standing in a shop knows which shop it is, the pavement does not", () => {
  for (const { shop } of walkIn.slice(0, 30)) {
    const room = shop!.interior;
    const inside = shopRoomAt(room.centerX, room.centerZ);
    assert.ok(inside, `${shop!.style.kind} at ${room.centerX.toFixed(1)} was not recognised as a shop`);
    assert.equal(inside.kind, shop!.style.kind);
    assert.equal(inside.name, shopName(shop!).name);
    assert.ok(inside.name.length > 2 && inside.subtitle.length > 2);

    // Out on the pavement in front of the shop: no plaque.
    const outsideX = shop!.wallX + shop!.direction * 1.6;
    assert.equal(shopRoomAt(outsideX, shop!.doorZ), null, "the street is not a shop");
    // Just short of the shopfront, still outside.
    assert.equal(shopRoomAt(shop!.wallX + shop!.direction * 0.1, shop!.doorZ), null, "the threshold is not inside yet");
    // One step in, past the frame.
    assert.ok(shopRoomAt(shop!.wallX - shop!.direction * 0.4, shop!.doorZ), "a step through the door is inside");
  }
  assert.equal(shopRoomAt(Number.NaN, 0), null);
  assert.equal(shopRoomAt(0, 0), null, "the middle of the avenue is not a shop");
});

test("nothing stands in the opening of a shop you can walk into", () => {
  const DOOR = 1.25;
  for (const { shop } of walkIn.slice(0, 60)) {
    const doorZ = shop!.doorZ;
    for (const box of shop!.boxes) {
      const spansHeight = box.y + box.height / 2 > 0.2 && box.y - box.height / 2 < 2.2;
      const inTheWay = Math.abs(box.z - doorZ) < DOOR / 2 - 0.03 && box.depth / 2 + Math.abs(box.z - doorZ) < DOOR / 2;
      assert.equal(
        spansHeight && inTheWay,
        false,
        `${box.role} is standing in the doorway at ${box.y.toFixed(2)} m`,
      );
    }
  }
});

test("nothing floats: every piece stands on something, hangs on a cord, or is on the wall", () => {
  let counted = 0;
  for (const { shop } of walkIn) {
    const room = shop!.interior;
    for (const piece of room.fixtures) {
      counted += 1;
      assert.ok(
        isSupported(piece, room.fixtures, room),
        `${shop!.style.kind}: ${piece.shape} ${piece.tint} at y ${piece.y.toFixed(2)} has nothing under it`,
      );
    }
  }
  assert.ok(counted > 5000, `only ${counted} pieces in ${walkIn.length} rooms`);
});

test("goods are laid out, not three of them stacked on the same point", () => {
  for (const { shop } of walkIn) {
    const seen = new Set<string>();
    for (const piece of shop!.interior.fixtures) {
      const key = [piece.shape, piece.x, piece.y, piece.z, piece.width, piece.height, piece.depth].map((v) => (typeof v === "number" ? v.toFixed(3) : v)).join(":");
      assert.ok(!seen.has(key), `${shop!.style.kind}: two ${piece.shape}s sit in exactly the same place`);
      seen.add(key);
    }
  }
});

test("every shop window shows something at the height of a standing eye", () => {
  // Seen from the pavement at 1.6 m, the sill hides the floor and the depth of
  // the room hides everything below a metre: a shop whose goods all sit on low
  // tables is a blank beige panel through the glass.
  for (const { shop } of walkIn) {
    const room = shop!.interior;
    const eyeLevel = room.fixtures.filter((piece) => piece.y > 1.15 && piece.y < 2.35);
    assert.ok(eyeLevel.length >= 18, `${shop!.style.kind}: only ${eyeLevel.length} pieces at eye height`);
    const span = Math.max(...eyeLevel.map((piece) => piece.z)) - Math.min(...eyeLevel.map((piece) => piece.z));
    assert.ok(
      span >= room.width * 0.45,
      `${shop!.style.kind}: eye-level goods cover only ${(span / room.width).toFixed(2)} of the frontage`,
    );
  }
});

test("no pane looks onto masonry: the glass stops at the room's edge", () => {
  const openings = walkInOpenings(entries.map((entry) => entry.building));
  for (const { building, shop } of walkIn) {
    const opening = openings.get(building)!;
    for (const pane of shop!.panels.filter((panel) => panel.kind === "glass")) {
      assert.ok(
        pane.z - pane.width / 2 >= opening.zMin - 0.02 && pane.z + pane.width / 2 <= opening.zMax + 0.02,
        `${shop!.style.kind}: a pane reaches ${(pane.z - pane.width / 2 - opening.zMin).toFixed(2)} m past the opening, onto the wall`,
      );
    }
  }
});

test("furniture casts a contact shadow and glass is drawn as its own piece", () => {
  const rooms = walkIn.slice(0, 12).map((entry) => entry.shop!.interior);
  const built = buildSection(rooms);

  // Every solid piece standing on the boards leaves a patch under it: the room
  // has one lamp and no occlusion, so this is what holds the furniture down.
  const standing = rooms.reduce(
    (count, room) =>
      count +
      room.fixtures.filter(
        (piece) =>
          piece.y - piece.height / 2 <= room.floorY + 0.06 &&
          (piece.solid || piece.width * piece.depth >= 0.12),
      ).length,
    0,
  );
  assert.ok(built.shadows, "the section has no contact shadows at all");
  const index = built.shadows!.getIndex();
  const trianglesIn = (geometry: typeof built.shadows) =>
    (index ? index.count : geometry!.getAttribute("position").count) / 3;
  const patches = trianglesIn(built.shadows) / 2;
  assert.ok(patches >= standing, `${patches} shadow patches for ${standing} pieces on the floor`);
  built.shadows!.computeBoundingBox();
  assert.ok(built.shadows!.boundingBox!.max.y <= Math.max(...rooms.map((room) => room.floorY)) + 0.02, "a shadow floats");

  // Objects resting on counters, tables, and shelves cast their own soft surface shadows.
  assert.ok(built.surfaceShadows, "items resting on counters and tables have no contact shadows");
  const surfIndex = built.surfaceShadows!.getIndex();
  const surfTriangles = (surfIndex ? surfIndex.count : built.surfaceShadows!.getAttribute("position").count) / 3;
  assert.ok(surfTriangles >= 20, `expected counter/table shadow patches, got ${surfTriangles / 2}`);
  built.surfaceShadows!.computeBoundingBox();
  assert.ok(
    built.surfaceShadows!.boundingBox!.min.y > Math.min(...rooms.map((room) => room.floorY)) + 0.06,
    "surface shadows should sit on elevated counters/tables, not on the floor",
  );
  assert.ok(
    built.surfaceShadows!.boundingBox!.max.y < Math.max(...rooms.map((room) => room.floorY + room.height)),
    "surface shadow floats above the ceiling",
  );

  // Fixture UVs tile in physical metres rather than stretching one tile across long counters.
  const fixtureUv = built.fixtures!.getAttribute("uv");
  assert.ok(fixtureUv, "fixtures must carry UVs for wood/stone grain");
  let maxU = 0;
  let maxV = 0;
  for (let i = 0; i < fixtureUv.count; i++) {
    const u = fixtureUv.getX(i);
    const v = fixtureUv.getY(i);
    assert.ok(Number.isFinite(u) && Number.isFinite(v), "fixture UV must be finite");
    if (u > maxU) maxU = u;
    if (v > maxV) maxV = v;
  }
  assert.ok(maxU > 1.5 && maxV > 1.2, `expected tiled fixture UVs (>1.5), got max (${maxU.toFixed(2)}, ${maxV.toFixed(2)})`);

  // Glazing is separate, so it can be blended over the room behind it.
  const glazedPieces = rooms.flatMap((room) => room.fixtures.filter((piece) => piece.glass));
  if (glazedPieces.length === 0) {
    assert.equal(built.glazing, null, "a section with no glass still built a glass mesh");
  } else {
    assert.ok(built.glazing, "the pastry case has no pane mesh");
    const boxVerts = new THREE.BoxGeometry(1, 1, 1).getAttribute("position").count;
    const cylVerts = new THREE.CylinderGeometry(0.5, 0.5, 1, 10).getAttribute("position").count;
    const expectedVertices = glazedPieces.reduce(
      (sum, piece) => sum + (piece.shape === "cylinder" ? cylVerts : boxVerts),
      0,
    );
    assert.equal(built.glazing!.getAttribute("position").count, expectedVertices, "a pane went missing or was drawn solid");
  }
  for (const geometry of Object.values(built)) geometry?.dispose();
});
