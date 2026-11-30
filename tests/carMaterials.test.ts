import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CAR_PARTS, GLB_MATERIALS, createCarMaterials, materialFor } from "../src/game/carMaterials.ts";
import { getCarBody, getCarTrim } from "../src/game/carGeometry.ts";

interface Model {
  /** Node name -> the name of the material its surface actually uses. */
  surfaces: Map<string, string>;
  materials: string[];
}

/** Node and material names, read straight out of the shipped GLB. */
function model(): Model {
  const file = readFileSync(new URL("../public/models/ferrari.glb", import.meta.url));
  const jsonLength = file.readUInt32LE(12);
  const json = JSON.parse(file.subarray(20, 20 + jsonLength).toString("utf8"));
  const surfaces = new Map<string, string>();
  for (const node of json.nodes) {
    if (node.mesh === undefined) continue;
    const material = json.materials[json.meshes[node.mesh].primitives[0].material];
    surfaces.set(node.name, material.name);
  }
  return { surfaces, materials: json.materials.map((m: { name: string }) => m.name) };
}

test("every surface of the hero car gets a material chosen for what it is", () => {
  const { surfaces, materials } = model();
  assert.ok(surfaces.size > 25 && materials.length > 15);
  // The model's own materials are all `metallic 0.2 / roughness 0.8`, so anything
  // that falls through both tables is the same grey plastic as everything else.
  const unmapped = [...surfaces].filter(([node, source]) => materialFor(node, source) === null).map(([node]) => node);
  assert.deepEqual(unmapped, []);
  for (const key of Object.keys(GLB_MATERIALS)) assert.ok(materials.includes(key), `${key} is not a material in the model`);
  for (const [part, key] of Object.entries(CAR_PARTS)) {
    assert.ok(surfaces.has(part), `${part} is not a node in the model`);
    assert.ok(createCarMaterials("#ffffff")[key], `${part} maps to a missing material`);
  }
});

test("the whole palette is covered, so no part keeps the model's flat grey", () => {
  const { materials } = model();
  assert.deepEqual(materials.filter((name) => !(name in GLB_MATERIALS)), []);
});

test("paint is a coated base, glass is a reflective film rather than a black mirror", () => {
  const mats = createCarMaterials("#c81f2a");
  assert.equal(mats.body.clearcoat, 1);
  assert.ok(mats.body.clearcoatRoughness <= 0.1, "a rough coat is a matte car");
  // Paint that is too metallic turns into a sky mirror and loses the player's
  // colour: measured over four presets, chroma fell from 20/100 at 0.25 metalness
  // to 10 at 0.55, and the sunset body measured brighter than the sky.
  assert.ok(mats.body.metalness >= 0.1 && mats.body.metalness <= 0.3, "paint keeps enough diffuse to hold its colour");
  assert.ok(mats.body.roughness <= 0.4, "the base is not a matte plastic");
  assert.equal(`#${mats.body.color.getHexString()}`, "#c81f2a");
  // The old glass was metalness 0.9 at roughness 0.04: a black mirror that went
  // opaque at sunset instead of picking up the sky.
  assert.ok(mats.glass.metalness < 0.3);
  assert.ok(mats.glass.roughness < 0.1);
  assert.ok(mats.glass.envMapIntensity >= 1.8);
  const distinct = new Set([
    mats.rubber.color.getHexString(),
    mats.leather.color.getHexString(),
    mats.chrome.color.getHexString(),
    mats.plastic.color.getHexString(),
  ]);
  assert.equal(distinct.size, 4);
  assert.ok(mats.rubber.roughness > 0.85, "a tyre is not satin");
  assert.ok(mats.chrome.roughness < 0.15 && mats.chrome.metalness > 0.9, "chrome is a mirror");
  // Every generated material carries its slot key so re-running material swaps never loses GLB identity.
  for (const [key, material] of Object.entries(mats)) {
    assert.equal(material.name, key);
  }
  // Yellow emblem/trim enamel stays dielectric with non-zero blue so mobile IBL never collapses it to green.
  assert.equal(mats.yellow.metalness, 0);
  assert.ok(mats.yellow.color.b > 0.01 && mats.yellow.color.r > mats.yellow.color.g && mats.yellow.color.g > mats.yellow.color.b);
});

test("the fallback shell carries shut lines that sit on its surface, not in the air", () => {
  // The body is an extrusion: no UVs to paint door cuts into, so they are a
  // separate hairline mesh. If it is not flush against the flank, it either
  // disappears inside the paint or floats above it.
  const body = getCarBody();
  const pos = body.getAttribute("position");
  let maxX = 0, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    maxX = Math.max(maxX, Math.abs(pos.getX(i)));
    minY = Math.min(minY, pos.getY(i));
    maxY = Math.max(maxY, pos.getY(i));
  }
  const trim = getCarTrim();
  trim.computeBoundingBox();
  const box = trim.boundingBox!;
  // proud of the flank by a few millimetres, never inside it
  assert.ok(Math.abs(box.max.x) > maxX, `trim at ${box.max.x} is inside a flank at ${maxX}`);
  assert.ok(Math.abs(box.max.x) - maxX < 0.01, "trim floats too far off the body");
  assert.equal(Math.abs(box.max.x), Math.abs(box.min.x));
  // the sill runs under the doors, the cuts stop at the beltline where the glass
  // begins (the glass is a separate, inset extrusion)
  assert.ok(box.min.y > minY + 0.02, "sill must clear the floor pan");
  assert.ok(box.max.y < 1.2, "door cuts must stop at the beltline");
  assert.ok(maxY > 1.05);
});
