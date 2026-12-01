import * as THREE from "three";
import { getNpcSharedGeometries } from "../cityLife/npcGeometry.ts";
import { type NpcTextureAtlas } from "../cityLife/npcTextures.ts";
import { NPC_BASE } from "../cityLife/npcProportions.ts";
import { applyHeroFabricSheenShader, applyHeroSkinSssShader } from "../player/heroShaders.ts";
import { applyVertexShade, buildSheet, gaussian, loftRibbon, mergeGeometries } from "../player/meshLoft.ts";

export interface BaristaRig {
  root: THREE.Group;
  head: THREE.Group;
  chest: THREE.Group;
  eyelidL: THREE.Mesh;
  eyelidR: THREE.Mesh;
  upperArmL: THREE.Group;
  lowerArmL: THREE.Group;
  upperArmR: THREE.Group;
  lowerArmR: THREE.Group;
  update: (elapsed: number, lookTarget: THREE.Vector3 | null) => void;
  dispose: () => void;
}

function transformed(geo: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  const copy = geo.clone();
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(1, 1, 1),
  );
  copy.applyMatrix4(m);
  return copy;
}

/**
 * Tailored canvas barista apron draping from chest bib to mid-thigh,
 * with leather straps, brass hardware, and a tucked barista cloth.
 */
