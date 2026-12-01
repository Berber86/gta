import { test } from "node:test";
import { strict as assert } from "node:assert";
import * as THREE from "three";
import { HERO_ADULT_METRICS } from "../src/game/characters/humanoidSkeleton.ts";
import {
  ADULT_EYE_RADIUS,
  createAdultEyelidGeometry,
  createUnifiedHeadNeckTorsoGeometry,
  recessedEyeOffset,
} from "../src/game/characters/skinnedHeadAndBody.ts";
import { createSkinnedHeroClothing } from "../src/game/characters/skinnedClothing.ts";
import { HERO_PROPORTIONS } from "../src/game/player/heroProportions.ts";
import {
  createBackwardsCapParts,
  createCargoShortsLegGeometry,
  createCargoShortsPelvisGeometry,
  createEarGeometry,
  createEyebrowGeometry,
  createHeroForearmGeometry,
  createHeroHairGeometry,
  createHeroHandParts,
  createHeroHeadGeometry,
  createHeroNeckChestSkinGeometry,
  createHeroNecklaceGeometry,
  createHeroShinParts,
  createHeroTankTopParts,
  createHeroThighGeometry,
  createHeroUpperArmGeometry,
  createShortsBeltParts,
  createSneakerParts,
  createWristAccessoryParts,
} from "../src/game/player/heroGeometry.ts";
import { computeHeroPose } from "../src/game/player/heroPose.ts";
import { createHeroRig } from "../src/game/player/heroRig.ts";
import { applyHeroFabricSheenShader, applyHeroSkinSssShader } from "../src/game/player/heroShaders.ts";
import { createHeroTextures } from "../src/game/player/heroTextures.ts";

function assertValidGeometry(geo: THREE.BufferGeometry, name: string) {
  const pos = geo.getAttribute("position");
  const norm = geo.getAttribute("normal");
  const uv = geo.getAttribute("uv");
  assert.ok(pos && pos.count >= 3, `${name}: has vertices`);
  assert.ok(norm && norm.count === pos.count, `${name}: has matching normals`);
  assert.ok(uv && uv.count === pos.count, `${name}: has matching UVs`);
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
  assert.ok(geo.boundingBox && !geo.boundingBox.isEmpty(), `${name}: non-empty bounding box`);
}

test("HERO_PROPORTIONS defines coherent athletic human proportions", () => {
  const p = HERO_PROPORTIONS;
  assert.ok(p.totalHeight >= 1.75 && p.totalHeight <= 1.88, "hero height around 1.81 m");
  assert.ok(Math.abs(p.ankleY + p.shinLength + p.thighLength - p.hipY) < 1e-6, "leg segments sum to hipY");
  assert.ok(p.shoulderHalfSpan > p.hipHalfSpan * 1.6, "athletic shoulder-to-hip ratio");
  assert.ok(p.headCenterY + p.headRadiusY < p.totalHeight + 0.02, "head fits cleanly within stature");
});

test("hero procedural geometry builders generate valid watertight attributes", () => {
  const cap = createBackwardsCapParts();
  const tank = createHeroTankTopParts();
  const handL = createHeroHandParts(1);
  const watch = createWristAccessoryParts(1);
  const bracelets = createWristAccessoryParts(-1);
  const beltParts = createShortsBeltParts();
  const shin = createHeroShinParts();
  const sneaker = createSneakerParts();

  const parts: Array<[string, THREE.BufferGeometry]> = [
    ["head", createHeroHeadGeometry()],
    ["ear", createEarGeometry(1)],
    ["eyebrow", createEyebrowGeometry(1)],
    ["cap.crown", cap.crown],
    ["cap.visor", cap.visor],
    ["cap.strap", cap.strap],
    ["cap.button", cap.button],
    ["hair", createHeroHairGeometry()],
    ["neckChestSkin", createHeroNeckChestSkinGeometry()],
    ["tank.body", tank.body],
    ["tank.leftStrap", tank.leftStrap],
    ["tank.rightStrap", tank.rightStrap],
    ["tank.neckTrim", tank.neckTrim],
    ["necklace", createHeroNecklaceGeometry()],
    ["upperArm", createHeroUpperArmGeometry(1)],
    ["forearm", createHeroForearmGeometry(1)],
    ["hand.palm", handL.palmAndThumb],
    ["hand.fingers", handL.fingers],
    ["watch.strap", watch.strap],
    ["watch.case", watch.caseMetal!],
    ["watch.dial", watch.dial!],
    ["bracelets", bracelets.strap],
    ["shortsPelvis", createCargoShortsPelvisGeometry()],
    ["shortsBelt", beltParts.belt],
    ["shortsBuckle", beltParts.buckle],
    ["shortsLeg", createCargoShortsLegGeometry(1)],
    ["thigh", createHeroThighGeometry()],
    ["shin.skin", shin.skin],
    ["shin.sock", shin.sock],
    ["sneaker.outsole", sneaker.outsole],
    ["sneaker.midsole", sneaker.midsole],
    ["sneaker.upper", sneaker.upper],
    ["sneaker.laces", sneaker.laces],
  ];

  for (const [name, geo] of parts) {
    assertValidGeometry(geo, name);
    geo.dispose();
  }
});

