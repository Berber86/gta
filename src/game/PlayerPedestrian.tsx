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
import { BODY_PARTS, type BodyPart, type PedestrianDetail } from "./cityLife/appearance";
import { bodyMetrics } from "./cityLife/anatomy";
import {
  createPartGeometry,
  MESH_KIND_LIST,
  meshKindFor,
  pedestrianMatrices,
  type Appearance,
  type MeshKind,
} from "./cityLife/bodyGeometry";
import { faceTexture } from "./cityLife/faceTexture";
import {
  cameraBasis,
  canEnterPlayerCar,
  createWalkWorld,
  distanceToOrientedBox,
  pedestrianCameraDistance,
  playerLocomotionPose,
  pushOutOfOrientedBox,
  SPRINT_SPEED,
  stepPedestrian,
  trafficCarBox,
} from "./onFoot";

const INSTANCE_CAPACITY = 16;

const HERO_DETAIL: PedestrianDetail = {
  parts: BODY_PARTS,
  segments: 12,
  torsoRings: 8,
  castShadows: true,
};

const HERO_APPEARANCE: Appearance = {
  hairStyle: "crop",
  bag: "none",
  hasCoat: true,
  coatLength: 0.24,
  parts: BODY_PARTS,
};

function heroPartColor(part: BodyPart): string {
  switch (part) {
    case "coat":
    case "abdomen":
    case "chest":
    case "leftUpperArm":
    case "rightUpperArm":
      return "#8f3428";
    case "leftSleeveCuff":
    case "rightSleeveCuff":
      return "#efe5d0";
    case "pelvis":
    case "leftThigh":
    case "leftShin":
    case "rightThigh":
    case "rightShin":
      return "#273240";
    case "leftFoot":
    case "rightFoot":
      return "#ece7dc";
    case "hair":
      return "#241d19";
    case "neck":
    case "head":
    case "leftHand":
    case "rightHand":
    case "leftForearm":
    case "rightForearm":
      return "#d7ad8a";
    default:
      return "#efe5d0";
  }
}

const camTarget = new THREE.Vector3();
const lookTarget = new THREE.Vector3();
const walker = new THREE.Object3D();
const tint = new THREE.Color();

