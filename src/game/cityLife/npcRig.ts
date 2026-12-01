import * as THREE from "three";
import { applyHeroFabricSheenShader, applyHeroSkinSssShader } from "../player/heroShaders.ts";
import { getNpcSharedGeometries } from "./npcGeometry.ts";
import { computeNpcPose, type NpcPose } from "./npcPose.ts";
import { NPC_BASE, resolveNpcProfile, type NpcProfile } from "./npcProportions.ts";
import type { NpcTextureAtlas } from "./npcTextures.ts";
import type { Pedestrian } from "./pedestrians.ts";

export interface NpcRig {
  root: THREE.Group;
  personId: number;
  isFeminine: boolean;
  attachments: {
    torso: THREE.Group;
    head: THREE.Group;
    leftHand: THREE.Group;
    rightHand: THREE.Group;
  };
  bindPerson: (person: Pedestrian) => void;
  applyPose: (pose: NpcPose) => void;
  setRain: (rain: boolean) => void;
  setInteriorFill: (hex: number, intensity: number) => void;
  update: (
    person: Pedestrian,
    gait: number,
    idleTime: number,
    waiting: boolean,
    wave: number,
    lookAtYaw: number,
    rain: boolean,
  ) => void;
  dispose: () => void;
}

interface ArmRig {
  upper: THREE.Group;
  lower: THREE.Group;
  hand: THREE.Group;
  fingers: THREE.Mesh;
  palm: THREE.Mesh;
  upperSleeve: THREE.Mesh;
  upperSkin: THREE.Mesh;
  lowerSleeve: THREE.Mesh;
  lowerSkin: THREE.Mesh;
  watchStrap: THREE.Mesh;
  watchBezel: THREE.Mesh;
  toteBody: THREE.Mesh;
}

interface LegRig {
  hip: THREE.Group;
  knee: THREE.Group;
  ankle: THREE.Group;
  upperCloth: THREE.Mesh;
  thighSkin: THREE.Mesh;
  shinCloth: THREE.Mesh;
  shinSkin: THREE.Mesh;
  sock: THREE.Mesh;
  shoeOutsole: THREE.Mesh;
  shoeMidsole: THREE.Mesh;
  shoeUpper: THREE.Mesh;
  shoeLaces: THREE.Mesh;
}

interface EyeRig {
  group: THREE.Group;
  eyelid: THREE.Mesh;
  lashRim: THREE.Mesh;
}

function makeMat(params: THREE.MeshPhysicalMaterialParameters, lightweight = false): THREE.Material {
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
}

function shadeHex(hex: string, factor: number): THREE.Color {
  return new THREE.Color(hex).multiplyScalar(factor);
}

export interface NpcRigOptions {
  lightweight?: boolean;
}