test("hero rig assembles full hierarchy, grounds sneakers near y=0, handles rain & disposal", () => {
  const rig = createHeroRig(null);
  rig.applyPose(computeHeroPose(0, 1.5, 0, 0, 0));
  rig.root.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(rig.root);
  assert.ok(box.min.y > -0.02 && box.min.y < 0.02, `feet grounded at y=0 (got ${box.min.y.toFixed(4)})`);
  assert.ok(box.max.y > 1.76 && box.max.y < 1.85, `hero total height ~1.81m (got ${box.max.y.toFixed(4)})`);

  let meshCount = 0;
  let skinnedCount = 0;
  let triangleCount = 0;
  let contactShadowFound = false;
  rig.root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshCount += 1;
    if (mesh.name === "ContactShadow") {
      contactShadowFound = true;
      assert.equal(mesh.castShadow, false, "contact shadow disc never casts directional shadows");
      assert.equal(mesh.receiveShadow, false, "contact shadow disc never receives directional shadows");
      return;
    }
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
      skinnedCount += 1;
      assert.equal((mesh as THREE.SkinnedMesh).skeleton.bones.length, 19, "19-bone humanoid skeleton");
    }
    assert.equal(mesh.castShadow, true, "hero meshes cast directional shadows");
    const idx = mesh.geometry.index;
    const pos = mesh.geometry.getAttribute("position");
    triangleCount += idx ? idx.count / 3 : pos.count / 3;
  });
  assert.equal(contactShadowFound, true, "hero rig attaches ground contact shadow");

  assert.ok(skinnedCount >= 10, `expected unified SkinnedMesh body & wardrobe (got ${skinnedCount})`);
  assert.ok(meshCount >= 18 && meshCount <= 28, `expected compact skinned hierarchy (got ${meshCount})`);
  // The hero is a single on-screen character: its budget is capped at 30k while
  // crowd NPCs stay lower so many-instance draws remain mobile-friendly.
  assert.ok(triangleCount <= 30000, `triangle budget mobile-friendly (got ${triangleCount})`);

  // Rain wetness toggle & relaxed natural blink pose update cleanly
  rig.setRain(true);
  rig.setRain(false);
  const idlePose = computeHeroPose(0, 1.5, 0, 0, 0);
  rig.applyPose(idlePose);
  assert.ok(rig.eyelidL.rotation.x >= 0.2 && rig.eyelidR.rotation.x >= 0.2, "relaxed upper eyelids cover top of sclera");
  const blinkPose = computeHeroPose(0, 4.17, 0, 0, 0);
  rig.applyPose(blinkPose);
  assert.ok(blinkPose.blink > 0.2, "eye blink activates within periodic 4.1s window");
  assert.ok(rig.eyelidL.rotation.x > 0.4 && rig.eyelidR.rotation.x > 0.4, "eyelids rotate forward on blink");

  // Tank top upper-chest perimeter strictly encloses underlying neck/chest skin
  const tank = createHeroTankTopParts();
  const skin = createHeroNeckChestSkinGeometry();
  const tPos = tank.body.getAttribute("position");
  const sPos = skin.getAttribute("position");
  let maxTankR = 0;
  let chestSkinR = 0;
  for (let i = 0; i < tPos.count; i++) {
    if (tPos.getY(i) > 0.04) maxTankR = Math.max(maxTankR, Math.hypot(tPos.getX(i), tPos.getZ(i)));
  }
  for (let i = 0; i < sPos.count; i++) {
    if (Math.abs(sPos.getY(i)) <= 0.05) chestSkinR = Math.max(chestSkinR, Math.hypot(sPos.getX(i), sPos.getZ(i)));
  }
  assert.ok(maxTankR > chestSkinR, `tank upper chest (${maxTankR.toFixed(3)}) clears chest skin (${chestSkinR.toFixed(3)})`);
  // Tank body preserves vertex colors across mergeGeometries (prevents black-body / bright-strap mismatch)
  const tankColors = tank.body.getAttribute("color");
  assert.ok(tankColors && tankColors.count === tPos.count, "merged tank body retains vertex colors");
  for (const [label, strap] of [["leftStrap", tank.leftStrap], ["rightStrap", tank.rightStrap]] as const) {
    const nAttr = strap.getAttribute("normal");
    let avgNy = 0;
    for (let i = 0; i < nAttr.count; i++) avgNy += nAttr.getY(i);
    assert.ok(avgNy / nAttr.count > 0.5, `${label} normals point upward (${(avgNy / nAttr.count).toFixed(2)})`);
  }
  tank.body.dispose();
  tank.leftStrap.dispose();
  tank.rightStrap.dispose();
  tank.neckTrim.dispose();
  skin.dispose();

  // Lower neck vertices of sculpted head blend smoothly to pure white (matching bodySkinMat)
  // and torso neck top stays neatly inside the scaled head neck to prevent collar seams.
  const headGeo = createHeroHeadGeometry();
  const hPos = headGeo.getAttribute("position");
  const hCol = headGeo.getAttribute("color");
  let minNeckCol = 1;
  for (let i = 0; i < hPos.count; i++) {
    if (hPos.getY(i) < -0.115) {
      minNeckCol = Math.min(minNeckCol, hCol.getX(i), hCol.getY(i), hCol.getZ(i));
    }
  }
  assert.ok(minNeckCol >= 0.99, `lower neck vertex color should be neutral >=0.99, got ${minNeckCol.toFixed(3)}`);
  headGeo.dispose();

  rig.dispose();
});

