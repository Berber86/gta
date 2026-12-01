import * as THREE from "three";
import { buildCoreBodyGeometries, type CoreBodyGeometries } from "../characters/characterRigParts.ts";
import { createCharacterContactShadow } from "../characters/contactShadow.ts";
import {
  applyCharacterFabricShader,
  applyCharacterHairShader,
  applyCharacterSkinShader,
} from "../characters/characterShaders.ts";
import {
  bindSkinnedMesh,
  createHumanoidSkeleton,
  NPC_ADULT_METRICS,
  resetHumanoidSkeletonPose,
  shareSkinnedMesh,
  updateHumanoidSkeletonMetrics,
  type HumanoidSkeletonRig,
} from "../characters/humanoidSkeleton.ts";
import {
  createSkinnedNpcWardrobe,
  createSkinnedSneakers,
  type GarmentArchetype,
} from "../characters/skinnedClothing.ts";
import {
  applyVertexTone,
  loftCurveStrap,
  mergeSkinnedParts,
  recessedEyeOffset,
} from "../characters/skinnedHeadAndBody.ts";
import { computeNpcPose, type NpcPose } from "./npcPose.ts";
import { NPC_BASE, resolveNpcProfile, type NpcArchetype, type NpcEyewearKind } from "./npcProportions.ts";
import type { NpcTextureAtlas } from "./npcTextures.ts";
import type { Pedestrian } from "./pedestrians.ts";

export interface NpcRig {
  root: THREE.Group;
  personId: number;
  isFeminine: boolean;
  skeleton: THREE.Skeleton;
  attachments: {
    torso: THREE.Object3D;
    head: THREE.Object3D;
    leftHand: THREE.Object3D;
    rightHand: THREE.Object3D;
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
    socialGlance?: number,
  ) => void;
  dispose: () => void;
}

export interface NpcRigOptions {
  lightweight?: boolean;
}

interface GenderedBank {
  core: CoreBodyGeometries;
  sneakers: {
    upper: THREE.BufferGeometry;
    sole: THREE.BufferGeometry;
    laces: THREE.BufferGeometry;
  };
  wardrobes: Record<NpcArchetype, ReturnType<typeof createSkinnedNpcWardrobe>>;
}

interface SharedNpcBank {
  male: GenderedBank;
  female: GenderedBank;
  beard: THREE.BufferGeometry;
  eyewear: Record<Exclude<NpcEyewearKind, "none">, { frame: THREE.BufferGeometry; lens: THREE.BufferGeometry }>;
  toteBag: THREE.BufferGeometry;
}

let sharedBank: SharedNpcBank | null = null;

function buildEyewearPair(style: "aviators" | "wayfarers"): {
  frame: THREE.BufferGeometry;
  lens: THREE.BufferGeometry;
} {
  const frameParts: THREE.BufferGeometry[] = [];
  const lensParts: THREE.BufferGeometry[] = [];
  const rX = style === "aviators" ? 0.0175 : 0.0165;
  const rY = style === "aviators" ? 0.0150 : 0.0132;

  for (const s of [-1, 1] as const) {
    const rim = new THREE.TorusGeometry(rX, 0.0020, 6, 16);
    rim.scale(1.0, rY / rX, 1.0);
    rim.translate(s * 0.029, 0.010, 0.094);
    frameParts.push(rim);

    const lens = new THREE.CircleGeometry(rX * 0.92, 14);
    lens.scale(1.0, rY / rX, 1.0);
    lens.translate(s * 0.029, 0.010, 0.0935);
    lensParts.push(lens);

    const temple = new THREE.BoxGeometry(0.0022, 0.0026, 0.092);
    temple.translate(s * 0.047, 0.012, 0.046);
    frameParts.push(temple);
  }

  const bridge = new THREE.BoxGeometry(0.020, 0.0028, 0.0028);
  bridge.translate(0, 0.013, 0.095);
  frameParts.push(bridge);

  const frame = mergeSkinnedParts(frameParts);
  const lens = mergeSkinnedParts(lensParts);
  for (const g of [...frameParts, ...lensParts]) g.dispose();
  return { frame, lens };
}

