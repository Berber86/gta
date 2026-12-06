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
  createHumanoidSkeleton,
  HERO_ADULT_METRICS,
  shareSkinnedMesh,
  type HumanoidSkeletonRig,
} from "../characters/humanoidSkeleton.ts";
import {
  createSkinnedHeroClothing,
  createSkinnedSneakers,
} from "../characters/skinnedClothing.ts";
import { buildSculptedHeroHeadGeometry, HERO_EYE_CENTER } from "./heroSculpt.ts";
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
  sculptedHead: THREE.BufferGeometry;
  armsAndLegs: THREE.BufferGeometry;
  hairUnderCap: THREE.BufferGeometry;
  capCrown: THREE.BufferGeometry;
  capVisor: THREE.BufferGeometry;
  capStrap: THREE.BufferGeometry;
  tank: THREE.BufferGeometry;
  shorts: THREE.BufferGeometry;
  belt: THREE.BufferGeometry;
  buckle: THREE.BufferGeometry;
  socks: THREE.BufferGeometry;
  sneakerUpper: THREE.BufferGeometry;
  sneakerSole: THREE.BufferGeometry;
  sneakerLaces: THREE.BufferGeometry;
  watch: THREE.BufferGeometry;
  wristCord: THREE.BufferGeometry;
  necklace: THREE.BufferGeometry;
  eyeGeo: THREE.BufferGeometry;
  upperLidGeo: THREE.BufferGeometry;
  lowerLidGeo: THREE.BufferGeometry;
  browGeo: THREE.BufferGeometry;
}

let cachedHeroGeos: HeroGeoCache | null = null;

function getHeroGeos(): HeroGeoCache {
  if (cachedHeroGeos) return cachedHeroGeos;
  const m = HERO_ADULT_METRICS;
  const core = buildCoreBodyGeometries(m, false, "tank", false);
  const cloth = createSkinnedHeroClothing(m);
  const shoes = createSkinnedSneakers(m, false);
  const capHair = core.hair.cap;
  const heroEye = core.eyeball.clone();
  heroEye.scale(1.12, 1.12, 1.12);
  const heroUpperLid = core.upperLid.clone();
  heroUpperLid.scale(1.12, 1.12, 1.12);
  const heroLowerLid = core.lowerLid.clone();
  heroLowerLid.scale(1.12, 1.12, 1.12);

  cachedHeroGeos = {
    headAndTorso: core.headAndTorso,
    sculptedHead: buildSculptedHeroHeadGeometry(),
    armsAndLegs: core.armsAndLegs,
    hairUnderCap: capHair.crown!,
    capCrown: capHair.capCrown!,
    capVisor: capHair.capVisor!,
    capStrap: capHair.capStrap!,
    tank: cloth.tank,
    shorts: cloth.shorts,
    belt: cloth.belt,
    buckle: cloth.buckle,
    socks: cloth.socks,
    sneakerUpper: shoes.upper,
    sneakerSole: shoes.sole,
    sneakerLaces: shoes.laces,
    watch: cloth.watch,
    wristCord: cloth.wristCord,
    necklace: cloth.necklace,
    eyeGeo: heroEye,
    upperLidGeo: heroUpperLid,
    lowerLidGeo: heroLowerLid,
    browGeo: core.brow,
  };
  return cachedHeroGeos;
}

function applyTriplet(
  params: THREE.MeshStandardMaterialParameters,
  triplet: TextureTriplet | undefined,
  lightweight: boolean,
  bumpScale: number,
): THREE.MeshStandardMaterialParameters {
  if (!triplet) return params;
  params.map = triplet.map;
  params.roughnessMap = triplet.roughnessMap;
  if (!lightweight) {
    if (triplet.normalMap) {
      params.normalMap = triplet.normalMap;
      params.normalScale = new THREE.Vector2(0.24, 0.24);
    } else {
      params.bumpMap = triplet.bumpMap;
      params.bumpScale = bumpScale;
    }
  }
  return params;
}

