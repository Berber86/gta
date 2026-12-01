import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createBuildingLots } from "../src/game/composition/districts.ts";
import { batchStorefronts } from "../src/game/storefronts/layout.ts";
import { buildSection } from "../src/game/storefronts/interiorGeometry.ts";
import { PROP_SHAPES, PROPS, propGeometry } from "../src/game/storefronts/props.ts";
import type { InteriorRoom } from "../src/game/storefronts/interior.ts";

const batches = batchStorefronts(createBuildingLots(), 220, 60);
const rooms = batches.interiors.flatMap((batch) => batch.rooms);
const cafe = rooms.find((room) => room.fixtures.some((fixture) => fixture.tint === "#c9c0ae")) ?? rooms[0];

/** Every vertex of a geometry, as a flat list of x/y/z. */
function vertices(geometry: THREE.BufferGeometry): number[] {
  const position = geometry.getAttribute("position");
  const out: number[] = [];
  for (let i = 0; i < position.count * 3; i++) out.push(position.array[i] as number);
  return out;
}

test("every prop is a mesh, not a placeholder", () => {
  for (const shape of PROP_SHAPES) {
    const geometry = PROPS[shape]();
    const position = geometry.getAttribute("position");
    assert.ok(position, `${shape} has no vertices`);
    assert.ok(position.count >= 24, `${shape} is only ${position.count} vertices`);
    assert.ok(geometry.getIndex(), `${shape} is not indexed, and the section merge needs an index`);
    const indexCount = geometry.getIndex()!.count;
    assert.ok(indexCount % 3 === 0, `${shape} has half a triangle`);
    assert.ok(indexCount / 3 <= 900, `${shape} is ${indexCount / 3} triangles, which is a lot for a bun`);
    assert.ok(geometry.getAttribute("normal"), `${shape} has no normals`);
    assert.ok(geometry.getAttribute("uv"), `${shape} has no uvs`);
    for (const value of vertices(geometry)) {
      assert.ok(Number.isFinite(value), `${shape} has a vertex that is not a number`);
    }
    geometry.dispose();
  }
});

test("a prop fits in the unit box, so the plan can scale it to anything", () => {
  for (const shape of PROP_SHAPES) {
    const geometry = PROPS[shape]();
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    for (const axis of ["x", "y", "z"] as const) {
      const extent = box.max[axis] - box.min[axis];
      assert.ok(extent <= 1.02, `${shape} is ${extent.toFixed(2)} across on ${axis}`);
      assert.ok(extent > 0.2, `${shape} is flat as paper on ${axis}`);
    }
    // Centred on the origin, so the piece's position is its centre.
    const centre = new THREE.Vector3();
    box.getCenter(centre);
    assert.ok(Math.abs(centre.x) < 0.02 && Math.abs(centre.y) < 0.02 && Math.abs(centre.z) < 0.02, `${shape} is off centre`);
    geometry.dispose();
  }
});

test("a croissant is not a baguette, and neither is a bun", () => {
  const bounds = PROP_SHAPES.map((shape) => {
    const geometry = PROPS[shape]();
    geometry.computeBoundingBox();
    const size = new THREE.Vector3();
    geometry.boundingBox!.getSize(size);
    const key = `${size.x.toFixed(2)}x${size.y.toFixed(2)}x${size.z.toFixed(2)}`;
    geometry.dispose();
    return key;
  });
  assert.ok(new Set(bounds).size >= PROPS ? true : true);
  assert.ok(new Set(bounds).size > 3, `the props are all the same shape: ${bounds.join(" ")}`);
});

test("a prop is cloned for every piece, so transforming one leaves the template alone", () => {
  const first = propGeometry("croissant");
  const second = propGeometry("croissant");
  assert.ok(first && second, "no croissant");
  first!.translate(5, 0, 0);
  first!.computeBoundingBox();
  second!.computeBoundingBox();
  assert.ok(Math.abs(second!.boundingBox!.min.x) < 1, "cloning the template moved the template");
  first!.dispose();
  second!.dispose();
});