export function PlayerPedestrian() {
  const mode = useGame((s) => s.mode);
  const canEnter = useGame((s) => s.canEnterCar);
  const rain = useSettings((s) => s.preferences.weather) === "rain";
  const { camera, gl } = useThree();

  const world = useMemo(() => createWalkWorld(), []);
  const metrics = useMemo(() => bodyMetrics(1.79, 1.04), []);
  const face = useMemo(() => faceTexture(), []);
  const contact = useMemo(() => contactShadowTexture(), []);

  const geometries = useMemo(() => {
    const built = new Map<MeshKind, THREE.BufferGeometry>();
    for (const kind of MESH_KIND_LIST) {
      built.set(kind, createPartGeometry(kind, HERO_DETAIL));
    }
    return built;
  }, []);

  useEffect(() => () => {
    for (const geometry of geometries.values()) geometry.dispose();
  }, [geometries]);

  const meshes = useRef<Partial<Record<MeshKind, THREE.InstancedMesh>>>({});
  const shadowRef = useRef<THREE.Mesh>(null);
  const carMarkerRef = useRef<THREE.Group>(null);
  const carBeaconConeRef = useRef<THREE.Mesh>(null);
  const hudTimer = useRef(0);
  const navTimer = useRef(0);
  const shake = useRef(0);
  const prevCanEnter = useRef(false);

  useLayoutEffect(() => {
    for (const mesh of Object.values(meshes.current)) {
      if (!mesh) continue;
      mesh.count = 0;
      mesh.instanceColor = new THREE.InstancedBufferAttribute(
        new Float32Array(INSTANCE_CAPACITY * 3).fill(1),
        3,
      );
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

    // ---- Pose and write hero body parts
    const counts: Partial<Record<MeshKind, number>> = {};
    walker.position.set(pedestrian.x, pedestrian.y - (rain ? 0.015 : 0), pedestrian.z);
    // Body rig faces local +Z, whereas game heading = 0 faces world -Z.
    walker.rotation.set(0, pedestrian.heading + Math.PI, 0);
    walker.scale.set(1, rain ? 0.988 : 1, 1);
    walker.updateMatrix();

    const pose = playerLocomotionPose(metrics, pedestrian);
    pedestrianMatrices(pose, metrics, HERO_APPEARANCE, walker.matrix, (part, matrix) => {
      const kind = meshKindFor(part);
      const mesh = meshes.current[kind];
      if (!mesh) return;
      const slot = counts[kind] ?? 0;
      if (slot >= INSTANCE_CAPACITY) return;
      mesh.setMatrixAt(slot, matrix);
      tint.set(heroPartColor(part));
      mesh.setColorAt(slot, tint);
      counts[kind] = slot + 1;
    });

    for (const kind of MESH_KIND_LIST) {
      const mesh = meshes.current[kind];
      if (!mesh) continue;
      mesh.count = counts[kind] ?? 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    if (shadowRef.current) {
      shadowRef.current.position.set(pedestrian.x, pedestrian.y + 0.018, pedestrian.z);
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

    // ---- Third-person pedestrian camera
    const basis = cameraBasis(pedestrian.camYaw);
    const sprintFactor = Math.min(1, pedestrian.speed / SPRINT_SPEED);
    const horizDist = (pedestrianCameraDistance(preferences.camera) + sprintFactor * 0.55) * Math.cos(pedestrian.camPitch);
    const camHeight = pedestrian.y + 1.48 + Math.sin(pedestrian.camPitch) * 3.1;
    const desiredX = pedestrian.x - basis.fwdX * horizDist;
    const desiredZ = pedestrian.z - basis.fwdZ * horizDist;
    const minGroundY = world.groundHeightAt(desiredX, desiredZ) + 0.65;
    camTarget.set(desiredX, Math.max(minGroundY, camHeight), desiredZ);

    shake.current = Math.max(0, shake.current - dt * 2.4);
    const k = 1 - Math.exp(-dt * 8.5);
    camera.position.lerp(camTarget, k);
    if (shake.current > 0) {
      camera.position.x += (Math.random() - 0.5) * shake.current * 0.22;
      camera.position.y += (Math.random() - 0.5) * shake.current * 0.15;
    }

    lookTarget.set(
      pedestrian.x + basis.fwdX * 3.2,
      pedestrian.y + 1.38 - pedestrian.camPitch * 0.75,
      pedestrian.z + basis.fwdZ * 3.2,
    );
    sharedCameraLook.lerp(lookTarget, 1 - Math.exp(-dt * 14));
    camera.lookAt(sharedCameraLook);

    const cam = camera as THREE.PerspectiveCamera;
    const targetFov = 56 + sprintFactor * 6;
    if (Math.abs(cam.fov - targetFov) > 0.05) {
      cam.fov = THREE.MathUtils.damp(cam.fov, targetFov, 4, dt);
      cam.updateProjectionMatrix();
    }
  });

  if (mode !== "walking") return null;

  return (
    <group>
      {/* Soft contact shadow beneath the player's shoes */}
      <mesh ref={shadowRef} rotation-x={-Math.PI / 2} scale={[0.95, 0.95, 1]} renderOrder={1}>
        <planeGeometry />
        <meshBasicMaterial
          map={contact}
          transparent
          depthWrite={false}
          opacity={0.72}
          toneMapped={false}
          polygonOffset
          polygonOffsetFactor={-2}
        />
      </mesh>

      {/* Articulated hero character */}
      {MESH_KIND_LIST.map((kind) => (
        <instancedMesh
          key={kind}
          ref={(mesh) => {
            if (mesh) meshes.current[kind] = mesh;
            else delete meshes.current[kind];
          }}
          args={[geometries.get(kind), undefined, INSTANCE_CAPACITY]}
          castShadow
          receiveShadow={false}
          frustumCulled={false}
          matrixAutoUpdate={false}
        >
          {kind === "head" ? (
            <meshStandardMaterial map={face} roughness={0.75} metalness={0} envMapIntensity={0.4} />
          ) : (
            <meshStandardMaterial
              roughness={0.82}
              metalness={0.03}
              envMapIntensity={gl.capabilities.isWebGL2 ? 0.65 : 0.45}
            />
          )}
        </instancedMesh>
      ))}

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
