import { test } from "node:test";
import { strict as assert } from "node:assert";
import * as THREE from "three";
import { createHeroHeadGeometry, createHeroTankTopParts, createHeroUpperArmGeometry, createHeroStubbleGeometry } from "../src/game/player/heroGeometry.ts";
import { createNpcHeadGeometry, createNpcHairParts, getNpcSharedGeometries } from "../src/game/cityLife/npcGeometry.ts";
import { createPartGeometry } from "../src/game/cityLife/bodyGeometry.ts";
import { pedestrianDetail } from "../src/game/cityLife/appearance.ts";
import { resolveNpcProfile } from "../src/game/cityLife/npcProportions.ts";
import { createPedestrians } from "../src/game/cityLife/pedestrians.ts";

function maxZ(geo: THREE.BufferGeometry): number {
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  let m = -Infinity;
  for (let i = 0; i < pos.count; i++) m = Math.max(m, pos.getZ(i));
  return m;
}

function radialRange(geo: THREE.BufferGeometry, yMin: number, yMax: number): { min: number; max: number } {
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  let min = Infinity;
  let max = 0;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < yMin || y > yMax) continue;
    const r = Math.hypot(pos.getX(i), pos.getZ(i));
    min = Math.min(min, r);
    max = Math.max(max, r);
  }
  return { min, max };
}

test("hero head has a projected nose, not an egg", () => {
  const head = createHeroHeadGeometry();
  const nose = maxZ(head);
  assert.ok(nose >= 0.118, `hero nose must project past midface (got z=${nose.toFixed(3)})`);
  const pos = head.getAttribute("position") as THREE.BufferAttribute;
  let minSocketZ = Infinity;
  for (let i = 0; i < pos.count; i++) {
    const x = Math.abs(pos.getX(i));
    const y = pos.getY(i);
    if (x > 0.022 && x < 0.042 && y > -0.004 && y < 0.018) {
      minSocketZ = Math.min(minSocketZ, pos.getZ(i));
    }
  }
  assert.ok(minSocketZ < nose - 0.028, `eye sockets must sit behind the nose (socket=${minSocketZ.toFixed(3)}, nose=${nose.toFixed(3)})`);
  head.dispose();
});

test("hero tank has athletic silhouette and fabric folds, not a cylinder", () => {
  const tank = createHeroTankTopParts();
  const chest = radialRange(tank.body, 0.02, 0.12);
  const waist = radialRange(tank.body, -0.18, -0.08);
  assert.ok(chest.max > 0.155, `chest cloth must have pec volume (got ${chest.max.toFixed(3)})`);
  assert.ok(chest.max - waist.min > 0.018, `waist must cinch vs chest (chest ${chest.max.toFixed(3)} waist ${waist.min.toFixed(3)})`);
  const pos = tank.body.getAttribute("position") as THREE.BufferAttribute;
  let foldAmp = 0;
  const byY = new Map<number, number[]>();
  for (let i = 0; i < pos.count; i++) {
    const y = Math.round(pos.getY(i) * 40) / 40;
    const r = Math.hypot(pos.getX(i), pos.getZ(i));
    const list = byY.get(y) ?? [];
    list.push(r);
    byY.set(y, list);
  }
  for (const list of byY.values()) {
    if (list.length < 8) continue;
    foldAmp = Math.max(foldAmp, Math.max(...list) - Math.min(...list));
  }
  assert.ok(foldAmp > 0.016, `tank folds must be visible fabric, not 3mm noise (amp=${foldAmp.toFixed(3)})`);
  tank.body.dispose();
  tank.leftStrap.dispose();
  tank.rightStrap.dispose();
  tank.neckTrim.dispose();
  tank.hemRoll.dispose();
});

