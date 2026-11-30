import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { car, player, useGame } from "./store";
import { traffic } from "./Traffic";
import { useNavigation } from "./navigation/store";
import { useQuality } from "./performance/QualityContext";
import { useSettings } from "./settings/store";
import { recordDriving, recordImpact } from "./telemetry/store";
import { soundEngine } from "./audio/soundEngine";
import { createHeroTextures } from "./player/heroTextures";
import { createHeroRig } from "./player/heroRig";
import { computeHeroPose } from "./player/heroPose";
import { computeWalkIntent, walkInput, walkInputManager } from "./player/walkControls";
import { canEnterVehicle, groundHeightAt, isWalkable, PLAYER_RADIUS, resolveWalkMove, shopRoomAt } from "./player/walkable";
import { clearAlongRay } from "./player/cameraRay";
import type { WorldScope } from "./world";
import {
  advanceStrideGait,
  dampAngle,
  dampScalar,
  JOG_SPEED,
  stepWalkCameraYaw,
  targetWalkSpeed,
  walkCameraDistance,
} from "./player/walkSimulation";

const camTarget = new THREE.Vector3();
const lookTarget = new THREE.Vector3();

/**
 * The shortest boom the camera is allowed indoors, in metres. A shop is four
 * and a half metres deep; at 2.3 m the camera still sees the player, the
 * counter and the wall behind it, which is the shot a shop is worth.
 */
const INDOOR_BOOM = 2.3;

function safeCameraDistance(px: number, pz: number, camYaw: number, horiz: number, scope: WorldScope): number {
  // March the boom instead of leaping across it: inside a shop a coarse probe
  // jumped the wall and parked the camera in the street, looking in at the
  // player through the brickwork.
  return clearAlongRay(
    px,
    pz,
    Math.sin(camYaw),
    Math.cos(camYaw),
    horiz,
    (x, z) => !isWalkable(x, z, 0.24, null, scope),
    { step: 0.24, margin: 0.3, minimum: Math.min(0.55, horiz) },
  );
}

function createBoardingRingTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.clearRect(0, 0, 256, 256);
  const g = ctx.createRadialGradient(128, 128, 92, 128, 128, 124);
  g.addColorStop(0.0, "rgba(255,255,255,0)");
  g.addColorStop(0.55, "rgba(255,255,255,0.22)");
  g.addColorStop(0.76, "rgba(255,255,255,0.92)");
  g.addColorStop(0.88, "rgba(255,255,255,0.38)");
  g.addColorStop(1.0, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function PlayerCharacter() {
  const root = useRef<THREE.Group>(null);
  const carRing = useRef<THREE.Group>(null);
  const carRingMat = useRef<THREE.MeshBasicMaterial>(null);
  const ringTex = useMemo(() => createBoardingRingTexture(), []);
  useLayoutEffect(() => () => ringTex?.dispose(), [ringTex]);
  const { camera } = useThree();
  const quality = useQuality();
  const lightweight = quality.tier !== "high";
  const rain = useSettings((state) => state.preferences.weather) === "rain";

  const hudTimer = useRef(0);
  const lastShop = useRef<string | null>(null);
  const navTimer = useRef(0);
  const shake = useRef(0);
  const turnHint = useRef(0);
  const prevMode = useRef(useGame.getState().playerMode);
  const lastStepIndex = useRef(0);

  const textures = useMemo(() => createHeroTextures(), []);
  const heroRig = useMemo(() => createHeroRig(textures, { lightweight }), [textures, lightweight]);

  useLayoutEffect(() => () => {
    heroRig.dispose();
    textures?.dispose();
  }, [heroRig, textures]);

  useLayoutEffect(() => {
    heroRig.setRain(rain);
  }, [heroRig, rain]);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const st = useGame.getState();
    if (st.phase === "playing" && st.playerMode !== prevMode.current) {
      prevMode.current = st.playerMode;
      soundEngine.playCarDoor();
      lastStepIndex.current = Math.floor(player.gait / Math.PI);
    } else if (st.phase !== "playing") {
      prevMode.current = st.playerMode;
    }
    const walkingMode = st.phase === "playing" && st.playerMode === "walking";

    if (root.current) root.current.visible = walkingMode;
    if (!walkingMode) {
      st.setShopVisit(null);
      lastShop.current = null;
    }
    if (carRing.current) {
      carRing.current.visible = walkingMode;
      if (walkingMode) {
        carRing.current.position.set(car.x, groundHeightAt(car.x, car.z) + 0.04, car.z);
        const pulse = 1 + Math.sin(clock.elapsedTime * 3.5) * 0.03;
        carRing.current.scale.set(pulse, 1, pulse);
        if (carRingMat.current) {
          carRingMat.current.color.set(st.canEnterCar ? "#8fe3d5" : "#e8c47d");
          carRingMat.current.opacity = st.canEnterCar ? 0.36 : 0.16;
        }
      }
    }

    if (!walkingMode) return;

    const preferences = useSettings.getState().preferences;

    if (!st.paused) {
      const { dyaw, dpitch } = walkInputManager.consumeLookDelta();
      const intent = computeWalkIntent(walkInput, player.camYaw);
      player.camYaw = stepWalkCameraYaw(
        player.camYaw,
        intent.camTurn,
        dyaw,
        intent.localX,
        intent.localY,
        intent.magnitude,
        dt,
      );
      player.camPitch = THREE.MathUtils.clamp(player.camPitch + dpitch, 0.08, 0.72);

      const desiredSpeed = targetWalkSpeed(intent.magnitude, intent.sprint);
      player.speed = dampScalar(player.speed, desiredSpeed, intent.magnitude > 0 ? 14 : 18, dt);
      if (player.speed < 0.02 && intent.magnitude <= 0) player.speed = 0;

      let headingDelta = 0;
      if (intent.magnitude > 0.04) {
        const targetHeading = Math.atan2(-intent.dirX, -intent.dirZ);
        headingDelta = Math.atan2(
          Math.sin(targetHeading - player.heading),
          Math.cos(targetHeading - player.heading),
        );
        player.heading = dampAngle(player.heading, targetHeading, 15, dt);
      }
      turnHint.current = dampScalar(turnHint.current, THREE.MathUtils.clamp(headingDelta, -1, 1), 10, dt);

      const prevX = player.x;
      const prevZ = player.z;
      const moveX = intent.magnitude > 0 ? intent.dirX : -Math.sin(player.heading);
      const moveZ = intent.magnitude > 0 ? intent.dirZ : -Math.cos(player.heading);
      const stepX = player.x + moveX * player.speed * dt;
      const stepZ = player.z + moveZ * player.speed * dt;
      const vehiclePose = { x: car.x, z: car.z, heading: car.heading };
      const resolved = resolveWalkMove(player.x, player.z, stepX, stepZ, PLAYER_RADIUS, vehiclePose, st.worldScope);
      player.x = resolved.x;
      player.z = resolved.z;

      // Traffic collisions on foot
      player.hitCooldown = Math.max(0, player.hitCooldown - dt);
      for (const t of traffic) {
        const halfX = (t.axis === "x" ? 2.45 : 1.0) + PLAYER_RADIUS;
        const halfZ = (t.axis === "x" ? 1.0 : 2.45) + PLAYER_RADIUS;
        const dx = player.x - t.x;
        const dz = player.z - t.z;
        if (Math.abs(dx) < halfX && Math.abs(dz) < halfZ) {
          let pushedX = player.x;
          let pushedZ = player.z;
          if (t.axis === "z") {
            pushedX = t.x + (dx >= 0 ? 1 : -1) * halfX;
          } else {
            pushedZ = t.z + (dz >= 0 ? 1 : -1) * halfZ;
          }
          const safe = resolveWalkMove(player.x, player.z, pushedX, pushedZ, PLAYER_RADIUS, vehiclePose, st.worldScope);
          player.x = safe.x;
          player.z = safe.z;
          if (t.speed > 2.5 && player.hitCooldown <= 0) {
            st.addDamage(Math.min(12, 3 + t.speed * 0.45));
            recordImpact();
            soundEngine.playImpact(0.55);
            shake.current = 0.55;
            player.hitCooldown = 0.8;
            t.speed = Math.max(1.5, t.speed * 0.35);
          }
        }
      }

      const targetGround = groundHeightAt(player.x, player.z);
      player.y = dampScalar(player.y, targetGround, 18, dt);

      const movedDist = Math.hypot(player.x - prevX, player.z - prevZ);
      const actualSpeed = dt > 1e-5 ? movedDist / dt : 0;
      player.idleTime += dt;
      player.gait = advanceStrideGait(player.gait, actualSpeed, dt);
      const moving = actualSpeed > 0.25;
      const stepIndex = Math.floor(player.gait / Math.PI);
      if (moving && stepIndex !== lastStepIndex.current) {
        lastStepIndex.current = stepIndex;
        soundEngine.playFootstep(intent.sprint);
      }
      player.moveBlend = dampScalar(player.moveBlend, moving ? 1 : 0, moving ? 14 : 10, dt);

      recordDriving({ x: player.x, z: player.z }, actualSpeed * 3.6, dt);
      navTimer.current += dt;
      if (navTimer.current >= 0.4) {
        navTimer.current = 0;
        useNavigation.getState().updatePosition({ x: player.x, z: player.z }, st.worldScope);
      }

      const canEnter = canEnterVehicle(player.x, player.z, car.x, car.z, car.heading);
      hudTimer.current += dt;
      if (hudTimer.current >= 0.1 || canEnter !== st.canEnterCar) {
        hudTimer.current = 0;
        st.updateWalking(Math.round(actualSpeed * 3.6), player.x, player.z, player.heading, canEnter);
        // Which shop is the player standing in, for the plaque over the HUD.
        const room = shopRoomAt(player.x, player.z);
        const shopKey = room ? `${room.name}|${room.kind}` : null;
        if (shopKey !== lastShop.current) {
          lastShop.current = shopKey;
          if (room) soundEngine.playShopBell();
        }
        st.setShopVisit(room ? { name: room.name, subtitle: room.subtitle, kind: room.kind } : null);
      }

      // Third-person walking camera framed slightly above chest/head. Inside a
      // shop the boom is allowed to shorten, but only to the room's own corner:
      // letting it collapse all the way put the camera in the back of the
      // player's head, and the room — the reason you walked in — left the shot.
      const baseDist = walkCameraDistance(preferences.camera);
      const reach = Math.cos(player.camPitch) * baseDist;
      const raw = safeCameraDistance(player.x, player.z, player.camYaw, reach, st.worldScope);
      const indoors = shopRoomAt(player.x, player.z) !== null;
      // The longer boom is only taken if it ends in open floor: forced through
      // a wall it would put the camera outside the shop looking in.
      const wanted = indoors ? Math.max(raw, INDOOR_BOOM) : raw;
      const wantedClear = !indoors || isWalkable(
        player.x + Math.sin(player.camYaw) * wanted,
        player.z + Math.cos(player.camYaw) * wanted,
        0.18,
        null,
        st.worldScope,
      );
      const horiz = wantedClear ? wanted : raw;
      const vert = Math.sin(player.camPitch) * baseDist;
      camTarget.set(
        player.x + Math.sin(player.camYaw) * horiz,
        player.y + (indoors ? 1.62 : 1.40) + vert,
        player.z + Math.cos(player.camYaw) * horiz,
      );
      shake.current = Math.max(0, shake.current - dt * 2.2);
      const k = 1 - Math.exp(-dt * 10);
      camera.position.lerp(camTarget, k);
      // In a shop the boom has nowhere to go: once it is shorter than the
      // player's own shoulders, step out of the shot rather than fill it with
      // the back of a head.
      if (root.current) root.current.visible = horiz > 0.95;
      if (shake.current > 0) {
        camera.position.x += (Math.random() - 0.5) * shake.current * 0.22;
        camera.position.y += (Math.random() - 0.5) * shake.current * 0.16;
      }
      lookTarget.set(
        player.x - Math.sin(player.camYaw) * 1.2,
        player.y + 1.34,
        player.z - Math.cos(player.camYaw) * 1.2,
      );
      camera.lookAt(lookTarget);

      const cam = camera as THREE.PerspectiveCamera;
      const targetFov = 58 + (intent.sprint && moving ? 3 : 0);
      if (Math.abs(cam.fov - targetFov) > 0.05) {
        cam.fov = dampScalar(cam.fov, targetFov, 5, dt);
        cam.updateProjectionMatrix();
      }
    }

    // Pose character hierarchy even when paused so it remains visible behind modal panels
    // Local hero model faces +Z; game heading=0 faces -Z.
    heroRig.root.position.set(player.x, player.y, player.z);
    heroRig.root.rotation.set(0, player.heading + Math.PI, 0);
    const pose = computeHeroPose(
      player.gait,
      player.idleTime,
      player.moveBlend,
      player.speed / JOG_SPEED,
      turnHint.current,
    );
    heroRig.applyPose(pose);
  });

  return (
    <>
      <group ref={root} visible={false}>
        <primitive object={heroRig.root} />
      </group>
      <group ref={carRing} visible={false}>
        <mesh rotation-x={-Math.PI / 2}>
          <planeGeometry args={[5.9, 5.9]} />
          <meshBasicMaterial
            ref={carRingMat}
            map={ringTex}
            color="#8fe3d5"
            transparent
            opacity={0.32}
            depthWrite={false}
            polygonOffset
            polygonOffsetFactor={-3}
          />
        </mesh>
      </group>
    </>
  );
}
