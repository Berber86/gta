import * as THREE from "three";
import { HERO_PROPORTIONS } from "./heroProportions.ts";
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
  createSneakerParts,
  createWristAccessoryParts,
} from "./heroGeometry.ts";
import type { HeroTexturePack } from "./heroTextures.ts";
import type { HeroJointPose } from "./heroPose.ts";

export interface HeroRig {
  root: THREE.Group;
  pelvis: THREE.Group;
  torso: THREE.Group;
  chest: THREE.Group;
  necklace: THREE.Mesh;
  head: THREE.Group;
  eyelidL: THREE.Mesh;
  eyelidR: THREE.Mesh;
  shoulderL: THREE.Group;
  elbowL: THREE.Group;
  wristL: THREE.Group;
  fingersL: THREE.Group;
  shoulderR: THREE.Group;
  elbowR: THREE.Group;
  wristR: THREE.Group;
  fingersR: THREE.Group;
  hipL: THREE.Group;
  kneeL: THREE.Group;
  ankleL: THREE.Group;
  hipR: THREE.Group;
  kneeR: THREE.Group;
  ankleR: THREE.Group;
  setRain: (rain: boolean) => void;
  applyPose: (pose: HeroJointPose) => void;
  dispose: () => void;
}

function enableShadows(obj: THREE.Object3D, lightweight: boolean, skipMicro: WeakSet<THREE.Object3D>): void {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const micro = lightweight && skipMicro.has(child);
      child.castShadow = !micro;
      child.receiveShadow = !micro;
    }
  });
}

export interface HeroRigOptions {
  lightweight?: boolean;
}