test("computeHeroPose produces realistic idle, stride symmetry, sprint lean & turn anticipation", () => {
  const idleA = computeHeroPose(0, 0.2, 0, 0, 0);
  const idleB = computeHeroPose(0, 2.0, 0, 0, 0);
  assert.notEqual(idleA.breathScale, idleB.breathScale, "breathing modulates idle chest expansion");
  assert.notEqual(idleA.pelvisRoll, idleB.pelvisRoll, "weight shift modulates idle stance");

  const stride0 = computeHeroPose(0.8, 0, 1, 1.8, 0);
  const strideHalf = computeHeroPose(0.8 + Math.PI, 0, 1, 1.8, 0);
  assert.ok(Math.abs(stride0.leftLeg.hipX + stride0.rightLeg.hipX) < 0.06, "legs swing in antiphase");
  assert.ok(Math.abs(stride0.leftLeg.hipX - strideHalf.rightLeg.hipX) < 0.06, "half-cycle symmetry across legs");
  assert.ok(stride0.leftLeg.kneeX >= 0 && stride0.rightLeg.kneeX >= 0, "knees only bend backward (>= 0)");
  assert.ok(stride0.leftArm.lowerX <= 0 && stride0.rightArm.lowerX <= 0, "elbows only bend forward (<= 0)");
  assert.ok(stride0.torsoPitch > 0.14, "sprint leans torso forward");
  assert.ok(stride0.headPitch < 0, "head counter-pitches to stay level during sprint");

  const turnPose = computeHeroPose(0, 1.0, 0.5, 1.0, 0.8);
  assert.ok(turnPose.torsoRoll > 0.05 && turnPose.headYaw > 0.05, "turn lean banks torso and turns gaze into turn");
});

test("createHeroTextures returns null cleanly in non-DOM Node environment", () => {
  assert.equal(createHeroTextures(), null);
});

