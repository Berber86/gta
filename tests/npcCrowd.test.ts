import { test } from "node:test";
import { strict as assert } from "node:assert";
import * as THREE from "three";
import { createPedestrians } from "../src/game/cityLife/pedestrians.ts";
import { NPC_BASE, npcMetrics, resolveNpcProfile } from "../src/game/cityLife/npcProportions.ts";
import { getNpcSharedGeometries } from "../src/game/cityLife/npcGeometry.ts";
import { getNpcTextureAtlas } from "../src/game/cityLife/npcTextures.ts";
import { computeNpcPose } from "../src/game/cityLife/npcPose.ts";
import { createNpcRig } from "../src/game/cityLife/npcRig.ts";
import { pedestrianDetail } from "../src/game/cityLife/appearance.ts";
import { createPartGeometry, MESH_KIND_LIST } from "../src/game/cityLife/bodyGeometry.ts";

function assertValidBufferGeo(geo: THREE.BufferGeometry, name: string) {
  const pos = geo.getAttribute("position");
  const norm = geo.getAttribute("normal");
  const uv = geo.getAttribute("uv");
  assert.ok(pos && pos.count >= 3, `${name}: has vertices`);
  assert.ok(norm && norm.count === pos.count, `${name}: has normals`);
  assert.ok(uv && uv.count === pos.count, `${name}: has uvs`);
  for (let i = 0; i < pos.count; i++) {
    assert.ok(
      Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)),
      `${name}: finite vertex ${i}`,
    );
    assert.ok(
      Number.isFinite(norm.getX(i)) && Number.isFinite(norm.getY(i)) && Number.isFinite(norm.getZ(i)),
      `${name}: finite normal ${i}`,
    );
  }
  geo.computeBoundingBox();
  assert.ok(geo.boundingBox && !geo.boundingBox.isEmpty(), `${name}: valid bounding box`);
}

test("resolveNpcProfile deterministically assigns diverse coherent crowd archetypes", () => {
  const people = createPedestrians();
  assert.ok(people.length >= 40);

  const archetypes = new Set<string>();
  const hairs = new Set<string>();
  const eyewear = new Set<string>();

  for (const person of people) {
    const a = resolveNpcProfile(person);
    const b = resolveNpcProfile(person);
    assert.deepEqual(a, b, "profile lookup must be deterministic");
    archetypes.add(a.archetype);
    hairs.add(a.hairKind);
    eyewear.add(a.eyewear);

    if (a.feminine) {
      assert.equal(a.facialHair, "none", "feminine NPC must never have facial hair");
      assert.notEqual(a.hairKind, "bald", "feminine NPC maps away from bald");
    } else {
      assert.ok(a.hairKind !== "bob" && a.hairKind !== "ponytail", "masculine NPC avoids feminine hair");
    }
  }

  assert.equal(archetypes.size, 4, "all 4 archetypes present in crowd");
  assert.ok(hairs.has("cap") && hairs.has("bob") && hairs.has("ponytail") && hairs.has("crop"));
  assert.ok(eyewear.has("aviators") && eyewear.has("wayfarers") && eyewear.has("none"));

  const scaled = npcMetrics(1.85, 1.1, false);
  assert.ok(scaled.height === 1.85 && scaled.headCenterY > NPC_BASE.headCenterY);
});

