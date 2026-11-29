import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {
  createHeroBraceletGeometry,
  createHeroCapGeometry,
  createHeroChainGeometry,
  createHeroForearmGeometry,
  createHeroHairGeometry,
  createHeroHandGeometry,
  createHeroHeadGeometry,
  createHeroLowerLegGeometries,
  createHeroNeckShouldersGeometry,
  createHeroPelvisShortsGeometry,
  createHeroSneakerGeometry,
  createHeroTankTopGeometry,
  createHeroThighShortsGeometry,
  createHeroUpperArmGeometry,
  createHeroWatchGeometry,
} from "../src/game/hero/heroGeometry.ts";
import { createHeroTextures, paintHeroFace, type HeroCanvasContextLike } from "../src/game/hero/heroTextures.ts";
import { HERO_METRICS, solveHeroRig } from "../src/game/hero/heroRig.ts";
import { pedestrianCameraDistance, SPRINT_SPEED, WALK_SPEED } from "../src/game/onFoot.ts";

function assertHealthyOutwardGeometry(name: string, geometry: THREE.BufferGeometry): THREE.Box3 {
  const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
  const norm = geometry.getAttribute("normal") as THREE.BufferAttribute;
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
  assert.ok(pos && pos.count >= 24, `${name} must have sculpted vertices`);
  assert.ok(norm && norm.count === pos.count, `${name} must have per-vertex normals`);
  assert.ok(uv && uv.count === pos.count, `${name} must have per-vertex UVs`);

  const box = new THREE.Box3().setFromBufferAttribute(pos);
  const center = new THREE.Vector3();
  box.getCenter(center);

  let outwardDotSum = 0;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = norm.getX(i), ny = norm.getY(i), nz = norm.getZ(i);
    const u = uv.getX(i), v = uv.getY(i);
    assert.ok(
      Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z),
      `${name} vertex ${i} position must be finite`,
    );
    assert.ok(
      Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz),
      `${name} vertex ${i} normal must be finite`,
    );
    assert.ok(
      Number.isFinite(u) && Number.isFinite(v),
      `${name} vertex ${i} UV must be finite`,
    );
    const nLen = Math.hypot(nx, ny, nz);
    assert.ok(nLen > 0.85 && nLen < 1.15, `${name} vertex ${i} normal must be unit length (got ${nLen})`);
    outwardDotSum += (x - center.x) * nx + (y - center.y) * ny + (z - center.z) * nz;
  }

  assert.ok(
    outwardDotSum / pos.count > 0.0015,
    `${name} normals must point outward on average (avg dot = ${outwardDotSum / pos.count})`,
  );
  return box;
}

test("all sculpted hero geometries have finite UVs and outward-facing normals", () => {
  const pelvis = createHeroPelvisShortsGeometry();
  const watch = createHeroWatchGeometry();
  const lowerLeg = createHeroLowerLegGeometries();

  const entries: ReadonlyArray<[string, THREE.BufferGeometry]> = [
    ["head", createHeroHeadGeometry()],
    ["hair", createHeroHairGeometry()],
    ["cap", createHeroCapGeometry()],
    ["neckShoulders", createHeroNeckShouldersGeometry()],
    ["chain", createHeroChainGeometry()],
    ["tankTop", createHeroTankTopGeometry()],
    ["leftUpperArm", createHeroUpperArmGeometry(1)],
    ["rightUpperArm", createHeroUpperArmGeometry(-1)],
    ["leftForearm", createHeroForearmGeometry(1)],
    ["rightForearm", createHeroForearmGeometry(-1)],
    ["watchStrap", watch.strap],
    ["watchBezel", watch.bezel],
    ["watchDial", watch.dial],
    ["bracelet", createHeroBraceletGeometry()],
    ["leftHand", createHeroHandGeometry(1)],
    ["rightHand", createHeroHandGeometry(-1)],
    ["pelvisShorts", pelvis.shorts],
    ["belt", pelvis.belt],
    ["buckle", pelvis.buckle],
    ["leftThigh", createHeroThighShortsGeometry(1)],
    ["rightThigh", createHeroThighShortsGeometry(-1)],
    ["calfSkin", lowerLeg.calfSkin],
    ["crewSock", lowerLeg.crewSock],
    ["sneaker", createHeroSneakerGeometry()],
  ];

  let totalTriangles = 0;
  for (const [name, geo] of entries) {
    assertHealthyOutwardGeometry(name, geo);
    const tris = geo.index ? geo.index.count / 3 : geo.getAttribute("position").count / 3;
    totalTriangles += tris;
    geo.dispose();
  }

  // Detailed enough to surpass close-up references (>2,500 tris), lean enough for mobile 60 FPS (<12,000 tris).
  assert.ok(
    totalTriangles > 2500 && totalTriangles < 12000,
    `hero triangle budget should be high-detail yet mobile-friendly (got ${totalTriangles})`,
  );
});