export function createNpcRig(atlas: NpcTextureAtlas | null, options: NpcRigOptions = {}): NpcRig {
  const lightweight = options.lightweight ?? false;
  const mat = (params: THREE.MeshPhysicalMaterialParameters) => makeMat(params, lightweight);
  const geo = getNpcSharedGeometries();
  const root = new THREE.Group();
  root.name = "NpcRig";

  const faceMat = mat({
    color: 0xd8a080,
    map: atlas?.faceClean ?? null,
    bumpMap: atlas?.skinBump ?? null,
    bumpScale: 0.0022,
    roughnessMap: atlas?.skinRoughness ?? null,
    roughness: 0.68,
    metalness: 0.0,
    clearcoat: 0.04,
    clearcoatRoughness: 0.58,
    sheen: 0.24,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(0xffb49a),
  });
  faceMat.userData.skinSss = true;
  applyHeroSkinSssShader(faceMat as THREE.MeshStandardMaterial);

  const bodySkinMat = mat({
    color: 0xd8a080,
    bumpMap: atlas?.skinBump ?? null,
    bumpScale: 0.0018,
    roughnessMap: atlas?.skinRoughness ?? null,
    roughness: 0.66,
    metalness: 0.0,
    vertexColors: true,
    clearcoat: 0.04,
    sheen: 0.22,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(0xffb49a),
  });
  bodySkinMat.userData.skinSss = true;
  applyHeroSkinSssShader(bodySkinMat as THREE.MeshStandardMaterial);

  const scleraMat = mat({
    color: 0xd0c9bf,
    roughness: 0.34,
    vertexColors: true,
    clearcoat: 0.24,
    clearcoatRoughness: 0.28,
  });

  const irisMat = mat({
    color: 0x4c3a2c,
    map: atlas?.iris ?? null,
    roughness: 0.22,
    clearcoat: 0.45,
  });

  const pupilMat = mat({ color: 0x09090b, roughness: 0.08 });
  const corneaMat = mat({
    color: 0xffffff,
    roughness: 0.03,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.14,
  });

  const hairMat = mat({
    color: 0x261d17,
    map: atlas?.hair.map ?? null,
    bumpMap: atlas?.hair.bumpMap ?? null,
    bumpScale: 0.0032,
    roughnessMap: atlas?.hair.roughnessMap ?? null,
    roughness: 0.54,
    metalness: 0.04,
    sheen: 0.54,
    sheenRoughness: 0.34,
    sheenColor: new THREE.Color(0xc2a88c),
  });

  const beardMat = mat({
    color: 0x36281e,
    roughness: 0.80,
    vertexColors: true,
    sheen: 0.16,
  });

  const shirtMat = mat({
    color: 0xe6e4de,
    map: atlas?.cotton.map ?? null,
    bumpMap: atlas?.cotton.bumpMap ?? null,
    bumpScale: 0.0035,
    roughnessMap: atlas?.cotton.roughnessMap ?? null,
    roughness: 0.84,
    vertexColors: true,
    sheen: 0.34,
    sheenRoughness: 0.85,
  });
  applyHeroFabricSheenShader(shirtMat as THREE.MeshStandardMaterial, 0xe8e4dc);

  const jacketMat = mat({
    color: 0x263242,
    map: atlas?.suit.map ?? null,
    bumpMap: atlas?.suit.bumpMap ?? null,
    bumpScale: 0.004,
    roughnessMap: atlas?.suit.roughnessMap ?? null,
    roughness: 0.64,
    vertexColors: true,
    clearcoat: 0.06,
    sheen: 0.3,
    sheenRoughness: 0.78,
  });
  applyHeroFabricSheenShader(jacketMat as THREE.MeshStandardMaterial, 0xa8b2be);

  const pantsMat = mat({
    color: 0x2a384c,
    map: atlas?.denim.map ?? null,
    bumpMap: atlas?.denim.bumpMap ?? null,
    bumpScale: 0.0042,
    roughnessMap: atlas?.denim.roughnessMap ?? null,
    roughness: 0.84,
    vertexColors: true,
    sheen: 0.22,
  });
  applyHeroFabricSheenShader(pantsMat as THREE.MeshStandardMaterial, 0x9aa4b4);

  const trimMat = mat({
    color: 0x1d232c,
    roughness: 0.76,
    sheen: 0.25,
  });

  const shoeUpperMat = mat({
    color: 0x28282b,
    map: atlas?.leather.map ?? null,
    bumpMap: atlas?.leather.bumpMap ?? null,
    bumpScale: 0.003,
    roughness: 0.42,
    vertexColors: true,
    clearcoat: 0.16,
    clearcoatRoughness: 0.4,
  });

  const midsoleMat = mat({ color: 0xeae7df, roughness: 0.66 });
  const outsoleMat = mat({ color: 0x232225, roughness: 0.88 });
  const lacesMat = mat({ color: 0xf4f1ea, roughness: 0.84 });

  const accentMat = mat({
    color: 0xc29248,
    roughness: 0.56,
  });

  const metalMat = mat({
    color: 0xd4b678,
    metalness: 0.90,
    roughness: 0.22,
    clearcoat: 0.3,
  });

  const frameMat = mat({
    color: 0x1a1c20,
    metalness: 0.72,
    roughness: 0.28,
  });

  const lensMat = mat({
    color: 0x131720,
    metalness: 0.36,
    roughness: 0.05,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.86,
  });

  const bagMat = mat({
    color: 0x3b281c,
    map: atlas?.leather.map ?? null,
    bumpMap: atlas?.leather.bumpMap ?? null,
    bumpScale: 0.0035,
    roughness: 0.44,
    clearcoat: 0.12,
  });

  const allMaterials = [
    faceMat,
    bodySkinMat,
    scleraMat,
    irisMat,
    pupilMat,
    corneaMat,
    hairMat,
    beardMat,
    shirtMat,
    jacketMat,
    pantsMat,
    trimMat,
    shoeUpperMat,
    midsoleMat,
    outsoleMat,
    lacesMat,
    accentMat,
    metalMat,
    frameMat,
    lensMat,
    bagMat,
  ];

  const makeMesh = (g: THREE.BufferGeometry, m: THREE.Material, castShadow = true): THREE.Mesh => {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = lightweight ? false : castShadow;
    mesh.receiveShadow = !lightweight;
    return mesh;
  };

  const defaultArch = geo.archetypes.get("bomber:m")!;

  // 1. Pelvis root
  const pelvisGroup = new THREE.Group();
  pelvisGroup.position.set(0, NPC_BASE.hipY, 0);
  root.add(pelvisGroup);

  const pelvisClothMesh = makeMesh(defaultArch.pelvisBottom.cloth, pantsMat);
  const beltMesh = makeMesh(defaultArch.pelvisBottom.belt, shoeUpperMat, false);
  const buckleMesh = makeMesh(defaultArch.pelvisBottom.buckle, metalMat, false);
  pelvisGroup.add(pelvisClothMesh, beltMesh, buckleMesh);

  // 2. Legs (anchored at hipHalfSpan, knee at -thighLength, ankle at -shinLength)
  const buildLeg = (side: -1 | 1): LegRig => {
    const defLeg = side === 1 ? defaultArch.legL : defaultArch.legR;
    const hip = new THREE.Group();
    hip.position.set(side * NPC_BASE.hipHalfSpan, 0, 0);
    pelvisGroup.add(hip);

    const upperCloth = makeMesh(defLeg.upperLegCloth, pantsMat);
    const thighSkin = makeMesh(defLeg.upperLegCloth, bodySkinMat);
    hip.add(upperCloth, thighSkin);

    const knee = new THREE.Group();
    knee.position.set(0, -NPC_BASE.thighLength, 0);
    hip.add(knee);

    const shinCloth = makeMesh(defLeg.shinCloth ?? defLeg.sock, pantsMat);
    const shinSkin = makeMesh(defLeg.sock, bodySkinMat);
    const sock = makeMesh(defLeg.sock, lacesMat, false);
    knee.add(shinCloth, shinSkin, sock);

    const ankle = new THREE.Group();
    ankle.position.set(0, -NPC_BASE.shinLength, 0);
    knee.add(ankle);

    const shoeOutsole = makeMesh(defaultArch.footwear.outsole, outsoleMat);
    const shoeMidsole = makeMesh(defaultArch.footwear.midsole, midsoleMat, false);
    const shoeUpper = makeMesh(defaultArch.footwear.upper, shoeUpperMat);
    const shoeLaces = makeMesh(defaultArch.footwear.laces ?? defaultArch.footwear.midsole, lacesMat, false);
    ankle.add(shoeOutsole, shoeMidsole, shoeUpper, shoeLaces);

    return {
      hip,
      knee,
      ankle,
      upperCloth,
      thighSkin,
      shinCloth,
      shinSkin,
      sock,
      shoeOutsole,
      shoeMidsole,
      shoeUpper,
      shoeLaces,
    };
  };

  const leftLeg = buildLeg(1);
  const rightLeg = buildLeg(-1);

  // 3. Torso (origin corresponds to NPC_BASE.chestY)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, NPC_BASE.chestY - NPC_BASE.hipY, 0);
  pelvisGroup.add(torsoGroup);

  const neckChestMesh = makeMesh(defaultArch.neckChestSkin, bodySkinMat);
  const innerShirtMesh = makeMesh(defaultArch.torso.innerShirt ?? defaultArch.torso.outerGarment, shirtMat);
  const outerGarmentMesh = makeMesh(defaultArch.torso.outerGarment, jacketMat);
  const trimMesh = makeMesh(defaultArch.torso.trim ?? defaultArch.torso.outerGarment, trimMat, false);
  const hardwareMesh = makeMesh(defaultArch.torso.hardware ?? defaultArch.torso.outerGarment, metalMat, false);
  torsoGroup.add(neckChestMesh, innerShirtMesh, outerGarmentMesh, trimMesh, hardwareMesh);

  // Bags attached to torso (backpack / crossbody messenger)
  const bagBodyMesh = makeMesh(geo.bags.backpack.bagBody, bagMat);
  const bagStrapsMesh = makeMesh(geo.bags.backpack.straps ?? geo.bags.backpack.bagBody, bagMat, false);
  torsoGroup.add(bagBodyMesh, bagStrapsMesh);

  // 4. Arms + 5-digit articulated hands
  const buildArm = (side: -1 | 1): ArmRig => {
    const defArm = side === 1 ? defaultArch.armL : defaultArch.armR;
    const defHand = side === 1 ? geo.handL : geo.handR;
    const defWatch = side === 1 ? geo.watchL : geo.watchR;

    const upper = new THREE.Group();
    upper.position.set(side * NPC_BASE.shoulderHalfSpan, NPC_BASE.shoulderY - NPC_BASE.chestY, 0);
    torsoGroup.add(upper);

    const upperSleeve = makeMesh(defArm.upperArmCloth!, jacketMat);
    const upperSkin = makeMesh(defArm.upperArmCloth!, bodySkinMat);
    upper.add(upperSleeve, upperSkin);

    const lower = new THREE.Group();
    lower.position.set(0, -NPC_BASE.upperArmLength, 0);
    upper.add(lower);

    const lowerSleeve = makeMesh(defArm.forearmCloth!, jacketMat);
    const lowerSkin = makeMesh(defArm.forearmCloth!, bodySkinMat);
    const watchStrap = makeMesh(defWatch.strap, shoeUpperMat, false);
    watchStrap.position.set(0, -NPC_BASE.forearmLength + 0.030, 0);
    const watchBezel = makeMesh(defWatch.bezel, metalMat, false);
    watchBezel.position.set(0, -NPC_BASE.forearmLength + 0.030, 0);
    lower.add(lowerSleeve, lowerSkin, watchStrap, watchBezel);

    const hand = new THREE.Group();
    hand.position.set(0, -NPC_BASE.forearmLength, 0);
    lower.add(hand);

    const palm = makeMesh(defHand.palmAndThumb, bodySkinMat, false);
    const fingers = makeMesh(defHand.fingers, bodySkinMat, false);
    fingers.position.set(0, defHand.knuckleY, 0);
    const toteBody = makeMesh(geo.bags.tote.bagBody, bagMat);
    hand.add(palm, fingers, toteBody);

    return {
      upper,
      lower,
      hand,
      fingers,
      palm,
      upperSleeve,
      upperSkin,
      lowerSleeve,
      lowerSkin,
      watchStrap,
      watchBezel,
      toteBody,
    };
  };

  const leftArm = buildArm(1);
  const rightArm = buildArm(-1);

  // 5. Head, Ears, Earrings, 3D Layered Eyes, Brows, Beard, Hair/Ponytail, Cap, Eyewear
  const headGroup = new THREE.Group();
  headGroup.position.set(0, NPC_BASE.headCenterY - NPC_BASE.chestY, 0);
  torsoGroup.add(headGroup);

  const headMesh = makeMesh(geo.headMale, faceMat);
  const earLMesh = makeMesh(geo.earL, bodySkinMat, false);
  earLMesh.position.set(NPC_BASE.headRadiusX * 0.98, -0.002, -0.006);
  earLMesh.rotation.set(-0.14, 0.22, -0.16);

  const earRMesh = makeMesh(geo.earR, bodySkinMat, false);
  earRMesh.position.set(-NPC_BASE.headRadiusX * 0.98, -0.002, -0.006);
  earRMesh.rotation.set(-0.14, -0.22, 0.16);

  const earringsMesh = makeMesh(geo.earrings, metalMat, false);

  const eyebrowLMesh = makeMesh(geo.eyebrowMaleL, hairMat, false);
  eyebrowLMesh.position.set(0, 0.0355, 0.092);
  const eyebrowRMesh = makeMesh(geo.eyebrowMaleR, hairMat, false);
  eyebrowRMesh.position.set(0, 0.0355, 0.092);

  const beardMesh = makeMesh(geo.beard, beardMat, false);
  headGroup.add(headMesh, earLMesh, earRMesh, earringsMesh, eyebrowLMesh, eyebrowRMesh, beardMesh);

  const buildEye = (side: -1 | 1): EyeRig => {
    const group = new THREE.Group();
    group.position.set(side * 0.0275, 0.0115, 0.079);
    group.rotation.y = side * 0.08;
    headGroup.add(group);

    const sclera = makeMesh(geo.eyes.sclera, scleraMat, false);
    const iris = makeMesh(geo.eyes.iris, irisMat, false);
    const pupil = makeMesh(geo.eyes.pupil, pupilMat, false);
    const cornea = makeMesh(geo.eyes.cornea, corneaMat, false);
    const eyelid = makeMesh(geo.eyes.upperLid, faceMat, false);
    eyelid.rotation.x = 0.08;
    const lowerLid = makeMesh(geo.eyes.lowerLid, faceMat, false);
    lowerLid.rotation.x = -0.10;
    const lashRim = makeMesh(geo.eyes.lashRim, beardMat, false);

    group.add(sclera, iris, pupil, cornea, eyelid, lowerLid, lashRim);
    return { group, eyelid, lashRim };
  };

  const leftEye = buildEye(1);
  const rightEye = buildEye(-1);

  // Hair & Cap & Ponytail
  const hairCrownMesh = makeMesh(geo.hairMap.get("crop:m")!.crown!, hairMat);
  const ponytailGroup = new THREE.Group();
  ponytailGroup.position.set(0, 0.018, -NPC_BASE.headRadiusZ * 1.04);
  const ponytailMesh = makeMesh(geo.hairMap.get("ponytail:f")!.ponytail!, hairMat);
  ponytailGroup.add(ponytailMesh);

  const capCrownMesh = makeMesh(geo.hairMap.get("cap:m")!.capCrown!, accentMat);
  const capVisorMesh = makeMesh(geo.hairMap.get("cap:m")!.capVisor!, accentMat);
  const capStrapMesh = makeMesh(geo.hairMap.get("cap:m")!.capStrap!, trimMat, false);

  // Eyewear
  const glassesFrameMesh = makeMesh(geo.eyewearAviators.frame, frameMat, false);
  const glassesLensMesh = makeMesh(geo.eyewearAviators.lens, lensMat, false);

  headGroup.add(
    hairCrownMesh,
    ponytailGroup,
    capCrownMesh,
    capVisorMesh,
    capStrapMesh,
    glassesFrameMesh,
    glassesLensMesh,
  );

  let currentPersonId = -1;
  let currentProfile: NpcProfile | null = null;
  let isRain = false;

  const castPrimary = (mesh: THREE.Mesh, enabled: boolean) => {
    mesh.castShadow = enabled;
  };
  void castPrimary;
  const updateRainMaterials = () => {
    const wet = isRain;
    const faceS = faceMat as THREE.MeshStandardMaterial;
    const bodyS = bodySkinMat as THREE.MeshStandardMaterial;
    const hairS = hairMat as THREE.MeshStandardMaterial;
    const jacketS = jacketMat as THREE.MeshStandardMaterial;
    const shoeS = shoeUpperMat as THREE.MeshStandardMaterial;
    faceS.roughness = wet ? 0.36 : 0.64;
    bodyS.roughness = wet ? 0.34 : 0.62;
    hairS.roughness = wet ? 0.26 : 0.48;
    jacketS.roughness = wet ? 0.34 : 0.64;
    shoeS.roughness = wet ? 0.22 : 0.42;
    if (faceMat instanceof THREE.MeshPhysicalMaterial) faceMat.clearcoat = wet ? 0.42 : 0.04;
    if (bodySkinMat instanceof THREE.MeshPhysicalMaterial) bodySkinMat.clearcoat = wet ? 0.40 : 0.04;
    if (hairMat instanceof THREE.MeshPhysicalMaterial) hairMat.clearcoat = wet ? 0.34 : 0.0;
    if (jacketMat instanceof THREE.MeshPhysicalMaterial) jacketMat.clearcoat = wet ? 0.38 : 0.06;
    if (shoeUpperMat instanceof THREE.MeshPhysicalMaterial) shoeUpperMat.clearcoat = wet ? 0.52 : 0.16;
  };

  const assignMaps = (
    m: THREE.Material,
    nextMap: THREE.Texture | null,
    nextBump: THREE.Texture | null = null,
    nextRough: THREE.Texture | null = null,
  ) => {
    const std = m as THREE.MeshStandardMaterial;
    const structureChanged =
      (std.map === null) !== (nextMap === null) ||
      (std.bumpMap === null) !== (nextBump === null) ||
      (std.roughnessMap === null) !== (nextRough === null);
    std.map = nextMap;
    if (nextBump !== undefined) std.bumpMap = nextBump;
    if (nextRough !== undefined) std.roughnessMap = nextRough;
    if (structureChanged) std.needsUpdate = true;
  };

  const bindPerson = (person: Pedestrian) => {
    currentPersonId = person.id;
    const p = resolveNpcProfile(person);
    currentProfile = p;

    const statureScale = person.height / NPC_BASE.height;
    const shoulderRatio = p.feminine ? 0.94 : 1.01;
    root.scale.set(
      statureScale * person.build * shoulderRatio,
      statureScale,
      statureScale * person.build,
    );

    const arch = geo.archetypes.get(`${p.archetype}:${p.feminine ? "f" : "m"}`)!;
    const hair = geo.hairMap.get(`${p.hairKind}:${p.feminine ? "f" : "m"}`)!;

    // Colors & textures
    const faceS = faceMat as THREE.MeshStandardMaterial;
    faceS.color.set(person.outfit.skin);
    const nextFaceMap = p.facialHair === "stubble" ? atlas?.faceStubble ?? null : atlas?.faceClean ?? null;
    if ((faceS.map === null) !== (nextFaceMap === null)) {
      faceS.map = nextFaceMap;
      faceS.needsUpdate = true;
    } else {
      faceS.map = nextFaceMap;
    }

    (bodySkinMat as THREE.MeshStandardMaterial).color.set(person.outfit.skin);
    (irisMat as THREE.MeshStandardMaterial).color.set(p.eyeColor);
    (hairMat as THREE.MeshStandardMaterial).color.set(person.outfit.hair);
    (beardMat as THREE.MeshStandardMaterial).color.copy(shadeHex(person.outfit.hair, 0.84));
    (shirtMat as THREE.MeshStandardMaterial).color.set(person.outfit.shirt);
    (jacketMat as THREE.MeshStandardMaterial).color.set(person.outfit.coat ?? person.outfit.shirt);
    (pantsMat as THREE.MeshStandardMaterial).color.set(person.outfit.trousers);
    (trimMat as THREE.MeshStandardMaterial).color.copy(shadeHex(person.outfit.coat ?? person.outfit.shirt, 0.72));
    (shoeUpperMat as THREE.MeshStandardMaterial).color.set(person.outfit.shoes);
    (accentMat as THREE.MeshStandardMaterial).color.set(p.accentColor);
    (bagMat as THREE.MeshStandardMaterial).color.copy(shadeHex(person.outfit.shoes, 1.18));

    // Switch shared fabric weaves
    const jacketFabric =
      p.archetype === "blazer" ? atlas?.suit : p.archetype === "bomber" ? atlas?.leather : atlas?.cotton;
    if (jacketFabric) {
      assignMaps(jacketMat, jacketFabric.map, jacketFabric.bumpMap, jacketFabric.roughnessMap);
    }

    const pantsFabric = p.archetype === "blazer" ? atlas?.suit : atlas?.denim;
    if (pantsFabric) {
      assignMaps(pantsMat, pantsFabric.map, pantsFabric.bumpMap, pantsFabric.roughnessMap);
    }

    // Swap Pelvis & Torso geometries cleanly
    pelvisClothMesh.geometry = arch.pelvisBottom.cloth;
    beltMesh.geometry = arch.pelvisBottom.belt;
    buckleMesh.geometry = arch.pelvisBottom.buckle;
    beltMesh.visible = p.archetype !== "hoodie";
    buckleMesh.visible = p.archetype !== "hoodie";

    neckChestMesh.geometry = arch.neckChestSkin;
    outerGarmentMesh.geometry = arch.torso.outerGarment;

    innerShirtMesh.visible = arch.torso.innerShirt !== null;
    if (arch.torso.innerShirt) innerShirtMesh.geometry = arch.torso.innerShirt;

    trimMesh.visible = arch.torso.trim !== null;
    if (arch.torso.trim) trimMesh.geometry = arch.torso.trim;

    hardwareMesh.visible = arch.torso.hardware !== null && (p.archetype !== "chic" || p.hasNecklace);
    if (arch.torso.hardware) hardwareMesh.geometry = arch.torso.hardware;

    // Legs & Footwear
    const bindLeg = (rig: LegRig, part: typeof arch.legL) => {
      rig.upperCloth.geometry = part.upperLegCloth;
      rig.thighSkin.visible = part.thighSkin !== null;
      if (part.thighSkin) rig.thighSkin.geometry = part.thighSkin;

      rig.shinCloth.visible = part.shinCloth !== null;
      if (part.shinCloth) rig.shinCloth.geometry = part.shinCloth;

      rig.shinSkin.visible = part.shinSkin !== null;
      if (part.shinSkin) rig.shinSkin.geometry = part.shinSkin;

      rig.sock.geometry = part.sock;
      rig.shoeOutsole.geometry = arch.footwear.outsole;
      rig.shoeMidsole.geometry = arch.footwear.midsole;
      rig.shoeUpper.geometry = arch.footwear.upper;
      rig.shoeLaces.visible = arch.footwear.laces !== null;
      if (arch.footwear.laces) {
        rig.shoeLaces.geometry = arch.footwear.laces;
        rig.shoeLaces.material = p.archetype === "blazer" ? shoeUpperMat : lacesMat;
      }
    };
    bindLeg(leftLeg, arch.legL);
    bindLeg(rightLeg, arch.legR);

    // Arms & 5-digit Hands
    const bindArm = (rig: ArmRig, part: typeof arch.armL, side: -1 | 1) => {
      const handGeo = side === 1
        ? (p.feminine ? geo.handFemaleL : geo.handL)
        : (p.feminine ? geo.handFemaleR : geo.handR);
      rig.palm.geometry = handGeo.palmAndThumb;
      rig.fingers.geometry = handGeo.fingers;
      rig.fingers.position.y = handGeo.knuckleY;

      rig.upperSleeve.visible = part.upperArmCloth !== null;
      if (part.upperArmCloth) rig.upperSleeve.geometry = part.upperArmCloth;
      rig.upperSkin.visible = part.upperArmSkin !== null;
      if (part.upperArmSkin) rig.upperSkin.geometry = part.upperArmSkin;

      rig.lowerSleeve.visible = part.forearmCloth !== null;
      if (part.forearmCloth) rig.lowerSleeve.geometry = part.forearmCloth;
      rig.lowerSkin.visible = part.forearmSkin !== null;
      if (part.forearmSkin) rig.lowerSkin.geometry = part.forearmSkin;

      const showWatch = p.watchWrist === side && p.archetype !== "hoodie" && p.archetype !== "bomber";
      rig.watchStrap.visible = showWatch;
      rig.watchBezel.visible = showWatch;
      rig.toteBody.visible = side === -1 && person.outfit.bag === "tote";
    };
    bindArm(leftArm, arch.armL, 1);
    bindArm(rightArm, arch.armR, -1);

    // Bags on torso
    if (person.outfit.bag === "backpack" || person.outfit.bag === "shoulder") {
      const bag = geo.bags[person.outfit.bag];
      bagBodyMesh.visible = true;
      bagBodyMesh.geometry = bag.bagBody;
      bagStrapsMesh.visible = bag.straps !== null;
      if (bag.straps) bagStrapsMesh.geometry = bag.straps;
    } else {
      bagBodyMesh.visible = false;
      bagStrapsMesh.visible = false;
    }

    // Head, Ears, Eyelashes, Brows, Facial hair, Hair, Cap, Eyewear
    headMesh.geometry = p.feminine ? geo.headFemale : geo.headMale;
    const earX = NPC_BASE.headRadiusX * (p.feminine ? 0.92 : 0.98);
    earLMesh.position.x = earX;
    earRMesh.position.x = -earX;
    earringsMesh.visible = p.hasEarrings;

    eyebrowLMesh.geometry = p.feminine ? geo.eyebrowFemaleL : geo.eyebrowMaleL;
    eyebrowRMesh.geometry = p.feminine ? geo.eyebrowFemaleR : geo.eyebrowMaleR;

    const eyeX = p.feminine ? 0.0268 : 0.0282;
    leftEye.group.position.x = eyeX;
    rightEye.group.position.x = -eyeX;
    leftArm.upper.position.x = (p.feminine ? 0.89 : 1.0) * NPC_BASE.shoulderHalfSpan;
    rightArm.upper.position.x = -(p.feminine ? 0.89 : 1.0) * NPC_BASE.shoulderHalfSpan;
    leftEye.lashRim.visible = p.feminine;
    rightEye.lashRim.visible = p.feminine;

    beardMesh.visible = p.facialHair === "beard";

    hairCrownMesh.visible = hair.crown !== null;
    if (hair.crown) hairCrownMesh.geometry = hair.crown;
    ponytailGroup.visible = hair.ponytail !== null;
    if (hair.ponytail) {
      ponytailMesh.geometry = hair.ponytail;
      ponytailGroup.position.z = -NPC_BASE.headRadiusZ * (p.feminine ? 1.00 : 1.04);
    }

    capCrownMesh.visible = hair.capCrown !== null;
    capVisorMesh.visible = hair.capVisor !== null;
    capStrapMesh.visible = hair.capStrap !== null;
    if (hair.capCrown) capCrownMesh.geometry = hair.capCrown;
    if (hair.capVisor) capVisorMesh.geometry = hair.capVisor;
    if (hair.capStrap) capStrapMesh.geometry = hair.capStrap;

    glassesFrameMesh.visible = p.eyewear !== "none";
    glassesLensMesh.visible = p.eyewear !== "none";
    if (p.eyewear !== "none") {
      const ew = p.eyewear === "aviators" ? geo.eyewearAviators : geo.eyewearWayfarers;
      glassesFrameMesh.geometry = ew.frame;
      glassesLensMesh.geometry = ew.lens;
      (frameMat as THREE.MeshStandardMaterial).color.set(p.eyewear === "aviators" ? 0xd4b678 : 0x1a1c20);
      (lensMat as THREE.MeshStandardMaterial).color.set(p.eyewear === "aviators" ? 0x1c2824 : 0x121318);
    }

    updateRainMaterials();
  };

  const applyLimb = (arm: ArmRig, side: -1 | 1, a: NpcPose["leftArm"]) => {
    arm.upper.rotation.set(a.upperX, 0, a.upperZ);
    arm.lower.rotation.set(a.lowerX, 0, 0);
    arm.hand.rotation.set(a.endX, 0, a.endZ);
    arm.fingers.rotation.z = -side * (0.10 + a.fingerCurl * 0.90);
  };

  const applyLeg = (leg: LegRig, l: NpcPose["leftLeg"]) => {
    leg.hip.rotation.set(l.hipX, 0, l.hipZ);
    leg.knee.rotation.set(l.kneeX, 0, 0);
    leg.ankle.rotation.set(l.ankleX, 0, 0);
  };

  const applyPose = (pose: NpcPose) => {
    pelvisGroup.position.y = pose.pelvisY;
    pelvisGroup.position.x = pose.pelvisX;
    pelvisGroup.rotation.set(0, pose.pelvisYaw, pose.pelvisRoll);

    torsoGroup.rotation.set(pose.torsoPitch, pose.torsoYaw, pose.torsoRoll);
    torsoGroup.scale.set(pose.breathScale, 1, pose.breathScale);

    headGroup.rotation.set(pose.headPitch, pose.headYaw, 0);

    const lidRot = 0.21 + pose.blink * 0.98;
    leftEye.eyelid.rotation.x = lidRot;
    rightEye.eyelid.rotation.x = lidRot;

    if (ponytailGroup.visible) {
      ponytailGroup.rotation.set(pose.ponytailPitch, 0, pose.ponytailRoll);
    }

    applyLeg(leftLeg, pose.leftLeg);
    applyLeg(rightLeg, pose.rightLeg);
    applyLimb(leftArm, 1, pose.leftArm);
    applyLimb(rightArm, -1, pose.rightArm);
  };

  const update = (
    person: Pedestrian,
    gait: number,
    idleTime: number,
    waiting: boolean,
    wave: number,
    lookAtYaw: number,
    rain: boolean,
  ) => {
    if (person.id !== currentPersonId) bindPerson(person);
    if (rain !== isRain) {
      isRain = rain;
      updateRainMaterials();
    }
    const profile = currentProfile!;
    const pose = computeNpcPose({
      gait,
      idleTime,
      waiting,
      speed: person.speed,
      armSwing: person.armSwing,
      handsInPockets: person.handsInPockets,
      feminine: profile.feminine,
      wave,
      lookAtYaw,
      rain,
    });
    applyPose(pose);
  };

  const setRain = (rain: boolean) => {
    if (rain === isRain) return;
    isRain = rain;
    updateRainMaterials();
  };

  const setInteriorFill = (hex: number, intensity: number) => {
    for (const m of [faceMat, bodySkinMat, hairMat, shirtMat, jacketMat, pantsMat, trimMat, accentMat]) {
      const std = m as THREE.MeshStandardMaterial;
      std.emissive.setHex(hex);
      std.emissiveIntensity = intensity;
    }
  };

  const dispose = () => {
    for (const m of allMaterials) m.dispose();
  };

  return {
    root,
    get personId() {
      return currentPersonId;
    },
    get isFeminine() {
      return currentProfile?.feminine ?? false;
    },
    attachments: {
      torso: torsoGroup,
      head: headGroup,
      leftHand: leftArm.hand,
      rightHand: rightArm.hand,
    },
    bindPerson,
    applyPose,
    setRain,
    setInteriorFill,
    update,
    dispose,
  };
}