export interface HeroRigOptions {
  lightweight?: boolean;
}

export function createHeroRig(
  textures: HeroTexturePack | null = null,
  options: HeroRigOptions = {},
): HeroRig {
  const lightweight = options.lightweight ?? false;
  const m = HERO_ADULT_METRICS;
  const geos = getHeroGeos();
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
      color: useMap && triplet ? 0xffffff : 0xd69d7a,
      roughness: 0.66,
      metalness: 0.0,
      vertexColors: true,
    };
    if (useMap && triplet) {
      applyTriplet(params, triplet, lightweight, 0.002);
      if (!lightweight) params.normalScale = new THREE.Vector2(0.13, 0.13);
    }
    const mat = lightweight
      ? new THREE.MeshStandardMaterial(params)
      : new THREE.MeshPhysicalMaterial({
          ...params,
          sheen: 0.08,
          sheenRoughness: 0.86,
          sheenColor: new THREE.Color(0xdca288),
        });
    applyCharacterSkinShader(mat);
    disposableMaterials.push(mat);
    return mat;
  };

  const headSkinMat = makeSkinMat(textures?.head, true);
  const bodySkinMat = makeSkinMat(textures?.bodySkin, true);

  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x2e2017,
    roughness: 0.68,
    metalness: 0.03,
    vertexColors: true,
  });
  applyCharacterHairShader(hairMat);
  disposableMaterials.push(hairMat);

  const browMat = new THREE.MeshStandardMaterial({
    color: 0x38271a,
    roughness: 0.78,
    metalness: 0.0,
    vertexColors: true,
  });
  disposableMaterials.push(browMat);

  const eyeMat = lightweight
    ? new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures?.eyeball ?? null,
        roughness: 0.12,
        metalness: 0.0,
        vertexColors: !textures?.eyeball,
      })
    : new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: textures?.eyeball ?? null,
        roughness: 0.12,
        metalness: 0.0,
        clearcoat: 0.78,
        clearcoatRoughness: 0.07,
        vertexColors: !textures?.eyeball,
      });
  disposableMaterials.push(eyeMat);

  const makeFabricMat = (
    baseColor: number,
    sheenColor: number,
    sheenAmt: number,
    triplet: TextureTriplet | undefined,
    bumpScale: number,
    doubleSided = false,
  ): THREE.MeshStandardMaterial => {
    const stdParams = applyTriplet(
      {
        color: triplet ? 0xffffff : baseColor,
        roughness: 0.88,
        metalness: 0.0,
        vertexColors: true,
        side: doubleSided ? THREE.DoubleSide : THREE.FrontSide,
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

  // Off-white / cream ribbed tank, weathered olive-drab cargo shorts, sun-faded khaki-taupe cap matching images.jpg!
  const tankMat = makeFabricMat(0xeae5d9, 0xf6f3ea, 0.24, textures?.tank, 0.004, true);
  const shortsMat = makeFabricMat(0x4b553d, 0x677256, 0.22, textures?.shorts, 0.005);
  const capMat = makeFabricMat(0x625142, 0x7b6a59, 0.22, textures?.cap, 0.004, true);

  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x332419,
    roughness: 0.50,
    metalness: 0.08,
    vertexColors: true,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xc8ccd2,
    roughness: 0.26,
    metalness: 0.86,
  });
  const sneakerUpperMat = new THREE.MeshStandardMaterial(
    applyTriplet(
      {
        color: textures?.sneaker ? 0xffffff : 0x464b47,
        roughness: 0.62,
        metalness: 0.04,
        vertexColors: true,
      },
      textures?.sneaker,
      lightweight,
      0.003,
    ),
  );
  const soleMat = new THREE.MeshStandardMaterial({
    color: 0xe6e2d8,
    roughness: 0.72,
    metalness: 0.02,
  });
  const lacesMat = new THREE.MeshStandardMaterial({
    color: 0xeae7de,
    roughness: 0.78,
  });
  disposableMaterials.push(leatherMat, metalMat, sneakerUpperMat, soleMat, lacesMat);

  const headAndTorsoMesh = bindSkinnedMesh(geos.headAndTorso, headSkinMat, skelRig);
  headAndTorsoMesh.name = "HeroHeadAndTorso";
  root.add(headAndTorsoMesh);

  const sculptedHeadMesh = new THREE.Mesh(geos.sculptedHead, headSkinMat);
  sculptedHeadMesh.name = "HeroSculptedHead";
  skelRig.head.add(sculptedHeadMesh);

  const armsAndLegsMesh = shareSkinnedMesh(geos.armsAndLegs, bodySkinMat, skelRig);
  armsAndLegsMesh.name = "HeroArmsAndLegs";
  root.add(armsAndLegsMesh);

  const tankMesh = shareSkinnedMesh(geos.tank, tankMat, skelRig);
  tankMesh.name = "HeroTank";
  const shortsMesh = shareSkinnedMesh(geos.shorts, shortsMat, skelRig);
  shortsMesh.name = "HeroShorts";
  const beltMesh = shareSkinnedMesh(geos.belt, leatherMat, skelRig);
  const buckleMesh = shareSkinnedMesh(geos.buckle, metalMat, skelRig);
  const socksMesh = shareSkinnedMesh(geos.socks, tankMat, skelRig);
  const sneakerUpperMesh = shareSkinnedMesh(geos.sneakerUpper, sneakerUpperMat, skelRig);
  const sneakerSoleMesh = shareSkinnedMesh(geos.sneakerSole, soleMat, skelRig);
  const sneakerLacesMesh = shareSkinnedMesh(geos.sneakerLaces, lacesMat, skelRig);
  const watchMesh = shareSkinnedMesh(geos.watch, metalMat, skelRig);
  const wristCordMesh = shareSkinnedMesh(geos.wristCord, leatherMat, skelRig);
  const necklaceMesh = shareSkinnedMesh(geos.necklace, metalMat, skelRig);

  root.add(
    tankMesh,
    shortsMesh,
    beltMesh,
    buckleMesh,
    socksMesh,
    sneakerUpperMesh,
    sneakerSoleMesh,
    sneakerLacesMesh,
    watchMesh,
    wristCordMesh,
    necklaceMesh,
  );

  const hairMesh = new THREE.Mesh(geos.hairUnderCap, hairMat);
  const capCrownMesh = new THREE.Mesh(geos.capCrown, capMat);
  const capVisorMesh = new THREE.Mesh(geos.capVisor, capMat);
  const capStrapMesh = new THREE.Mesh(geos.capStrap, leatherMat);

  const eyePos = HERO_EYE_CENTER.clone();
  const eyeL = new THREE.Mesh(geos.eyeGeo, eyeMat);
  eyeL.name = "EyeL";
  eyeL.position.copy(eyePos);
  const eyeR = new THREE.Mesh(geos.eyeGeo, eyeMat);
  eyeR.name = "EyeR";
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

  const browL = new THREE.Mesh(geos.browGeo, browMat);
  browL.position.set(eyePos.x + 0.002, eyePos.y + 0.0175, eyePos.z + 0.002);
  browL.rotation.z = -0.04;
  const browR = new THREE.Mesh(geos.browGeo, browMat);
  browR.position.set(-eyePos.x - 0.002, eyePos.y + 0.0175, eyePos.z + 0.002);
  browR.scale.x = -1;
  browR.rotation.z = 0.04;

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
      const micro =
        lightweight &&
        (mesh === watchMesh || mesh === wristCordMesh || mesh === necklaceMesh || mesh === buckleMesh || mesh === sneakerLacesMesh);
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
    tankMat.roughness = rain ? 0.56 : baseTankRough;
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