test("hero head, backwards cap, tank top, cargo shorts, watch and sneakers match reference design", () => {
  // 1. Head has a protruding 3D nose (+Z) and 3D ears (±X)
  const head = createHeroHeadGeometry();
  const hPos = head.getAttribute("position") as THREE.BufferAttribute;
  let maxNoseZ = -Infinity;
  let maxCheekZ = -Infinity;
  let maxEarX = 0;
  for (let i = 0; i < hPos.count; i++) {
    const x = hPos.getX(i), y = hPos.getY(i), z = hPos.getZ(i);
    maxEarX = Math.max(maxEarX, Math.abs(x));
    if (Math.abs(y - -0.008) < 0.008) {
      if (Math.abs(x) < 0.005) maxNoseZ = Math.max(maxNoseZ, z);
      if (Math.abs(x) > 0.032 && Math.abs(x) < 0.045) maxCheekZ = Math.max(maxCheekZ, z);
    }
  }
  assert.ok(maxNoseZ > maxCheekZ + 0.014, "3D nose tip must protrude cleanly ahead of the cheek plane");
  assert.ok(maxEarX > 0.085, "3D sculpted ears must extend laterally past the cranial sidewalls");
  head.dispose();

  // 2. Cap is worn backwards: curved bill projects toward -Z, forehead side (+Z) stays compact
  const cap = createHeroCapGeometry();
  const capBox = new THREE.Box3().setFromBufferAttribute(cap.getAttribute("position") as THREE.BufferAttribute);
  assert.ok(capBox.min.z < -0.155, `backwards cap bill must extend behind the head (min.z = ${capBox.min.z})`);
  assert.ok(capBox.max.z < 0.105, `front of backwards cap must have no forward visor (max.z = ${capBox.max.z})`);
  cap.dispose();

  // 3. Tank top has athletic V-taper and clears the cargo-shorts waistband cleanly
  const tank = createHeroTankTopGeometry();
  const pelvis = createHeroPelvisShortsGeometry();
  const tPos = tank.getAttribute("position") as THREE.BufferAttribute;
  let chestHalfX = 0;
  let waistHalfX = 0;
  let hemHalfX = 0;
  for (let i = 0; i < tPos.count; i++) {
    const x = Math.abs(tPos.getX(i));
    const y = tPos.getY(i);
    if (Math.abs(y - 0.335) < 0.02) chestHalfX = Math.max(chestHalfX, x);
    if (Math.abs(y - 0.125) < 0.02) waistHalfX = Math.max(waistHalfX, x);
    if (y < 0.0) hemHalfX = Math.max(hemHalfX, x);
  }
  const shortsBox = new THREE.Box3().setFromBufferAttribute(
    pelvis.shorts.getAttribute("position") as THREE.BufferAttribute,
  );
  assert.ok(chestHalfX > waistHalfX + 0.025, "tank top must have an athletic chest-to-waist V-taper");
  assert.ok(hemHalfX > shortsBox.max.x + 0.004, "tank top hem must drape cleanly outside the shorts waistband");
  tank.dispose();
  pelvis.shorts.dispose();
  pelvis.belt.dispose();
  pelvis.buckle.dispose();

  // 4. Cargo shorts have asymmetric outer 3D pockets (+X on left thigh, -X on right thigh)
  const leftThigh = createHeroThighShortsGeometry(1);
  const rightThigh = createHeroThighShortsGeometry(-1);
  const ltBox = new THREE.Box3().setFromBufferAttribute(leftThigh.getAttribute("position") as THREE.BufferAttribute);
  const rtBox = new THREE.Box3().setFromBufferAttribute(rightThigh.getAttribute("position") as THREE.BufferAttribute);
  assert.ok(ltBox.max.x > Math.abs(ltBox.min.x) + 0.01, "left thigh cargo pocket must project on outer +X flank");
  assert.ok(Math.abs(rtBox.min.x) > rtBox.max.x + 0.01, "right thigh cargo pocket must project on outer -X flank");
  leftThigh.dispose();
  rightThigh.dispose();

  // 5. Calf gastrocnemius bulges posteriorly (-Z) and sneaker has multi-part vertex colours
  const { calfSkin, crewSock } = createHeroLowerLegGeometries();
  const cPos = calfSkin.getAttribute("position") as THREE.BufferAttribute;
  let calfFrontZ = 0;
  let calfBackZ = 0;
  for (let i = 0; i < cPos.count; i++) {
    if (Math.abs(cPos.getY(i) - -0.128) < 0.02) {
      calfFrontZ = Math.max(calfFrontZ, cPos.getZ(i));
      calfBackZ = Math.max(calfBackZ, -cPos.getZ(i));
    }
  }
  assert.ok(calfBackZ > calfFrontZ + 0.02, "gastrocnemius calf muscle must bulge naturally on the posterior (-Z) leg");
  calfSkin.dispose();
  crewSock.dispose();

  const sneaker = createHeroSneakerGeometry();
  const sColors = sneaker.getAttribute("color") as THREE.BufferAttribute;
  assert.ok(sColors && sColors.count > 100, "sneaker must carry multi-zone vertex colours");
  let hasDarkSole = false;
  let hasLightMidsole = false;
  for (let i = 0; i < sColors.count; i++) {
    const lum = (sColors.getX(i) + sColors.getY(i) + sColors.getZ(i)) / 3;
    if (lum < 0.22) hasDarkSole = true;
    if (lum > 0.85) hasLightMidsole = true;
  }
  assert.ok(hasDarkSole && hasLightMidsole, "sneaker must distinguish dark outsole/upper panels from off-white midsole/laces");
  sneaker.dispose();
});