function createApronGeometries(): {
  apron: THREE.BufferGeometry;
  straps: THREE.BufferGeometry;
  hardware: THREE.BufferGeometry;
  towel: THREE.BufferGeometry;
} {
  const bib = buildSheet(14, 10, (u, v, out) => {
    const theta = THREE.MathUtils.lerp(Math.PI * 0.22, Math.PI * 0.78, u);
    const y = THREE.MathUtils.lerp(1.06, 1.385, v);
    const widthT = THREE.MathUtils.lerp(1.0, 0.64, v);
    const rx = 0.172 * widthT;
    const rz = 0.128 + 0.008 * Math.sin(v * Math.PI);
    out.set(rx * Math.cos(theta), y - NPC_BASE.chestY, rz * Math.sin(theta) + 0.006);
  });

  const skirt = buildSheet(16, 12, (u, v, out) => {
    const theta = THREE.MathUtils.lerp(Math.PI * 0.06, Math.PI * 0.94, u);
    const y = THREE.MathUtils.lerp(0.66, 1.07, v);
    const flare = THREE.MathUtils.lerp(1.06, 0.98, v);
    const rx = 0.184 * flare;
    const rz = 0.136 * flare;
    const pleat = Math.sin(u * Math.PI * 5) * (1 - v) * 0.0045;
    out.set((rx + pleat) * Math.cos(theta), y - NPC_BASE.chestY, (rz + pleat) * Math.sin(theta) + 0.005);
  });

  const pocket = new THREE.BoxGeometry(0.088, 0.095, 0.014);
  pocket.translate(-0.055, 1.245 - NPC_BASE.chestY, 0.133);

  const apron = mergeGeometries([bib, skirt, pocket]);
  bib.dispose();
  skirt.dispose();
  pocket.dispose();
  applyVertexShade(apron, (p) => {
    const y = p.y + NPC_BASE.chestY;
    const waistShadow = gaussian(y, 1.065, 0.024) * 0.16;
    const pocketEdge = gaussian(p.x, -0.055, 0.05) * gaussian(y, 1.195, 0.016) * 0.14;
    const pleatShade = Math.max(0, -Math.sin(p.x * 38)) * (y < 1.05 ? 0.08 : 0);
    return 1.0 - waistShadow - pocketEdge - pleatShade;
  });

  const neckLoop = loftRibbon(
    [
      new THREE.Vector3(-0.082, 1.38 - NPC_BASE.chestY, 0.105),
      new THREE.Vector3(-0.068, 1.46 - NPC_BASE.chestY, 0.025),
      new THREE.Vector3(0.0, 1.475 - NPC_BASE.chestY, -0.072),
      new THREE.Vector3(0.068, 1.46 - NPC_BASE.chestY, 0.025),
      new THREE.Vector3(0.082, 1.38 - NPC_BASE.chestY, 0.105),
    ],
    0.011,
    0.004,
    20,
    5,
  );
  const waistBelt = loftRibbon(
    [
      new THREE.Vector3(-0.168, 1.065 - NPC_BASE.chestY, 0.03),
      new THREE.Vector3(-0.145, 1.065 - NPC_BASE.chestY, -0.105),
      new THREE.Vector3(0.0, 1.060 - NPC_BASE.chestY, -0.132),
      new THREE.Vector3(0.145, 1.065 - NPC_BASE.chestY, -0.105),
      new THREE.Vector3(0.168, 1.065 - NPC_BASE.chestY, 0.03),
    ],
    0.013,
    0.0045,
    20,
    5,
  );
  const frontBand = loftRibbon(
    [
      new THREE.Vector3(-0.168, 1.065 - NPC_BASE.chestY, 0.03),
      new THREE.Vector3(-0.10, 1.065 - NPC_BASE.chestY, 0.125),
      new THREE.Vector3(0.0, 1.065 - NPC_BASE.chestY, 0.142),
      new THREE.Vector3(0.10, 1.065 - NPC_BASE.chestY, 0.125),
      new THREE.Vector3(0.168, 1.065 - NPC_BASE.chestY, 0.03),
    ],
    0.012,
    0.0045,
    18,
    5,
  );
  const straps = mergeGeometries([neckLoop, waistBelt, frontBand]);
  neckLoop.dispose();
  waistBelt.dispose();
  frontBand.dispose();

  const ringL = new THREE.TorusGeometry(0.011, 0.0026, 6, 12);
  ringL.translate(-0.082, 1.38 - NPC_BASE.chestY, 0.108);
  const ringR = new THREE.TorusGeometry(0.011, 0.0026, 6, 12);
  ringR.translate(0.082, 1.38 - NPC_BASE.chestY, 0.108);
  const pen = new THREE.CylinderGeometry(0.0038, 0.0038, 0.055, 6);
  pen.rotateZ(-0.12);
  pen.translate(-0.072, 1.298 - NPC_BASE.chestY, 0.136);
  const nameBadge = new THREE.BoxGeometry(0.044, 0.016, 0.004);
  nameBadge.rotateY(0.18);
  nameBadge.translate(0.052, 1.312 - NPC_BASE.chestY, 0.126);
  const hardware = mergeGeometries([ringL, ringR, pen, nameBadge]);
  ringL.dispose();
  ringR.dispose();
  pen.dispose();
  nameBadge.dispose();

  // Sculpted draped cream barista towel tucked cleanly into the left waist strap
  const towelFold1 = buildSheet(8, 10, (u, v, out) => {
    const x = 0.095 + u * 0.058;
    const y = THREE.MathUtils.lerp(0.90, 1.07, v) - NPC_BASE.chestY;
    const z = 0.114 + Math.sin(u * Math.PI * 2.5) * 0.006 * (1 - v) + Math.sin(v * Math.PI) * 0.010;
    out.set(x, y, z);
  });
  const towelFold2 = buildSheet(6, 8, (u, v, out) => {
    const x = 0.104 + u * 0.046;
    const y = THREE.MathUtils.lerp(0.92, 1.06, v) - NPC_BASE.chestY;
    const z = 0.122 + Math.cos(u * Math.PI * 2) * 0.005 * (1 - v) + Math.sin(v * Math.PI) * 0.008;
    out.set(x, y, z);
  });
  const towel = mergeGeometries([towelFold1, towelFold2]);
  towelFold1.dispose();
  towelFold2.dispose();

  return { apron, straps, hardware, towel };
}