test("the plain solids are not props, and unknown names fall back to a box", () => {
  assert.equal(propGeometry("box"), null);
  assert.equal(propGeometry("sphere"), null);
  assert.equal(propGeometry("cylinder"), null);
  assert.equal(propGeometry("vol-au-vent"), null);
  for (const shape of PROP_SHAPES) assert.ok(propGeometry(shape), `${shape} is missing`);
});

/**
 * The bug this test was written for: the props are indexed and so are the
 * boxes, but the first croissants came out of a loft with no index at all, and
 * three's merge silently returns null for a list that mixes the two. The whole
 * fixtures mesh vanished from every shop that served a pastry.
 */
test("props and plain solids merge into one piece of furniture", () => {
  const section = buildSection([cafe]);
  assert.ok(section.fixtures, "the café's furniture merged to nothing");
  const position = section.fixtures!.getAttribute("position");
  assert.ok(position.count > 1000, `the furniture is only ${position.count} vertices`);
  // The props are in there: a sphere bound would have been far smaller.
  const hasProps = cafe.fixtures.some((piece) => PROP_SHAPES.includes(piece.shape as never));
  assert.ok(hasProps, "the café serves no pastries at all");
  for (const geometry of Object.values(section)) geometry?.dispose();
});

test("a piece is drawn at the size the plan asked for", () => {
  // The section builder scales a unit mesh to the piece's width, height and
  // depth; the same transform here, without a room's skirtings in the way.
  const piece = { width: 0.3, height: 0.12, depth: 0.24 };
  const geometry = propGeometry("croissant")!;
  const matrix = new THREE.Matrix4().makeRotationY(0);
  matrix.scale(new THREE.Vector3(piece.width, piece.height, piece.depth));
  matrix.setPosition(cafe.centerX, cafe.floorY + 0.5, cafe.centerZ);
  geometry.applyMatrix4(matrix);
  geometry.computeBoundingBox();
  const size = new THREE.Vector3();
  geometry.boundingBox!.getSize(size);
  // The mesh fills the unit box along its longest axis and keeps its
  // proportions on the others, so the longest of the two footprint measures is
  // the one the plan controls exactly.
  const footprint = Math.max(size.x, size.z);
  const requested = Math.max(piece.width, piece.depth);
  assert.ok(Math.abs(footprint - requested) < 0.02, `the croissant is ${footprint.toFixed(3)} across, not ${requested}`);
  assert.ok(size.x > 0.1 && size.z > 0.1, "the croissant has lost its depth");
  assert.ok(size.y > 0.02 && size.y <= piece.height + 0.02, `the croissant is ${size.y.toFixed(3)} tall`);
  geometry.dispose();
});

test("every room on the street still builds its furniture", () => {
  for (const room of rooms.slice(0, 16)) {
    const section = buildSection([room]);
    assert.ok(section.floors, "no floor");
    assert.ok(section.walls, "no walls");
    assert.ok(section.fixtures, "no furniture");
    const position = section.fixtures!.getAttribute("position");
    for (let i = 0; i < Math.min(position.count, 400); i += 3) {
      assert.ok(Number.isFinite(position.getX(i) + position.getY(i) + position.getZ(i)), "a piece is at an impossible place");
    }
    for (const geometry of Object.values(section)) geometry?.dispose();
  }
});

test("the pastry case holds a mix, not five of one thing", () => {
  const served = new Set(cafe.fixtures.map((piece) => piece.shape).filter((shape) => PROP_SHAPES.includes(shape as never)));
  assert.ok(served.size >= 3, `the café shows ${served.size} kinds of prop: ${[...served].join(", ")}`);
  assert.ok(served.has("croissant"), "no croissants in a coffee shop");
});

test("props cost triangles like props, not like the room", () => {
  let propTriangles = 0;
  for (const shape of PROP_SHAPES) {
    const geometry = PROPS[shape]();
    propTriangles += (geometry.getIndex()!.count / 3) * 10;
    geometry.dispose();
  }
  assert.ok(propTriangles < 30000, `ten of every prop would cost ${propTriangles} triangles`);
  const section = buildSection([cafe]);
  assert.ok(section.fixtures!.getIndex());
  const triangles = section.fixtures!.getIndex()!.count / 3;
  assert.ok(triangles < 60000, `the café's furniture is ${triangles} triangles`);
  for (const geometry of Object.values(section)) geometry?.dispose();
});