test("hero face painter renders tanned skin, hazel irises, catchlights and beard stubble, and normal maps have relief", () => {
  const fills: string[] = [];
  const strokes: string[] = [];
  let strokeCalls = 0;
  let arcCalls = 0;
  let ellipseCalls = 0;

  const mockCtx: HeroCanvasContextLike = {
    fillStyle: "#000",
    strokeStyle: "#000",
    lineWidth: 1,
    lineCap: "butt",
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {
      arcCalls++;
    },
    ellipse() {
      ellipseCalls++;
    },
    fill() {
      fills.push(String(this.fillStyle));
    },
    stroke() {
      strokeCalls++;
      strokes.push(String(this.strokeStyle));
    },
    fillRect() {
      fills.push(String(this.fillStyle));
    },
  };

  paintHeroFace(mockCtx, 1024, 512);
  assert.ok(fills.includes("#c88963"), "face painter must lay down warm sun-tanned base skin");
  assert.ok(fills.includes("#68462a"), "face painter must render hazel-brown irises");
  assert.ok(fills.includes("#ffffff"), "face painter must render corneal specular catchlights");
  assert.ok(strokeCalls > 1200, "face painter must draw individual beard/moustache stubble follicles and brow/lash strokes");
  assert.ok(arcCalls >= 10 && ellipseCalls >= 14, "face painter must construct symmetric eyes, nostrils and cheek contours");

  const textures = createHeroTextures();
  // Verify ribbed tank-top normal map actually perturbs X normals (not flat [128,128,255])
  const ribData = textures.tankNormalMap.image.data as Uint8Array;
  let minNx = 255;
  let maxNx = 0;
  for (let i = 0; i < ribData.length; i += 4) {
    minNx = Math.min(minNx, ribData[i]);
    maxNx = Math.max(maxNx, ribData[i]);
  }
  assert.ok(maxNx - minNx > 40, "tank-top normal map must encode strong vertical rib-knit relief");
  textures.dispose();
});

test("hero rig grounds sneakers at y=0, applies athletic carrying angle and counter-rotates shoulders vs hips", () => {
  // Standing pose
  const idle = solveHeroRig({ speed: 0, strideClock: 0, idleClock: 1.2 });
  assert.ok(
    Math.abs(idle.leftSneaker.position.y - HERO_METRICS.ankleHeight) < 0.005,
    "planted sneaker ankle must match sneaker sole height so tread rests flush on y = 0",
  );
  assert.ok(
    idle.head.position.y > 1.66 && idle.head.position.y < 1.76,
    `hero head centre must match ~1.83 m athletic stature (got ${idle.head.position.y})`,
  );
  assert.ok(
    idle.leftHand.position.x > idle.leftUpperArm.position.x + 0.03,
    "left arm must hold a natural athletic carrying angle clear of the lats",
  );
  assert.ok(
    idle.rightHand.position.x < idle.rightUpperArm.position.x - 0.03,
    "right arm must mirror the athletic carrying angle on -X",
  );

  // Mid-stride walking & sprinting counter-rotation
  const walk = solveHeroRig({ speed: WALK_SPEED, strideClock: 0.15, idleClock: 0 });
  const chestEuler = new THREE.Euler().setFromQuaternion(walk.neckShoulders.quaternion, "YXZ");
  const pelvisEuler = new THREE.Euler().setFromQuaternion(walk.pelvis.quaternion, "YXZ");
  assert.ok(
    Math.abs(chestEuler.y) > 0.02 && chestEuler.y * pelvisEuler.y < 0,
    `shoulders (${chestEuler.y}) and pelvis (${pelvisEuler.y}) must counter-rotate in opposite yaw directions during stride`,
  );

  const sprint = solveHeroRig({ speed: SPRINT_SPEED, strideClock: 0.45, idleClock: 0, sprinting: true });
  const sprintLean = new THREE.Euler().setFromQuaternion(sprint.tankTop.quaternion, "YXZ").x;
  const idleLean = new THREE.Euler().setFromQuaternion(idle.tankTop.quaternion, "YXZ").x;
  assert.ok(sprintLean > idleLean + 0.08, "sprinting hero must lean dynamically into the run");

  // Camera framing distances match portrait/3rd-person hero showcase
  assert.ok(pedestrianCameraDistance("near") < pedestrianCameraDistance("standard"));
  assert.ok(pedestrianCameraDistance("standard") < pedestrianCameraDistance("far"));
  assert.ok(pedestrianCameraDistance("standard") <= 3.1, "standard on-foot camera must frame the hero up close");
});