test("getNpcSharedGeometries caches watertight finite BufferGeometries across all archetypes & props", () => {
  const sharedA = getNpcSharedGeometries();
  const sharedB = getNpcSharedGeometries();
  assert.equal(sharedA, sharedB, "shared geometry registry returns singleton instance");

  assertValidBufferGeo(sharedA.headMale, "headMale");
  assertValidBufferGeo(sharedA.headFemale, "headFemale");
  assertValidBufferGeo(sharedA.beard, "beard");
  assertValidBufferGeo(sharedA.earL, "earL");
  assertValidBufferGeo(sharedA.earR, "earR");
  assertValidBufferGeo(sharedA.earrings, "earrings");
  assertValidBufferGeo(sharedA.eyes.sclera, "eye.sclera");
  assertValidBufferGeo(sharedA.eyes.iris, "eye.iris");
  assertValidBufferGeo(sharedA.eyes.pupil, "eye.pupil");
  assertValidBufferGeo(sharedA.eyes.cornea, "eye.cornea");
  assertValidBufferGeo(sharedA.eyes.upperLid, "eye.upperLid");
  assertValidBufferGeo(sharedA.eyes.lowerLid, "eye.lowerLid");
  assertValidBufferGeo(sharedA.eyes.lashRim, "eye.lashRim");
  assertValidBufferGeo(sharedA.handL.palmAndThumb, "handL.palmAndThumb");
  assertValidBufferGeo(sharedA.handL.fingers, "handL.fingers");
  assertValidBufferGeo(sharedA.handFemaleR.palmAndThumb, "handFemaleR.palmAndThumb");
  assertValidBufferGeo(sharedA.handFemaleR.fingers, "handFemaleR.fingers");
  assertValidBufferGeo(sharedA.eyewearAviators.frame, "aviators.frame");
  assertValidBufferGeo(sharedA.eyewearAviators.lens, "aviators.lens");
  assertValidBufferGeo(sharedA.eyewearWayfarers.frame, "wayfarers.frame");
  assertValidBufferGeo(sharedA.eyewearWayfarers.lens, "wayfarers.lens");

  for (const [key, hair] of sharedA.hairMap.entries()) {
    if (hair.crown) assertValidBufferGeo(hair.crown, `hair.${key}.crown`);
    if (hair.ponytail) assertValidBufferGeo(hair.ponytail, `hair.${key}.ponytail`);
    if (hair.capCrown) assertValidBufferGeo(hair.capCrown, `hair.${key}.capCrown`);
    if (hair.capVisor) assertValidBufferGeo(hair.capVisor, `hair.${key}.capVisor`);
    if (hair.capStrap) assertValidBufferGeo(hair.capStrap, `hair.${key}.capStrap`);
  }

  for (const [key, arch] of sharedA.archetypes.entries()) {
    assertValidBufferGeo(arch.neckChestSkin, `${key}.neckChestSkin`);
    assertValidBufferGeo(arch.torso.outerGarment, `${key}.torso.outerGarment`);
    if (arch.torso.innerShirt) assertValidBufferGeo(arch.torso.innerShirt, `${key}.torso.innerShirt`);
    assertValidBufferGeo(arch.pelvisBottom.cloth, `${key}.pelvis.cloth`);
    assertValidBufferGeo(arch.footwear.upper, `${key}.footwear.upper`);
    assertValidBufferGeo(arch.footwear.outsole, `${key}.footwear.outsole`);
    assertValidBufferGeo(arch.footwear.midsole, `${key}.footwear.midsole`);
  }

  assertValidBufferGeo(sharedA.bags.backpack.bagBody, "bags.backpack.body");
  assertValidBufferGeo(sharedA.bags.backpack.straps!, "bags.backpack.straps");
  assertValidBufferGeo(sharedA.bags.shoulder.bagBody, "bags.shoulder.body");
  assertValidBufferGeo(sharedA.bags.shoulder.straps!, "bags.shoulder.straps");
  assertValidBufferGeo(sharedA.bags.tote.bagBody, "bags.tote.body");
});

test("createNpcRig mounts grounded hero-grade articulated figures and supports pooling rebind & rain", () => {
  const people = createPedestrians();
  const rig = createNpcRig(null);

  for (const archTarget of ["bomber", "blazer", "hoodie", "chic"] as const) {
    const person = people.find((p) => resolveNpcProfile(p).archetype === archTarget)!;
    assert.ok(person, `found sample person for ${archTarget}`);
    rig.update(person, 0, 1.0, true, 0, 0, false);
    rig.root.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(rig.root);
    assert.ok(box.min.y >= -0.025 && box.min.y <= 0.025, `${archTarget}: grounded feet (${box.min.y})`);
    assert.ok(
      Math.abs(box.max.y - person.height) < 0.06,
      `${archTarget}: height ${box.max.y.toFixed(3)} tracks person.height ${person.height.toFixed(3)}`,
    );

    let activeMeshes = 0;
    let tris = 0;
    rig.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.visible) {
        activeMeshes++;
        const g = obj.geometry;
        tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
      }
    });
    assert.ok(activeMeshes >= 40, `${archTarget}: rich articulated hierarchy (${activeMeshes} meshes)`);
    assert.ok(tris >= 15000 && tris <= 26000, `${archTarget}: triangle budget (${tris})`);
  }

  rig.setRain(true);
  rig.setRain(false);
  rig.dispose();
});

