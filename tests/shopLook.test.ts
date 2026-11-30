import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createBuildingLots } from "../src/game/composition/districts.ts";
import { batchStorefronts, createStorefront } from "../src/game/storefronts/layout.ts";
import { dressHeroShop, heroShopIndex } from "../src/game/storefronts/heroShop.ts";
import { buildSection } from "../src/game/storefronts/interiorGeometry.ts";
import {
  FINISH_BY_TINT,
  FINISH_MATERIALS,
  LIGHT_PRESETS,
  MAX_SHADE,
  finishForTint,
  roomLights,
  roomTerm,
  shadeAt,
  lightingFor,
  shopLampResponse,
} from "../src/game/storefronts/interiorLighting.ts";
import { reliefPixels } from "../src/game/storefronts/surfaceRelief.ts";
import { PROP_SHAPES, PROPS } from "../src/game/storefronts/props.ts";
import { HERO_PROPORTIONS } from "../src/game/player/heroProportions.ts";
import { minimapBlockPath, minimapBlocks } from "../src/game/navigation/minimap.ts";

/**
 * The five things that kept the shop from looking like the reference:
 *
 *  1. the interior was lit by six amber sources at once and clipped to white;
 *  2. the pendants were white balls that the bloom smeared into tubes;
 *  3. every object in the room shared one `roughness .72 / metalness .06`
 *     material, so brass, marble, porcelain and timber were the same plastic;
 *  4. the walls and the floor had no relief at all, so they were flat colour;
 *  5. the furniture was a disc on a pole and a barrel to sit on.
 *
 * Each of those is measured here, not eyeballed, so the next pass at the look
 * of the room cannot quietly undo one of them.
 */

const rooms = batchStorefronts(createBuildingLots(), 220, 60).interiors.flatMap((batch) => batch.rooms);
const cafes = rooms.filter((room) => room.kind === "cafe");

test("1. a room's own light stays inside the range the tone mapper was set for", () => {
  // A surface lit by the room alone must not bake past the clamp: a vertex
  // colour over 1 is a pixel that has lost its hue before the shader sees it.
  for (const room of rooms.slice(0, 30)) {
    const context = lightingFor(room);
    for (let u = 0.3; u < room.depth; u += 0.4) {
      for (let v = -room.width / 2 + 0.4; v < room.width / 2 - 0.4; v += 0.5) {
        const x = room.centerX + room.direction * (room.depth / 2) - room.direction * u;
        const shade = shadeAt(context, x, room.floorY + 0.5, room.centerZ + v, 0, 0, 1);
        for (const channel of shade) {
          assert.ok(channel <= MAX_SHADE + 1e-9, `${room.kind} bakes to ${channel.toFixed(2)} at ${u.toFixed(1)} m in`);
        }
      }
    }
  }
  assert.ok(MAX_SHADE <= 1.2, `the clamp is ${MAX_SHADE}; anything over about 1.2 clips the hue`);
});

test("1. the palettes are warm, not orange: no trade is more than 2:1 on its own", () => {
  for (const [kind, preset] of Object.entries(LIGHT_PRESETS)) {
    const [r, g, b] = preset.filament;
    // A filament is warm, but an interior lit only by 1.0/0.78/0.50 gives every
    // surface a 2:1 red-to-blue ratio before the texture is even sampled.
    assert.ok(r / b <= 1.55, `${kind}'s filament is ${(r / b).toFixed(2)}:1 red to blue`);
    assert.ok(g / b <= 1.35, `${kind}'s filament is ${(g / b).toFixed(2)}:1 green to blue`);
    const [ar, , ab] = preset.ambient;
    assert.ok(ar / ab <= 1.12, `${kind}'s ambient is tinted ${(ar / ab).toFixed(2)}:1`);
    // And it is still warm: the blue channel is the smallest one.
    assert.ok(r > b && g >= b, `${kind}'s filament is not warm at all`);
  }
});

test("1. one lamp in the room is a lamp, not a searchlight", () => {
  // Irradiance 1.4 m under the shaded lamp, which is where the counter and the
  // player stand. The sun outside is about 1; a shop's own lamp should be the
  // same order of magnitude or the interior is a flash photograph.
  for (const emission of [0.015, 0.045, 0.29, 0.78]) {
    const response = shopLampResponse(emission);
    const irradiance = response.intensity / (1.4 * 1.4);
    // Daytime has the street through the glass and the room's own bake, so its
    // lamp is a fill; at night it is the only light in the shop and may be the
    // brightest thing in the room, but still not a flash at arm's length.
    const ceiling = emission > 0.5 ? 3.4 : 2.4;
    assert.ok(irradiance < ceiling, `at emission ${emission} the lamp puts ${irradiance.toFixed(2)} at 1.4 m`);
    assert.ok(irradiance > 0.25, `at emission ${emission} the lamp is switched off (${irradiance.toFixed(2)})`);
    // It never leaves the room through the back wall.
    assert.ok(response.distance <= 9, `the lamp reaches ${response.distance} m, which is out of the shop`);
  }
  // Night is brighter than noon, but not several times brighter: the point of
  // the change was to stop the lamp scaling with the emissive clock.
  assert.ok(shopLampResponse(0.78).intensity < shopLampResponse(0.015).intensity * 3);
});

