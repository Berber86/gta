import { test } from "node:test";
import { strict as assert } from "node:assert";
import * as THREE from "three";
import { createPedestrians } from "../src/game/cityLife/pedestrians.ts";
import { NPC_ADULT_METRICS } from "../src/game/characters/humanoidSkeleton.ts";
import {
  ADULT_EYE_RADIUS,
  createUnifiedHeadNeckTorsoGeometry,
  recessedEyeOffset,
} from "../src/game/characters/skinnedHeadAndBody.ts";
import { NPC_BASE, npcMetrics, resolveNpcProfile } from "../src/game/cityLife/npcProportions.ts";
import { getNpcSharedGeometries } from "../src/game/cityLife/npcGeometry.ts";
import { getNpcTextureAtlas } from "../src/game/cityLife/npcTextures.ts";
import { computeNpcPose } from "../src/game/cityLife/npcPose.ts";
import { createNpcRig } from "../src/game/cityLife/npcRig.ts";
import { pedestrianDetail } from "../src/game/cityLife/appearance.ts";
import { createPartGeometry, MESH_KIND_LIST, pedestrianMatrices } from "../src/game/cityLife/bodyGeometry.ts";
import { bodyMetrics, walkPose } from "../src/game/cityLife/anatomy.ts";
import {
  clearActivePedestrians,
  isCarHornAlertActive,
  recordActivePedestrian,
  resolveCrowdSeparation,
  triggerCarHornAlert,
} from "../src/game/cityLife/pedestrianProximity.ts";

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
    let skinnedMeshes = 0;
    let tris = 0;
    rig.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.visible) {
        activeMeshes++;
        if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
          skinnedMeshes++;
          assert.equal((obj as THREE.SkinnedMesh).skeleton.bones.length, 19, "19-bone NPC skeleton");
        }
        const g = obj.geometry;
        tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
      }
    });
    assert.ok(skinnedMeshes >= 8, `${archTarget}: unified SkinnedMesh rig (${skinnedMeshes} skinned)`);
    assert.ok(activeMeshes >= 18 && activeMeshes <= 34, `${archTarget}: compact draw-call count (${activeMeshes} meshes)`);
    assert.ok(tris >= 12000 && tris <= 26000, `${archTarget}: triangle budget (${tris})`);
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
  assert.ok(meshCount >= 18 && meshCount <= 34);
  assert.equal(physicalCount, 0, "lightweight NPC rig uses MeshStandardMaterial only");
  assert.equal(shadowCount, 0, "lightweight NPC rig avoids expensive per-part shadow draws");
  lite.dispose();
});

test("createNpcRig keeps eyes recessed behind orbital plane without bright glare", () => {
  const rig = createNpcRig(null);
  let eyeMeshes = 0;
  rig.root.traverse((obj) => {
    if ((obj.name === "EyeL" || obj.name === "EyeR") && obj instanceof THREE.Mesh) {
      eyeMeshes++;
      assert.ok(obj.position.z <= 0.082, `eye z (${obj.position.z}) stays naturally recessed`);
    }
  });
  assert.equal(eyeMeshes, 2);
  rig.dispose();
});

test("LOD pedestrian torso and coat keep elliptical depth and arms clear of the chest", () => {
  const metrics = bodyMetrics(1.76, 1.0);
  const pose = walkPose(metrics, 0.5, false, 1.2, { armSwing: 1, idlePhase: 0, handsInPockets: false, wave: 0 });
  const detail = pedestrianDetail("medium");
  const matrices = new Map<string, THREE.Matrix4>();
  pedestrianMatrices(
    pose,
    metrics,
    { hairStyle: "crop", bag: "none", hasCoat: true, coatLength: 0.75, parts: detail.parts },
    new THREE.Matrix4(),
    (part, matrix) => matrices.set(part, matrix.clone()),
  );

  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();

  for (const part of ["chest", "abdomen", "coat"]) {
    const m = matrices.get(part);
    assert.ok(m, `${part} matrix emitted`);
    m.decompose(pos, quat, scale);
    assert.ok(scale.z < scale.x * 0.8, `${part} has anatomical elliptical depth (${scale.z.toFixed(3)} < ${scale.x.toFixed(3)})`);
  }

  const coat = matrices.get("coat")!;
  coat.decompose(pos, quat, scale);
  const coatTopY = pos.y + scale.y * 0.5;
  assert.ok(coatTopY < pose.spine.chest.y + 0.08, "coat skirt stays below upper chest/shoulders");

  const leftArm = matrices.get("leftUpperArm")!;
  const leftPos = new THREE.Vector3();
  leftArm.decompose(leftPos, quat, scale);
  assert.ok(Math.abs(leftPos.x) > pose.spine.chestWidth * 0.9, "upper arm stays outboard of chest contour");
});