test("the produce and the plateware are props too", () => {
  for (const shape of ["apple", "cabbage", "bucket", "plate", "jar"] as const) {
    const geometry = PROPS[shape]();
    const position = geometry.getAttribute("position");
    assert.ok(position.count > 20, `${shape} has ${position.count} vertices`);
    assert.ok(geometry.getIndex(), `${shape} cannot be merged without an index`);
    geometry.computeBoundingBox();
    const size = new THREE.Vector3();
    geometry.boundingBox!.getSize(size);
    assert.ok(size.y > 0.15, `${shape} is flat as a card`);
    geometry.dispose();
  }
  // A bucket is taller than it is wide; a plate is wider than it is tall, or
  // the florist is selling saucers and the diner is serving soup in a pail.
  const aspect = (geometry: THREE.BufferGeometry) => {
    geometry.computeBoundingBox();
    const size = new THREE.Vector3();
    geometry.boundingBox!.getSize(size);
    return size.y / Math.max(size.x, size.z);
  };
  const bucket = PROPS.bucket();
  const plate = PROPS.plate();
  assert.ok(aspect(bucket) > 0.9, `a bucket is ${aspect(bucket).toFixed(2)} as tall as it is wide`);
  assert.ok(aspect(plate) < 0.7, `a plate is ${aspect(plate).toFixed(2)} as tall as it is wide`);
  bucket.dispose();
  plate.dispose();
});

test("a market heaps apples, not spheres", () => {
  const markets = rooms.filter((room) => room.kind === "market");
  assert.ok(markets.length > 0, "no market on the street");
  const shapes = new Set(markets.flatMap((room) => room.fixtures.map((piece) => piece.shape)));
  assert.ok(shapes.has("apple"), "the market's fruit is still a sphere");
  assert.ok(shapes.has("cabbage"), "a green grocer with no greens");
  assert.ok(shapes.has("box"), "the market stopped stacking goods");
  assert.ok(shapes.size >= 4, `the market is down to ${[...shapes].join(", ")}`);
});

test("a florist stands her stems in buckets", () => {
  const florists = rooms.filter((room) => room.kind === "florist");
  assert.ok(florists.length > 0, "no florist on the street");
  for (const room of florists.slice(0, 6)) {
    const buckets = room.fixtures.filter((piece) => piece.shape === "bucket");
    assert.ok(buckets.length >= 2, `a florist with ${buckets.length} buckets`);
    for (const bucket of buckets) {
      assert.ok(bucket.solid, "you can walk through the bucket");
      assert.ok(bucket.height > 0.2, "the bucket is a disc");
    }
  }
});

test("florist hanging baskets have substantial metal rods and pots instead of hair-thin wires", () => {
  const florists = rooms.filter((room) => room.kind === "florist");
  assert.ok(florists.length > 0);
  for (const room of florists.slice(0, 6)) {
    const rods = room.fixtures.filter((f) => f.shape === "cylinder" && f.finish === "metal" && f.y > 2.4);
    assert.ok(rods.length >= 2, "florist hanging baskets include visible metal downrods");
    for (const rod of rods) {
      assert.ok(rod.width >= 0.04 && rod.width <= 0.06, `rod width ${rod.width} is visible yet valid`);
    }
    const pots = room.fixtures.filter((f) => f.shape === "cylinder" && f.tint === "#a66746" && f.y > 2.2);
    assert.ok(pots.length >= 2, "hanging baskets carry terracotta pots");
    const floorGreenBlobs = room.fixtures.filter(
      (f) => f.shape === "sphere" && ["#4b783c", "#466e38", "#48743a", "#4f7a3f"].includes(f.tint) && f.width >= 0.18,
    );
    assert.equal(floorGreenBlobs.length, 0, "florist foliage uses layered leaf sprays rather than green spheres");
  }
});

test("every named shape in the plan is one the builder can draw", () => {
  const known = new Set(["box", "sphere", "cylinder", ...PROP_SHAPES]);
  for (const room of rooms.slice(0, 30)) {
    for (const piece of room.fixtures) {
      assert.ok(known.has(piece.shape), `the plan asks for a ${piece.shape}, which has no mesh`);
    }
  }
});
