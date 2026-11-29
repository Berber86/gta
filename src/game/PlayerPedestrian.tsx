import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { sharedCameraLook } from "./PlayerCar";
import { car, footInput, footInputManager, pedestrian, playerFocus, useGame } from "./store";
import { traffic } from "./Traffic";
import { useSettings } from "./settings/store";
import { useNavigation } from "./navigation/store";
import { recordDriving } from "./telemetry/store";
import { contactShadowTexture } from "./textures";
import {
  createHeroBraceletGeometry,
  createHeroCapGeometry,
  createHeroChainGeometry,
  createHeroEyesGeometry,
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
} from "./hero/heroGeometry";
import { applyPartTransform, createHeroRigTransforms, solveHeroRig } from "./hero/heroRig";
import { createHeroTextures } from "./hero/heroTextures";
import {
  cameraBasis,
  canEnterPlayerCar,
  createWalkWorld,
  distanceToOrientedBox,
  pedestrianCameraDistance,
  pushOutOfOrientedBox,
  SPRINT_SPEED,
  stepPedestrian,
  trafficCarBox,
} from "./onFoot";

const camTarget = new THREE.Vector3();
const lookTarget = new THREE.Vector3();

export function PlayerPedestrian() {
  const mode = useGame((s) => s.mode);
  const canEnter = useGame((s) => s.canEnterCar);
  const rain = useSettings((s) => s.preferences.weather) === "rain";
  const { camera, gl } = useThree();

  const world = useMemo(() => createWalkWorld(), []);
  const contact = useMemo(() => contactShadowTexture(), []);
  const textures = useMemo(() => createHeroTextures(), []);

  const geometries = useMemo(() => {
    const pelvis = createHeroPelvisShortsGeometry();
    const watch = createHeroWatchGeometry();
    const lowerLeg = createHeroLowerLegGeometries();
    return {
      pelvis,
      tankTop: createHeroTankTopGeometry(),
      neckShoulders: createHeroNeckShouldersGeometry(),
      chain: createHeroChainGeometry(),
      head: createHeroHeadGeometry(),
      eyes: createHeroEyesGeometry(),
      hair: createHeroHairGeometry(),
      cap: createHeroCapGeometry(),
      leftUpperArm: createHeroUpperArmGeometry(1),
      rightUpperArm: createHeroUpperArmGeometry(-1),
      leftForearm: createHeroForearmGeometry(1),
      rightForearm: createHeroForearmGeometry(-1),
      watch,
      bracelet: createHeroBraceletGeometry(),
      leftHand: createHeroHandGeometry(1),
      rightHand: createHeroHandGeometry(-1),
      leftThigh: createHeroThighShortsGeometry(1),
      rightThigh: createHeroThighShortsGeometry(-1),
      lowerLeg,
      sneaker: createHeroSneakerGeometry(),
    };
  }, []);

  const materials = useMemo(() => {
    const envBoost = gl.capabilities.isWebGL2 ? 0.78 : 0.52;

    const face = new THREE.MeshPhysicalMaterial({
      map: textures.faceMap,
      normalMap: textures.skinNormalMap,
      normalScale: new THREE.Vector2(0.14, 0.14),
      roughness: 0.54,
      metalness: 0.0,
      sheen: 0.36,
      sheenRoughness: 0.58,
      sheenColor: new THREE.Color("#f2ab84"),
      clearcoat: 0.08,
      clearcoatRoughness: 0.44,
      envMapIntensity: envBoost,
    });

    const eyes = new THREE.MeshPhysicalMaterial({
      map: textures.eyeMap,
      roughness: 0.08,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      ior: 1.4,
      envMapIntensity: envBoost * 1.45,
    });

    const skin = new THREE.MeshPhysicalMaterial({
      map: textures.skinMap,
      normalMap: textures.skinNormalMap,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughness: 0.52,
      metalness: 0.0,
      sheen: 0.38,
      sheenRoughness: 0.55,
      sheenColor: new THREE.Color("#f0a67d"),
      clearcoat: 0.09,
      clearcoatRoughness: 0.42,
      envMapIntensity: envBoost,
    });

    const tankTop = new THREE.MeshPhysicalMaterial({
      map: textures.tankMap,
      normalMap: textures.tankNormalMap,
      normalScale: new THREE.Vector2(0.62, 0.62),
      roughness: 0.86,
      metalness: 0.0,
      sheen: 0.45,
      sheenRoughness: 0.84,
      sheenColor: new THREE.Color("#f8f4ea"),
      envMapIntensity: envBoost * 0.75,
      side: THREE.DoubleSide,
    });

    const shorts = new THREE.MeshPhysicalMaterial({
      map: textures.shortsMap,
      normalMap: textures.shortsNormalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.84,
      metalness: 0.0,
      sheen: 0.28,
      sheenRoughness: 0.86,
      sheenColor: new THREE.Color("#7d876a"),
      envMapIntensity: envBoost * 0.7,
      side: THREE.DoubleSide,
    });

    const cap = new THREE.MeshPhysicalMaterial({
      map: textures.capMap,
      normalMap: textures.capNormalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.82,
      metalness: 0.02,
      sheen: 0.30,
      sheenRoughness: 0.82,
      sheenColor: new THREE.Color("#6b6057"),
      envMapIntensity: envBoost * 0.7,
      side: THREE.DoubleSide,
    });

    const hair = new THREE.MeshStandardMaterial({
      color: "#231a15",
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: envBoost * 0.5,
    });

    const chainGold = new THREE.MeshStandardMaterial({
      color: "#dfc488",
      metalness: 0.92,
      roughness: 0.20,
      envMapIntensity: 1.35,
    });

    const belt = new THREE.MeshStandardMaterial({
      color: "#211b17",
      roughness: 0.46,
      metalness: 0.08,
      envMapIntensity: envBoost * 0.8,
    });

    const metalSilver = new THREE.MeshStandardMaterial({
      color: "#cfd5dc",
      metalness: 0.90,
      roughness: 0.22,
      envMapIntensity: 1.3,
    });

    const watchStrap = new THREE.MeshStandardMaterial({
      color: "#1c2024",
      roughness: 0.68,
      metalness: 0.05,
    });

    const watchDial = new THREE.MeshPhysicalMaterial({
      color: "#111924",
      metalness: 0.42,
      roughness: 0.14,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.4,
    });

    const bracelet = new THREE.MeshStandardMaterial({
      color: "#4e2a23",
      roughness: 0.78,
      metalness: 0.04,
    });

    const sock = new THREE.MeshStandardMaterial({
      color: "#ece8df",
      normalMap: textures.tankNormalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.88,
      metalness: 0.0,
    });

    const sneaker = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.56,
      metalness: 0.04,
      envMapIntensity: envBoost * 0.85,
    });

    return {
      face,
      eyes,
      skin,
      tankTop,
      shorts,
      cap,
      hair,
      chainGold,
      belt,
      metalSilver,
      watchStrap,
      watchDial,
      bracelet,
      sock,
      sneaker,
    };
  }, [gl.capabilities.isWebGL2, textures]);

  useEffect(() => {
    // Subtle wet sheen on skin & fabrics when raining on Sunset Boulevard.
    materials.skin.roughness = rain ? 0.36 : 0.52;
    materials.skin.clearcoat = rain ? 0.28 : 0.09;
    materials.face.roughness = rain ? 0.38 : 0.54;
    materials.face.clearcoat = rain ? 0.24 : 0.08;
    materials.cap.roughness = rain ? 0.64 : 0.82;
    materials.shorts.roughness = rain ? 0.68 : 0.84;
  }, [materials, rain]);

  useEffect(
    () => () => {
      geometries.pelvis.shorts.dispose();
      geometries.pelvis.belt.dispose();
      geometries.pelvis.buckle.dispose();
      geometries.tankTop.dispose();
      geometries.neckShoulders.dispose();
      geometries.chain.dispose();
      geometries.head.dispose();
      geometries.hair.dispose();
      geometries.cap.dispose();
      geometries.leftUpperArm.dispose();
      geometries.rightUpperArm.dispose();
      geometries.leftForearm.dispose();
      geometries.rightForearm.dispose();
      geometries.watch.strap.dispose();
      geometries.watch.bezel.dispose();
      geometries.watch.dial.dispose();
      geometries.bracelet.dispose();
      geometries.leftHand.dispose();
      geometries.rightHand.dispose();
      geometries.leftThigh.dispose();
      geometries.rightThigh.dispose();
      geometries.lowerLeg.calfSkin.dispose();
      geometries.lowerLeg.crewSock.dispose();
      geometries.sneaker.dispose();
      for (const m of Object.values(materials)) m.dispose();
      textures.dispose();
    },
    [geometries, materials, textures],
  );

  const heroRootRef = useRef<THREE.Group>(null);
  const pelvisRef = useRef<THREE.Group>(null);
  const tankTopRef = useRef<THREE.Group>(null);
  const neckShouldersRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftUpperArmRef = useRef<THREE.Group>(null);
  const rightUpperArmRef = useRef<THREE.Group>(null);
  const leftForearmRef = useRef<THREE.Group>(null);
  const rightForearmRef = useRef<THREE.Group>(null);
  const leftHandRef = useRef<THREE.Group>(null);
  const rightHandRef = useRef<THREE.Group>(null);
  const leftThighRef = useRef<THREE.Group>(null);
  const rightThighRef = useRef<THREE.Group>(null);
  const leftLowerLegRef = useRef<THREE.Group>(null);
  const rightLowerLegRef = useRef<THREE.Group>(null);
  const leftSneakerRef = useRef<THREE.Group>(null);
  const rightSneakerRef = useRef<THREE.Group>(null);

  const rigTransforms = useRef(createHeroRigTransforms());
  const shadowRef = useRef<THREE.Mesh>(null);
  const carMarkerRef = useRef<THREE.Group>(null);
  const carBeaconConeRef = useRef<THREE.Mesh>(null);
  const hudTimer = useRef(0);
  const navTimer = useRef(0);
  const shake = useRef(0);
  const prevCanEnter = useRef(false);

  const syncHeroPose = () => {
    if (!heroRootRef.current) return;
    heroRootRef.current.position.set(pedestrian.x, pedestrian.y, pedestrian.z);
    // Hero rig faces local +Z, whereas game heading = 0 faces world -Z.
    heroRootRef.current.rotation.set(0, pedestrian.heading + Math.PI, 0);

    const tf = solveHeroRig(pedestrian, rigTransforms.current);
    applyPartTransform(pelvisRef.current, tf.pelvis);
    applyPartTransform(tankTopRef.current, tf.tankTop);
    applyPartTransform(neckShouldersRef.current, tf.neckShoulders);
    applyPartTransform(headRef.current, tf.head);
    applyPartTransform(leftUpperArmRef.current, tf.leftUpperArm);
    applyPartTransform(rightUpperArmRef.current, tf.rightUpperArm);
    applyPartTransform(leftForearmRef.current, tf.leftForearm);
    applyPartTransform(rightForearmRef.current, tf.rightForearm);
    applyPartTransform(leftHandRef.current, tf.leftHand);
    applyPartTransform(rightHandRef.current, tf.rightHand);
    applyPartTransform(leftThighRef.current, tf.leftThigh);
    applyPartTransform(rightThighRef.current, tf.rightThigh);
    applyPartTransform(leftLowerLegRef.current, tf.leftLowerLeg);
    applyPartTransform(rightLowerLegRef.current, tf.rightLowerLeg);
    applyPartTransform(leftSneakerRef.current, tf.leftSneaker);
    applyPartTransform(rightSneakerRef.current, tf.rightSneaker);
  };

  useLayoutEffect(() => {
    if (mode === "walking") {
      syncHeroPose();
    }
  }, [mode]);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const st = useGame.getState();
    if (st.mode !== "walking") return;

    const playing = st.phase === "playing" && !st.paused;
    const preferences = useSettings.getState().preferences;

    if (playing) {
      stepPedestrian(pedestrian, footInputManager, footInput, dt, world, car, traffic);

      // Extra safety sweep if a moving traffic vehicle brushes into the player.
      if (pedestrian.hitCooldown <= 0) {
        for (const npc of traffic) {
          if (npc.speed < 1.5) continue;
          if (Math.abs(npc.x - pedestrian.x) > 3.6 || Math.abs(npc.z - pedestrian.z) > 3.6) continue;
          const box = trafficCarBox(npc);
          if (distanceToOrientedBox(pedestrian.x, pedestrian.z, box) < 0.44) {
            const pushed = pushOutOfOrientedBox(pedestrian.x, pedestrian.z, 0.62, box);
            const resolved = world.resolvePosition(pushed.x, pushed.z, car, traffic);
            pedestrian.x = resolved.x;
            pedestrian.z = resolved.z;
            pedestrian.hitCooldown = 0.6;
            shake.current = 0.42;
            break;
          }
        }
      }

      playerFocus.x = pedestrian.x;
      playerFocus.z = pedestrian.z;
      playerFocus.heading = pedestrian.heading;

      recordDriving({ x: pedestrian.x, z: pedestrian.z }, pedestrian.speed * 3.6, dt);

      navTimer.current += dt;
      if (navTimer.current >= 0.4) {
        navTimer.current = 0;
        useNavigation.getState().updatePosition({ x: pedestrian.x, z: pedestrian.z });
      }

      const nearCar = canEnterPlayerCar(pedestrian, car);
      hudTimer.current += dt;
      if (hudTimer.current >= 0.1 || nearCar !== prevCanEnter.current) {
        hudTimer.current = 0;
        prevCanEnter.current = nearCar;
        const dx = car.x - pedestrian.x;
        const dz = car.z - pedestrian.z;
        const viewBasis = cameraBasis(pedestrian.camYaw);
        const screenRight = dx * viewBasis.rightX + dz * viewBasis.rightZ;
        const screenAhead = dx * viewBasis.fwdX + dz * viewBasis.fwdZ;
        st.updateWalking(
          Math.round(pedestrian.speed * 3.6),
          pedestrian.x,
          pedestrian.z,
          pedestrian.heading,
          nearCar,
          Math.hypot(dx, dz),
          Math.atan2(screenRight, screenAhead),
          pedestrian.sprinting,
        );
      }
    }

    // ---- Articulate sculpted hero meshes
    syncHeroPose();

    if (shadowRef.current) {
      shadowRef.current.position.set(pedestrian.x, pedestrian.y + 0.016, pedestrian.z);
    }

    // ---- Parked player car beacon
    if (carMarkerRef.current) {
      carMarkerRef.current.position.set(car.x, 0, car.z);
      carMarkerRef.current.rotation.y = car.heading;
    }
    if (carBeaconConeRef.current) {
      carBeaconConeRef.current.position.y = 2.25 + Math.sin(clock.elapsedTime * 2.4) * 0.14;
      carBeaconConeRef.current.rotation.y = clock.elapsedTime * 1.1;
    }

    // ---- Cinematic 3rd-person hero camera (portrait 50° FOV, 360° orbit-centred)
    const basis = cameraBasis(pedestrian.camYaw);
    const sprintFactor = Math.min(1, pedestrian.speed / SPRINT_SPEED);
    // Subtle over-the-shoulder offset when looking forward; centres smoothly when orbiting to inspect the hero's front.
    const behindAlignment = Math.max(0, Math.cos(pedestrian.camYaw - pedestrian.heading));
    const shoulderOffset = 0.15 * behindAlignment;
    const pivotX = pedestrian.x + basis.rightX * shoulderOffset;
    const pivotZ = pedestrian.z + basis.rightZ * shoulderOffset;

    const dist = pedestrianCameraDistance(preferences.camera) + sprintFactor * 0.45;
    const horizDist = dist * Math.cos(pedestrian.camPitch);
    const camHeight = pedestrian.y + 1.24 + Math.sin(pedestrian.camPitch) * dist;
    const desiredX = pivotX - basis.fwdX * horizDist;
    const desiredZ = pivotZ - basis.fwdZ * horizDist;
    const minGroundY = world.groundHeightAt(desiredX, desiredZ) + 0.45;
    camTarget.set(desiredX, Math.max(minGroundY, camHeight), desiredZ);

    shake.current = Math.max(0, shake.current - dt * 2.4);
    const k = 1 - Math.exp(-dt * 9.5);
    camera.position.lerp(camTarget, k);
    if (shake.current > 0) {
      camera.position.x += (Math.random() - 0.5) * shake.current * 0.22;
      camera.position.y += (Math.random() - 0.5) * shake.current * 0.15;
    }

    const forwardLead = (0.32 + sprintFactor * 0.65) * behindAlignment;
    lookTarget.set(
      pivotX + basis.fwdX * forwardLead,
      pedestrian.y + 1.16 - Math.sin(pedestrian.camPitch) * 0.18,
      pivotZ + basis.fwdZ * forwardLead,
    );
    sharedCameraLook.lerp(lookTarget, 1 - Math.exp(-dt * 14));
    camera.lookAt(sharedCameraLook);

    const cam = camera as THREE.PerspectiveCamera;
    const targetFov = 50 + sprintFactor * 5.5;
    if (Math.abs(cam.fov - targetFov) > 0.05) {
      cam.fov = THREE.MathUtils.damp(cam.fov, targetFov, 4, dt);
      cam.updateProjectionMatrix();
    }
  });

  if (mode !== "walking") return null;

  return (
    <group>
      {/* Grounding ambient contact shadow beneath the hero's sneakers */}
      <mesh ref={shadowRef} rotation-x={-Math.PI / 2} scale={[1.05, 1.05, 1]} renderOrder={1}>
        <planeGeometry />
        <meshBasicMaterial
          map={contact}
          transparent
          depthWrite={false}
          opacity={0.76}
          toneMapped={false}
          polygonOffset
          polygonOffsetFactor={-2}
        />
      </mesh>

      {/* Bespoke sculpted 3D hero character */}
      <group ref={heroRootRef}>
        <group ref={pelvisRef}>
          <mesh geometry={geometries.pelvis.shorts} material={materials.shorts} castShadow receiveShadow />
          <mesh geometry={geometries.pelvis.belt} material={materials.belt} castShadow receiveShadow />
          <mesh geometry={geometries.pelvis.buckle} material={materials.metalSilver} castShadow receiveShadow />
        </group>

        <group ref={tankTopRef}>
          <mesh geometry={geometries.tankTop} material={materials.tankTop} castShadow receiveShadow />
        </group>

        <group ref={neckShouldersRef}>
          <mesh geometry={geometries.neckShoulders} material={materials.skin} castShadow receiveShadow />
          <mesh geometry={geometries.chain} material={materials.chainGold} castShadow />
        </group>

        <group ref={headRef}>
          <mesh geometry={geometries.head} material={materials.face} castShadow receiveShadow />
          <mesh geometry={geometries.eyes} material={materials.eyes} />
          <mesh geometry={geometries.hair} material={materials.hair} castShadow />
          <mesh geometry={geometries.cap} material={materials.cap} castShadow receiveShadow />
        </group>

        <group ref={leftUpperArmRef}>
          <mesh geometry={geometries.leftUpperArm} material={materials.skin} castShadow receiveShadow />
        </group>
        <group ref={rightUpperArmRef}>
          <mesh geometry={geometries.rightUpperArm} material={materials.skin} castShadow receiveShadow />
        </group>

        <group ref={leftForearmRef}>
          <mesh geometry={geometries.leftForearm} material={materials.skin} castShadow receiveShadow />
          <mesh geometry={geometries.watch.strap} material={materials.watchStrap} castShadow />
          <mesh geometry={geometries.watch.bezel} material={materials.metalSilver} castShadow />
          <mesh geometry={geometries.watch.dial} material={materials.watchDial} />
        </group>
        <group ref={rightForearmRef}>
          <mesh geometry={geometries.rightForearm} material={materials.skin} castShadow receiveShadow />
          <mesh geometry={geometries.bracelet} material={materials.bracelet} castShadow />
        </group>

        <group ref={leftHandRef}>
          <mesh geometry={geometries.leftHand} material={materials.skin} castShadow receiveShadow />
        </group>
        <group ref={rightHandRef}>
          <mesh geometry={geometries.rightHand} material={materials.skin} castShadow receiveShadow />
        </group>

        <group ref={leftThighRef}>
          <mesh geometry={geometries.leftThigh} material={materials.shorts} castShadow receiveShadow />
        </group>
        <group ref={rightThighRef}>
          <mesh geometry={geometries.rightThigh} material={materials.shorts} castShadow receiveShadow />
        </group>

        <group ref={leftLowerLegRef}>
          <mesh geometry={geometries.lowerLeg.calfSkin} material={materials.skin} castShadow receiveShadow />
          <mesh geometry={geometries.lowerLeg.crewSock} material={materials.sock} castShadow receiveShadow />
        </group>
        <group ref={rightLowerLegRef}>
          <mesh geometry={geometries.lowerLeg.calfSkin} material={materials.skin} castShadow receiveShadow />
          <mesh geometry={geometries.lowerLeg.crewSock} material={materials.sock} castShadow receiveShadow />
        </group>

        <group ref={leftSneakerRef}>
          <mesh geometry={geometries.sneaker} material={materials.sneaker} castShadow receiveShadow />
        </group>
        <group ref={rightSneakerRef}>
          <mesh geometry={geometries.sneaker} material={materials.sneaker} castShadow receiveShadow />
        </group>
      </group>

      {/* Marker identifying OUR car as the only vehicle we can enter */}
      <group ref={carMarkerRef}>
        <mesh ref={carBeaconConeRef} position={[0, 2.25, 0]} rotation-z={Math.PI}>
          <coneGeometry args={[0.32, 0.68, 5]} />
          <meshStandardMaterial color="#f5ca79" emissive="#e09f3e" emissiveIntensity={1.15} roughness={0.35} />
        </mesh>
        {canEnter && (
          <mesh rotation-x={-Math.PI / 2} position={[0, 0.045, 0]}>
            <ringGeometry args={[2.55, 2.8, 36]} />
            <meshBasicMaterial color="#ffd166" transparent opacity={0.78} depthWrite={false} />
          </mesh>
        )}
      </group>
    </group>
  );
}