export function createHeroRig(textures: HeroTexturePack | null, options: HeroRigOptions = {}): HeroRig {
  const lightweight = options.lightweight ?? false;
  const p = HERO_PROPORTIONS;
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const microMeshes = new WeakSet<THREE.Object3D>();
  const markMicro = <T extends THREE.Object3D>(m: T): T => {
    microMeshes.add(m);
    return m;
  };

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const makePbr = (params: THREE.MeshPhysicalMaterialParameters): THREE.Material => {
    if (!lightweight) return trackMat(new THREE.MeshPhysicalMaterial(params));
    const {
      clearcoat: _cc,
      clearcoatRoughness: _ccr,
      sheen: _sh,
      sheenRoughness: _shr,
      sheenColor: _shc,
      ...standard
    } = params;
    return trackMat(new THREE.MeshStandardMaterial(standard));
  };

  // PBR Materials
  const headSkinMat = makePbr({
    color: textures ? "#ffffff" : "#d89f7d",
    map: textures?.head.map ?? null,
    bumpMap: textures?.head.bumpMap ?? null,
    bumpScale: 0.0022,
    roughnessMap: textures?.head.roughnessMap ?? null,
    roughness: 0.94,
    metalness: 0,
    sheen: 0.36,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color("#ff9b76"),
    envMapIntensity: 0.45,
  });

  const bodySkinMat = makePbr({
    color: textures ? "#ffffff" : "#d69d7b",
    map: textures?.bodySkin.map ?? null,
    bumpMap: textures?.bodySkin.bumpMap ?? null,
    bumpScale: 0.0018,
    roughnessMap: textures?.bodySkin.roughnessMap ?? null,
    roughness: 0.92,
    metalness: 0,
    sheen: 0.34,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color("#ff9b76"),
    envMapIntensity: 0.45,
  });

  const eyeMat = makePbr({
    color: "#ffffff",
    map: textures?.eyeball ?? null,
    roughness: 0.16,
    metalness: 0,
    clearcoat: 0.25,
    clearcoatRoughness: 0.12,
    envMapIntensity: 0.35,
  });

  const hairMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#33261d",
      roughness: 0.86,
      metalness: 0.02,
      envMapIntensity: 0.38,
    }),
  );

  const capMat = makePbr({
    color: textures ? "#ffffff" : "#6c5846",
    map: textures?.cap.map ?? null,
    bumpMap: textures?.cap.bumpMap ?? null,
    bumpScale: 0.004,
    roughnessMap: textures?.cap.roughnessMap ?? null,
    roughness: 0.96,
    metalness: 0,
    envMapIntensity: 0.42,
  });

  const plasticStrapMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#4d3f34",
      roughness: 0.56,
      metalness: 0.04,
      envMapIntensity: 0.45,
    }),
  );

  const tankMat = makePbr({
    color: textures ? "#ffffff" : "#dfd8c8",
    map: textures?.tank.map ?? null,
    bumpMap: textures?.tank.bumpMap ?? null,
    bumpScale: 0.0045,
    roughnessMap: textures?.tank.roughnessMap ?? null,
    roughness: 1.0,
    metalness: 0,
    sheen: 0.45,
    sheenRoughness: 0.85,
    sheenColor: new THREE.Color("#fffcf5"),
    envMapIntensity: 0.42,
  });

  const shortsMat = makePbr({
    color: textures ? "#ffffff" : "#485239",
    map: textures?.shorts.map ?? null,
    bumpMap: textures?.shorts.bumpMap ?? null,
    bumpScale: 0.005,
    roughnessMap: textures?.shorts.roughnessMap ?? null,
    roughness: 1.0,
    metalness: 0,
    sheen: 0.25,
    sheenRoughness: 0.88,
    sheenColor: new THREE.Color("#9aa880"),
    envMapIntensity: 0.4,
  });

  const sockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#ece8df",
      roughness: 0.90,
      metalness: 0,
      envMapIntensity: 0.35,
    }),
  );

  const sneakerUpperMat = makePbr({
    color: textures ? "#ffffff" : "#ebe8e0",
    map: textures?.sneaker.map ?? null,
    bumpMap: textures?.sneaker.bumpMap ?? null,
    bumpScale: 0.0032,
    roughnessMap: textures?.sneaker.roughnessMap ?? null,
    roughness: 0.85,
    metalness: 0,
    clearcoat: 0.14,
    clearcoatRoughness: 0.45,
    envMapIntensity: 0.55,
  });

  const midsoleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#f2efe7",
      roughness: 0.72,
      metalness: 0,
      envMapIntensity: 0.4,
    }),
  );

  const outsoleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#383530",
      roughness: 0.92,
      metalness: 0,
      envMapIntensity: 0.3,
    }),
  );

  const lacesMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#f5f3ee",
      roughness: 0.85,
      metalness: 0,
      envMapIntensity: 0.35,
    }),
  );

  const chainMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#e8cb8e",
      metalness: 0.90,
      roughness: 0.24,
      envMapIntensity: 1.25,
    }),
  );

  const watchStrapMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#22252a",
      roughness: 0.64,
      metalness: 0.08,
      envMapIntensity: 0.55,
    }),
  );

  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#cfd4dc",
      metalness: 0.88,
      roughness: 0.26,
      envMapIntensity: 1.15,
    }),
  );

  const watchDialMat = makePbr({
    color: "#ffffff",
    map: textures?.watchDial ?? null,
    roughness: 0.22,
    metalness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 0.9,
  });

  const cordBraceletMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#6e2e26",
      roughness: 0.88,
      metalness: 0,
      envMapIntensity: 0.35,
    }),
  );

  // Scene hierarchy
  const root = new THREE.Group();
  const pelvis = new THREE.Group();
  pelvis.position.set(0, p.hipY, 0);
  root.add(pelvis);

  const shortsPelvis = new THREE.Mesh(trackGeo(createCargoShortsPelvisGeometry()), shortsMat);
  pelvis.add(shortsPelvis);

  const torso = new THREE.Group();
  torso.position.set(0, p.waistY - p.hipY, 0);
  pelvis.add(torso);

  const chest = new THREE.Group();
  chest.position.set(0, p.chestY - p.waistY, 0);
  torso.add(chest);

  chest.add(new THREE.Mesh(trackGeo(createHeroNeckChestSkinGeometry()), bodySkinMat));
  const tankParts = createHeroTankTopParts();
  chest.add(new THREE.Mesh(trackGeo(tankParts.body), tankMat));
  chest.add(markMicro(new THREE.Mesh(trackGeo(tankParts.leftStrap), tankMat)));
  chest.add(markMicro(new THREE.Mesh(trackGeo(tankParts.rightStrap), tankMat)));
  chest.add(markMicro(new THREE.Mesh(trackGeo(tankParts.neckTrim), tankMat)));

  const necklace = markMicro(new THREE.Mesh(trackGeo(createHeroNecklaceGeometry()), chainMat));
  chest.add(necklace);

  // Head + facial landmarks + backwards snapback cap
  const head = new THREE.Group();
  head.position.set(0, p.headCenterY - p.chestY, 0);
  chest.add(head);

  head.add(new THREE.Mesh(trackGeo(createHeroHeadGeometry()), headSkinMat));
  head.add(new THREE.Mesh(trackGeo(createHeroHairGeometry()), hairMat));

  const earL = markMicro(new THREE.Mesh(trackGeo(createEarGeometry(1)), headSkinMat));
  earL.position.set(p.headRadiusX * 0.99, -0.002, -0.006);
  earL.rotation.set(-0.14, 0.22, -0.16);
  head.add(earL);

  const earR = markMicro(new THREE.Mesh(trackGeo(createEarGeometry(-1)), headSkinMat));
  earR.position.set(-p.headRadiusX * 0.99, -0.002, -0.006);
  earR.rotation.set(-0.14, -0.22, 0.16);
  head.add(earR);

  const eyebrowL = markMicro(new THREE.Mesh(trackGeo(createEyebrowGeometry(1)), hairMat));
  eyebrowL.position.set(0, 0.030, 0.091);
  head.add(eyebrowL);

  const eyebrowR = markMicro(new THREE.Mesh(trackGeo(createEyebrowGeometry(-1)), hairMat));
  eyebrowR.position.set(0, 0.030, 0.091);
  head.add(eyebrowR);

  const eyeGeo = trackGeo(new THREE.SphereGeometry(0.0102, 16, 14));
  const eyeballL = markMicro(new THREE.Mesh(eyeGeo, eyeMat));
  eyeballL.position.set(0.0265, 0.011, 0.079);
  eyeballL.rotation.y = -Math.PI / 2;
  head.add(eyeballL);

  const eyeballR = markMicro(new THREE.Mesh(eyeGeo, eyeMat));
  eyeballR.position.set(-0.0265, 0.011, 0.079);
  eyeballR.rotation.y = -Math.PI / 2;
  head.add(eyeballR);

  const lidGeo = trackGeo(new THREE.SphereGeometry(0.0111, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.46));
  const eyelidL = markMicro(new THREE.Mesh(lidGeo, headSkinMat));
  eyelidL.position.copy(eyeballL.position);
  eyelidL.rotation.x = 0.24;
  head.add(eyelidL);

  const eyelidR = markMicro(new THREE.Mesh(lidGeo, headSkinMat));
  eyelidR.position.copy(eyeballR.position);
  eyelidR.rotation.x = 0.24;
  head.add(eyelidR);

  const lowerLidGeo = trackGeo(new THREE.SphereGeometry(0.0108, 12, 6, 0, Math.PI * 2, Math.PI * 0.60, Math.PI * 0.40));
  const lowerLidL = markMicro(new THREE.Mesh(lowerLidGeo, headSkinMat));
  lowerLidL.position.copy(eyeballL.position);
  lowerLidL.rotation.x = -0.18;
  head.add(lowerLidL);

  const lowerLidR = markMicro(new THREE.Mesh(lowerLidGeo, headSkinMat));
  lowerLidR.position.copy(eyeballR.position);
  lowerLidR.rotation.x = -0.18;
  head.add(lowerLidR);

  const cap = createBackwardsCapParts();
  head.add(new THREE.Mesh(trackGeo(cap.crown), capMat));
  head.add(new THREE.Mesh(trackGeo(cap.visor), capMat));
  head.add(markMicro(new THREE.Mesh(trackGeo(cap.strap), plasticStrapMat)));
  head.add(markMicro(new THREE.Mesh(trackGeo(cap.button), capMat)));

  // Arms
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (p.shoulderHalfSpan - 0.016), p.shoulderY - p.chestY - 0.006, 0);
    chest.add(shoulder);

    shoulder.add(new THREE.Mesh(trackGeo(createHeroUpperArmGeometry(side)), bodySkinMat));

    const elbow = new THREE.Group();
    elbow.position.set(0, -p.upperArmLength, 0);
    shoulder.add(elbow);

    elbow.add(new THREE.Mesh(trackGeo(createHeroForearmGeometry(side)), bodySkinMat));

    const wrist = new THREE.Group();
    wrist.position.set(0, -p.forearmLength, 0);
    elbow.add(wrist);

    const acc = createWristAccessoryParts(side);
    const strap = markMicro(new THREE.Mesh(trackGeo(acc.strap), side === 1 ? watchStrapMat : cordBraceletMat));
    strap.position.y = 0.022;
    wrist.add(strap);
    if (acc.caseMetal) {
      const bezel = markMicro(new THREE.Mesh(trackGeo(acc.caseMetal), steelMat));
      bezel.position.y = 0.022;
      wrist.add(bezel);
    }
    if (acc.dial) {
      const dial = markMicro(new THREE.Mesh(trackGeo(acc.dial), watchDialMat));
      dial.position.y = 0.022;
      wrist.add(dial);
    }

    const handParts = createHeroHandParts(side);
    wrist.add(markMicro(new THREE.Mesh(trackGeo(handParts.palmAndThumb), bodySkinMat)));

    const fingers = new THREE.Group();
    fingers.position.set(0, handParts.knuckleY, 0);
    fingers.add(markMicro(new THREE.Mesh(trackGeo(handParts.fingers), bodySkinMat)));
    wrist.add(fingers);

    return { shoulder, elbow, wrist, fingers };
  };

  const armL = buildArm(1);
  const armR = buildArm(-1);

  // Legs
  const sharedThighGeo = trackGeo(createHeroThighGeometry());
  const sharedShinParts = createHeroShinParts();
  trackGeo(sharedShinParts.skin);
  trackGeo(sharedShinParts.sock);
  const sharedSneaker = createSneakerParts();
  trackGeo(sharedSneaker.outsole);
  trackGeo(sharedSneaker.midsole);
  trackGeo(sharedSneaker.upper);
  trackGeo(sharedSneaker.laces);

  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * p.hipHalfSpan, 0, 0);
    pelvis.add(hip);

    hip.add(new THREE.Mesh(trackGeo(createCargoShortsLegGeometry(side)), shortsMat));
    hip.add(new THREE.Mesh(sharedThighGeo, bodySkinMat));

    const knee = new THREE.Group();
    knee.position.set(0, -p.thighLength, 0);
    hip.add(knee);

    knee.add(new THREE.Mesh(sharedShinParts.skin, bodySkinMat));
    knee.add(markMicro(new THREE.Mesh(sharedShinParts.sock, sockMat)));

    const ankle = new THREE.Group();
    ankle.position.set(0, -p.shinLength, 0);
    knee.add(ankle);

    ankle.add(markMicro(new THREE.Mesh(sharedSneaker.outsole, outsoleMat)));
    ankle.add(markMicro(new THREE.Mesh(sharedSneaker.midsole, midsoleMat)));
    ankle.add(new THREE.Mesh(sharedSneaker.upper, sneakerUpperMat));
    ankle.add(markMicro(new THREE.Mesh(sharedSneaker.laces, lacesMat)));

    return { hip, knee, ankle };
  };

  const legL = buildLeg(1);
  const legR = buildLeg(-1);

  enableShadows(root, lightweight, microMeshes);

  let lastRain = false;

  return {
    root,
    pelvis,
    torso,
    chest,
    necklace,
    head,
    eyelidL,
    eyelidR,
    shoulderL: armL.shoulder,
    elbowL: armL.elbow,
    wristL: armL.wrist,
    fingersL: armL.fingers,
    shoulderR: armR.shoulder,
    elbowR: armR.elbow,
    wristR: armR.wrist,
    fingersR: armR.fingers,
    hipL: legL.hip,
    kneeL: legL.knee,
    ankleL: legL.ankle,
    hipR: legR.hip,
    kneeR: legR.knee,
    ankleR: legR.ankle,
    setRain: (rain: boolean) => {
      if (rain === lastRain) return;
      lastRain = rain;
      const skinClear = rain ? 0.36 : 0;
      const skinRough = rain ? 0.68 : 0.92;
      if (headSkinMat instanceof THREE.MeshPhysicalMaterial) {
        headSkinMat.clearcoat = skinClear;
        headSkinMat.clearcoatRoughness = 0.24;
      }
      (headSkinMat as THREE.MeshStandardMaterial).roughness = rain ? 0.70 : 0.94;
      if (bodySkinMat instanceof THREE.MeshPhysicalMaterial) {
        bodySkinMat.clearcoat = skinClear;
        bodySkinMat.clearcoatRoughness = 0.24;
      }
      (bodySkinMat as THREE.MeshStandardMaterial).roughness = skinRough;
      if (sneakerUpperMat instanceof THREE.MeshPhysicalMaterial) {
        sneakerUpperMat.clearcoat = rain ? 0.42 : 0.14;
      }
      if (textures) {
        (tankMat as THREE.MeshStandardMaterial).color.set(rain ? "#d6d0c4" : "#ffffff");
        (shortsMat as THREE.MeshStandardMaterial).color.set(rain ? "#cfd2c9" : "#ffffff");
        (capMat as THREE.MeshStandardMaterial).color.set(rain ? "#cfd0cd" : "#ffffff");
      } else {
        (tankMat as THREE.MeshStandardMaterial).color.set(rain ? "#c5beb0" : "#e3ddd1");
        (shortsMat as THREE.MeshStandardMaterial).color.set(rain ? "#2f3622" : "#3b442c");
        (capMat as THREE.MeshStandardMaterial).color.set(rain ? "#554436" : "#6c5846");
      }
    },
    applyPose: (pose: HeroJointPose) => {
      pelvis.position.y = pose.pelvisY;
      pelvis.rotation.set(0, pose.pelvisYaw, pose.pelvisRoll);

      torso.rotation.set(pose.torsoPitch, pose.torsoYaw, pose.torsoRoll);
      chest.scale.set(pose.breathScale, 1, pose.breathScale);

      head.rotation.set(pose.headPitch, pose.headYaw, 0);
      const lidAngle = THREE.MathUtils.lerp(0.24, 1.18, pose.blink);
      eyelidL.rotation.x = lidAngle;
      eyelidR.rotation.x = lidAngle;

      necklace.rotation.x = pose.chainSwing;

      armL.shoulder.rotation.set(pose.leftArm.upperX, 0, pose.leftArm.upperZ);
      armL.elbow.rotation.x = pose.leftArm.lowerX;
      armL.wrist.rotation.set(pose.leftArm.endX, 0, pose.leftArm.endZ);
      armL.fingers.rotation.z = -pose.leftArm.fingerCurl;

      armR.shoulder.rotation.set(pose.rightArm.upperX, 0, pose.rightArm.upperZ);
      armR.elbow.rotation.x = pose.rightArm.lowerX;
      armR.wrist.rotation.set(pose.rightArm.endX, 0, pose.rightArm.endZ);
      armR.fingers.rotation.z = pose.rightArm.fingerCurl;

      legL.hip.rotation.set(pose.leftLeg.hipX, 0, pose.leftLeg.hipZ);
      legL.knee.rotation.x = pose.leftLeg.kneeX;
      legL.ankle.rotation.x = pose.leftLeg.ankleX;

      legR.hip.rotation.set(pose.rightLeg.hipX, 0, pose.rightLeg.hipZ);
      legR.knee.rotation.x = pose.rightLeg.kneeX;
      legR.ankle.rotation.x = pose.rightLeg.ankleX;
    },
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
