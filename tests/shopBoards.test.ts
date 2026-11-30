import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createBuildingLots } from "../src/game/composition/districts.ts";
import { batchStorefronts } from "../src/game/storefronts/layout.ts";
import { buildSection } from "../src/game/storefronts/interiorGeometry.ts";
import {
  BOARD_ATLAS,
  BOARD_KINDS,
  BOARD_SLOTS,
  boardAspect,
  boardPlane,
  boardRect,
  boardResolution,
  type BoardKind,
} from "../src/game/storefronts/boards.ts";
import type { InteriorFixture, InteriorRoom } from "../src/game/storefronts/interior.ts";

const batches = batchStorefronts(createBuildingLots(), 220, 60);
const rooms = batches.interiors.flatMap((batch) => batch.rooms);
const withBoards = rooms.filter((room) => room.fixtures.some((piece) => piece.board));

/** A slate with writing on it, in world space, for the plane tests. */
function slate(overrides: Partial<InteriorFixture> = {}): InteriorFixture {
  return {
    shape: "box",
    x: 2,
    y: 2.4,
    z: -1,
    width: 0.06,
    height: 0.6,
    depth: 1.2,
    yaw: 0,
    tint: "#2c3036",
    solid: false,
    board: "menu",
    ...overrides,
  };
}

test("every board has a cell of the atlas, and no two cells collide", () => {
  for (const kind of BOARD_KINDS) {
    const slot = BOARD_SLOTS[kind];
    assert.ok(slot.u0 >= 0 && slot.u0 < slot.u1 && slot.u1 <= 1, `${kind} is off the atlas in u`);
    assert.ok(slot.v0 >= 0 && slot.v0 < slot.v1 && slot.v1 <= 1, `${kind} is off the atlas in v`);
    // A border is left around each cell so the mip chain cannot bleed one
    // board's chalk into the next one's.
    const border = 2 / BOARD_ATLAS.width;
    const touching = slot.u0 < border || slot.v0 < border || 1 - slot.u1 < border || 1 - slot.v1 < border;
    assert.ok(!touching, `${kind} touches the edge of the atlas and will smear`);
  }
  for (const a of BOARD_KINDS) {
    for (const b of BOARD_KINDS) {
      if (a === b) continue;
      const one = BOARD_SLOTS[a];
      const two = BOARD_SLOTS[b];
      const overlaps = one.u0 < two.u1 && two.u0 < one.u1 && one.v0 < two.v1 && two.v0 < one.v1;
      assert.ok(!overlaps, `${a} and ${b} are drawn on top of each other`);
    }
  }
});

test("the cells are measured in the atlas's own pixels", () => {
  for (const kind of BOARD_KINDS) {
    const rect = boardRect(kind);
    assert.ok(rect.width > 128 && rect.height > 64, `${kind} gets ${rect.width}x${rect.height} pixels`);
    assert.ok(rect.x >= 0 && rect.x + rect.width <= BOARD_ATLAS.width + 0.001, `${kind} runs off the right edge`);
    assert.ok(rect.y >= 0 && rect.y + rect.height <= BOARD_ATLAS.height + 0.001, `${kind} runs off the bottom`);
  }
  // The menu is the wide board; the sign and the card are square-ish.
  assert.ok(boardAspect("menu") > 3, `the menu cell is only ${boardAspect("menu").toFixed(2)}:1`);
  assert.ok(boardAspect("open") < 2.4 && boardAspect("open") > 1.6, `the open sign cell is ${boardAspect("open").toFixed(2)}:1`);
});

test("a piece with no board gets no writing", () => {
  assert.equal(boardPlane(slate({ board: undefined }), 1), null);
  assert.equal(boardPlane(slate({ board: undefined }), -1), null);
});

test("the writing is a quad in front of the slate, facing the street", () => {
  for (const direction of [-1, 1] as const) {
    const piece = slate({ x: direction > 0 ? 2 : -2, board: "menu" });
    const plane = boardPlane(piece, direction);
    assert.ok(plane, "no plane for a menu");
    const position = plane.getAttribute("position");
    assert.equal(position.count, 4, `the board is ${position.count} vertices, not a quad`);
    assert.ok(plane.getIndex(), "the board quad has no index");
    plane.computeBoundingBox();
    const box = plane.boundingBox!;
    const size = new THREE.Vector3();
    box.getSize(size);
    assert.ok(Math.abs(size.z - piece.depth) < 0.001, `the board spans ${size.z.toFixed(3)} of a ${piece.depth} board`);
    assert.ok(Math.abs(size.y - piece.height) < 0.001, `the board is ${size.y.toFixed(3)} tall of ${piece.height}`);
    assert.ok(size.x < 0.001, "the writing has been given a thickness");
    // The readable face sits on the street side of the slate, not inside it.
    const face = (box.min.x + box.max.x) / 2;
    const street = piece.x + direction * piece.width / 2;
    assert.ok(Math.abs(face - street) < 0.01, `the writing is ${(face - street).toFixed(3)} from the face`);
    assert.ok(direction > 0 ? face > piece.x : face < piece.x, "the writing faces the wall");
    // And its normal points the same way.
    const normal = plane.getAttribute("normal");
    assert.ok(direction > 0 ? normal.getX(0) > 0.9 : normal.getX(0) < -0.9, "the quad's normal points at the plaster");
  }
});