test("createHeroRig lightweight mode replaces physical shaders with standard materials and prunes micro shadows", () => {
  const full = createHeroRig(null);
  const lite = createHeroRig(null, { lightweight: true });

  let fullPhysical = 0;
  let fullShadows = 0;
  full.root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.material instanceof THREE.MeshPhysicalMaterial) fullPhysical++;
    if (mesh.castShadow) fullShadows++;
  });

  let litePhysical = 0;
  let liteShadows = 0;
  let liteMeshes = 0;
  let liteSkinSss = 0;
  let liteFabricSheen = 0;
  lite.root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    liteMeshes++;
    const mat = mesh.material as THREE.Material;
    if (mat instanceof THREE.MeshPhysicalMaterial) litePhysical++;
    if (mat.userData?.skinSss) liteSkinSss++;
    if (mat.userData?.fabricSheen) liteFabricSheen++;
    if (mat instanceof THREE.MeshStandardMaterial) {
      assert.equal(mat.bumpMap, null, "lightweight hero omits bumpMap derivative overhead");
    }
    if (mesh.castShadow) liteShadows++;
  });

  assert.ok(fullPhysical > 0, "high tier uses MeshPhysicalMaterial on skin/cloth");
  assert.equal(litePhysical, 0, "lightweight tier avoids MeshPhysicalMaterial");
  assert.ok(liteSkinSss > 0, "lightweight tier retains custom wrapped-diffuse SSS skin shader");
  assert.ok(liteFabricSheen > 0, "lightweight tier retains custom fabric micro-sheen shader");
  assert.ok(liteMeshes >= 18 && liteMeshes <= 28, "lightweight hero keeps unified skinned silhouette");
  assert.ok(liteShadows > 10 && liteShadows < fullShadows, "lightweight hero prunes micro shadow meshes");

  // Every mesh with vertexColors enabled must carry a matching color attribute,
  // and upper eyelids stay flattened to match the almond eyeball z-depth.
  for (const rig of [full, lite]) {
    rig.eyelidL.geometry.computeBoundingBox();
    const lidDepth = rig.eyelidL.geometry.boundingBox!.max.z - rig.eyelidL.geometry.boundingBox!.min.z;
    assert.ok(lidDepth < 0.018, "eyelids hug recessed almond eyeballs");
    rig.root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mat = obj.material as THREE.MeshStandardMaterial;
      if (mat.vertexColors) {
        const col = obj.geometry.getAttribute("color");
        const pos = obj.geometry.getAttribute("position");
        assert.ok(col && col.count === pos.count, "vertexColors material mesh has matching color attribute");
      }
    });
  }

  full.dispose();
  lite.dispose();
});

test("hero skin SSS and fabric sheen shaders inject valid GLSL into Three.js standard and physical shaders", () => {
  for (const [label, Mat, baseFrag] of [
    ["standard", THREE.MeshStandardMaterial, THREE.ShaderLib.standard.fragmentShader],
    ["physical", THREE.MeshPhysicalMaterial, THREE.ShaderLib.physical.fragmentShader],
  ] as const) {
    const skin = new Mat({ color: 0xd9a280 });
    applyHeroSkinSssShader(skin);
    const skinShader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: baseFrag,
    };
    skin.onBeforeCompile(skinShader as never, null as never);
    assert.ok(skinShader.fragmentShader.includes("charWrap"), `${label} skin shader injects charWrap SSS`);
    assert.ok(skinShader.fragmentShader.includes("charSss"), `${label} skin shader injects charSss tint`);
    assert.ok(skinShader.fragmentShader.includes("charRim"), `${label} skin shader injects dermal rim`);
    assert.equal(skinShader.fragmentShader.includes("#include <lights_physical_pars_fragment>"), false);
    skin.dispose();

    const fabric = new Mat({ color: 0x3b4048 });
    applyHeroFabricSheenShader(fabric, 0x8a929e);
    const fabricShader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: baseFrag,
    };
    fabric.onBeforeCompile(fabricShader as never, null as never);
    assert.ok(fabricShader.fragmentShader.includes("uFabricSheenTint"), `${label} fabric declares tint uniform`);
    assert.ok(fabricShader.fragmentShader.includes("charFabricRim"), `${label} fabric injects grazing rim`);
    fabric.dispose();
  }
});