test("hero face has nasolabial shading and geometric stubble", () => {
  const head = createHeroHeadGeometry();
  const color = head.getAttribute("color") as THREE.BufferAttribute;
  assert.ok(color && color.count === head.getAttribute("position").count);
  let darkNaso = 0;
  const pos = head.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(pos.getX(i));
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (ax > 0.016 && ax < 0.034 && y < -0.036 && y > -0.062 && z > 0.085) {
      const lum = color.getX(i) + color.getY(i) + color.getZ(i);
      if (lum < 2.4) darkNaso++;
    }
  }
  assert.ok(darkNaso > 8, `nasolabial fold must darken the midface (got ${darkNaso} shaded verts)`);
  head.dispose();

  const stubble = createHeroStubbleGeometry();
  assert.ok(stubble.getAttribute("position").count >= 40, "stubble is real hair fibers, not a stain");
  stubble.dispose();
});

test("hero upper arm has a deltoid and bicep, not a tube", () => {
  const arm = createHeroUpperArmGeometry(1);
  const pos = arm.getAttribute("position") as THREE.BufferAttribute;
  let maxR = 0;
  let minR = Infinity;
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getZ(i));
    maxR = Math.max(maxR, r);
    if (pos.getY(i) < -0.25) minR = Math.min(minR, r);
  }
  assert.ok(maxR > 0.062, `deltoid/bicep peak must exceed 6.2 cm radius (got ${maxR.toFixed(3)})`);
  assert.ok(maxR - minR > 0.018, `arm must taper from muscle to elbow (delta ${(maxR - minR).toFixed(3)})`);
  arm.dispose();
});

test("near NPC head has a nose and baked face colors", () => {
  const head = createNpcHeadGeometry(false);
  const nose = maxZ(head);
  assert.ok(nose >= 0.118, `NPC nose must project (got z=${nose.toFixed(3)})`);
  const color = head.getAttribute("color");
  assert.ok(color && color.count === head.getAttribute("position").count, "NPC head carries vertex colors");
  head.dispose();
});

test("bald NPC still has a buzz-cut crown so the skull is never a billiard ball", () => {
  const bald = createNpcHairParts("bald", false);
  assert.ok(bald.crown, "bald hair kind must still emit a buzz shell");
  assertValid(bald.crown!);
  bald.crown!.dispose();
});

test("crowd profiles never leave a masculine NPC with a bare scalp kind in the common path", () => {
  const people = createPedestrians();
  let cropOrCap = 0;
  for (const person of people) {
    const p = resolveNpcProfile(person);
    if (!p.feminine && (p.hairKind === "crop" || p.hairKind === "cap")) cropOrCap++;
    if (p.feminine) assert.notEqual(p.hairKind, "bald");
  }
  assert.ok(cropOrCap > 10, "masculine crowd is mostly cropped or capped, not bald spheres");
});

test("far-LOD head has a readable nose and every tier still builds hair", () => {
  for (const tier of ["low", "medium", "high"] as const) {
    const detail = pedestrianDetail(tier);
    const head = createPartGeometry("head", detail);
    const pos = head.getAttribute("position") as THREE.BufferAttribute;
    let maxZVal = -Infinity;
    let minZVal = Infinity;
    for (let i = 0; i < pos.count; i++) {
      maxZVal = Math.max(maxZVal, pos.getZ(i));
      minZVal = Math.min(minZVal, pos.getZ(i));
    }
    assert.ok(maxZVal > 1.05, `LOD ${tier} head must push a nose past the unit sphere (maxZ ${maxZVal.toFixed(3)})`);
    const hair = createPartGeometry("hair", detail);
    assert.ok(hair.getAttribute("position").count >= 8);
    head.dispose();
    hair.dispose();
  }
});

test("shared NPC registry still exposes a bald buzz plus sculpted heads", () => {
  const shared = getNpcSharedGeometries();
  assert.ok(shared.hairMap.get("bald:m")?.crown, "shared bald male has buzz geometry");
  assert.ok(shared.headMale.getAttribute("color"), "shared male head is vertex-colored");
});

function assertValid(geo: THREE.BufferGeometry) {
  const pos = geo.getAttribute("position");
  const norm = geo.getAttribute("normal");
  assert.ok(pos && pos.count >= 3);
  assert.ok(norm && norm.count === pos.count);
}
