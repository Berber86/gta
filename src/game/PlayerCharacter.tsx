import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { car, player, useGame } from "./store";
import { traffic } from "./Traffic";
import { useNavigation } from "./navigation/store";
import { useSettings } from "./settings/store";
import { recordDriving, recordImpact } from "./telemetry/store";
import { bodyPartColor, pedestrianDetail } from "./cityLife/appearance";
import { bodyMetrics } from "./cityLife/anatomy";
import { createPartGeometry, MESH_KIND_LIST, meshKindFor, pedestrianMatrices, type MeshKind } from "./cityLife/bodyGeometry";
import { faceTexture } from "./cityLife/faceTexture";
import type { Pedestrian } from "./cityLife/pedestrians";
import { walkInput, walkInputManager } from "./player/walkControls";
import { computeWalkIntent } from "./player/walkControls";
import { canEnterVehicle, groundHeightAt, isWalkable, PLAYER_RADIUS, resolveWalkMove } from "./player/walkable";
import {
  advanceStrideGait,
  dampAngle,
  dampScalar,
  JOG_SPEED,
  playerWalkPose,
  stepWalkCameraYaw,
  targetWalkSpeed,
  walkCameraDistance,
} from "./player/walkSimulation";

const HERO_CHARACTER: Pedestrian = {
  id: 1, // keeps long sleeves (id % 4 !== 0)
  segment: { avenue: 0, side: 1, x: 9.1, minZ: -600, maxZ: 50 },
  initialDistance: 0,
  direction: 1,
  speed: 1.4,
  height: 1.78,
  build: 1.0,
  shirt: "#f3efe6",
  trousers: "#26303d",
  skin: "#cfa07e",
  hair: "#241f1c",
  outfit: {
    shirt: "#f3efe6",
    coat: "#264e57",
    trousers: "#26303d",
    shoes: "#e8e2d4",
    skin: "#cfa07e",
    hair: "#241f1c",
    bag: "none",
    fit: 1,
    hairStyle: "crop",
    coatLength: 0.24,
  },
  strideSpeed: 1.4,
  kerbOffset: 0,
  weaveAmplitude: 0,
  weaveRate: 0,
  armSwing: 1,
  handsInPockets: false,
  greets: false,
  idlePhase: 0,
  gaitOffset: 0,
  walkSeconds: 100,
  pauseSeconds: 0,
  scheduleOffset: 0,
};

const MESH_CAPACITIES: Record<MeshKind, number> = {
  head: 1,
  hair: 1,
  neck: 1,
  hand: 2,
  foot: 2,
  shell: 12,
  cuff: 3,
  bag: 1,
};

const walkerObject = new THREE.Object3D();
const colorScratch = new THREE.Color();
const camTarget = new THREE.Vector3();
const lookTarget = new THREE.Vector3();

function safeCameraDistance(px: number, pz: number, camYaw: number, horiz: number): number {
  const dirX = Math.sin(camYaw);
  const dirZ = Math.cos(camYaw);
  for (const frac of [1, 0.78, 0.56, 0.36]) {
    const cx = px + dirX * horiz * frac;
    const cz = pz + dirZ * horiz * frac;
    if (isWalkable(cx, cz, 0.24)) return horiz * frac;
  }
  return horiz * 0.32;
}