test("NPC spherical eyes, vertex-shaded garments, and skin/fabric shaders stay valid in all modes", () => {
  const shared = getNpcSharedGeometries();
  shared.eyes.iris.computeBoundingBox();
  shared.eyes.pupil.computeBoundingBox();
  const irisDepth = shared.eyes.iris.boundingBox!.max.z - shared.eyes.iris.boundingBox!.min.z;
  const pupilDepth = shared.eyes.pupil.boundingBox!.max.z - shared.eyes.pupil.boundingBox!.min.z;
  assert.ok(irisDepth > 0.0005, `spherical iris dome has depth (${irisDepth.toFixed(4)})`);
  assert.ok(pupilDepth > 0.0001, `spherical pupil dome has depth (${pupilDepth.toFixed(4)})`);

  const people = createPedestrians();
  for (const lite of [false, true]) {
    const rig = createNpcRig(null, { lightweight: lite });
    let sssCount = 0;
    let fabricCount = 0;
    for (const archTarget of ["bomber", "blazer", "hoodie", "chic"] as const) {
      const sample = people.find((p) => resolveNpcProfile(p).archetype === archTarget)!;
      rig.bindPerson(sample);
      sssCount = 0;
      fabricCount = 0;
      rig.root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mat = obj.material as THREE.MeshStandardMaterial;
        if (mat.userData?.skinSss) sssCount++;
        if (mat.userData?.fabricSheen) fabricCount++;
        if (obj.visible && mat.vertexColors) {
          const col = obj.geometry.getAttribute("color");
          const pos = obj.geometry.getAttribute("position");
          assert.ok(col && col.count === pos.count, `NPC ${archTarget} (lite=${lite}) vertexColors has color`);
        }
      });
    }
    assert.ok(sssCount >= 2, `NPC rig (lite=${lite}) enables skin SSS shader`);
    assert.ok(fabricCount >= 3, `NPC rig (lite=${lite}) enables fabric sheen shader`);
    rig.dispose();
  }
});

test("crowd separation pushes walker clear of sidewalk pedestrians and horn triggers social glance", () => {
  clearActivePedestrians();
  recordActivePedestrian(10, -20, 0.30);
  const separated = resolveCrowdSeparation(10.12, -20.0, 0.35);
  assert.ok(Math.hypot(separated.x - 10, separated.z + 20) > 0.35, "walker separates smoothly around pedestrian");
  const clear = resolveCrowdSeparation(14, -20, 0.35);
  assert.equal(clear.x, 14);
  assert.equal(clear.z, -20);
  clearActivePedestrians();

  triggerCarHornAlert(500);
  assert.equal(isCarHornAlertActive(), true, "horn alert activates briefly for nearby pedestrians");

  const glancing = computeNpcPose({
    gait: 0,
    idleTime: 0.4,
    waiting: false,
    speed: 1.4,
    armSwing: 1,
    handsInPockets: false,
    feminine: false,
    wave: 0,
    lookAtYaw: 0.65,
    rain: false,
    socialGlance: 0.85,
  });
  assert.ok(glancing.headYaw > 0.45, `social glance turns head toward hero/horn (got ${glancing.headYaw.toFixed(3)})`);
});