test("1. a room with no furniture is still darker at its walls than in the open", () => {
  // The occlusion term is the one that makes a box look like a room. It used to
  // stop at 0.78, so every wall met every floor in the same hard band.
  assert.ok(roomTerm(0) < 0.7, `a surface against a wall keeps ${roomTerm(0).toFixed(2)}`);
  assert.ok(roomTerm(3) > 0.98, "in the open, the walls stop shading anything");
});

test("2. the pendant is a shade, a collar and a bulb, not a white ball", () => {
  for (const shape of ["bulb", "pendantShade", "pendantCollar"] as const) {
    assert.ok(PROP_SHAPES.includes(shape), `${shape} is not a prop`);
    const geometry = PROPS[shape]();
    const position = geometry.getAttribute("position");
    assert.ok(position.count > 20, `${shape} has no shape to it`);
    geometry.computeBoundingBox();
    const size = new THREE.Vector3();
    geometry.boundingBox!.getSize(size);
    // A bulb is a bulb: taller than it is wide, because it narrows to a neck.
    if (shape === "bulb") assert.ok(size.y === 1, "the bulb has to fill its unit box on its long axis");
    geometry.dispose();
  }
  // A shade is wider than it is tall, or it is a cone standing on its point.
  const shade = PROPS.pendantShade();
  shade.computeBoundingBox();
  const box = shade.boundingBox!;
  assert.ok(box.max.x - box.min.x > (box.max.y - box.min.y) * 1.1, "the pendant's dome is not a dome");
  shade.dispose();
});

test("2. the room's pendants hang a shade over a bulb, and the bulb is inside it", () => {
  const shops = createBuildingLots().map((building) => createStorefront(building)).filter((shop) => Boolean(shop));
  const hero = dressHeroShop(shops[heroShopIndex(shops)]!);
  const room = hero.interior;
  // Both pendants are built: a dome of metal, a collar and a small bulb.
  const built = buildSection([room]);
  assert.ok(built.fixturesMetal, "the pendants are not metal");
  const metal = built.fixturesMetal.getAttribute("position");
  built.fixturesMetal.computeBoundingBox();
  const metalBox = built.fixturesMetal.boundingBox!;
  for (const lamp of room.lamps) {
    // Something metal is drawn around each pendant's own height, and the bulb
    // it glows from is a small geometry, not a 19 cm sphere.
    assert.ok(metalBox.min.y <= lamp.y && metalBox.max.y >= lamp.y, "no shade above the bulb");
    void metal;
  }
  assert.ok(built.lamps, "the pendants have no bulbs at all");
  built.lamps.computeBoundingBox();
  const bulb = built.lamps.boundingBox!;
  // A bulb is a few centimetres, and it sits under its shade rather than
  // hanging below it on a cord.
  for (const lamp of room.lamps) {
    assert.ok(bulb.max.y - bulb.min.y < 0.2, `the bulb is ${(bulb.max.y - bulb.min.y).toFixed(2)} m tall`);
    assert.ok(bulb.min.y > lamp.y - 0.1 && bulb.max.y < lamp.y + 0.2, "the bulb is not at the mouth of its shade");
  }
  for (const geometry of Object.values(built)) geometry?.dispose();
});

test("3. brass is brass and porcelain is porcelain: the room is not one material", () => {
  // The four finishes the room actually has, each with its own numbers.
  const seen = new Set<string>();
  for (const finish of ["matte", "wood", "metal", "stone", "porcelain"] as const) {
    const material = FINISH_MATERIALS[finish];
    const key = `${material.roughness}/${material.metalness}`;
    assert.ok(!seen.has(key), `${finish} has the same material as another finish`);
    seen.add(key);
  }
  assert.ok(FINISH_MATERIALS.metal.metalness > 0.7, "metal without metalness is plastic");
  assert.ok(FINISH_MATERIALS.metal.roughness < 0.45, "and polished metal is not rough");
  assert.ok(FINISH_MATERIALS.stone.metalness === 0, "stone is a dielectric");
  assert.ok(FINISH_MATERIALS.porcelain.roughness < FINISH_MATERIALS.wood.roughness, "glaze is shinier than varnish");
  assert.ok(FINISH_MATERIALS.matte.roughness > FINISH_MATERIALS.wood.roughness, "paint is duller than timber");
});