export function PlayerCharacter() {
  const root = useRef<THREE.Group>(null);
  const carRing = useRef<THREE.Group>(null);
  const carRingMat = useRef<THREE.MeshBasicMaterial>(null);
  const meshes = useRef<Partial<Record<MeshKind, THREE.InstancedMesh>>>({});
  const counts = useRef<Partial<Record<MeshKind, number>>>({});
  const { camera } = useThree();
  const rain = useSettings((state) => state.preferences.weather) === "rain";

  const hudTimer = useRef(0);
  const navTimer = useRef(0);
  const shake = useRef(0);

  const detail = useMemo(() => pedestrianDetail("high"), []);
  const metrics = useMemo(() => bodyMetrics(HERO_CHARACTER.height, HERO_CHARACTER.build), []);
  const face = useMemo(() => faceTexture(), []);
  const geometries = useMemo(() => {
    const built = new Map<MeshKind, THREE.BufferGeometry>();
    for (const kind of MESH_KIND_LIST) built.set(kind, createPartGeometry(kind, detail));
    return built;
  }, [detail]);

  useLayoutEffect(() => () => {
    for (const geometry of geometries.values()) geometry.dispose();
  }, [geometries]);

  useLayoutEffect(() => {
    for (const kind of MESH_KIND_LIST) {
      const mesh = meshes.current[kind];
      if (!mesh) continue;
      mesh.count = 0;
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MESH_CAPACITIES[kind] * 3).fill(1), 3);
    }
  }, []);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const st = useGame.getState();
    const walkingMode = st.phase === "playing" && st.playerMode === "walking";

    if (root.current) root.current.visible = walkingMode;
    if (carRing.current) {
      carRing.current.visible = walkingMode;
      if (walkingMode) {
        carRing.current.position.set(car.x, groundHeightAt(car.x, car.z) + 0.04, car.z);
        const pulse = 1 + Math.sin(clock.elapsedTime * 3.5) * 0.03;
        carRing.current.scale.set(pulse, 1, pulse);
        if (carRingMat.current) {
          carRingMat.current.color.set(st.canEnterCar ? "#78ebe0" : "#f2c879");
          carRingMat.current.opacity = st.canEnterCar ? 0.72 : 0.28;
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

      if (intent.magnitude > 0.04) {
        const targetHeading = Math.atan2(-intent.dirX, -intent.dirZ);
        player.heading = dampAngle(player.heading, targetHeading, 15, dt);
      }

      const prevX = player.x;
      const prevZ = player.z;
      const moveX = intent.magnitude > 0 ? intent.dirX : -Math.sin(player.heading);
      const moveZ = intent.magnitude > 0 ? intent.dirZ : -Math.cos(player.heading);
      const stepX = player.x + moveX * player.speed * dt;
      const stepZ = player.z + moveZ * player.speed * dt;
      const vehiclePose = { x: car.x, z: car.z, heading: car.heading };
      const resolved = resolveWalkMove(player.x, player.z, stepX, stepZ, PLAYER_RADIUS, vehiclePose);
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
          const safe = resolveWalkMove(player.x, player.z, pushedX, pushedZ, PLAYER_RADIUS, vehiclePose);
          player.x = safe.x;
          player.z = safe.z;
          if (t.speed > 2.5 && player.hitCooldown <= 0) {
            st.addDamage(Math.min(12, 3 + t.speed * 0.45));
            recordImpact();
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
      player.moveBlend = dampScalar(player.moveBlend, moving ? 1 : 0, moving ? 14 : 10, dt);

      recordDriving({ x: player.x, z: player.z }, actualSpeed * 3.6, dt);
      navTimer.current += dt;
      if (navTimer.current >= 0.4) {
        navTimer.current = 0;
        useNavigation.getState().updatePosition({ x: player.x, z: player.z });
      }

      const canEnter = canEnterVehicle(player.x, player.z, car.x, car.z, car.heading);
      hudTimer.current += dt;
      if (hudTimer.current >= 0.1 || canEnter !== st.canEnterCar) {
        hudTimer.current = 0;
        st.updateWalking(Math.round(actualSpeed * 3.6), player.x, player.z, player.heading, canEnter);
      }

      // Third-person walking camera
      const baseDist = walkCameraDistance(preferences.camera);
      const horiz = safeCameraDistance(player.x, player.z, player.camYaw, Math.cos(player.camPitch) * baseDist);
      const vert = Math.sin(player.camPitch) * baseDist;
      camTarget.set(
        player.x + Math.sin(player.camYaw) * horiz,
        player.y + 1.38 + vert,
        player.z + Math.cos(player.camYaw) * horiz,
      );
      shake.current = Math.max(0, shake.current - dt * 2.2);
      const k = 1 - Math.exp(-dt * 10);
      camera.position.lerp(camTarget, k);
      if (shake.current > 0) {
        camera.position.x += (Math.random() - 0.5) * shake.current * 0.22;
        camera.position.y += (Math.random() - 0.5) * shake.current * 0.16;
      }
      lookTarget.set(
        player.x - Math.sin(player.camYaw) * 1.2,
        player.y + 1.32,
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

    // Pose character meshes even when paused so it remains visible behind modal panels
    for (const kind of MESH_KIND_LIST) counts.current[kind] = 0;
    walkerObject.position.set(player.x, player.y, player.z);
    // Pedestrian rig faces local +Z; our heading convention faces -Z at heading=0.
    walkerObject.rotation.set(0, player.heading + Math.PI, 0);
    walkerObject.scale.set(1, rain ? 0.985 : 1, 1);
    walkerObject.updateMatrix();

    const pose = playerWalkPose(
      metrics,
      player.gait,
      player.idleTime,
      player.moveBlend,
      player.speed / JOG_SPEED,
    );
    const appearance = {
      hairStyle: HERO_CHARACTER.outfit.hairStyle,
      bag: HERO_CHARACTER.outfit.bag,
      hasCoat: HERO_CHARACTER.outfit.coat !== null,
      coatLength: HERO_CHARACTER.outfit.coatLength,
      parts: detail.parts,
    };

    pedestrianMatrices(pose, metrics, appearance, walkerObject.matrix, (part, matrix) => {
      const kind = meshKindFor(part);
      const mesh = meshes.current[kind];
      if (!mesh) return;
      const slot = counts.current[kind] ?? 0;
      if (slot >= MESH_CAPACITIES[kind]) return;
      mesh.setMatrixAt(slot, matrix);
      colorScratch.set(bodyPartColor(HERO_CHARACTER, part));
      mesh.setColorAt(slot, colorScratch);
      counts.current[kind] = slot + 1;
    });

    for (const kind of MESH_KIND_LIST) {
      const mesh = meshes.current[kind];
      if (!mesh) continue;
      mesh.count = counts.current[kind] ?? 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  });

  return (
    <>
      <group ref={root} visible={false}>
        {MESH_KIND_LIST.map((kind) => (
          <instancedMesh
            key={kind}
            ref={(mesh) => {
              if (mesh) meshes.current[kind] = mesh;
              else delete meshes.current[kind];
            }}
            args={[geometries.get(kind), undefined, MESH_CAPACITIES[kind]]}
            castShadow
            receiveShadow={false}
            frustumCulled={false}
            matrixAutoUpdate={false}
          >
            {kind === "head"
              ? <meshStandardMaterial map={face} roughness={0.78} metalness={0} envMapIntensity={0.35} />
              : <meshStandardMaterial roughness={0.85} metalness={0.02} envMapIntensity={0.55} />}
          </instancedMesh>
        ))}
      </group>
      <group ref={carRing} visible={false}>
        <mesh rotation-x={-Math.PI / 2}>
          <ringGeometry args={[2.65, 2.86, 36]} />
          <meshBasicMaterial ref={carRingMat} color="#78ebe0" transparent opacity={0.4} depthWrite={false} />
        </mesh>
      </group>
    </>
  );
}