function buildGenderedBank(feminine: boolean): GenderedBank {
  const m = NPC_ADULT_METRICS;
  const archs: GarmentArchetype[] = ["bomber", "blazer", "hoodie", "chic"];
  const wardrobes = {} as Record<NpcArchetype, ReturnType<typeof createSkinnedNpcWardrobe>>;
  for (const a of archs) {
    wardrobes[a] = createSkinnedNpcWardrobe(m, a, feminine);
  }
  return {
    core: buildCoreBodyGeometries(m, feminine, "sleeved"),
    sneakers: createSkinnedSneakers(m, feminine),
    wardrobes,
  };
}

function getSharedNpcBank(): SharedNpcBank {
  if (sharedBank) return sharedBank;
  const m = NPC_ADULT_METRICS;

  // Contoured short jawline beard hugging chin & lower mandible
  const jawGeo = new THREE.SphereGeometry(
    m.headRadiusX * 0.88,
    16,
    10,
    -Math.PI * 0.05,
    Math.PI * 1.10,
    Math.PI * 0.56,
    Math.PI * 0.36,
  );
  jawGeo.scale(0.96, 1.08, 1.02);
  jawGeo.translate(0, -0.006, 0.012);

  // Sculpted gusseted tote/messenger bag with arched stitched handle
  const bagBody = new THREE.BoxGeometry(0.072, 0.225, 0.235, 2, 3, 3);
  const bPos = bagBody.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < bPos.count; i++) {
    const x = bPos.getX(i);
    const y = bPos.getY(i);
    const z = bPos.getZ(i);
    const topT = (y + 0.1125) / 0.225;
    bPos.setXYZ(i, x * (1.06 - topT * 0.26), y - 0.17, z * (1.02 - topT * 0.08));
  }
  bagBody.computeVertexNormals();
  const handle = loftCurveStrap(
    [
      new THREE.Vector3(0, -0.062, -0.056),
      new THREE.Vector3(0, -0.002, -0.026),
      new THREE.Vector3(0, 0.004, 0.0),
      new THREE.Vector3(0, -0.002, 0.026),
      new THREE.Vector3(0, -0.062, 0.056),
    ],
    0.0055,
    0.0040,
    10,
    6,
    1.0,
  );
  const toteBag = mergeSkinnedParts([bagBody, handle]);
  bagBody.dispose();
  handle.dispose();
  applyVertexTone(toteBag, (p) => (p.y > -0.06 ? 0.84 : 0.96));

  sharedBank = {
    male: buildGenderedBank(false),
    female: buildGenderedBank(true),
    beard: jawGeo,
    eyewear: {
      aviators: buildEyewearPair("aviators"),
      wayfarers: buildEyewearPair("wayfarers"),
    },
    toteBag,
  };
  return sharedBank;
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