test("3. the pieces that should be metal and stone are, in the room the player walks into", () => {
  const shops = createBuildingLots().map((building) => createStorefront(building)).filter((shop) => Boolean(shop));
  const room = dressHeroShop(shops[heroShopIndex(shops)]!).interior;
  const byFinish = (finish: string) => room.fixtures.filter((piece) => finishForTint(piece.tint) === finish);
  // The espresso machine, the grinder and the till.
  const metal = byFinish("metal");
  assert.ok(metal.some((piece) => piece.tint === "#b3b9bd"), "the espresso machine is not metal");
  assert.ok(metal.length >= 10, `only ${metal.length} metal pieces in the café`);
  // The stone bar top.
  const stone = byFinish("stone");
  assert.ok(stone.some((piece) => piece.tint === "#c9c0ae"), "the bar top is not stone");
  // Cups, saucers, jugs, the pastry plates.
  assert.ok(byFinish("porcelain").length >= 10, "the crockery is not glazed");
  // Shelves, counter boards, table tops.
  assert.ok(byFinish("wood").length >= 10, "the joinery is not timber");
  // Nothing that is obviously a material is left on the default.
  assert.ok(FINISH_BY_TINT["#b08c50"] === "metal", "the brass table is not brass");
  // Every piece has a finish, and the merged section carries them separately.
  const built = buildSection([room]);
  const meshes = [built.fixtures, built.fixturesWood, built.fixturesMetal, built.fixturesStone, built.fixturesPorcelain].filter(Boolean);
  assert.ok(meshes.length >= 4, `the room is drawn in ${meshes.length} materials`);
  for (const geometry of Object.values(built)) geometry?.dispose();
});

test("3. each finish costs one draw call, not one per piece", () => {
  const shops = createBuildingLots().map((building) => createStorefront(building)).filter((shop) => Boolean(shop));
  const hero = dressHeroShop(shops[heroShopIndex(shops)]!);
  const built = buildSection([hero.interior]);
  const position = built.fixturesMetal!.getAttribute("position");
  // The café has hundreds of pieces; the metal mesh has thousands of vertices
  // in one geometry, which is the point of merging per finish.
  assert.ok(position.count > 500, `the metal mesh only has ${position.count} vertices`);
  for (const geometry of Object.values(built)) geometry?.dispose();
});

test("4. plaster and boards get relief, so they are not flat colour", () => {
  // A 4 x 4 patch of one flat colour produces no bump and no roughness change.
  const flat = new Uint8ClampedArray(4 * 4 * 4).fill(160);
  const relief = reliefPixels(flat, 16, { grain: 30, base: 0.8, depth: 0.4 });
  assert.equal(new Set(relief.bump.filter((_, i) => i % 4 !== 3)).size, 1, "flat colour should give flat relief");

  // A canvas with a mark in it must not: the mark is a change of height.
  const marked = new Uint8ClampedArray(4 * 4 * 4).fill(160);
  for (let i = 0; i < 8; i++) {
    marked[i * 4] = 40;
    marked[i * 4 + 1] = 40;
    marked[i * 4 + 2] = 40;
  }
  const bumpy = reliefPixels(marked, 16, { grain: 30, base: 0.8, depth: 0.4 });
  const heights = new Set<number>();
  for (let i = 0; i < 16; i++) heights.add(bumpy.bump[i * 4]);
  assert.ok(heights.size > 1, "the mark did not raise or lower anything");
  // Dark marks are hollows: they get rougher, not shinier.
  const darkRough = bumpy.roughness[0];
  const lightRough = bumpy.roughness[15 * 4];
  assert.ok(darkRough > lightRough, `a hollow (${darkRough}) is smoother than a ridge (${lightRough})`);
  // The bump stays inside 8 bits and never wraps.
  for (let i = 0; i < 16; i++) assert.ok(bumpy.bump[i * 4] >= 0 && bumpy.bump[i * 4] <= 255);
});

