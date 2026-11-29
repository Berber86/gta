import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { playerFocus, useGame } from "../store";
import { useSettings } from "../settings/store";
import { contactShadowTexture } from "../textures";
import { bodyPartColor, hasBareCalves, hasBareForearms, pedestrianDetail } from "./appearance";
import { bodyMetrics, walkPose, type RigOptions } from "./anatomy";
import {
  createPartGeometry,
  maxSlotsPerPerson,
  MESH_KIND_LIST,
  pedestrianMatrices,
  resolveMeshKind,
  type Appearance,
  type MeshKind,
} from "./bodyGeometry";
import { createCrowdTextures, type CrowdTextureSet } from "./crowdTextures";
import { createPedestrians, nearestPedestrians, pedestrianPosition, type Pedestrian } from "./pedestrians";
import { useQuality } from "../performance/QualityContext";

const MAX_VISIBLE = 48;
const VISIBILITY_RADIUS = 125;
/** Where the pavement surface sits above the road; the rig works from the ground up. */
const PAVEMENT_TOP = 0.15;

/** A greeting lasts two and a half seconds and repeats about every twelve. */
function waveFor(person: Pedestrian, since: number): number {
  const cycle = 12 + (person.id % 5) * 1.7;
  const t = ((since % cycle) + cycle) % cycle;
  if (t > 2.6) return 0;
  const u = t / 2.6;
  return u < 0.25 ? u / 0.25 : u > 0.8 ? (1 - u) / 0.2 : 1;
}

/**
 * Subtle, natural head-turn angle toward the player when passing within ~8.5 m
 * on the sidewalk, clamped to comfortable human neck rotation.
 */
function playerAwarenessYaw(
  personX: number,
  personZ: number,
  facingDirection: -1 | 1,
  focusX: number,
  focusZ: number,
): number {
  const dx = focusX - personX;
  const dz = focusZ - personZ;
  const distSq = dx * dx + dz * dz;
  if (distSq > 72 || distSq < 0.25) return 0;
  // Convert world offset into pedestrian local frame (+Z forward, +X local side).
  const localZ = facingDirection === 1 ? dz : -dz;
  const localX = facingDirection === 1 ? dx : -dx;
  if (localZ <= 0.2) return 0; // behind the pedestrian's field of view
  const rawYaw = Math.atan2(localX, localZ);
  if (Math.abs(rawYaw) > 1.05) return 0;
  const dist = Math.sqrt(distSq);
  const weight = dist < 4.5 ? 0.65 : ((8.5 - dist) / 4.0) * 0.65;
  return Math.max(-0.58, Math.min(0.58, rawYaw * weight));
}

const walker = new THREE.Object3D();
const shadowObj = new THREE.Object3D();
const colour = new THREE.Color();
const metricsCache = new Map<string, ReturnType<typeof bodyMetrics>>();

function metricsFor(person: Pedestrian) {
  const key = `${person.height.toFixed(3)}:${person.build.toFixed(3)}`;
  let metrics = metricsCache.get(key);
  if (!metrics) {
    metrics = bodyMetrics(person.height, person.build);
    metricsCache.set(key, metrics);
  }
  return metrics;
}