test("hero headAndTorso avoids arm-bone wing weights and tank clears torso skin with zero clipping", () => {
  const rig = createHeroRig(null);
  rig.root.position.set(16, 0.15, -42);
  rig.root.rotation.y = 0.8;
  rig.applyPose(computeHeroPose(1.3, 6.2, 1.0, 0.4, 0.2));
  rig.root.updateMatrixWorld(true);

  const headAndTorso = rig.root.getObjectByName("HeroHeadAndTorso") as THREE.SkinnedMesh;
  assert.ok(headAndTorso && headAndTorso.isSkinnedMesh, "HeroHeadAndTorso skinned mesh found");
  const si = headAndTorso.geometry.getAttribute("skinIndex");
  const sw = headAndTorso.geometry.getAttribute("skinWeight");
  for (let i = 0; i < si.count; i++) {
    for (let k = 0; k < 4; k++) {
      const b = si.getComponent(i, k);
      const w = sw.getComponent(i, k);
      const isArmBone = (b >= 6 && b <= 8) || (b >= 10 && b <= 12);
      assert.ok(!(isArmBone && w > 1e-4), `vertex ${i} on headAndTorso has zero arm-bone weight`);
    }
  }

  const v = new THREE.Vector3();
  headAndTorso.skeleton.update();
  for (let i = 0; i < headAndTorso.geometry.getAttribute("position").count; i++) {
    headAndTorso.getVertexPosition(i, v);
    assert.ok(Math.hypot(v.x, v.z) < 0.45, `deformed hero torso vertex stays compact (r=${Math.hypot(v.x, v.z).toFixed(3)})`);
  }
  rig.dispose();

  const body = createUnifiedHeadNeckTorsoGeometry(HERO_ADULT_METRICS, false);
  const cloth = createSkinnedHeroClothing(HERO_ADULT_METRICS);
  const bPos = body.getAttribute("position");
  const tPos = cloth.tank.getAttribute("position");
  for (let i = 0; i < tPos.count; i++) {
    const tx = tPos.getX(i), ty = tPos.getY(i), tz = tPos.getZ(i);
    if (ty < 1.07 || ty > 1.38 || Math.hypot(tx, tz) < 0.05) continue;
    const ta = Math.atan2(tx, tz);
    for (let j = 0; j < bPos.count; j++) {
      const by = bPos.getY(j);
      if (Math.abs(by - ty) > 0.022) continue;
      const bx = bPos.getX(j), bz = bPos.getZ(j);
      let da = Math.atan2(bx, bz) - ta;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      if (Math.abs(da) <= 0.12) {
        assert.ok(Math.hypot(tx, tz) - Math.hypot(bx, bz) > 0.001, `tank vertex clears torso skin at y=${ty.toFixed(3)}`);
      }
    }
  }
  body.dispose();
  cloth.tank.dispose();
  cloth.shorts.dispose();
  cloth.belt.dispose();
  cloth.buckle.dispose();
});

test("hero eye sockets reveal recessed eyeballs & eyelids while eyelids keep neutral skin UVs", () => {
  const body = createUnifiedHeadNeckTorsoGeometry(HERO_ADULT_METRICS, false);
  const pos = body.getAttribute("position");
  const eyePos = recessedEyeOffset(HERO_ADULT_METRICS, false);
  const eyeY = HERO_ADULT_METRICS.headCenterY + eyePos.y;
  const eyeFrontZ = eyePos.z + ADULT_EYE_RADIUS * 0.72;

  let nearestEyeDist = Infinity;
  let socketZ = 0;
  let noseTipZ = 0;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
    if (pz <= 0) continue;
    const dEye = Math.hypot(px - eyePos.x, py - eyeY);
    if (dEye < nearestEyeDist) {
      nearestEyeDist = dEye;
      socketZ = pz;
    }
    if (Math.abs(px) < 0.012 && Math.abs(py - (HERO_ADULT_METRICS.headCenterY - 0.025)) < 0.01) {
      noseTipZ = Math.max(noseTipZ, pz);
    }
  }
  assert.ok(eyeFrontZ - socketZ > 0.004, `eyeball protrudes cleanly from orbital floor (${eyeFrontZ.toFixed(4)} vs ${socketZ.toFixed(4)})`);
  assert.ok(eyeFrontZ < noseTipZ - 0.015, `eyeball remains recessed behind nasal bridge (${eyeFrontZ.toFixed(4)} < ${noseTipZ.toFixed(4)})`);

  const lids = createAdultEyelidGeometry();
  for (const [label, geo] of [["upperLid", lids.upper], ["lowerLid", lids.lower]] as const) {
    const uv = geo.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) {
      assert.ok(Math.abs(uv.getX(i) - 0.10) < 1e-4 && Math.abs(uv.getY(i) - 0.02) < 1e-4, `${label} pins neutral skin UV`);
    }
    geo.dispose();
  }
  body.dispose();
});