test("NPC pool gender rebind while world-placed and posed preserves character-local boneInverses without vertex spikes", () => {
  const people = createPedestrians();
  const male = people.find((p) => !resolveNpcProfile(p).feminine)!;
  const female = people.find((p) => resolveNpcProfile(p).feminine)!;
  const rig = createNpcRig(null);

  const assertCompact = (label: string) => {
    rig.root.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    let checked = 0;
    rig.root.traverse((obj) => {
      if (!(obj instanceof THREE.SkinnedMesh) || !obj.visible) return;
      obj.skeleton.update();
      const pos = obj.geometry.getAttribute("position");
      for (let i = 0; i < pos.count; i++) {
        obj.getVertexPosition(i, v);
        assert.ok(Math.hypot(v.x, v.z) < 0.72, `${label}: vertex ${i} radial bound (${Math.hypot(v.x, v.z).toFixed(3)})`);
        assert.ok(v.y > -0.15 && v.y < 2.25, `${label}: vertex ${i} vertical bound (${v.y.toFixed(3)})`);
      }
      checked++;
    });
    assert.ok(checked >= 8, `${label}: checked skinned meshes`);
  };

  rig.root.position.set(35, 0.15, -135);
  rig.root.rotation.y = 1.85;
  rig.update(male, 1.4, 2.0, false, 1.0, 0.5, false, 0.7);
  assertCompact("male waving at street corner");

  rig.root.position.set(-28, 0.15, -90);
  rig.root.rotation.y = -0.7;
  rig.update(female, 2.1, 3.1, false, 0.9, -0.4, false, 0.5);
  assertCompact("rebound male->female at distant street");

  rig.update(male, 3.2, 4.0, false, 1.0, 0.3, false, 0.9);
  assertCompact("rebound female->male");

  rig.dispose();
});

test("NPC rigs attach non-shadow-casting ground contact shadows across all tiers", () => {
  for (const lightweight of [false, true]) {
    const rig = createNpcRig(null, { lightweight });
    let contactShadow: THREE.Mesh | null = null;
    rig.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.name === "ContactShadow") contactShadow = obj;
    });
    assert.ok(contactShadow, `NPC rig (lightweight=${lightweight}) has ContactShadow`);
    assert.equal(contactShadow.castShadow, false);
    assert.equal(contactShadow.receiveShadow, false);
    assert.ok(contactShadow.position.y > 0 && contactShadow.position.y < 0.02);
    rig.dispose();
  }
});

test("NPC male and female faces align orbital sockets and brow ridges with eyeballs and 3D brows", () => {
  for (const fem of [false, true]) {
    const head = createUnifiedHeadNeckTorsoGeometry(NPC_ADULT_METRICS, fem);
    const pos = head.getAttribute("position");
    const eyePos = recessedEyeOffset(NPC_ADULT_METRICS, fem);
    const eyeY = NPC_ADULT_METRICS.headCenterY + eyePos.y;
    const eyeFrontZ = eyePos.z + ADULT_EYE_RADIUS * 0.72;
    const browFrontZ = eyePos.z - (fem ? 0.005 : 0.0005) + 0.0058;

    let dEyeMin = Infinity;
    let socketZ = 0;
    let dBrowMin = Infinity;
    let browHeadZ = 0;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      if (pz <= 0) continue;
      const dEye = Math.hypot(px - eyePos.x, py - eyeY);
      if (dEye < dEyeMin) { dEyeMin = dEye; socketZ = pz; }
      const dBrow = Math.hypot(px - (eyePos.x + 0.002), py - (eyeY + 0.015));
      if (dBrow < dBrowMin) { dBrowMin = dBrow; browHeadZ = pz; }
    }
    assert.ok(eyeFrontZ > socketZ + 0.004, `NPC (fem=${fem}) eyeball clears orbital floor`);
    assert.ok(Math.abs(browFrontZ - browHeadZ) <= 0.005, `NPC (fem=${fem}) 3D brow hugs brow ridge (${browFrontZ.toFixed(4)} vs ${browHeadZ.toFixed(4)})`);
    head.dispose();
  }
});