function createMaterialForKind(
  kind: MeshKind,
  textures: CrowdTextureSet,
  envBoost: number,
): THREE.Material {
  switch (kind) {
    case "head":
      return new THREE.MeshPhysicalMaterial({
        map: textures.faceMap,
        normalMap: textures.skinNormalMap,
        normalScale: new THREE.Vector2(0.16, 0.16),
        roughness: 0.54,
        metalness: 0,
        sheen: 0.36,
        sheenRoughness: 0.56,
        sheenColor: new THREE.Color("#f0a882"),
        clearcoat: 0.08,
        clearcoatRoughness: 0.44,
        envMapIntensity: envBoost,
      });

    case "eyes": {
      const eyeMat = new THREE.MeshPhysicalMaterial({
        map: textures.eyeMap,
        roughness: 0.10,
        metalness: 0,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        envMapIntensity: 1.45,
      });
      eyeMat.customProgramCacheKey = () => "crowd-eye-iris-tint";
      eyeMat.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <color_fragment>",
          `#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
            float eyeLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
            float irisMask = smoothstep(0.03, 0.12, eyeLum) * (1.0 - smoothstep(0.58, 0.76, eyeLum));
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vColor.rgb * 1.75, irisMask);
          #endif`,
        );
      };
      return eyeMat;
    }

    case "skinLimb":
    case "leftHand":
    case "rightHand":
      return new THREE.MeshPhysicalMaterial({
        normalMap: textures.skinNormalMap,
        normalScale: new THREE.Vector2(0.18, 0.18),
        roughness: 0.53,
        metalness: 0,
        sheen: 0.38,
        sheenRoughness: 0.55,
        sheenColor: new THREE.Color("#efa67f"),
        clearcoat: 0.08,
        clearcoatRoughness: 0.42,
        envMapIntensity: envBoost,
      });

    case "hairCrop":
    case "hairBob":
    case "hairPonytail":
      return new THREE.MeshPhysicalMaterial({
        normalMap: textures.hairNormalMap,
        normalScale: new THREE.Vector2(0.68, 0.68),
        roughness: 0.62,
        metalness: 0.02,
        sheen: 0.55,
        sheenRoughness: 0.44,
        sheenColor: new THREE.Color("#e8dfd6"),
        envMapIntensity: envBoost * 0.75,
        side: THREE.DoubleSide,
      });

    case "torso":
    case "collar":
    case "cuff":
      return new THREE.MeshPhysicalMaterial({
        normalMap: textures.wovenNormalMap,
        normalScale: new THREE.Vector2(0.54, 0.54),
        roughness: 0.84,
        metalness: 0,
        sheen: 0.38,
        sheenRoughness: 0.84,
        sheenColor: new THREE.Color("#f5f1e8"),
        envMapIntensity: envBoost * 0.7,
        side: THREE.DoubleSide,
      });

    case "coat":
    case "pelvis":
    case "clothLimb":
    case "hat":
      return new THREE.MeshPhysicalMaterial({
        normalMap: textures.twillNormalMap,
        normalScale: new THREE.Vector2(0.52, 0.52),
        roughness: 0.82,
        metalness: 0,
        sheen: 0.28,
        sheenRoughness: 0.86,
        sheenColor: new THREE.Color("#dedad0"),
        envMapIntensity: envBoost * 0.7,
        side: THREE.DoubleSide,
      });

    case "sunglasses":
      return new THREE.MeshPhysicalMaterial({
        roughness: 0.10,
        metalness: 0.34,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        envMapIntensity: 1.5,
      });

    case "shoe":
    case "belt":
    case "watch":
      return new THREE.MeshStandardMaterial({
        vertexColors: true,
        normalMap: textures.leatherNormalMap,
        normalScale: new THREE.Vector2(0.36, 0.36),
        roughness: 0.48,
        metalness: 0.14,
        envMapIntensity: envBoost * 0.95,
      });

    case "bagBackpack":
    case "bagTote":
    case "bagShoulder":
      return new THREE.MeshStandardMaterial({
        normalMap: textures.leatherNormalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.62,
        metalness: 0.06,
        envMapIntensity: envBoost * 0.8,
      });

    case "phone":
      return new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.20,
        metalness: 0.36,
        envMapIntensity: 1.25,
      });
  }
}

