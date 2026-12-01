import * as THREE from "three";
import { buildCoreBodyGeometries } from "../characters/characterRigParts.ts";
import { createCharacterContactShadow } from "../characters/contactShadow.ts";
import {
  applyCharacterFabricShader,
  applyCharacterHairShader,
  applyCharacterSkinShader,
} from "../characters/characterShaders.ts";
import {
  bindSkinnedMesh,
  BONE_INDEX,
  createHumanoidSkeleton,
  HERO_ADULT_METRICS,
  shareSkinnedMesh,
  type HumanoidSkeletonRig,
} from "../characters/humanoidSkeleton.ts";
import {
  createSkinnedHeroClothing,
  createSkinnedSneakers,
} from "../characters/skinnedClothing.ts";
import {
  applyVertexTone,
  recessedEyeOffset,
} from "../characters/skinnedHeadAndBody.ts";
import type { HeroJointPose } from "./heroPose.ts";
import type { HeroTexturePack, TextureTriplet } from "./heroTextures.ts";

export interface HeroRig {
  root: THREE.Group;
  pelvis: THREE.Object3D;
  torso: THREE.Object3D;
  chest: THREE.Object3D;
  necklace: THREE.Mesh;
  neck: THREE.Object3D;
  head: THREE.Object3D;
  eyelidL: THREE.Mesh;
  eyelidR: THREE.Mesh;
  shoulderL: THREE.Object3D;
  elbowL: THREE.Object3D;
  wristL: THREE.Object3D;
  fingersL: THREE.Object3D;
  shoulderR: THREE.Object3D;
  elbowR: THREE.Object3D;
  wristR: THREE.Object3D;
  fingersR: THREE.Object3D;
  hipL: THREE.Object3D;
  kneeL: THREE.Object3D;
  ankleL: THREE.Object3D;
  hipR: THREE.Object3D;
  kneeR: THREE.Object3D;
  ankleR: THREE.Object3D;
  setRain: (rain: boolean) => void;
  applyPose: (pose: HeroJointPose) => void;
  dispose: () => void;
}

interface HeroGeoCache {
  headAndTorso: THREE.BufferGeometry;
  armsAndLegs: THREE.BufferGeometry;
  hairUnderCap: THREE.BufferGeometry;
  capCrown: THREE.BufferGeometry;
  capVisor: THREE.BufferGeometry;
  capStrap: THREE.BufferGeometry;
  tank: THREE.BufferGeometry;
  shorts: THREE.BufferGeometry;
  belt: THREE.BufferGeometry;
  buckle: THREE.BufferGeometry;
  sneakerUpper: THREE.BufferGeometry;
  sneakerSole: THREE.BufferGeometry;
  sneakerLaces: THREE.BufferGeometry;
  watch: THREE.BufferGeometry;
  necklace: THREE.BufferGeometry;
  eyeGeo: THREE.BufferGeometry;
  upperLidGeo: THREE.BufferGeometry;
  lowerLidGeo: THREE.BufferGeometry;
  browGeo: THREE.BufferGeometry;
}

let cachedHeroGeos: HeroGeoCache | null = null;

function assignSingleBoneSkin(geo: THREE.BufferGeometry, boneIndex: number): THREE.BufferGeometry {
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const si = new Uint16Array(pos.count * 4);
  const sw = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    si[i * 4] = boneIndex;
    sw[i * 4] = 1;
  }
  geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
  return geo;
}

function getHeroGeometries(): HeroGeoCache {
  if (cachedHeroGeos) return cachedHeroGeos;
  const m = HERO_ADULT_METRICS;

  const core = buildCoreBodyGeometries(m, false);
  const clothing = createSkinnedHeroClothing(m);
  const sneakers = createSkinnedSneakers(m, false);

  const wristY = m.shoulderY - m.upperArmLength - m.forearmLength;
  const watch = new THREE.CylinderGeometry(0.032, 0.032, 0.015, 14);
  watch.translate(m.shoulderHalfSpan, wristY + 0.018, 0);
  applyVertexTone(watch, () => 0.96);
  assignSingleBoneSkin(watch, BONE_INDEX.handL);

  const necklace = new THREE.TorusGeometry(0.072, 0.0024, 6, 22);
  necklace.rotateX(Math.PI * 0.42);
  necklace.translate(0, m.neckBaseY - 0.014, 0.028);
  assignSingleBoneSkin(necklace, BONE_INDEX.chest);

  cachedHeroGeos = {
    headAndTorso: core.headAndTorso,
    armsAndLegs: core.armsAndLegs,
    hairUnderCap: core.hair.cap.crown!,
    capCrown: core.hair.cap.capCrown!,
    capVisor: core.hair.cap.capVisor!,
    capStrap: core.hair.cap.capStrap!,
    tank: clothing.tank,
    shorts: clothing.shorts,
    belt: clothing.belt,
    buckle: clothing.buckle,
    sneakerUpper: sneakers.upper,
    sneakerSole: sneakers.sole,
    sneakerLaces: sneakers.laces,
    watch,
    necklace,
    eyeGeo: core.eyeball,
    upperLidGeo: core.upperLid,
    lowerLidGeo: core.lowerLid,
    browGeo: core.brow,
  };
  return cachedHeroGeos;
}