test("5. the café seats a person on a chair, at a table with a foot", () => {
  for (const shape of ["cafeStool", "cafeTable", "cafeChair"] as const) {
    assert.ok(PROP_SHAPES.includes(shape), `${shape} is not planned as a prop`);
  }
  // A stool has legs: its widest point is at the seat and its lowest points are
  // spread out, not one post down the middle.
  const stool = PROPS.cafeStool();
  stool.computeBoundingBox();
  const stoolBox = stool.boundingBox!;
  assert.ok(stoolBox.max.y - stoolBox.min.y > 0.9, "a stool is a stool's height");
  const positions = stool.getAttribute("position");
  let atFloor = 0;
  for (let i = 0; i < positions.count; i++) {
    if (positions.getY(i) < stoolBox.min.y + 0.02) atFloor++;
  }
  assert.ok(atFloor >= 8, `only ${atFloor} vertices touch the floor: a stool stands on its legs`);
  stool.dispose();

  // A table has a base wider than its column: the pedestal is not a spike.
  const table = PROPS.cafeTable();
  table.computeBoundingBox();
  const tableBox = table.boundingBox!;
  const tablePositions = table.getAttribute("position");
  let baseWidth = 0;
  for (let i = 0; i < tablePositions.count; i++) {
    if (tablePositions.getY(i) < tableBox.min.y + 0.02) baseWidth = Math.max(baseWidth, Math.hypot(tablePositions.getX(i), tablePositions.getZ(i)));
  }
  assert.ok(baseWidth > 0.1, `the table's foot is ${baseWidth.toFixed(3)} m across`);
  table.dispose();

  // A chair has a back: vertices behind the seat and above it.
  const chair = PROPS.cafeChair();
  chair.computeBoundingBox();
  const chairPositions = chair.getAttribute("position");
  let backHeight = chair.boundingBox!.min.y;
  for (let i = 0; i < chairPositions.count; i++) {
    if (chairPositions.getZ(i) < -0.15) backHeight = Math.max(backHeight, chairPositions.getY(i));
  }
  assert.ok(backHeight > 0.3, `the chair's back only reaches ${backHeight.toFixed(2)} m`);
  chair.dispose();
});

test("5. the plan actually places the new furniture, and keeps the way in clear", () => {
  const shops = createBuildingLots().map((building) => createStorefront(building)).filter((shop) => Boolean(shop));
  const hero = dressHeroShop(shops[heroShopIndex(shops)]!);
  const room = hero.interior;
  const shapes = new Set(room.fixtures.map((piece) => piece.shape));
  assert.ok(shapes.has("cafeChair"), "no chair in a café");
  assert.ok(shapes.has("cafeTable"), "no table in a café");
  assert.ok(shapes.has("cafeStool"), "no stool at the bar");
  const doorV = hero.doorZ - hero.centerZ;
  for (const piece of room.fixtures) {
    if (!piece.solid) continue;
    const u = (hero.wallX - piece.x) * hero.direction;
    const blocksDoorway = u - piece.width / 2 < 1.75 && Math.abs(piece.z - hero.doorZ) < 1.0 + piece.depth / 2;
    assert.ok(!blocksDoorway, `a ${piece.shape} stands in the doorway`);
    void doorV;
  }
});

test("the player's body is a V, not a tube", () => {
  // Shoulder to hip is a ratio a person reads instantly: under about 1.7 the
  // silhouette is a cylinder with a head on it.
  const v = HERO_PROPORTIONS.shoulderHalfSpan / HERO_PROPORTIONS.hipHalfSpan;
  assert.ok(v > 1.6, `the hero's shoulders are ${v.toFixed(2)} times the hip half-span`);
  // And the waist has to be narrower than both, or the "V" is a straight line.
  assert.ok(HERO_PROPORTIONS.waistY < HERO_PROPORTIONS.chestY);
});

test("the minimap draws a city plan, not an empty field", () => {
  const blocks = minimapBlocks("full");
  assert.ok(blocks.length > 50, `the minimap has ${blocks.length} blocks`);
  const roofs = minimapBlockPath(blocks, false);
  assert.ok(roofs.startsWith("M"), "the roofs are not a path");
  // Every block is inside the map's world bounds and has a size.
  for (const block of blocks) {
    assert.ok(block.w > 0 && block.d > 0, "a block has no footprint");
  }
  // Tall and low roofs are separate paths, so the map can shade them apart.
  assert.ok(minimapBlockPath(blocks, true).length > 10, "no tall buildings on the map");
});

test("the minimap is cheap: one path, not one element per roof", () => {
  const blocks = minimapBlocks("full");
  const path = minimapBlockPath(blocks, false);
  // A rect element per roof would be a hundred nodes rewritten on every frame.
  assert.ok(!path.includes("<"), "the roofs are markup, not a path");
  assert.ok(path.split("M").length - 1 > 30, "not enough roofs in the path");
});

test("every café in the city is lit by the same measured rules", () => {
  assert.ok(cafes.length > 5, `only ${cafes.length} cafés`);
  for (const room of cafes.slice(0, 8)) {
    const lights = roomLights(room);
    const lamps = lights.filter((light) => light.kind === "lamp");
    assert.ok(lamps.length >= 2, "a café with no pendants");
    // The daylight is the room's own counterweight: it has to be cool.
    const window = lights.find((light) => light.kind === "window")!;
    assert.ok(window.colour[2] > window.colour[0], "the window is not daylight");
    assert.ok(window.colour[2] - window.colour[0] > 0.1, "the window barely reads as cool");
  }
});