export function Pedestrians() {
  const quality = useQuality();
  const detail = useMemo(() => pedestrianDetail(quality.tier), [quality.tier]);
  const maxVisible = Math.min(MAX_VISIBLE, quality.pedestrians);
  const people = useMemo(() => createPedestrians(), []);
  const rain = useSettings((state) => state.preferences.weather) === "rain";
  const gl = useThree((state) => state.gl);

  const meshes = useRef<Partial<Record<MeshKind, THREE.InstancedMesh>>>({});
  const shadowMeshRef = useRef<THREE.InstancedMesh>(null);
  const elapsed = useRef(0);
  const refresh = useRef(1);
  const visible = useRef<Pedestrian[]>([]);
  const counts = useRef<Partial<Record<MeshKind, number>>>({});

  const kinds = MESH_KIND_LIST;
  const textures = useMemo(() => createCrowdTextures(), []);
  const contactShadow = useMemo(() => contactShadowTexture(), []);

  const geometries = useMemo(() => {
    const built = new Map<MeshKind, THREE.BufferGeometry>();
    for (const kind of kinds) built.set(kind, createPartGeometry(kind, detail));
    return built;
  }, [kinds, detail]);

  const materials = useMemo(() => {
    const envBoost = gl.capabilities.isWebGL2 ? 0.75 : 0.5;
    const built = new Map<MeshKind, THREE.Material>();
    for (const kind of kinds) {
      built.set(kind, createMaterialForKind(kind, textures, envBoost));
    }
    return built;
  }, [gl.capabilities.isWebGL2, kinds, textures]);

  useEffect(() => {
    // Subtle rain wetness on skin & outerwear across the crowd.
    for (const kind of ["head", "skinLimb", "leftHand", "rightHand"] as const) {
      const mat = materials.get(kind) as THREE.MeshPhysicalMaterial | undefined;
      if (mat) {
        mat.roughness = rain ? 0.37 : 0.54;
        mat.clearcoat = rain ? 0.26 : 0.08;
      }
    }
    for (const kind of ["coat", "pelvis", "clothLimb", "hat"] as const) {
      const mat = materials.get(kind) as THREE.MeshPhysicalMaterial | undefined;
      if (mat) mat.roughness = rain ? 0.66 : 0.82;
    }
  }, [materials, rain]);

  useLayoutEffect(
    () => () => {
      for (const geometry of geometries.values()) geometry.dispose();
    },
    [geometries],
  );

  useEffect(
    () => () => {
      for (const material of materials.values()) material.dispose();
      textures.dispose();
    },
    [materials, textures],
  );

  useLayoutEffect(() => {
    for (const kind of kinds) {
      const mesh = meshes.current[kind];
      if (!mesh) continue;
      const cap = maxVisible * maxSlotsPerPerson(kind);
      mesh.count = 0;
      mesh.instanceColor = new THREE.InstancedBufferAttribute(
        new Float32Array(cap * 3).fill(1),
        3,
      );
    }
    if (shadowMeshRef.current) {
      shadowMeshRef.current.count = 0;
    }
  }, [kinds, maxVisible]);

  useFrame((_, delta) => {
    if (!useGame.getState().paused) elapsed.current += Math.min(delta, 0.05);
    refresh.current += delta;
    if (refresh.current >= 0.30) {
      refresh.current = 0;
      visible.current = nearestPedestrians(
        people,
        elapsed.current,
        playerFocus.x,
        playerFocus.z,
        VISIBILITY_RADIUS,
        maxVisible,
      );
    }

    // Reset per-kind instance counters every frame so every pedestrian renders intact.
    for (const kind of kinds) counts.current[kind] = 0;

    const rigOptions: RigOptions = { armSwing: 1, idlePhase: 0 };
    const shadowMesh = shadowMeshRef.current;
    let shadowCount = 0;

    visible.current.forEach((person) => {
      const position = pedestrianPosition(person, elapsed.current);
      const metrics = metricsFor(person);
      const groundY = PAVEMENT_TOP - (rain ? 0.015 : 0);
      walker.position.set(position.x, groundY, position.z);
      // Facing: the model looks down +Z, and the pavement runs along Z.
      walker.rotation.set(0, position.direction === 1 ? 0 : Math.PI, 0);
      walker.scale.set(1, rain ? 0.988 : 1, 1);
      walker.updateMatrix();

      if (shadowMesh && shadowCount < maxVisible) {
        shadowObj.position.set(position.x, PAVEMENT_TOP + 0.012, position.z);
        shadowObj.rotation.set(-Math.PI / 2, 0, 0);
        const s = 0.78 * (person.height / 1.75);
        shadowObj.scale.set(s, s, 1);
        shadowObj.updateMatrix();
        shadowMesh.setMatrixAt(shadowCount++, shadowObj.matrix);
      }

      const holdingPhone = position.waiting && person.outfit.checksPhone && !rain;
      rigOptions.armSwing = person.armSwing;
      rigOptions.idlePhase = person.idlePhase;
      rigOptions.handsInPockets = !holdingPhone && person.handsInPockets;

      if (person.greets && !position.waiting) {
        const dz = position.z - playerFocus.z;
        const dx = position.x - playerFocus.x;
        const near = Math.hypot(dx, dz);
        const close = near < 22 ? 1 : near < 30 ? (30 - near) / 8 : 0;
        const since = elapsed.current - person.idlePhase * 7;
        rigOptions.wave = waveFor(person, since) * close;
      } else {
        rigOptions.wave = 0;
      }

      const pose = walkPose(
        metrics,
        position.gait,
        position.waiting,
        position.walkingTime + person.idlePhase,
        rigOptions,
      );

      const lookYawOffset = holdingPhone
        ? 0
        : playerAwarenessYaw(position.x, position.z, position.direction, playerFocus.x, playerFocus.z);

      const appearance: Appearance = {
        hairStyle: person.outfit.hairStyle,
        bag: person.outfit.bag,
        hasCoat: person.outfit.coat !== null,
        coatLength: person.outfit.coatLength,
        parts: detail.parts,
        archetype: person.outfit.archetype,
        bareForearms: hasBareForearms(person),
        bareCalves: hasBareCalves(person),
        sleeveStyle: person.outfit.sleeveStyle,
        hatStyle: person.outfit.hatStyle,
        sunglasses: person.outfit.sunglasses,
        watch: person.outfit.watch,
        holdingPhone,
        lookYawOffset,
      };

      pedestrianMatrices(pose, metrics, appearance, walker.matrix, (part, matrix) => {
        const kind = resolveMeshKind(part, appearance);
        const mesh = meshes.current[kind];
        if (!mesh) return;
        const slot = counts.current[kind] ?? 0;
        const limit = maxVisible * maxSlotsPerPerson(kind);
        if (slot >= limit) return;
        mesh.setMatrixAt(slot, matrix);
        colour.set(bodyPartColor(person, part));
        mesh.setColorAt(slot, colour);
        counts.current[kind] = slot + 1;
      });
    });

    for (const kind of kinds) {
      const mesh = meshes.current[kind];
      if (!mesh) continue;
      mesh.count = counts.current[kind] ?? 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    if (shadowMesh) {
      shadowMesh.count = shadowCount;
      shadowMesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      {/* Grounding soft ambient contact shadows under every nearby pedestrian */}
      <instancedMesh
        ref={shadowMeshRef}
        args={[undefined, undefined, maxVisible]}
        frustumCulled={false}
        matrixAutoUpdate={false}
        renderOrder={1}
      >
        <planeGeometry />
        <meshBasicMaterial
          map={contactShadow}
          transparent
          depthWrite={false}
          opacity={0.58}
          toneMapped={false}
          polygonOffset
          polygonOffsetFactor={-2}
        />
      </instancedMesh>

      {kinds.map((kind) => {
        const capacity = maxVisible * maxSlotsPerPerson(kind);
        return (
          <instancedMesh
            key={kind}
            ref={(mesh) => {
              if (mesh) meshes.current[kind] = mesh;
              else delete meshes.current[kind];
            }}
            args={[geometries.get(kind), materials.get(kind), capacity]}
            castShadow={detail.castShadows}
            receiveShadow={detail.castShadows}
            frustumCulled={false}
            matrixAutoUpdate={false}
          />
        );
      })}
    </group>
  );
}