/** Brushed stainless-steel milk frothing pitcher with tapered spout & ergonomic handle. */
function createMilkPitcherGeometry(): THREE.BufferGeometry {
  const body = new THREE.CylinderGeometry(0.035, 0.046, 0.106, 14);
  body.translate(0, -0.025, 0.042);
  const rim = new THREE.TorusGeometry(0.035, 0.0035, 6, 14);
  rim.rotateX(Math.PI / 2);
  rim.translate(0, 0.027, 0.042);
  const spout = new THREE.ConeGeometry(0.014, 0.028, 8);
  spout.rotateX(Math.PI * 0.42);
  spout.translate(0, 0.029, 0.080);
  const handle = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.016, 0.008),
      new THREE.Vector3(0, 0.008, -0.016),
      new THREE.Vector3(0, -0.042, -0.016),
      new THREE.Vector3(0, -0.056, 0.004),
    ]),
    12,
    0.0042,
    6,
    false,
  );
  const merged = mergeGeometries([body, rim, spout, handle]);
  body.dispose();
  rim.dispose();
  spout.dispose();
  handle.dispose();
  return merged;
}

export function createBaristaRig(atlas: NpcTextureAtlas | null, lightweight = false): BaristaRig {
  const geo = getNpcSharedGeometries();
  const arch = geo.archetypes.get("bomber:m")!;
  const hair = geo.hairMap.get("cap:m")!;
  const apronParts = createApronGeometries();
  const pitcherGeo = createMilkPitcherGeometry();

  // Merge static lower-body & head sub-meshes to cut draw calls from ~32 down to ~18.
  const trouserParts: THREE.BufferGeometry[] = [transformed(arch.pelvisBottom.cloth, 0, 0, 0)];
  const shoeUpperParts: THREE.BufferGeometry[] = [];
  const shoeSoleParts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const leg = side === 1 ? arch.legL : arch.legR;
    const x = side * NPC_BASE.hipHalfSpan;
    const kneeY = -NPC_BASE.thighLength;
    const ankleY = kneeY - NPC_BASE.shinLength;
    trouserParts.push(
      transformed(leg.upperLegCloth, x, 0, 0),
      transformed(leg.shinCloth ?? leg.sock, x, kneeY, 0),
    );
    shoeUpperParts.push(transformed(arch.footwear.upper, x, ankleY, 0));
    shoeSoleParts.push(
      transformed(arch.footwear.outsole, x, ankleY, 0),
      transformed(arch.footwear.midsole, x, ankleY, 0),
    );
  }
  const trousersGeo = mergeGeometries(trouserParts);
  const shoeUpperGeo = mergeGeometries(shoeUpperParts);
  const shoeSoleGeo = mergeGeometries(shoeSoleParts);
  for (const g of [...trouserParts, ...shoeUpperParts, ...shoeSoleParts]) g.dispose();

  const handLParts = [geo.handL.palmAndThumb.clone(), transformed(geo.handL.fingers, 0, geo.handL.knuckleY, 0)];
  const handRParts = [geo.handR.palmAndThumb.clone(), transformed(geo.handR.fingers, 0, geo.handR.knuckleY, 0)];
  const handLGeo = mergeGeometries(handLParts);
  const handRGeo = mergeGeometries(handRParts);
  for (const g of [...handLParts, ...handRParts]) g.dispose();

  const earParts = [
    transformed(geo.earL, NPC_BASE.headRadiusX * 0.98, -0.002, -0.006, -0.14, 0.22, -0.16),
    transformed(geo.earR, -NPC_BASE.headRadiusX * 0.98, -0.002, -0.006, -0.14, -0.22, 0.16),
  ];
  const earsGeo = mergeGeometries(earParts);
  for (const g of earParts) g.dispose();

  const browParts = [
    transformed(geo.eyebrowMaleL, 0, 0.0355, 0.092),
    transformed(geo.eyebrowMaleR, 0, 0.0355, 0.092),
  ];
  const browsGeo = mergeGeometries(browParts);
  for (const g of browParts) g.dispose();
  const capParts: THREE.BufferGeometry[] = [];
  if (hair.capCrown) capParts.push(hair.capCrown);
  if (hair.capVisor) capParts.push(hair.capVisor);
  const capGeo = capParts.length ? mergeGeometries(capParts) : null;

  const makeMat = (params: THREE.MeshPhysicalMaterialParameters) => {
    if (!lightweight) return new THREE.MeshPhysicalMaterial(params);
    const {
      clearcoat: _cc,
      clearcoatRoughness: _ccr,
      sheen: _sh,
      sheenRoughness: _shr,
      sheenColor: _shc,
      bumpMap: _bm,
      bumpScale: _bs,
      ...standard
    } = params;
    return new THREE.MeshStandardMaterial(standard);
  };

  const faceMat = makeMat({
    color: 0xd49674,
    map: atlas?.faceStubble ?? null,
    bumpMap: atlas?.skinBump ?? null,
    bumpScale: 0.002,
    roughnessMap: atlas?.skinRoughness ?? null,
    roughness: 0.70,
    sheen: 0.2,
    sheenRoughness: 0.75,
    sheenColor: new THREE.Color(0xffb49a),
  });
  applyHeroSkinSssShader(faceMat as THREE.MeshStandardMaterial);
  const skinMat = makeMat({
    color: 0xd29472,
    bumpMap: atlas?.skinBump ?? null,
    bumpScale: 0.0018,
    roughnessMap: atlas?.skinRoughness ?? null,
    roughness: 0.70,
    vertexColors: true,
    sheen: 0.2,
    sheenRoughness: 0.75,
    sheenColor: new THREE.Color(0xffb49a),
  });
  applyHeroSkinSssShader(skinMat as THREE.MeshStandardMaterial);
  const hairMat = makeMat({
    color: 0x33241b,
    map: atlas?.hair.map ?? null,
    bumpMap: atlas?.hair.bumpMap ?? null,
    bumpScale: 0.003,
    roughnessMap: atlas?.hair.roughnessMap ?? null,
    roughness: 0.56,
  });
  const beardMat = makeMat({ color: 0x2c1f17, roughness: 0.76 });
  const shirtMat = makeMat({
    color: 0xe6dfcd,
    map: atlas?.cotton.map ?? null,
    bumpMap: atlas?.cotton.bumpMap ?? null,
    bumpScale: 0.0035,
    roughnessMap: atlas?.cotton.roughnessMap ?? null,
    roughness: 0.86,
    vertexColors: true,
    sheen: 0.28,
    sheenRoughness: 0.86,
  });
  applyHeroFabricSheenShader(shirtMat as THREE.MeshStandardMaterial, 0xe8e2d0);
  const apronMat = makeMat({
    color: 0x2c4a3c,
    map: atlas?.cotton.map ?? null,
    bumpMap: atlas?.cotton.bumpMap ?? null,
    bumpScale: 0.0045,
    roughnessMap: atlas?.cotton.roughnessMap ?? null,
    roughness: 0.84,
    vertexColors: true,
    sheen: 0.25,
    sheenRoughness: 0.84,
    side: THREE.DoubleSide,
  });
  applyHeroFabricSheenShader(apronMat as THREE.MeshStandardMaterial, 0x5c7c6c);
  const towelMat = makeMat({
    color: 0xf1ebe0,
    map: atlas?.cotton.map ?? null,
    roughness: 0.90,
    side: THREE.DoubleSide,
  });
  const capMat = makeMat({
    color: 0x2c4a3c,
    map: atlas?.cotton.map ?? null,
    roughness: 0.82,
  });
  applyHeroFabricSheenShader(capMat as THREE.MeshStandardMaterial, 0x5c7c6c);
  const trouserMat = makeMat({
    color: 0x32373d,
    map: atlas?.denim.map ?? null,
    roughness: 0.86,
    vertexColors: true,
  });
  applyHeroFabricSheenShader(trouserMat as THREE.MeshStandardMaterial, 0x707884);
  const leatherMat = makeMat({
    color: 0x6b452a,
    map: atlas?.leather.map ?? null,
    roughness: 0.48,
    clearcoat: 0.14,
  });
  const brassMat = makeMat({
    color: 0xc8a258,
    metalness: 0.88,
    roughness: 0.26,
  });
  const steelMat = makeMat({
    color: 0xcfd6db,
    metalness: 0.90,
    roughness: 0.22,
  });
  const shoeMat = makeMat({ color: 0x24272a, roughness: 0.62, vertexColors: true });
  const soleMat = makeMat({ color: 0xded9cd, roughness: 0.75 });
  const scleraMat = makeMat({ color: 0xebe6df, roughness: 0.28 });
  const irisMat = makeMat({ color: 0x4c3726, map: atlas?.iris ?? null, roughness: 0.22 });
  const pupilMat = makeMat({ color: 0x09090b, roughness: 0.08 });
  const corneaMat = makeMat({
    color: 0xffffff,
    roughness: 0.04,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.18,
  });

  const materials = [
    faceMat,
    skinMat,
    hairMat,
    beardMat,
    shirtMat,
    apronMat,
    towelMat,
    capMat,
    trouserMat,
    leatherMat,
    brassMat,
    steelMat,
    shoeMat,
    soleMat,
    scleraMat,
    irisMat,
    pupilMat,
    corneaMat,
  ];

  const root = new THREE.Group();
  root.name = "HeroBarista";

  const makeMesh = (g: THREE.BufferGeometry, m: THREE.Material, cast = true) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = !lightweight && cast;
    mesh.receiveShadow = !lightweight;
    return mesh;
  };

  const pelvis = new THREE.Group();
  pelvis.position.set(0, NPC_BASE.hipY, 0);
  root.add(pelvis);
  pelvis.add(makeMesh(trousersGeo, trouserMat));
  pelvis.add(makeMesh(shoeUpperGeo, shoeMat, false));
  pelvis.add(makeMesh(shoeSoleGeo, soleMat, false));

  const chest = new THREE.Group();
  chest.position.set(0, NPC_BASE.chestY - NPC_BASE.hipY, 0);
  pelvis.add(chest);
  chest.add(makeMesh(arch.neckChestSkin, skinMat));
  chest.add(makeMesh(arch.torso.innerShirt ?? arch.torso.outerGarment, shirtMat));
  chest.add(makeMesh(apronParts.apron, apronMat));
  chest.add(makeMesh(apronParts.straps, leatherMat, false));
  chest.add(makeMesh(apronParts.hardware, brassMat, false));
  chest.add(makeMesh(apronParts.towel, towelMat, false));

  const head = new THREE.Group();
  head.position.set(0, NPC_BASE.headCenterY - NPC_BASE.chestY, 0);
  chest.add(head);

  head.add(makeMesh(geo.headMale, faceMat));
  head.add(makeMesh(geo.beard, beardMat, false));
  head.add(makeMesh(earsGeo, skinMat, false));
  head.add(makeMesh(browsGeo, hairMat, false));

  if (hair.crown) head.add(makeMesh(hair.crown, hairMat, false));
  if (capGeo) head.add(makeMesh(capGeo, capMat));
  if (hair.capStrap) head.add(makeMesh(hair.capStrap, leatherMat, false));

  const buildEye = (side: -1 | 1) => {
    const eye = new THREE.Group();
    eye.position.set(side * 0.0275, 0.0115, 0.079);
    eye.rotation.y = side * 0.08;
    head.add(eye);
    eye.add(makeMesh(geo.eyes.sclera, scleraMat, false));
    eye.add(makeMesh(geo.eyes.iris, irisMat, false));
    eye.add(makeMesh(geo.eyes.pupil, pupilMat, false));
    if (!lightweight) eye.add(makeMesh(geo.eyes.cornea, corneaMat, false));
    const upperLid = makeMesh(geo.eyes.upperLid, faceMat, false);
    upperLid.rotation.x = 0.08;
    eye.add(upperLid);
    const lowerLid = makeMesh(geo.eyes.lowerLid, faceMat, false);
    lowerLid.rotation.x = -0.10;
    eye.add(lowerLid);
    eye.add(makeMesh(geo.eyes.lashRim, beardMat, false));
    return upperLid;
  };
  const eyelidL = buildEye(1);
  const eyelidR = buildEye(-1);

  const buildArm = (side: -1 | 1, withPitcher = false) => {
    const defArm = side === 1 ? arch.armL : arch.armR;
    const upper = new THREE.Group();
    upper.position.set(side * NPC_BASE.shoulderHalfSpan, NPC_BASE.shoulderY - NPC_BASE.chestY, 0);
    chest.add(upper);
    upper.add(makeMesh(defArm.upperArmCloth!, shirtMat));

    const lower = new THREE.Group();
    lower.position.set(0, -NPC_BASE.upperArmLength, 0);
    upper.add(lower);
    lower.add(makeMesh(defArm.forearmCloth!, skinMat));

    const hand = new THREE.Group();
    hand.position.set(0, -NPC_BASE.forearmLength, 0);
    lower.add(hand);
    hand.add(makeMesh(side === 1 ? handLGeo : handRGeo, skinMat, false));
    if (withPitcher) {
      hand.add(makeMesh(pitcherGeo, steelMat, false));
    }
    return { upper, lower, hand };
  };
  const armL = buildArm(1, false);
  const armR = buildArm(-1, true);

  const worldPos = new THREE.Vector3();
  const baseYaw = { value: 0 };

  const update = (elapsed: number, lookTarget: THREE.Vector3 | null) => {
    const breath = Math.sin(elapsed * 1.9);
    chest.scale.set(1 + breath * 0.008, 1, 1 + breath * 0.012);
    chest.rotation.x = 0.02 + breath * 0.008;
    pelvis.rotation.z = Math.sin(elapsed * 0.65) * 0.015;

    // Left forearm poised near the espresso counter, right hand gently swirling milk pitcher
    armL.upper.rotation.set(-0.28 + Math.sin(elapsed * 1.1) * 0.03, 0.14, 0.16);
    armL.lower.rotation.set(-0.88 + Math.sin(elapsed * 1.3) * 0.04, 0, -0.08);
    armL.hand.rotation.set(-0.1, 0.15, 0);

    const swirl = Math.sin(elapsed * 2.1);
    armR.upper.rotation.set(-0.34 + Math.cos(elapsed * 0.9) * 0.03, -0.14, -0.14);
    armR.lower.rotation.set(-1.02 + swirl * 0.05, 0, 0.10);
    armR.hand.rotation.set(0.08, -0.10, swirl * 0.16);

    const cycle = elapsed % 3.8;
    const blink = cycle > 3.65 ? Math.sin(((cycle - 3.65) / 0.15) * Math.PI) : 0;
    const lidRot = 0.14 + blink * 0.56;
    eyelidL.rotation.x = lidRot;
    eyelidR.rotation.x = lidRot;

    let targetHeadYaw = Math.sin(elapsed * 0.45) * 0.12;
    let targetHeadPitch = -0.02 + breath * 0.01;
    if (lookTarget) {
      root.getWorldPosition(worldPos);
      const dx = lookTarget.x - worldPos.x;
      const dz = lookTarget.z - worldPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 7.5 && dist > 0.3) {
        baseYaw.value = root.rotation.y;
        let relYaw = Math.atan2(dx, dz) - baseYaw.value;
        while (relYaw > Math.PI) relYaw -= Math.PI * 2;
        while (relYaw < -Math.PI) relYaw += Math.PI * 2;
        const clamped = THREE.MathUtils.clamp(relYaw, -0.65, 0.65);
        const weight = 1 - THREE.MathUtils.smoothstep(dist, 3.5, 7.5);
        targetHeadYaw = THREE.MathUtils.lerp(targetHeadYaw, clamped, weight);
        targetHeadPitch = THREE.MathUtils.lerp(targetHeadPitch, 0.03, weight);
      }
    }
    head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, targetHeadYaw, 0.08);
    head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, targetHeadPitch, 0.08);
  };

  const dispose = () => {
    apronParts.apron.dispose();
    apronParts.straps.dispose();
    apronParts.hardware.dispose();
    apronParts.towel.dispose();
    pitcherGeo.dispose();
    trousersGeo.dispose();
    shoeUpperGeo.dispose();
    shoeSoleGeo.dispose();
    handLGeo.dispose();
    handRGeo.dispose();
    earsGeo.dispose();
    browsGeo.dispose();
    capGeo?.dispose();
    for (const m of materials) m.dispose();
  };

  return {
    root,
    head,
    chest,
    eyelidL,
    eyelidR,
    upperArmL: armL.upper,
    lowerArmL: armL.lower,
    upperArmR: armR.upper,
    lowerArmR: armR.lower,
    update,
    dispose,
  };
}
