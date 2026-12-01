import * as THREE from "three";
import { HERO_PROPORTIONS } from "./heroProportions.ts";
import {
  createBackwardsCapParts,
  createEyebrowGeometry,
  createCargoShortsLegGeometry,
  createCargoShortsPelvisGeometry,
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
} from "./heroGeometry.ts";
import { buildHeroEyeGeometry, HERO_EYE_CENTER } from "./heroSculpt.ts";
import { applyHeroFabricSheenShader, applyHeroSkinSssShader } from "./heroShaders.ts";
import type { HeroTexturePack } from "./heroTextures.ts";
import type { HeroJointPose } from "./heroPose.ts";

export interface HeroRig {
  root: THREE.Group;
  pelvis: THREE.Group;
  torso: THREE.Group;
  chest: THREE.Group;
  necklace: THREE.Mesh;
  neck: THREE.Group;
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
  const jointGeo = trackGeo(new THREE.SphereGeometry(1, 10, 7));
  {
    const count = jointGeo.attributes.position.count;
    jointGeo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(count * 3).fill(1), 3));
  }
  const makePbr = (params: THREE.MeshPhysicalMaterialParameters): THREE.Material => {
    if (!lightweight) return trackMat(new THREE.MeshPhysicalMaterial(params));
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
    return trackMat(new THREE.MeshStandardMaterial(standard));
  };

  // PBR Materials (roughness=1.0 multiplies roughnessMap so dry matte skin ~0.82 never shines like plastic!)
  const headSkinMat = makePbr({
    color: textures ? "#ffffff" : "#d9a280",
    map: textures?.head.map ?? null,
    bumpMap: textures?.head.bumpMap ?? null,
    bumpScale: 0.0018,
    roughnessMap: textures?.head.roughnessMap ?? null,
    roughness: textures ? 1.0 : 0.82,
    metalness: 0,
    vertexColors: true,
    sheen: 0.24,
    sheenRoughness: 0.78,
    sheenColor: new THREE.Color("#ffd4c4"),
    envMapIntensity: 0.22,
  });
  headSkinMat.userData.skinSss = true;
  applyHeroSkinSssShader(headSkinMat as THREE.MeshStandardMaterial);

  const bodySkinMat = makePbr({
    color: textures ? "#ffffff" : "#d69d7b",
    map: textures?.bodySkin.map ?? null,
    bumpMap: textures?.bodySkin.bumpMap ?? null,
    bumpScale: 0.0016,
    roughnessMap: textures?.bodySkin.roughnessMap ?? null,
    roughness: textures ? 1.0 : 0.83,
    metalness: 0,
    vertexColors: true,
    sheen: 0.22,
    sheenRoughness: 0.80,
    sheenColor: new THREE.Color("#ffd4c4"),
    envMapIntensity: 0.22,
  });
  bodySkinMat.userData.skinSss = true;
  applyHeroSkinSssShader(bodySkinMat as THREE.MeshStandardMaterial);

  const eyeMat = makePbr({
    color: textures ? "#ffffff" : "#3a291f",
    map: textures?.eyeball ?? null,
    roughness: 0.14,
    metalness: 0,
    clearcoat: 0.72,
    clearcoatRoughness: 0.08,
    envMapIntensity: 0.55,
  });

  const eyelidSkinMat = makePbr({
    color: "#b47c5d",
    roughness: 0.84,
    metalness: 0,
    envMapIntensity: 0.20,
  });
  eyelidSkinMat.userData.skinSss = true;
  applyHeroSkinSssShader(eyelidSkinMat as THREE.MeshStandardMaterial);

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
    sheen: 0.26,
    sheenRoughness: 0.86,
    sheenColor: new THREE.Color("#9e8672"),
    envMapIntensity: 0.42,
  });
  applyHeroFabricSheenShader(capMat as THREE.MeshStandardMaterial, 0x9e8672);

  const plasticStrapMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#342a22",
      roughness: 0.72,
      metalness: 0.02,
      envMapIntensity: 0.28,
    }),
  );

  const tankMat = makePbr({
    color: textures ? "#ffffff" : "#373c44",
    map: textures?.tank.map ?? null,
    bumpMap: textures?.tank.bumpMap ?? null,
    bumpScale: 0.0042,
    roughnessMap: textures?.tank.roughnessMap ?? null,
    roughness: 0.94,
    metalness: 0,
    vertexColors: true,
    side: THREE.DoubleSide,
    sheen: 0.35,
    sheenRoughness: 0.88,
    sheenColor: new THREE.Color("#8a929e"),
    envMapIntensity: 0.32,
  });
  applyHeroFabricSheenShader(tankMat as THREE.MeshStandardMaterial, 0x8a929e);

  const tankTrimMat = makePbr({
    color: textures ? "#ffffff" : "#353a42",
    map: textures?.tank.map ?? null,
    bumpMap: textures?.tank.bumpMap ?? null,
    bumpScale: 0.0040,
    roughnessMap: textures?.tank.roughnessMap ?? null,
    roughness: 0.94,
    metalness: 0,
    side: THREE.DoubleSide,
    sheen: 0.35,
    sheenRoughness: 0.88,
    sheenColor: new THREE.Color("#8a929e"),
    envMapIntensity: 0.32,
  });
  applyHeroFabricSheenShader(tankTrimMat as THREE.MeshStandardMaterial, 0x8a929e);

  const shortsMat = makePbr({
    color: textures ? "#ffffff" : "#485239",
    map: textures?.shorts.map ?? null,
    bumpMap: textures?.shorts.bumpMap ?? null,
    bumpScale: 0.005,
    roughnessMap: textures?.shorts.roughnessMap ?? null,
    roughness: 1.0,
    metalness: 0,
    vertexColors: true,
    sheen: 0.25,
    sheenRoughness: 0.88,
    sheenColor: new THREE.Color("#9aa880"),
    envMapIntensity: 0.4,
  });
  applyHeroFabricSheenShader(shortsMat as THREE.MeshStandardMaterial, 0x9aa880);

  const beltMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#3b2a1e",
      roughness: 0.68,
      metalness: 0.04,
      envMapIntensity: 0.45,
    }),
  );

  const sockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#ece8df",
      roughness: 0.90,
      metalness: 0,
      envMapIntensity: 0.35,
    }),
  );

  const sneakerUpperMat = makePbr({
    color: textures ? "#ffffff" : "#484d54",
    map: textures?.sneaker.map ?? null,
    bumpMap: textures?.sneaker.bumpMap ?? null,
    bumpScale: 0.0032,
    roughnessMap: textures?.sneaker.roughnessMap ?? null,
    roughness: 0.88,
    metalness: 0,
    clearcoat: 0.06,
    clearcoatRoughness: 0.55,
    envMapIntensity: 0.42,
  });

  const midsoleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#ded8cc",
      roughness: 0.78,
      metalness: 0,
      envMapIntensity: 0.35,
    }),
  );

  const outsoleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#2d2a26",
      roughness: 0.92,
      metalness: 0,
      envMapIntensity: 0.28,
    }),
  );

  const lacesMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#31353b",
      roughness: 0.88,
      metalness: 0,
      envMapIntensity: 0.30,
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
  const beltParts = createShortsBeltParts();
  pelvis.add(markMicro(new THREE.Mesh(trackGeo(beltParts.belt), beltMat)));
  pelvis.add(markMicro(new THREE.Mesh(trackGeo(beltParts.buckle), steelMat)));

  const torso = new THREE.Group();
  torso.position.set(0, p.waistY - p.hipY, 0);
  pelvis.add(torso);

  const chest = new THREE.Group();
  chest.position.set(0, p.chestY - p.waistY, 0);
  torso.add(chest);

  chest.add(new THREE.Mesh(trackGeo(createHeroNeckChestSkinGeometry()), bodySkinMat));
  const tankParts = createHeroTankTopParts();
  chest.add(new THREE.Mesh(trackGeo(tankParts.body), tankMat));
  chest.add(markMicro(new THREE.Mesh(trackGeo(tankParts.leftStrap), tankTrimMat)));
  chest.add(markMicro(new THREE.Mesh(trackGeo(tankParts.rightStrap), tankTrimMat)));
  chest.add(markMicro(new THREE.Mesh(trackGeo(tankParts.neckTrim), tankTrimMat)));

  const necklace = markMicro(new THREE.Mesh(trackGeo(createHeroNecklaceGeometry()), chainMat));
  chest.add(necklace);

  // Neck pivots at the base of the throat so head turns are distributed
  // between collar and skull instead of swivelling the whole head on a stick.
  const neck = new THREE.Group();
  neck.position.set(0, p.neckBaseY - 0.020 - p.chestY, 0);
  chest.add(neck);

  // Head + facial landmarks + backwards snapback cap (ears & brow ridge sculpted directly in SDF head)
  const head = new THREE.Group();
  head.position.set(0, p.headCenterY - p.neckBaseY + 0.020, 0);
  // ~8 heads tall: the sculpted head is authored small, and an unscaled head
  // read as a nine-head fashion figure on a long neck.
  head.scale.setScalar(1.12);
  neck.add(head);

  head.add(new THREE.Mesh(trackGeo(createHeroHeadGeometry()), headSkinMat));
  head.add(new THREE.Mesh(trackGeo(createHeroHairGeometry()), hairMat));

  // Convergent forward-facing eyeballs (+Z pole) recessed smoothly under relaxed upper eyelids
  const eyeGeo = trackGeo(buildHeroEyeGeometry());
  const eyeballL = markMicro(new THREE.Mesh(eyeGeo, eyeMat));
  // Flattened in Z so the eye reads as an almond behind the lid, not a bead
  // bulging out of the socket.
  eyeballL.scale.set(1, 0.94, 0.62);
  eyeballL.position.set(HERO_EYE_CENTER.x, HERO_EYE_CENTER.y, HERO_EYE_CENTER.z + 0.0012);
  eyeballL.rotation.set(-0.04, -0.042, 0);
  head.add(eyeballL);

  const eyeballR = markMicro(new THREE.Mesh(eyeGeo, eyeMat));
  eyeballR.scale.set(1, 0.94, 0.62);
  eyeballR.position.set(-HERO_EYE_CENTER.x, HERO_EYE_CENTER.y, HERO_EYE_CENTER.z + 0.0012);
  eyeballR.rotation.set(-0.04, 0.042, 0);
  head.add(eyeballR);

  // Thin hooded upper eyelids + subtle lower rim & lash arc hugging the flattened eyeball cleanly
  const lidGeo = trackGeo(new THREE.SphereGeometry(0.0119, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.40));
  const lowerLidGeo = trackGeo(new THREE.SphereGeometry(0.0116, 10, 4, 0, Math.PI * 2, Math.PI * 0.66, Math.PI * 0.34));
  const lashCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.0102, 0.0008, 0.0048),
    new THREE.Vector3(0, 0.0044, 0.0118),
    new THREE.Vector3(0.0102, 0.0008, 0.0048),
  ]);
  const lashGeo = trackGeo(new THREE.TubeGeometry(lashCurve, 8, 0.0008, 4, false));

  const eyelidL = markMicro(new THREE.Mesh(lidGeo, eyelidSkinMat));
  eyelidL.scale.set(1.03, 0.97, 0.67);
  eyelidL.position.set(HERO_EYE_CENTER.x, HERO_EYE_CENTER.y + 0.0004, HERO_EYE_CENTER.z + 0.0011);
  eyelidL.rotation.x = 0.22;
  const lashL = markMicro(new THREE.Mesh(lashGeo, hairMat));
  lashL.rotation.x = 0.08;
  eyelidL.add(lashL);
  head.add(eyelidL);

  const lowerLidL = markMicro(new THREE.Mesh(lowerLidGeo, eyelidSkinMat));
  lowerLidL.scale.set(1.02, 0.96, 0.66);
  lowerLidL.position.set(HERO_EYE_CENTER.x, HERO_EYE_CENTER.y - 0.0002, HERO_EYE_CENTER.z + 0.0010);
  lowerLidL.rotation.x = -0.10;
  head.add(lowerLidL);

  const eyelidR = markMicro(new THREE.Mesh(lidGeo, eyelidSkinMat));
  eyelidR.scale.set(1.03, 0.97, 0.67);
  eyelidR.position.set(-HERO_EYE_CENTER.x, HERO_EYE_CENTER.y + 0.0004, HERO_EYE_CENTER.z + 0.0011);
  eyelidR.rotation.x = 0.22;
  const lashR = markMicro(new THREE.Mesh(lashGeo, hairMat));
  lashR.rotation.x = 0.08;
  eyelidR.add(lashR);
  head.add(eyelidR);

  const lowerLidR = markMicro(new THREE.Mesh(lowerLidGeo, eyelidSkinMat));
  lowerLidR.scale.set(1.02, 0.96, 0.66);
  lowerLidR.position.set(-HERO_EYE_CENTER.x, HERO_EYE_CENTER.y - 0.0002, HERO_EYE_CENTER.z + 0.0010);
  lowerLidR.rotation.x = -0.10;
  head.add(lowerLidR);

  const browL = markMicro(new THREE.Mesh(trackGeo(createEyebrowGeometry(1)), hairMat));
  browL.position.set(0, 0.0216, 0.0835);
  head.add(browL);
  const browR = markMicro(new THREE.Mesh(trackGeo(createEyebrowGeometry(-1)), hairMat));
  browR.position.set(0, 0.0216, 0.0835);
  head.add(browR);

  const cap = createBackwardsCapParts();
  head.add(new THREE.Mesh(trackGeo(cap.crown), capMat));
  head.add(new THREE.Mesh(trackGeo(cap.visor), capMat));
  head.add(markMicro(new THREE.Mesh(trackGeo(cap.strap), plasticStrapMat)));
  head.add(markMicro(new THREE.Mesh(trackGeo(cap.button), capMat)));

  // Arms
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (p.shoulderHalfSpan - 0.004), p.shoulderY - p.chestY, 0);
    chest.add(shoulder);

    shoulder.add(new THREE.Mesh(trackGeo(createHeroUpperArmGeometry(side)), bodySkinMat));

    const elbow = new THREE.Group();
    elbow.position.set(0, -p.upperArmLength, 0);
    shoulder.add(elbow);

    // Filler joint so the sleeve never opens a hole when the arm bends.
    const elbowBall = new THREE.Mesh(markMicro(new THREE.Mesh(jointGeo, bodySkinMat)).geometry, bodySkinMat);
    elbowBall.scale.set(0.0295, 0.0315, 0.0305);
    elbow.add(elbowBall);

    elbow.add(new THREE.Mesh(trackGeo(createHeroForearmGeometry(side)), bodySkinMat));

    const wrist = new THREE.Group();
    wrist.position.set(0, -p.forearmLength, 0);
    elbow.add(wrist);

    const wristBall = new THREE.Mesh(markMicro(new THREE.Mesh(jointGeo, bodySkinMat)).geometry, bodySkinMat);
    wristBall.scale.set(0.0185, 0.0205, 0.0170);
    wrist.add(wristBall);

    const acc = createWristAccessoryParts(side);
    const strap = markMicro(new THREE.Mesh(trackGeo(acc.strap), side === 1 ? watchStrapMat : cordBraceletMat));
    strap.position.y = 0.014;
    wrist.add(strap);
    if (acc.caseMetal) {
      const bezel = markMicro(new THREE.Mesh(trackGeo(acc.caseMetal), steelMat));
      bezel.position.y = 0.014;
      wrist.add(bezel);
    }
    if (acc.dial) {
      const dial = markMicro(new THREE.Mesh(trackGeo(acc.dial), watchDialMat));
      dial.position.y = 0.014;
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

    const kneeBall = new THREE.Mesh(markMicro(new THREE.Mesh(jointGeo, bodySkinMat)).geometry, bodySkinMat);
    kneeBall.scale.set(0.047, 0.050, 0.048);
    knee.add(kneeBall);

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
    neck,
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
      pelvis.position.x = pose.pelvisX;
      pelvis.rotation.set(0, pose.pelvisYaw, pose.pelvisRoll);

      torso.rotation.set(pose.torsoPitch, pose.torsoYaw, pose.torsoRoll);
      chest.scale.set(pose.breathScale, 1, pose.breathScale);

      neck.rotation.set(pose.neckPitch, pose.neckYaw, 0);
      head.rotation.set(pose.headPitch, pose.headYaw, 0);
      const lidAngle = THREE.MathUtils.lerp(0.29, 1.18, pose.blink);
      eyelidL.rotation.x = lidAngle;
      eyelidR.rotation.x = lidAngle;

      necklace.rotation.x = pose.chainSwing;

      armL.shoulder.rotation.set(pose.leftArm.upperX, pose.leftArm.upperY, pose.leftArm.upperZ);
      armL.elbow.rotation.x = pose.leftArm.lowerX;
      armL.wrist.rotation.set(pose.leftArm.endX, pose.leftArm.endY, pose.leftArm.endZ);
      armL.fingers.rotation.z = -pose.leftArm.fingerCurl;

      armR.shoulder.rotation.set(pose.rightArm.upperX, pose.rightArm.upperY, pose.rightArm.upperZ);
      armR.elbow.rotation.x = pose.rightArm.lowerX;
      armR.wrist.rotation.set(pose.rightArm.endX, pose.rightArm.endY, pose.rightArm.endZ);
      armR.fingers.rotation.z = pose.rightArm.fingerCurl;

      legL.hip.rotation.set(pose.leftLeg.hipX, pose.leftLeg.hipY, pose.leftLeg.hipZ);
      legL.knee.rotation.x = pose.leftLeg.kneeX;
      legL.ankle.rotation.x = pose.leftLeg.ankleX;

      legR.hip.rotation.set(pose.rightLeg.hipX, pose.rightLeg.hipY, pose.rightLeg.hipZ);
      legR.knee.rotation.x = pose.rightLeg.kneeX;
      legR.ankle.rotation.x = pose.rightLeg.ankleX;
    },
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
