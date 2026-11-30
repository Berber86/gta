import test from "node:test";
import assert from "node:assert/strict";
import { createBuildingLots } from "../src/game/composition/districts.ts";
import { batchStorefronts, createStorefront } from "../src/game/storefronts/layout.ts";
import { dressHeroShop, heroShopIndex } from "../src/game/storefronts/heroShop.ts";
import { isSupported } from "../src/game/storefronts/interior.ts";
import { FIGURE, figureParts, stoolParts, tableParts } from "../src/game/storefronts/furniture.ts";
import { buildSection } from "../src/game/storefronts/interiorGeometry.ts";

/**
 * The furniture in a shop is built from parts, not from one primitive per
 * object: a stool with no legs, a table with no column and a body with no
 * joints are the shapes that make an interior read as an unbuilt placeholder.
 */

const shops = createBuildingLots().map((building) => createStorefront(building)).filter((shop) => shop);
const hero = dressHeroShop(shops[heroShopIndex(shops)!]);

/** The pieces standing within `radius` of a point, in the room's own frame. */
function near(shop: typeof hero, u: number, v: number, radius = 0.45) {
  return shop.interior.fixtures.filter((piece) => {
    const pu = (shop.wallX - piece.x) * shop.direction;
    const pv = piece.z - shop.centerZ;
    return Math.hypot(pu - u, pv - v) <= radius;
  });
}

test("a bar stool has four splayed legs, a foot ring and a jointed seat", () => {
  const parts = stoolParts("#8a6743", "#2f3234", "#b08c50");
  // The legs are the four pieces that lean: a leg has both a pitch and a roll,
  // so it is a strut from the floor to the underside of the seat.
  const legs = parts.filter((part) => part.pitch !== undefined || part.roll !== undefined);
  assert.equal(legs.length, 4, `a stool has ${legs.length} legs`);
  for (const leg of legs) {
    assert.ok(Math.abs(leg.pitch ?? 0) > 0.05 && Math.abs(leg.roll ?? 0) > 0.05, "a leg stands straight up");
    // The leg runs from the floor to the seat, and its own box is as long as
    // that line rather than as tall as the stool.
    assert.ok(leg.height > 0.6, `a leg is ${leg.height.toFixed(2)} m long`);
    assert.ok(leg.y + leg.height / 2 <= 0.72, "a leg reaches above the seat");
  }
  // The foot ring is four stretchers at ankle height, each lying along its own
  // radius: that is what a bar stool puts your feet on.
  const ring = parts.filter((part) => part.shape === "box" && part.y < 0.4);
  // The legs are pitched and the stretchers are not: four of each, all of them
  // low down, none of them a vertical post.
  assert.equal(ring.length, 8, `the stool's lower frame has ${ring.length} pieces`);
  assert.equal(ring.filter((part) => part.pitch === undefined && part.roll === undefined).length, 4);
  for (const bar of ring.filter((part) => part.pitch === undefined)) assert.ok(bar.yaw !== undefined, "a stretcher lies along its own radius");
  // A seat is a slab, a pad and a collar under them — three pieces, and the
  // rim is thinner than the slab so the edge catches the light.
  const seat = parts.filter((part) => part.y > 0.55);
  assert.ok(seat.length >= 3, `the seat is ${seat.length} pieces`);
  assert.ok(seat.some((part) => part.height < 0.02), "the seat has no rim");
  assert.ok(seat.some((part) => part.shape === "cylinder" && part.width > 0.32), "the seat is too small to sit on");
});

test("a café table has a foot, a column and a top with an edge", () => {
  const parts = tableParts(0.93, 0.36, "#8a6743", "#2f3234");
  const column = parts.filter((part) => part.shape === "cylinder" && part.width < 0.12);
  assert.ok(column.length >= 1, "the table is a disc on a stick");
  const foot = parts.filter((part) => part.y < 0.07);
  assert.ok(foot.length >= 2, "the column lands on nothing");
  const top = parts.filter((part) => part.y > 0.9);
  assert.ok(top.length >= 2, "the table top is one sheet of paper");
  // Nothing floats: the pieces are stacked from the floor up.
  const bottoms = parts.map((part) => part.y - part.height / 2).sort((a, b) => a - b);
  assert.ok(bottoms[0] < 1e-6, "the table starts above the floor");
});

test("the hero café is furnished with stools and tables, not bollards", () => {
  const room = hero.interior;
  const doorV = hero.doorZ - hero.centerZ;
  const stools = [[2.35, -3.7], [2.35, -1.5], [2.35, -0.3]].filter(([, v]) => Math.abs(v - doorV) >= 0.8);
  for (const [u, v] of stools) {
    const pieces = near(hero, u, v, 0.5);
    // Four legs, four stretchers, a collar, two seat discs and a foot collar.
    assert.ok(pieces.length >= 9, `the stool at ${v} m is ${pieces.length} pieces`);
    assert.ok(pieces.some((piece) => piece.pitch !== undefined || piece.roll !== undefined), "the stool has no legs");
    assert.ok(pieces.some((piece) => piece.shape === "cylinder" && piece.width > 0.3), "the stool has no seat");
  }
  // And every piece of every stool stands on the floor or on the piece under it.
  for (const piece of room.fixtures) {
    assert.ok(isSupported(piece, room.fixtures, room), `a ${piece.shape} at y ${piece.y.toFixed(2)} floats`);
  }
});

test("the hero figure is a body, not a stack of blocks", () => {
  const parts = figureParts({ skin: "#c08a63", shirt: "#efe9db", apron: "#2c4a3c", trousers: "#33383d", shoes: "#232628", hair: "#3b2b22", cap: "#2f4a35", withApron: true });
  const shapes = new Set(parts.map((part) => part.shape));
  for (const shape of ["figureTorso", "figureLimb", "figureHead", "figureShoe", "figureCap"] as const) {
    assert.ok(shapes.has(shape), `the figure has no ${shape}`);
  }
  // Two legs and two arms, each built from two limbs, so the elbows and the
  // knees are joints rather than a single pipe.
  assert.ok(parts.filter((part) => part.shape === "figureLimb").length >= 8, "the limbs are one piece each");
  // The head sits on the shoulders rather than floating above them.
  const heads = parts.filter((part) => part.shape === "figureHead");
  assert.equal(heads.length, 1, "a person has one head");
  assert.ok(heads[0].y - FIGURE.headCentre < 1e-9);
  assert.ok(FIGURE.shoulder < FIGURE.headCentre - FIGURE.headRadius + 0.06, "the head floats off the neck");
  // The apron is worn around the body, not held in front of it.
  const apron = parts.filter((part) => part.tint === "#2c4a3c");
  assert.ok(apron.length >= 2, "no apron");
  for (const piece of apron) assert.ok(piece.shape === "figureTorso" || piece.shape === "box");
});

test("the hero room and a plain room both still build", () => {
  const rooms = batchStorefronts(createBuildingLots(), 100, 60).interiors.flatMap((batch) => batch.rooms).slice(0, 4);
  for (const room of [hero.interior, ...rooms]) {
    const built = buildSection([room]);
    assert.ok(built.fixtures, "no furniture");
    const position = built.fixtures!.getAttribute("position");
    assert.ok(position.count > 0);
    for (const geometry of Object.values(built)) geometry?.dispose();
  }
});
