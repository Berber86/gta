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
  NPC_ADULT_METRICS,
  shareSkinnedMesh,
} from "../characters/humanoidSkeleton.ts";
import {
  createKnitBeanieGeometry,
  createSkinnedApronOverlay,
  createSkinnedNpcWardrobe,
  createSkinnedSneakers,
} from "../characters/skinnedClothing.ts";
import {
  mergeSkinnedParts,
  recessedEyeOffset,
} from "../characters/skinnedHeadAndBody.ts";
import type { NpcTextureAtlas } from "../cityLife/npcTextures.ts";

export interface BaristaRig {
  root: THREE.Group;
  head: THREE.Object3D;
  chest: THREE.Object3D;
  eyelidL: THREE.Mesh;
  eyelidR: THREE.Mesh;
  upperArmL: THREE.Object3D;
  lowerArmL: THREE.Object3D;
  upperArmR: THREE.Object3D;
  lowerArmR: THREE.Object3D;
  update: (elapsed: number, lookTarget: THREE.Vector3 | null) => void;
  dispose: () => void;
}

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
  const merged = mergeSkinnedParts([body, rim, spout, handle]);
  body.dispose();
  rim.dispose();
  spout.dispose();
  handle.dispose();
  return merged;
}

export function createBaristaRig(atlas: NpcTextureAtlas | null, lightweight = false): BaristaRig {
  const m = NPC_ADULT_METRICS;
  const skelRig = createHumanoidSkeleton(m, false);

  const core = buildCoreBodyGeometries(m, false, "sleeved");
  const wardrobe = createSkinnedNpcWardrobe(m, "bomber", false);
  const sneakers = createSkinnedSneakers(m, false);
  const apron = createSkinnedApronOverlay(m, false);
  const beanie = createKnitBeanieGeometry(m);
  const pitcherGeo = createMilkPitcherGeometry();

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
    color: 0xd69d7b,
    map: atlas?.faceStubble ?? null,
    normalMap: lightweight ? null : (atlas?.skinNormal ?? null),
    normalScale: new THREE.Vector2(0.24, 0.24),
    roughnessMap: atlas?.skinRoughness ?? null,
    roughness: 0.74,
    vertexColors: true,
    sheen: 0.10,
    sheenRoughness: 0.86,
    sheenColor: new THREE.Color(0xdf9f82),
  }) as THREE.MeshStandardMaterial;
  applyCharacterSkinShader(faceMat);

  const skinMat = makeMat({
    color: 0xd69d7b,
    normalMap: lightweight ? null : (atlas?.skinNormal ?? null),
    normalScale: new THREE.Vector2(0.22, 0.22),
    roughnessMap: atlas?.skinRoughness ?? null,
    roughness: 0.76,
    vertexColors: true,
    sheen: 0.10,
    sheenRoughness: 0.86,
    sheenColor: new THREE.Color(0xdf9f82),
  }) as THREE.MeshStandardMaterial;
  applyCharacterSkinShader(skinMat);

  const hairMat = makeMat({
    color: 0x3b2a1f,
    map: atlas?.hair.map ?? null,
    bumpMap: atlas?.hair.bumpMap ?? null,
    bumpScale: 0.0022,
    roughnessMap: atlas?.hair.roughnessMap ?? null,
    roughness: 0.68,
    vertexColors: true,
  }) as THREE.MeshStandardMaterial;
  applyCharacterHairShader(hairMat);

  const shirtMat = makeMat({
    color: 0xeae3d2,
    map: atlas?.cotton.map ?? null,
    bumpMap: atlas?.cotton.bumpMap ?? null,
    bumpScale: 0.003,
    roughnessMap: atlas?.cotton.roughnessMap ?? null,
    roughness: 0.88,
    vertexColors: true,
    sheen: 0.22,
    sheenRoughness: 0.86,
  }) as THREE.MeshStandardMaterial;
  applyCharacterFabricShader(shirtMat, 0xeee8d8);

  const overshirtMat = makeMat({
    color: 0x4b5848,
    map: atlas?.cotton.map ?? null,
    bumpMap: atlas?.cotton.bumpMap ?? null,
    bumpScale: 0.0035,
    roughnessMap: atlas?.cotton.roughnessMap ?? null,
    roughness: 0.86,
    vertexColors: true,
    sheen: 0.22,
    sheenRoughness: 0.86,
    side: THREE.DoubleSide,
  }) as THREE.MeshStandardMaterial;
  applyCharacterFabricShader(overshirtMat, 0x73826e);

  const apronMat = makeMat({
    color: 0x2c4a3c,
    map: atlas?.cotton.map ?? null,
    bumpMap: atlas?.cotton.bumpMap ?? null,
    bumpScale: 0.004,
    roughnessMap: atlas?.cotton.roughnessMap ?? null,
    roughness: 0.84,
    vertexColors: true,
    sheen: 0.22,
    sheenRoughness: 0.84,
    side: THREE.DoubleSide,
  }) as THREE.MeshStandardMaterial;
  applyCharacterFabricShader(apronMat, 0x5c7c6c);

  const towelMat = makeMat({
    color: 0xf1ebe0,
    map: atlas?.cotton.map ?? null,
    roughness: 0.90,
    side: THREE.DoubleSide,
  }) as THREE.MeshStandardMaterial;

  const capMat = makeMat({
    color: 0x2c4a3c,
    map: atlas?.cotton.map ?? null,
    roughness: 0.84,
    vertexColors: true,
    side: THREE.DoubleSide,
  }) as THREE.MeshStandardMaterial;
  applyCharacterFabricShader(capMat, 0x5c7c6c);

  const trouserMat = makeMat({
    color: 0x32373d,
    map: atlas?.denim.map ?? null,
    roughness: 0.88,
    vertexColors: true,
  }) as THREE.MeshStandardMaterial;
  applyCharacterFabricShader(trouserMat, 0x707884);

  const leatherMat = makeMat({
    color: 0x6b452a,
    map: atlas?.leather.map ?? null,
    roughness: 0.48,
  }) as THREE.MeshStandardMaterial;
  const brassMat = makeMat({ color: 0xc8a258, metalness: 0.88, roughness: 0.26 }) as THREE.MeshStandardMaterial;
  const steelMat = makeMat({ color: 0xcfd6db, metalness: 0.90, roughness: 0.22 }) as THREE.MeshStandardMaterial;
  const shoeMat = makeMat({ color: 0x24272a, roughness: 0.62, vertexColors: true }) as THREE.MeshStandardMaterial;
  const soleMat = makeMat({ color: 0xe6e2d8, roughness: 0.75 }) as THREE.MeshStandardMaterial;
  const eyeMat = makeMat({
    color: 0xffffff,
    map: atlas?.iris ?? null,
    roughness: 0.12,
    clearcoat: 0.75,
    clearcoatRoughness: 0.08,
    vertexColors: !atlas?.iris,
  }) as THREE.MeshStandardMaterial;

  const materials: THREE.Material[] = [
    faceMat,
    skinMat,
    hairMat,
    shirtMat,
    overshirtMat,
    apronMat,
    towelMat,
    capMat,
    trouserMat,
    leatherMat,
    brassMat,
    steelMat,
    shoeMat,
    soleMat,
    eyeMat,
  ];

  const root = new THREE.Group();
  root.name = "HeroBaristaRoot";
  root.add(skelRig.rootBone);

  const headAndTorsoMesh = bindSkinnedMesh(core.headAndTorso, faceMat, skelRig);
  // Long-sleeve limb skin so barista's jacket sleeves NEVER clip bare upper/forearm skin
  const armsAndLegsMesh = shareSkinnedMesh(core.armsAndLegsLongSleeve, skinMat, skelRig);
  const innerShirtMesh = shareSkinnedMesh(wardrobe.innerShirt!, shirtMat, skelRig);
  const outerShirtMesh = shareSkinnedMesh(wardrobe.outerGarment, overshirtMat, skelRig);
  const collarTrimMesh = shareSkinnedMesh(wardrobe.trim!, overshirtMat, skelRig);
  const trousersMesh = shareSkinnedMesh(wardrobe.trousers, trouserMat, skelRig);
  const beltMesh = shareSkinnedMesh(wardrobe.belt, leatherMat, skelRig);
  const buckleMesh = shareSkinnedMesh(wardrobe.buckle, brassMat, skelRig);
  const shoeUpperMesh = shareSkinnedMesh(sneakers.upper, shoeMat, skelRig);
  const shoeSoleMesh = shareSkinnedMesh(sneakers.sole, soleMat, skelRig);
  const shoeLacesMesh = shareSkinnedMesh(sneakers.laces, soleMat, skelRig);
  const apronMesh = shareSkinnedMesh(apron.apron, apronMat, skelRig);
  const apronStrapsMesh = shareSkinnedMesh(apron.straps, leatherMat, skelRig);
  const apronHwMesh = shareSkinnedMesh(apron.hardware, brassMat, skelRig);
  const apronTowelMesh = shareSkinnedMesh(apron.towel, towelMat, skelRig);

  root.add(
    headAndTorsoMesh,
    armsAndLegsMesh,
    innerShirtMesh,
    outerShirtMesh,
    collarTrimMesh,
    trousersMesh,
    beltMesh,
    buckleMesh,
    shoeUpperMesh,
    shoeSoleMesh,
    shoeLacesMesh,
    apronMesh,
    apronStrapsMesh,
    apronHwMesh,
    apronTowelMesh,
  );

  const capHair = core.hair.cap;
  const hairMesh = new THREE.Mesh(capHair.crown!, hairMat);
  const beanieCrownMesh = new THREE.Mesh(beanie.crown, capMat);
  const beanieCuffMesh = new THREE.Mesh(beanie.cuff, capMat);

  const eyePos = recessedEyeOffset(m, false);
  const eyeL = new THREE.Mesh(core.eyeball, eyeMat);
  eyeL.position.copy(eyePos);
  const eyeR = new THREE.Mesh(core.eyeball, eyeMat);
  eyeR.position.set(-eyePos.x, eyePos.y, eyePos.z);

  const eyelidL = new THREE.Mesh(core.upperLid, faceMat);
  eyelidL.position.copy(eyeL.position);
  eyelidL.rotation.x = 0.24;
  const eyelidR = new THREE.Mesh(core.upperLid, faceMat);
  eyelidR.position.copy(eyeR.position);
  eyelidR.rotation.x = 0.24;

  const lowerLidL = new THREE.Mesh(core.lowerLid, faceMat);
  lowerLidL.position.copy(eyeL.position);
  const lowerLidR = new THREE.Mesh(core.lowerLid, faceMat);
  lowerLidR.position.copy(eyeR.position);

  const browL = new THREE.Mesh(core.brow, hairMat);
  browL.position.set(eyePos.x + 0.002, eyePos.y + 0.015, eyePos.z + 0.0015);
  browL.rotation.z = -0.04;
  const browR = new THREE.Mesh(core.brow, hairMat);
  browR.position.set(-eyePos.x - 0.002, eyePos.y + 0.015, eyePos.z + 0.0015);
  browR.scale.x = -1;
  browR.rotation.z = 0.04;

  skelRig.head.add(
    hairMesh,
    beanieCrownMesh,
    beanieCuffMesh,
    eyeL,
    eyeR,
    eyelidL,
    eyelidR,
    lowerLidL,
    lowerLidR,
    browL,
    browR,
  );

  const pitcherMesh = new THREE.Mesh(pitcherGeo, steelMat);
  skelRig.handR.add(pitcherMesh);

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = !lightweight;
      mesh.receiveShadow = !lightweight;
    }
  });

  const contactShadow = createCharacterContactShadow(0.52, 0.46, 0.46);
  root.add(contactShadow.mesh);

  const worldPos = new THREE.Vector3();
  const baseYaw = { value: 0 };

  const update = (elapsed: number, lookTarget: THREE.Vector3 | null) => {
    const breath = Math.sin(elapsed * 1.9);
    skelRig.chest.scale.set(1 + breath * 0.008, 1, 1 + breath * 0.012);
    skelRig.chest.rotation.x = 0.02 + breath * 0.008;
    skelRig.pelvis.rotation.z = Math.sin(elapsed * 0.65) * 0.015;

    skelRig.upperArmL.rotation.set(-0.28 + Math.sin(elapsed * 1.1) * 0.03, 0.14, 0.16);
    skelRig.forearmL.rotation.set(-0.88 + Math.sin(elapsed * 1.3) * 0.04, 0, -0.08);
    skelRig.handL.rotation.set(-0.1, 0.15, 0);

    const swirl = Math.sin(elapsed * 2.1);
    skelRig.upperArmR.rotation.set(-0.34 + Math.cos(elapsed * 0.9) * 0.03, -0.14, -0.14);
    skelRig.forearmR.rotation.set(-1.02 + swirl * 0.05, 0, 0.10);
    skelRig.handR.rotation.set(0.08, -0.10, swirl * 0.16);

    const cycle = elapsed % 3.8;
    const blink = cycle > 3.65 ? Math.sin(((cycle - 3.65) / 0.15) * Math.PI) : 0;
    const lidRot = 0.24 + blink * 0.85;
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
    skelRig.head.rotation.y = THREE.MathUtils.lerp(skelRig.head.rotation.y, targetHeadYaw, 0.08);
    skelRig.head.rotation.x = THREE.MathUtils.lerp(skelRig.head.rotation.x, targetHeadPitch, 0.08);
  };

  const dispose = () => {
    core.headAndTorso.dispose();
    core.armsAndLegs.dispose();
    core.armsAndLegsShortSleeve.dispose();
    core.armsAndLegsLongSleeve.dispose();
    core.eyeball.dispose();
    core.upperLid.dispose();
    core.lowerLid.dispose();
    core.brow.dispose();
    for (const h of Object.values(core.hair)) {
      h.crown?.dispose();
      h.ponytail?.dispose();
      h.capCrown?.dispose();
      h.capVisor?.dispose();
      h.capStrap?.dispose();
    }
    wardrobe.innerShirt?.dispose();
    wardrobe.outerGarment.dispose();
    wardrobe.trim?.dispose();
    wardrobe.hardware?.dispose();
    wardrobe.trousers.dispose();
    wardrobe.belt.dispose();
    wardrobe.buckle.dispose();
    sneakers.upper.dispose();
    sneakers.sole.dispose();
    sneakers.laces.dispose();
    apron.apron.dispose();
    apron.straps.dispose();
    apron.hardware.dispose();
    apron.tape.dispose();
    apron.towel.dispose();
    beanie.crown.dispose();
    beanie.cuff.dispose();
    pitcherGeo.dispose();
    contactShadow.dispose();
    for (const mat of materials) mat.dispose();
  };

  return {
    root,
    head: skelRig.head,
    chest: skelRig.chest,
    eyelidL,
    eyelidR,
    upperArmL: skelRig.upperArmL,
    lowerArmL: skelRig.forearmL,
    upperArmR: skelRig.upperArmR,
    lowerArmR: skelRig.forearmR,
    update,
    dispose,
  };
}