function applyTriplet(
  opts: THREE.MeshStandardMaterialParameters,
  t: TextureTriplet | undefined,
  lightweight: boolean,
  bumpScale: number,
): THREE.MeshStandardMaterialParameters {
  if (!t) return opts;
  opts.map = t.map;
  opts.roughnessMap = t.roughnessMap;
  if (!lightweight) {
    if (t.normalMap) {
      opts.normalMap = t.normalMap;
      opts.normalScale = new THREE.Vector2(0.45, 0.45);
    } else {
      opts.bumpMap = t.bumpMap;
      opts.bumpScale = bumpScale;
    }
  }
  return opts;
}

export function createHeroRig(
  textures: HeroTexturePack | null,
  options: boolean | { lightweight?: boolean } = false,
): HeroRig {
  const lightweight = typeof options === "boolean" ? options : (options.lightweight ?? false);
  const m = HERO_ADULT_METRICS;
  const geos = getHeroGeometries();
  const skelRig: HumanoidSkeletonRig = createHumanoidSkeleton(m, false);

  const root = new THREE.Group();
  root.name = "HeroRoot";
  root.add(skelRig.rootBone);

  const disposableMaterials: THREE.Material[] = [];

  const makeSkinMat = (
    triplet: TextureTriplet | undefined,
    useMap: boolean,
  ): THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial => {
    const params: THREE.MeshStandardMaterialParameters = {
      color: useMap && triplet ? 0xffffff : 0xd59a77,
      roughness: 0.78,
      metalness: 0.0,
      vertexColors: true,
    };
    if (useMap && triplet) {
      applyTriplet(params, triplet, lightweight, 0.0022);
    }
    const mat = lightweight
      ? new THREE.MeshStandardMaterial(params)
      : new THREE.MeshPhysicalMaterial({
          ...params,
          sheen: 0.14,
          sheenRoughness: 0.85,
          sheenColor: new THREE.Color(0xdf9f82),
        });
    applyCharacterSkinShader(mat);
    disposableMaterials.push(mat);
    return mat;
  };

  const headSkinMat = makeSkinMat(textures?.head, true);
  const bodySkinMat = makeSkinMat(textures?.bodySkin, true);

  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x261c16,
    roughness: 0.56,
    metalness: 0.04,
    vertexColors: true,
  });
  applyCharacterHairShader(hairMat);
  disposableMaterials.push(hairMat);

  const eyeMat = lightweight
    ? new THREE.MeshStandardMaterial({
        color: 0xe6e0d8,
        map: textures?.eyeball ?? null,
        roughness: 0.14,
        metalness: 0.0,
      })
    : new THREE.MeshPhysicalMaterial({
        color: 0xe6e0d8,
        map: textures?.eyeball ?? null,
        roughness: 0.14,
        metalness: 0.0,
        clearcoat: 0.75,
        clearcoatRoughness: 0.08,
      });
  disposableMaterials.push(eyeMat);

  const makeFabricMat = (
    baseColor: number,
    sheenColor: number,
    sheenAmt: number,
    triplet: TextureTriplet | undefined,
    bumpScale: number,
  ): THREE.MeshStandardMaterial => {
    const stdParams = applyTriplet(
      {
        color: triplet ? 0xffffff : baseColor,
        roughness: 0.88,
        metalness: 0.0,
        vertexColors: true,
      },
      triplet,
      lightweight,
      bumpScale,
    );
    const mat = lightweight
      ? new THREE.MeshStandardMaterial(stdParams)
      : new THREE.MeshPhysicalMaterial({
          ...stdParams,
          sheen: sheenAmt,
          sheenRoughness: 0.86,
          sheenColor: new THREE.Color(sheenColor),
        });
    applyCharacterFabricShader(mat, sheenColor);
    disposableMaterials.push(mat);
    return mat;
  };

  const tankMat = makeFabricMat(0x343940, 0x6d7582, 0.34, textures?.tank, 0.0055);
  const shortsMat = makeFabricMat(0x8b775b, 0xb8a488, 0.24, textures?.shorts, 0.006);
  const capMat = makeFabricMat(0x24344c, 0x526b8c, 0.26, textures?.cap, 0.0045);

  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x3b2619,
    roughness: 0.48,
    metalness: 0.06,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xd4b679,
    roughness: 0.24,
    metalness: 0.88,
  });
  const sneakerUpperMat = new THREE.MeshStandardMaterial(
    applyTriplet(
      {
        color: textures?.sneaker ? 0xffffff : 0xd2d4d8,
        roughness: 0.56,
        metalness: 0.04,
        vertexColors: true,
      },
      textures?.sneaker,
      lightweight,
      0.003,
    ),
  );
  const soleMat = new THREE.MeshStandardMaterial({
    color: 0xddd9d0,
    roughness: 0.72,
    metalness: 0.02,
  });
  const lacesMat = new THREE.MeshStandardMaterial({
    color: 0xd8d6d0,
    roughness: 0.78,
  });
  disposableMaterials.push(leatherMat, metalMat, sneakerUpperMat, soleMat, lacesMat);

  // Skinned body + clothing meshes bound to canonical 19-bone skeleton
  const headAndTorsoMesh = bindSkinnedMesh(geos.headAndTorso, headSkinMat, skelRig);
  headAndTorsoMesh.name = "HeroHeadAndTorso";
  root.add(headAndTorsoMesh);

  const armsAndLegsMesh = shareSkinnedMesh(geos.armsAndLegs, bodySkinMat, skelRig);
  armsAndLegsMesh.name = "HeroArmsAndLegs";
  root.add(armsAndLegsMesh);

  const tankMesh = shareSkinnedMesh(geos.tank, tankMat, skelRig);
  const shortsMesh = shareSkinnedMesh(geos.shorts, shortsMat, skelRig);
  const beltMesh = shareSkinnedMesh(geos.belt, leatherMat, skelRig);
  const buckleMesh = shareSkinnedMesh(geos.buckle, metalMat, skelRig);
  const sneakerUpperMesh = shareSkinnedMesh(geos.sneakerUpper, sneakerUpperMat, skelRig);
  const sneakerSoleMesh = shareSkinnedMesh(geos.sneakerSole, soleMat, skelRig);
  const sneakerLacesMesh = shareSkinnedMesh(geos.sneakerLaces, lacesMat, skelRig);
  const watchMesh = shareSkinnedMesh(geos.watch, metalMat, skelRig);
  const necklaceMesh = shareSkinnedMesh(geos.necklace, metalMat, skelRig);

  root.add(
    tankMesh,
    shortsMesh,
    beltMesh,
    buckleMesh,
    sneakerUpperMesh,
    sneakerSoleMesh,
    sneakerLacesMesh,
    watchMesh,
    necklaceMesh,
  );

  // Head-local hair, cap, and recessed eyes/eyelids/brows attached to skelRig.head
  const hairMesh = new THREE.Mesh(geos.hairUnderCap, hairMat);
  const capCrownMesh = new THREE.Mesh(geos.capCrown, capMat);
  const capVisorMesh = new THREE.Mesh(geos.capVisor, capMat);
  const capStrapMesh = new THREE.Mesh(geos.capStrap, leatherMat);

  const eyePos = recessedEyeOffset(m, false);
  const eyeL = new THREE.Mesh(geos.eyeGeo, eyeMat);
  eyeL.position.copy(eyePos);
  const eyeR = new THREE.Mesh(geos.eyeGeo, eyeMat);
  eyeR.position.set(-eyePos.x, eyePos.y, eyePos.z);

  const eyelidL = new THREE.Mesh(geos.upperLidGeo, headSkinMat);
  eyelidL.position.copy(eyeL.position);
  eyelidL.rotation.x = 0.24;
  const eyelidR = new THREE.Mesh(geos.upperLidGeo, headSkinMat);
  eyelidR.position.copy(eyeR.position);
  eyelidR.rotation.x = 0.24;

  const lowerLidL = new THREE.Mesh(geos.lowerLidGeo, headSkinMat);
  lowerLidL.position.copy(eyeL.position);
  const lowerLidR = new THREE.Mesh(geos.lowerLidGeo, headSkinMat);
  lowerLidR.position.copy(eyeR.position);

  const browL = new THREE.Mesh(geos.browGeo, hairMat);
  browL.position.set(eyePos.x + 0.002, eyePos.y + 0.015, eyePos.z - 0.0005);
  browL.rotation.z = -0.05;
  const browR = new THREE.Mesh(geos.browGeo, hairMat);
  browR.position.set(-eyePos.x - 0.002, eyePos.y + 0.015, eyePos.z - 0.0005);
  browR.scale.x = -1;
  browR.rotation.z = 0.05;

  skelRig.head.add(
    hairMesh,
    capCrownMesh,
    capVisorMesh,
    capStrapMesh,
    eyeL,
    eyeR,
    eyelidL,
    eyelidR,
    lowerLidL,
    lowerLidR,
    browL,
    browR,
  );

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      const micro = lightweight && (mesh === watchMesh || mesh === necklaceMesh || mesh === buckleMesh || mesh === sneakerLacesMesh);
      mesh.castShadow = !micro;
      mesh.receiveShadow = !micro;
    }
  });

  const contactShadow = createCharacterContactShadow(0.54, 0.48, 0.44);
  root.add(contactShadow.mesh);

  const fingersL = new THREE.Group();
  const fingersR = new THREE.Group();
  skelRig.handL.add(fingersL);
  skelRig.handR.add(fingersR);

  const baseHeadRough = headSkinMat.roughness;
  const baseBodyRough = bodySkinMat.roughness;
  const baseTankRough = tankMat.roughness;
  const baseShortsRough = shortsMat.roughness;

  const setRain = (rain: boolean): void => {
    headSkinMat.roughness = rain ? 0.42 : baseHeadRough;
    bodySkinMat.roughness = rain ? 0.42 : baseBodyRough;
    tankMat.roughness = rain ? 0.54 : baseTankRough;
    shortsMat.roughness = rain ? 0.56 : baseShortsRough;
  };

  const applyPose = (pose: HeroJointPose): void => {
    skelRig.pelvis.position.set(pose.pelvisX, pose.pelvisY, 0);
    skelRig.pelvis.rotation.set(0, pose.pelvisYaw, pose.pelvisRoll);
    skelRig.spine.rotation.set(pose.torsoPitch * 0.45, pose.torsoYaw * 0.45, pose.torsoRoll * 0.45);
    skelRig.chest.rotation.set(pose.torsoPitch * 0.55, pose.torsoYaw * 0.55, pose.torsoRoll * 0.55);
    skelRig.chest.scale.set(pose.breathScale, 1, pose.breathScale);
    skelRig.neck.rotation.set(pose.neckPitch, pose.neckYaw, 0);
    skelRig.head.rotation.set(pose.headPitch, pose.headYaw, 0);

    const lidRot = 0.24 + pose.blink * 0.85;
    eyelidL.rotation.x = lidRot;
    eyelidR.rotation.x = lidRot;

    skelRig.clavicleL.rotation.set(0, pose.leftArm.upperY * 0.18, pose.leftArm.upperZ * 0.15);
    skelRig.clavicleR.rotation.set(0, pose.rightArm.upperY * 0.18, pose.rightArm.upperZ * 0.15);

    skelRig.upperArmL.rotation.set(pose.leftArm.upperX, pose.leftArm.upperY * 0.82, pose.leftArm.upperZ * 0.85);
    skelRig.forearmL.rotation.set(pose.leftArm.lowerX, 0, 0);
    skelRig.handL.rotation.set(pose.leftArm.endX, pose.leftArm.endY, pose.leftArm.endZ);

    skelRig.upperArmR.rotation.set(pose.rightArm.upperX, pose.rightArm.upperY * 0.82, pose.rightArm.upperZ * 0.85);
    skelRig.forearmR.rotation.set(pose.rightArm.lowerX, 0, 0);
    skelRig.handR.rotation.set(pose.rightArm.endX, pose.rightArm.endY, pose.rightArm.endZ);

    skelRig.thighL.rotation.set(pose.leftLeg.hipX, pose.leftLeg.hipY, pose.leftLeg.hipZ);
    skelRig.shinL.rotation.set(pose.leftLeg.kneeX, 0, 0);
    skelRig.footL.rotation.set(pose.leftLeg.ankleX, 0, 0);

    skelRig.thighR.rotation.set(pose.rightLeg.hipX, pose.rightLeg.hipY, pose.rightLeg.hipZ);
    skelRig.shinR.rotation.set(pose.rightLeg.kneeX, 0, 0);
    skelRig.footR.rotation.set(pose.rightLeg.ankleX, 0, 0);
  };

  const dispose = (): void => {
    contactShadow.dispose();
    for (const mat of disposableMaterials) mat.dispose();
  };

  return {
    root,
    pelvis: skelRig.pelvis,
    torso: skelRig.spine,
    chest: skelRig.chest,
    necklace: necklaceMesh,
    neck: skelRig.neck,
    head: skelRig.head,
    eyelidL,
    eyelidR,
    shoulderL: skelRig.upperArmL,
    elbowL: skelRig.forearmL,
    wristL: skelRig.handL,
    fingersL,
    shoulderR: skelRig.upperArmR,
    elbowR: skelRig.forearmR,
    wristR: skelRig.handR,
    fingersR,
    hipL: skelRig.thighL,
    kneeL: skelRig.shinL,
    ankleL: skelRig.footL,
    hipR: skelRig.thighR,
    kneeR: skelRig.shinR,
    ankleR: skelRig.footR,
    setRain,
    applyPose,
    dispose,
  };
}