test("computeNpcPose expresses anti-skating stride, pocket tuck, friendly waving, blink, and ponytail motion", () => {
  const walk = computeNpcPose({
    gait: Math.PI * 0.5,
    idleTime: 1.0,
    waiting: false,
    speed: 1.45,
    armSwing: 1.0,
    handsInPockets: false,
    feminine: false,
    wave: 0,
    lookAtYaw: 0,
    rain: false,
  });
  assert.ok(walk.leftLeg.hipX < -0.25 && walk.rightLeg.hipX > 0.25, "opposite leg stride phase");
  assert.ok(walk.leftArm.upperX > 0.2 && walk.rightArm.upperX < -0.2, "natural counter-arm swing");

  const pocketed = computeNpcPose({
    gait: Math.PI * 0.5,
    idleTime: 1.0,
    waiting: false,
    speed: 1.45,
    armSwing: 1.0,
    handsInPockets: true,
    feminine: false,
    wave: 0,
    lookAtYaw: 0,
    rain: false,
  });
  assert.ok(pocketed.leftArm.lowerX < -0.5, "hands in pockets bends elbows neatly");

  const waving = computeNpcPose({
    gait: 0,
    idleTime: 1.2,
    waiting: false,
    speed: 1.3,
    armSwing: 1.0,
    handsInPockets: true,
    feminine: true,
    wave: 1.0,
    lookAtYaw: 0.45,
    rain: false,
  });
  assert.ok(waving.rightArm.upperX < -1.8, "right arm raised for wave greeting");
  assert.ok(waving.headYaw > 0.3, "head turns smoothly toward lookAtYaw while waving");
  assert.ok(waving.rightArm.fingerCurl < 0.15, "waving hand opens naturally");

  const rainy = computeNpcPose({
    gait: 0.4,
    idleTime: 3.64,
    waiting: false,
    speed: 1.3,
    armSwing: 1.0,
    handsInPockets: false,
    feminine: false,
    wave: 0,
    lookAtYaw: 0,
    rain: true,
  });
  assert.ok(rainy.torsoPitch > 0.08, "rain hunch leans torso slightly forward");
  assert.ok(rainy.blink > 0.4, "natural blink envelope closes eyelids cleanly");
});

test("getNpcTextureAtlas returns null safely without DOM and sculpted far LOD meshes are valid across all tiers", () => {
  assert.equal(getNpcTextureAtlas(), null);

  for (const tier of ["low", "medium", "high"] as const) {
    const detail = pedestrianDetail(tier);
    for (const kind of MESH_KIND_LIST) {
      const geo = createPartGeometry(kind, detail);
      assertValidBufferGeo(geo, `lod.${tier}.${kind}`);
      geo.dispose();
    }
  }
});

test("createNpcRig lightweight mode eliminates MeshPhysicalMaterial and shadow draw overhead", () => {
  const lite = createNpcRig(null, { lightweight: true });
  let physicalCount = 0;
  let shadowCount = 0;
  let meshCount = 0;
  lite.root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshCount++;
    if (mesh.material instanceof THREE.MeshPhysicalMaterial) physicalCount++;
    if (mesh.castShadow) shadowCount++;
  });
  assert.ok(meshCount >= 40);
  assert.equal(physicalCount, 0, "lightweight NPC rig uses MeshStandardMaterial only");
  assert.equal(shadowCount, 0, "lightweight NPC rig avoids expensive per-part shadow draws");
  lite.dispose();
});

test("createNpcRig keeps eyes seated in the sockets where the iris is visible", () => {
  const rig = createNpcRig(null);
  let eyeGroups = 0;
  rig.root.traverse((obj) => {
    if (obj.children.length >= 6 && Math.abs(obj.position.x) > 0.02 && obj.position.z > 0.08) {
      eyeGroups++;
      assert.ok(
        obj.position.z >= 0.086 && obj.position.z <= 0.098,
        `eye group z (${obj.position.z}) sits in the socket, not inside the skull`,
      );
    }
  });
  assert.equal(eyeGroups, 2);
  rig.dispose();
});