export function createNpcRig(atlas: NpcTextureAtlas | null, options: NpcRigOptions = {}): NpcRig {
  const lightweight = options.lightweight ?? false;
  const m = NPC_ADULT_METRICS;
  const bank = getSharedNpcBank();
  const skelRig: HumanoidSkeletonRig = createHumanoidSkeleton(m, false);

  const root = new THREE.Group();
  root.name = "NpcRoot";
  root.add(skelRig.rootBone);

  const faceMat = makeMat(
    {
      color: 0xd49a77,
      map: atlas?.faceClean ?? null,
      normalMap: lightweight ? null : (atlas?.skinNormal ?? null),
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughnessMap: atlas?.skinRoughness ?? null,
      roughness: 0.74,
      metalness: 0.0,
      vertexColors: true,
      sheen: 0.12,
      sheenRoughness: 0.86,
      sheenColor: new THREE.Color(0xdf9f82),
    },
    lightweight,
  ) as THREE.MeshStandardMaterial;
  applyCharacterSkinShader(faceMat);

  const bodySkinMat = makeMat(
    {
      color: 0xd49a77,
      normalMap: lightweight ? null : (atlas?.skinNormal ?? null),
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughnessMap: atlas?.skinRoughness ?? null,
      roughness: 0.76,
      metalness: 0.0,
      vertexColors: true,
      sheen: 0.10,
      sheenRoughness: 0.86,
      sheenColor: new THREE.Color(0xdf9f82),
    },
    lightweight,
  ) as THREE.MeshStandardMaterial;
  applyCharacterSkinShader(bodySkinMat);

  const hairMat = makeMat(
    {
      color: 0x2a1f18,
      map: atlas?.hair.map ?? null,
      bumpMap: atlas?.hair.bumpMap ?? null,
      bumpScale: 0.0022,
      roughnessMap: atlas?.hair.roughnessMap ?? null,
      roughness: 0.68,
      metalness: 0.03,
      vertexColors: true,
      side: THREE.DoubleSide,
    },
    lightweight,
  ) as THREE.MeshStandardMaterial;
  applyCharacterHairShader(hairMat);

  const beardMat = makeMat(
    {
      color: 0x2a1f18,
      roughness: 0.84,
    },
    lightweight,
  ) as THREE.MeshStandardMaterial;

  const shirtMat = makeMat(
    {
      color: 0xe5e0d5,
      map: atlas?.cotton.map ?? null,
      bumpMap: atlas?.cotton.bumpMap ?? null,
      bumpScale: 0.003,
      roughnessMap: atlas?.cotton.roughnessMap ?? null,
      roughness: 0.88,
      vertexColors: true,
      sheen: 0.22,
      sheenRoughness: 0.86,
    },
    lightweight,
  ) as THREE.MeshStandardMaterial;
  applyCharacterFabricShader(shirtMat, 0xe8e2d8);

  const jacketMat = makeMat(
    {
      color: 0x3b4858,
      map: atlas?.cotton.map ?? null,
      bumpMap: atlas?.cotton.bumpMap ?? null,
      bumpScale: 0.004,
      roughnessMap: atlas?.cotton.roughnessMap ?? null,
      roughness: 0.84,
      vertexColors: true,
      sheen: 0.24,
      sheenRoughness: 0.84,
      side: THREE.DoubleSide,
    },
    lightweight,
  ) as THREE.MeshStandardMaterial;
  applyCharacterFabricShader(jacketMat, 0x7a8898);

  const trimMat = makeMat(
    {
      color: 0x2d333c,
      roughness: 0.82,
    },
    lightweight,
  ) as THREE.MeshStandardMaterial;

  const trousersMat = makeMat(
    {
      color: 0x2f3844,
      map: atlas?.denim.map ?? null,
      bumpMap: atlas?.denim.bumpMap ?? null,
      bumpScale: 0.0045,
      roughnessMap: atlas?.denim.roughnessMap ?? null,
      roughness: 0.88,
      vertexColors: true,
      sheen: 0.20,
      sheenRoughness: 0.88,
    },
    lightweight,
  ) as THREE.MeshStandardMaterial;
  applyCharacterFabricShader(trousersMat, 0x6c7684);

  const accentMat = makeMat(
    {
      color: 0x2f435a,
      map: atlas?.cotton.map ?? null,
      roughness: 0.84,
      vertexColors: true,
      side: THREE.DoubleSide,
    },
    lightweight,
  ) as THREE.MeshStandardMaterial;

  const leatherMat = makeMat(
    {
      color: 0x3b281c,
      map: atlas?.leather.map ?? null,
      roughness: 0.50,
      vertexColors: true,
    },
    lightweight,
  ) as THREE.MeshStandardMaterial;

  const shoeUpperMat = makeMat(
    {
      color: 0xd0cec8,
      roughness: 0.62,
      vertexColors: true,
    },
    lightweight,
  ) as THREE.MeshStandardMaterial;

  const soleMat = makeMat({ color: 0xe6e2d8, roughness: 0.76 }, lightweight) as THREE.MeshStandardMaterial;
  const metalMat = makeMat({ color: 0xcab078, metalness: 0.86, roughness: 0.28 }, lightweight) as THREE.MeshStandardMaterial;

  const eyeMat = makeMat(
    {
      color: 0xffffff,
      map: atlas?.iris ?? null,
      roughness: 0.12,
      clearcoat: 0.75,
      clearcoatRoughness: 0.08,
      vertexColors: !atlas?.iris,
    },
    lightweight,
  ) as THREE.MeshStandardMaterial;

  const frameMat = makeMat({ color: 0x1e2024, metalness: 0.65, roughness: 0.34 }, lightweight) as THREE.MeshStandardMaterial;
  const lensMat = makeMat(
    {
      color: 0x181c22,
      roughness: 0.12,
      metalness: 0.15,
      transparent: true,
      opacity: 0.82,
    },
    lightweight,
  ) as THREE.MeshStandardMaterial;
  const bagMat = makeMat({ color: 0x8e7256, roughness: 0.80, vertexColors: true }, lightweight) as THREE.MeshStandardMaterial;

  const allMaterials: THREE.Material[] = [
    faceMat,
    bodySkinMat,
    hairMat,
    beardMat,
    shirtMat,
    jacketMat,
    trimMat,
    trousersMat,
    accentMat,
    leatherMat,
    shoeUpperMat,
    soleMat,
    metalMat,
    eyeMat,
    frameMat,
    lensMat,
    bagMat,
  ];

  const defWard = bank.male.wardrobes.bomber;

  const headAndTorsoMesh = bindSkinnedMesh(bank.male.core.headAndTorso, faceMat, skelRig);
  headAndTorsoMesh.name = "NpcHeadAndTorso";
  const armsAndLegsMesh = shareSkinnedMesh(bank.male.core.armsAndLegsLongSleeve, bodySkinMat, skelRig);
  armsAndLegsMesh.name = "NpcArmsAndLegs";
  const innerShirtMesh = shareSkinnedMesh(defWard.innerShirt!, shirtMat, skelRig);
  const outerGarmentMesh = shareSkinnedMesh(defWard.outerGarment, jacketMat, skelRig);
  const garmentTrimMesh = shareSkinnedMesh(defWard.trim ?? defWard.belt, trimMat, skelRig);
  const garmentHwMesh = shareSkinnedMesh(defWard.hardware ?? defWard.buckle, metalMat, skelRig);
  const trousersMesh = shareSkinnedMesh(defWard.trousers, trousersMat, skelRig);
  const beltMesh = shareSkinnedMesh(defWard.belt, leatherMat, skelRig);
  const buckleMesh = shareSkinnedMesh(defWard.buckle, metalMat, skelRig);
  const shoeUpperMesh = shareSkinnedMesh(bank.male.sneakers.upper, shoeUpperMat, skelRig);
  const shoeSoleMesh = shareSkinnedMesh(bank.male.sneakers.sole, soleMat, skelRig);
  const shoeLacesMesh = shareSkinnedMesh(bank.male.sneakers.laces, soleMat, skelRig);

  root.add(
    headAndTorsoMesh,
    armsAndLegsMesh,
    innerShirtMesh,
    outerGarmentMesh,
    garmentTrimMesh,
    garmentHwMesh,
    trousersMesh,
    beltMesh,
    buckleMesh,
    shoeUpperMesh,
    shoeSoleMesh,
    shoeLacesMesh,
  );

  const hairMesh = new THREE.Mesh(bank.male.core.hair.crop.crown!, hairMat);
  const ponytailGroup = new THREE.Group();
  ponytailGroup.position.set(0, 0.018, -m.headRadiusZ * 0.96);
  const ponytailMesh = new THREE.Mesh(bank.female.core.hair.ponytail.ponytail!, hairMat);
  ponytailGroup.add(ponytailMesh);

  const capCrownMesh = new THREE.Mesh(bank.male.core.hair.cap.capCrown!, accentMat);
  const capVisorMesh = new THREE.Mesh(bank.male.core.hair.cap.capVisor!, accentMat);
  const capStrapMesh = new THREE.Mesh(bank.male.core.hair.cap.capStrap!, leatherMat);
  const beardMesh = new THREE.Mesh(bank.beard, beardMat);

  const eyePos = recessedEyeOffset(m, false);
  const eyeL = new THREE.Mesh(bank.male.core.eyeball, eyeMat);
  eyeL.name = "EyeL";
  eyeL.position.copy(eyePos);
  const eyeR = new THREE.Mesh(bank.male.core.eyeball, eyeMat);
  eyeR.name = "EyeR";
  eyeR.position.set(-eyePos.x, eyePos.y, eyePos.z);

  const eyelidL = new THREE.Mesh(bank.male.core.upperLid, faceMat);
  eyelidL.position.copy(eyeL.position);
  eyelidL.rotation.x = 0.24;
  const eyelidR = new THREE.Mesh(bank.male.core.upperLid, faceMat);
  eyelidR.position.copy(eyeR.position);
  eyelidR.rotation.x = 0.24;

  const lowerLidL = new THREE.Mesh(bank.male.core.lowerLid, faceMat);
  lowerLidL.position.copy(eyeL.position);
  const lowerLidR = new THREE.Mesh(bank.male.core.lowerLid, faceMat);
  lowerLidR.position.copy(eyeR.position);

  const browL = new THREE.Mesh(bank.male.core.brow, hairMat);
  browL.position.set(eyePos.x + 0.002, eyePos.y + 0.015, eyePos.z - 0.0005);
  browL.rotation.z = -0.04;
  const browR = new THREE.Mesh(bank.male.core.brow, hairMat);
  browR.position.set(-eyePos.x - 0.002, eyePos.y + 0.015, eyePos.z - 0.0005);
  browR.scale.x = -1;
  browR.rotation.z = 0.04;

  const glassesFrameMesh = new THREE.Mesh(bank.eyewear.aviators.frame, frameMat);
  const glassesLensMesh = new THREE.Mesh(bank.eyewear.aviators.lens, lensMat);

  skelRig.head.add(
    hairMesh,
    ponytailGroup,
    capCrownMesh,
    capVisorMesh,
    capStrapMesh,
    beardMesh,
    eyeL,
    eyeR,
    eyelidL,
    eyelidR,
    lowerLidL,
    lowerLidR,
    browL,
    browR,
    glassesFrameMesh,
    glassesLensMesh,
  );

  const toteMesh = new THREE.Mesh(bank.toteBag, bagMat);
  skelRig.handL.add(toteMesh);

  const torsoAttachment = new THREE.Group();
  skelRig.chest.add(torsoAttachment);
  const headAttachment = new THREE.Group();
  skelRig.head.add(headAttachment);

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = !lightweight;
      mesh.receiveShadow = !lightweight;
    }
  });

  const contactShadow = createCharacterContactShadow(0.50, 0.44, 0.42);
  root.add(contactShadow.mesh);

  let boundId = -1;
  let boundFeminine = false;

  const bindPerson = (person: Pedestrian): void => {
    boundId = person.id;
    const profile = resolveNpcProfile(person);
    const fem = profile.feminine;
    const gBank = fem ? bank.female : bank.male;
    const ward = gBank.wardrobes[profile.archetype];

    if (fem !== boundFeminine) {
      updateHumanoidSkeletonMetrics(skelRig, m, fem);
      boundFeminine = fem;
      headAndTorsoMesh.geometry = gBank.core.headAndTorso;
      shoeUpperMesh.geometry = gBank.sneakers.upper;
      shoeSoleMesh.geometry = gBank.sneakers.sole;
      shoeLacesMesh.geometry = gBank.sneakers.laces;

      const ePos = recessedEyeOffset(m, fem);
      eyeL.position.copy(ePos);
      eyeR.position.set(-ePos.x, ePos.y, ePos.z);
      eyelidL.position.copy(eyeL.position);
      eyelidR.position.copy(eyeR.position);
      lowerLidL.position.copy(eyeL.position);
      lowerLidR.position.copy(eyeR.position);
      const browZ = ePos.z - (fem ? 0.005 : 0.0005);
      browL.position.set(ePos.x + 0.002, ePos.y + 0.015, browZ);
      browR.position.set(-ePos.x - 0.002, ePos.y + 0.015, browZ);
      ponytailGroup.position.set(0, 0.018, -m.headRadiusZ * (fem ? 0.92 : 0.96));
    } else {
      resetHumanoidSkeletonPose(skelRig, m, fem);
    }

    // Match limb skin coverage to sleeve length so sleeves & trousers NEVER clip bare skin
    armsAndLegsMesh.geometry =
      profile.archetype === "chic"
        ? gBank.core.armsAndLegsShortSleeve
        : gBank.core.armsAndLegsLongSleeve;

    outerGarmentMesh.geometry = ward.outerGarment;
    trousersMesh.geometry = ward.trousers;
    beltMesh.geometry = ward.belt;
    buckleMesh.geometry = ward.buckle;
    if (ward.innerShirt) {
      innerShirtMesh.geometry = ward.innerShirt;
      innerShirtMesh.visible = true;
    } else {
      innerShirtMesh.visible = false;
    }
    if (ward.trim) {
      garmentTrimMesh.geometry = ward.trim;
      garmentTrimMesh.visible = true;
    } else {
      garmentTrimMesh.visible = false;
    }
    if (ward.hardware) {
      garmentHwMesh.geometry = ward.hardware;
      garmentHwMesh.visible = true;
    } else {
      garmentHwMesh.visible = false;
    }

    const hasCap = profile.hairKind === "cap";
    const hasHair = profile.hairKind !== "bald";
    if (hasHair) {
      const hSet = gBank.core.hair[profile.hairKind as Exclude<typeof profile.hairKind, "bald">];
      hairMesh.geometry = hSet.crown!;
      if (hSet.ponytail) {
        ponytailMesh.geometry = hSet.ponytail;
        ponytailGroup.visible = true;
      } else {
        ponytailGroup.visible = false;
      }
      if (hasCap) {
        capCrownMesh.geometry = hSet.capCrown!;
        capVisorMesh.geometry = hSet.capVisor!;
        capStrapMesh.geometry = hSet.capStrap!;
      }
    } else {
      ponytailGroup.visible = false;
    }
    hairMesh.visible = hasHair;
    capCrownMesh.visible = hasCap;
    capVisorMesh.visible = hasCap;
    capStrapMesh.visible = hasCap;

    beardMesh.visible = !fem && profile.facialHair === "beard";

    if (profile.eyewear !== "none") {
      const ew = bank.eyewear[profile.eyewear];
      glassesFrameMesh.geometry = ew.frame;
      glassesLensMesh.geometry = ew.lens;
      glassesFrameMesh.visible = true;
      glassesLensMesh.visible = true;
    } else {
      glassesFrameMesh.visible = false;
      glassesLensMesh.visible = false;
    }

    toteMesh.visible = person.outfit.bag !== "none";

    faceMat.color.set(person.outfit.skin);
    const targetFace = fem
      ? (atlas?.faceFemale ?? null)
      : profile.facialHair === "stubble" || profile.facialHair === "beard"
        ? (atlas?.faceStubble ?? null)
        : (atlas?.faceClean ?? null);
    if (faceMat.map !== targetFace) {
      faceMat.map = targetFace;
      faceMat.needsUpdate = true;
    }
    bodySkinMat.color.set(person.outfit.skin).multiplyScalar(0.99);
    hairMat.color.set(person.outfit.hair);
    beardMat.color.set(person.outfit.hair).multiplyScalar(0.94);
    shirtMat.color.set(person.outfit.shirt);
    jacketMat.color.set(person.outfit.coat ?? person.outfit.shirt);
    trimMat.color.set(person.outfit.coat ?? person.outfit.shirt).multiplyScalar(0.78);
    trousersMat.color.set(person.outfit.trousers);
    shoeUpperMat.color.set(person.outfit.shoes);
    accentMat.color.set(profile.accentColor);

    const wScale = person.build * (fem ? 0.95 : 1.0);
    const hScale = person.height / NPC_BASE.height;
    root.scale.set(wScale, hScale, wScale);
    rig.isFeminine = fem;
    rig.personId = boundId;
  };

  const applyPose = (pose: NpcPose): void => {
    skelRig.pelvis.position.set(pose.pelvisX, pose.pelvisY, 0);
    skelRig.pelvis.rotation.set(0, pose.pelvisYaw, pose.pelvisRoll);
    skelRig.spine.rotation.set(pose.torsoPitch * 0.45, pose.torsoYaw * 0.45, pose.torsoRoll * 0.45);
    skelRig.chest.rotation.set(pose.torsoPitch * 0.55, pose.torsoYaw * 0.55, pose.torsoRoll * 0.55);
    skelRig.chest.scale.set(pose.breathScale, 1, pose.breathScale);
    skelRig.neck.rotation.set(pose.headPitch * 0.35, pose.headYaw * 0.35, 0);
    skelRig.head.rotation.set(pose.headPitch * 0.65, pose.headYaw * 0.65, 0);

    const lidRot = 0.24 + pose.blink * 0.85;
    eyelidL.rotation.x = lidRot;
    eyelidR.rotation.x = lidRot;
    ponytailGroup.rotation.set(pose.ponytailPitch, 0, pose.ponytailRoll);

    skelRig.clavicleL.rotation.set(0, 0, pose.leftArm.upperZ * 0.14);
    skelRig.clavicleR.rotation.set(0, 0, pose.rightArm.upperZ * 0.14);

    skelRig.upperArmL.rotation.set(pose.leftArm.upperX, 0, pose.leftArm.upperZ * 0.86);
    skelRig.forearmL.rotation.set(pose.leftArm.lowerX, 0, 0);
    skelRig.handL.rotation.set(pose.leftArm.endX, 0, pose.leftArm.endZ);

    skelRig.upperArmR.rotation.set(pose.rightArm.upperX, 0, pose.rightArm.upperZ * 0.86);
    skelRig.forearmR.rotation.set(pose.rightArm.lowerX, 0, 0);
    skelRig.handR.rotation.set(pose.rightArm.endX, 0, pose.rightArm.endZ);

    skelRig.thighL.rotation.set(pose.leftLeg.hipX, 0, pose.leftLeg.hipZ);
    skelRig.shinL.rotation.set(pose.leftLeg.kneeX, 0, 0);
    skelRig.footL.rotation.set(pose.leftLeg.ankleX, 0, 0);

    skelRig.thighR.rotation.set(pose.rightLeg.hipX, 0, pose.rightLeg.hipZ);
    skelRig.shinR.rotation.set(pose.rightLeg.kneeX, 0, 0);
    skelRig.footR.rotation.set(pose.rightLeg.ankleX, 0, 0);
  };

  const setRain = (rain: boolean): void => {
    faceMat.roughness = rain ? 0.44 : 0.74;
    bodySkinMat.roughness = rain ? 0.44 : 0.76;
    hairMat.roughness = rain ? 0.42 : 0.68;
    jacketMat.roughness = rain ? 0.54 : 0.84;
    trousersMat.roughness = rain ? 0.56 : 0.88;
  };

  const setInteriorFill = (hex: number, intensity: number): void => {
    faceMat.emissive.setHex(0);
    faceMat.emissiveIntensity = 0;
    bodySkinMat.emissive.setHex(0);
    bodySkinMat.emissiveIntensity = 0;
    const clothBounce = Math.min(0.05, intensity * 0.25);
    for (const mat of [shirtMat, jacketMat, trousersMat, trimMat]) {
      mat.emissive.setHex(hex);
      mat.emissiveIntensity = clothBounce;
    }
  };

  const update = (
    person: Pedestrian,
    gait: number,
    idleTime: number,
    waiting: boolean,
    wave: number,
    lookAtYaw: number,
    rain: boolean,
    socialGlance = 0,
  ): void => {
    if (boundId !== person.id) {
      bindPerson(person);
    }
    const profile = resolveNpcProfile(person);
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
      socialGlance,
    });
    applyPose(pose);
  };

  const dispose = (): void => {
    contactShadow.dispose();
    for (const mat of allMaterials) mat.dispose();
  };

  const rig: NpcRig = {
    root,
    personId: boundId,
    isFeminine: false,
    skeleton: skelRig.skeleton,
    attachments: {
      torso: torsoAttachment,
      head: headAttachment,
      leftHand: skelRig.handL,
      rightHand: skelRig.handR,
    },
    bindPerson,
    applyPose,
    setRain,
    setInteriorFill,
    update,
    dispose,
  };
  return rig;
}