test("the writing sits inside its own cell of the atlas", () => {
  for (const kind of BOARD_KINDS) {
    const plane = boardPlane(slate({ board: kind }), 1);
    assert.ok(plane);
    const uv = plane.getAttribute("uv");
    const slot = BOARD_SLOTS[kind];
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      assert.ok(u >= slot.u0 - 1e-6 && u <= slot.u1 + 1e-6, `${kind} u ${u} is outside [${slot.u0}, ${slot.u1}]`);
      assert.ok(v >= slot.v0 - 1e-6 && v <= slot.v1 + 1e-6, `${kind} v ${v} is outside [${slot.v0}, ${slot.v1}]`);
    }
    // The quad covers the cell rather than sitting in a corner of it.
    const us = Array.from({ length: uv.count }, (_, i) => uv.getX(i));
    const vs = Array.from({ length: uv.count }, (_, i) => uv.getY(i));
    assert.ok(Math.abs(Math.max(...us) - Math.min(...us) - (slot.u1 - slot.u0)) < 1e-6, `${kind} does not fill its cell`);
    assert.ok(Math.abs(Math.max(...vs) - Math.min(...vs) - (slot.v1 - slot.v0)) < 1e-6, `${kind} does not fill its cell`);
    plane.dispose();
  }
});

test("the writing carries no vertex colour, because it is painted, not shaded", () => {
  const plane = boardPlane(slate(), 1);
  assert.ok(plane);
  assert.equal(plane.getAttribute("color"), undefined, "a baked shade would fight the chalk");
  plane.dispose();
});

test("a board gets enough pixels per metre to be read", () => {
  for (const room of withBoards.slice(0, 8)) {
    for (const piece of room.fixtures) {
      if (!piece.board) continue;
      const resolution = boardResolution(piece.board, piece);
      assert.ok(resolution >= 180, `a ${piece.board} board gets ${Math.round(resolution)} px/m`);
    }
  }
});

test("the rooms that should carry a board do", () => {
  assert.ok(withBoards.length > 10, `only ${withBoards.length} rooms out of ${rooms.length} have any writing`);
  const kinds = new Set<string>();
  for (const room of withBoards) for (const piece of room.fixtures) if (piece.board) kinds.add(piece.board);
  assert.ok(kinds.has("menu"), "no shop on the street has a menu");
  // A menu has to be big enough to hold six prices.
  for (const room of withBoards) {
    for (const piece of room.fixtures) {
      if (piece.board !== "menu") continue;
      assert.ok(piece.depth >= 1.0, `a menu only ${piece.depth.toFixed(2)} m wide`);
      assert.ok(piece.height >= 0.3, `a menu only ${piece.height.toFixed(2)} m tall`);
      assert.ok(piece.y > 1.5, "the menu is on the floor");
    }
  }
});

/** Every board fixture in a section, in the order the builder meets them. */
function boardPieces(rooms: readonly InteriorRoom[]): Array<{ piece: InteriorFixture; direction: -1 | 1 }> {
  const out: Array<{ piece: InteriorFixture; direction: -1 | 1 }> = [];
  for (const room of rooms) {
    for (const piece of room.fixtures) if (piece.board) out.push({ piece, direction: room.direction });
  }
  return out;
}

test("the section carries one quad for every board and leaves the furniture alone", () => {
  const batch = batches.interiors.find((candidate) => candidate.rooms.some((room) => room.fixtures.some((piece) => piece.board)));
  assert.ok(batch, "no section with a board in it");
  const built = buildSection(batch.rooms);
  assert.ok(built.boards, "the section built no boards");
  const pieces = boardPieces(batch.rooms);
  const index = built.boards!.getIndex();
  assert.ok(index, "the boards mesh has no index");
  assert.equal(index!.count / 3, pieces.length * 2, `${pieces.length} boards made ${index!.count / 3} triangles`);
  const uv = built.boards!.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    const inside = BOARD_KINDS.some((kind) => {
      const slot = BOARD_SLOTS[kind];
      return u >= slot.u0 - 1e-6 && u <= slot.u1 + 1e-6 && v >= slot.v0 - 1e-6 && v <= slot.v1 + 1e-6;
    });
    assert.ok(inside, `a board uv (${u.toFixed(3)}, ${v.toFixed(3)}) is in no cell`);
  }
  // The slate boxes and everything else still merge: a board is an addition.
  assert.ok(built.fixtures, "the boards took the furniture with them");
  const fixtureTriangles = built.fixtures!.getIndex()!.count / 3;
  assert.ok(fixtureTriangles > 500, `only ${fixtureTriangles} furniture triangles left`);
  for (const geometry of Object.values(built)) geometry?.dispose();
});

test("a room with a board also has the slate to write it on", () => {
  for (const room of withBoards.slice(0, 12)) {
    for (const piece of room.fixtures) {
      if (!piece.board) continue;
      assert.equal(piece.shape, "box", `the ${piece.board} is written on a ${piece.shape}`);
      assert.ok(piece.width < 0.2, "the slate is a slab, not a panel");
      assert.ok(piece.solid === false, "you cannot walk into the menu");
    }
  }
});

test("each board kind is used somewhere on the street", () => {
  const used = new Set<BoardKind>();
  for (const room of rooms) for (const piece of room.fixtures) if (piece.board) used.add(piece.board);
  assert.ok(used.has("menu"), "no menus");
  assert.ok(used.has("open"), "no shop says it is open");
  assert.ok(used.has("card"), "no price cards");
});
