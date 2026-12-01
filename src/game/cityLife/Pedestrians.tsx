import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { focusPosition, useGame } from "../store";
import { useSettings } from "../settings/store";
import { bodyPartColor, pedestrianDetail } from "./appearance";
import { bodyMetrics, walkPose, type RigOptions } from "./anatomy";
import { createPartGeometry, meshKindFor, pedestrianMatrices, MESH_KIND_LIST, type MeshKind } from "./bodyGeometry";
import { createPedestrians, nearestPedestrians, pedestrianPosition, type Pedestrian } from "./pedestrians";
import { faceTexture } from "./faceTexture";
import { useQuality } from "../performance/QualityContext";
import { createNpcRig, type NpcRig } from "./npcRig";
import { getNpcTextureAtlas } from "./npcTextures";
import { clearActivePedestrians, isCarHornAlertActive, recordActivePedestrian } from "./pedestrianProximity";
import {
  getCharacterContactShadowGeometry,
  getCharacterContactShadowTexture,
} from "../characters/contactShadow";
import { applyHeroFabricSheenShader, applyHeroSkinSssShader } from "../player/heroShaders";
import type { WorldScope } from "../world";

const MAX_VISIBLE = 48;
const VISIBILITY_RADIUS = 120;
/** Where the pavement surface sits above the road; the rig works from the ground up. */
const PAVEMENT_TOP = 0.15;

const NEAR_POOL_BY_TIER = {
  high: { poolSize: 14, radius: 52 },
  medium: { poolSize: 8, radius: 34 },
  low: { poolSize: 4, radius: 22 },
} as const;

function maxInstancesForKind(kind: MeshKind, maxPeople: number): number {
  switch (kind) {
    case "shell":
      return maxPeople * 12;
    case "cuff":
      return maxPeople * 3;
    case "hand":
    case "foot":
      return maxPeople * 2;
    default:
      return maxPeople;
  }
}

/** A greeting lasts two and a half seconds and repeats about every twelve. */
function waveFor(person: Pedestrian, since: number): number {
  const cycle = 12 + (person.id % 5) * 1.7;
  const t = ((since % cycle) + cycle) % cycle;
  if (t > 2.6) return 0;
  const u = t / 2.6;
  return u < 0.25 ? u / 0.25 : u > 0.8 ? (1 - u) / 0.2 : 1;
}

const walker = new THREE.Object3D();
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

export function Pedestrians({ scope = "full" }: { scope?: WorldScope }) {
  const quality = useQuality();
  const detail = useMemo(() => pedestrianDetail(quality.tier), [quality.tier]);
  const nearConfig = NEAR_POOL_BY_TIER[quality.tier];
  const maxVisible = Math.min(MAX_VISIBLE, quality.pedestrians);
  const people = useMemo(() => createPedestrians(48301, scope), [scope]);
  const rain = useSettings((state) => state.preferences.weather) === "rain";
  const gl = useThree((state) => state.gl);

  const nearGroupRef = useRef<THREE.Group>(null);
  const nearPoolRef = useRef<NpcRig[]>([]);
  const shadowMeshRef = useRef<THREE.InstancedMesh>(null);
  const shadowDummy = useMemo(() => new THREE.Object3D(), []);
  const shadowMat = useMemo(() => {
    const tex = getCharacterContactShadowTexture();
    return new THREE.MeshBasicMaterial({
      color: 0x16120e,
      map: tex,
      transparent: true,
      opacity: tex ? 0.38 : 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
  }, []);
  const shadowGeo = useMemo(() => getCharacterContactShadowGeometry(), []);
  useLayoutEffect(() => () => shadowMat.dispose(), [shadowMat]);
  const meshes = useRef<Partial<Record<MeshKind, THREE.InstancedMesh>>>({});
  const elapsed = useRef(0);
  const refresh = useRef(1);
  const visible = useRef<Pedestrian[]>([]);
  const nearAssign = useRef<Map<number, number>>(new Map()); // person.id -> rig index
  const counts = useRef<Partial<Record<MeshKind, number>>>({});
  const colorsDirty = useRef(true);
  const builtOnce = useRef(false);

  const kinds = useMemo(() => MESH_KIND_LIST, []);
  const face = useMemo(() => faceTexture(), []);
  const atlas = useMemo(() => getNpcTextureAtlas(), []);

  const geometries = useMemo(() => {
    const built = new Map<MeshKind, THREE.BufferGeometry>();
    for (const kind of kinds) built.set(kind, createPartGeometry(kind, detail));
    return built;
  }, [kinds, detail]);

  useLayoutEffect(() => () => {
    for (const geometry of geometries.values()) geometry.dispose();
  }, [geometries]);

  const crowdMaterials = useMemo(() => {
    const env = gl.capabilities.isWebGL2 ? 0.52 : 0.36;
    const mats = new Map<MeshKind, THREE.MeshStandardMaterial>();
    for (const kind of kinds) {
      const isSkin = kind === "head" || kind === "neck" || kind === "hand";
      const isCloth = kind === "shell" || kind === "cuff";
      const mat = new THREE.MeshStandardMaterial({
        map:
          kind === "head"
            ? face
            : isCloth
              ? atlas?.cotton.map ?? null
              : kind === "hair"
                ? atlas?.hair.map ?? null
                : kind === "foot" || kind === "bag"
                  ? atlas?.leather.map ?? null
                  : null,
        roughness: isSkin ? 0.72 : kind === "hair" ? 0.56 : kind === "foot" ? 0.58 : 0.84,
        metalness: 0.02,
        vertexColors: true,
        envMapIntensity: kind === "head" ? 0.36 : env,
      });
      if (isSkin) applyHeroSkinSssShader(mat);
      else if (isCloth) applyHeroFabricSheenShader(mat, 0xc8ccd4);
      mats.set(kind, mat);
    }
    return mats;
  }, [kinds, face, atlas, gl]);

  useLayoutEffect(() => {
    for (const [kind, mat] of crowdMaterials) {
      const isSkin = kind === "head" || kind === "neck" || kind === "hand";
      mat.roughness = rain
        ? isSkin
          ? 0.44
          : 0.52
        : isSkin
          ? 0.72
          : kind === "hair"
            ? 0.56
            : kind === "foot"
              ? 0.58
              : 0.84;
    }
  }, [crowdMaterials, rain]);

  useLayoutEffect(() => () => {
    for (const mat of crowdMaterials.values()) mat.dispose();
  }, [crowdMaterials]);

  // Build pooled hero-grade articulated NPC rigs for the near crowd zone
  useLayoutEffect(() => {
    const group = nearGroupRef.current;
    if (!group) return;

    const pool: NpcRig[] = [];
    for (let i = 0; i < nearConfig.poolSize; i++) {
      const rig = createNpcRig(atlas, { lightweight: quality.tier !== "high" });
      rig.root.visible = false;
      group.add(rig.root);
      pool.push(rig);
    }
    nearPoolRef.current = pool;
    nearAssign.current.clear();

    return () => {
      for (const rig of pool) {
        group.remove(rig.root);
        rig.dispose();
      }
      nearPoolRef.current = [];
      nearAssign.current.clear();
    };
  }, [nearConfig.poolSize, atlas, quality.tier]);

  useLayoutEffect(() => {
    for (const kind of kinds) {
      const mesh = meshes.current[kind];
      if (!mesh) continue;
      mesh.count = 0;
      const cap = maxInstancesForKind(kind, maxVisible);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    }
    colorsDirty.current = true;
    builtOnce.current = false;
  }, [kinds, maxVisible]);

  useFrame((_, delta) => {
    const focus = focusPosition();
    const paused = useGame.getState().paused;
    if (!paused) elapsed.current += Math.min(delta, 0.05);
    refresh.current += delta;

    if (refresh.current >= 0.25) {
      refresh.current = 0;
      colorsDirty.current = true;
      visible.current = nearestPedestrians(people, elapsed.current, focus.x, focus.z, VISIBILITY_RADIUS, maxVisible);

      // Reconcile near hero-grade rig pool with hysteresis to prevent LOD popping
      const pool = nearPoolRef.current;
      const nextAssign = new Map<number, number>();
      if (pool.length > 0) {
        const usedSlots = new Set<number>();
        const hysteresisRadius = nearConfig.radius + 4;

        const withDist = visible.current.map((p) => {
          const pos = pedestrianPosition(p, elapsed.current);
          return { person: p, dist: Math.hypot(pos.x - focus.x, pos.z - focus.z) };
        });

        // Keep existing slots that are still in visible set & inside hysteresis threshold
        for (const item of withDist) {
          const prevSlot = nearAssign.current.get(item.person.id);
          if (prevSlot !== undefined && prevSlot < pool.length && item.dist <= hysteresisRadius && !usedSlots.has(prevSlot)) {
            nextAssign.set(item.person.id, prevSlot);
            usedSlots.add(prevSlot);
          }
        }

        // Fill any free near slots with closest remaining walkers inside nearConfig.radius
        withDist.sort((a, b) => a.dist - b.dist);
        for (const item of withDist) {
          if (nextAssign.size >= pool.length || item.dist > nearConfig.radius) break;
          if (nextAssign.has(item.person.id)) continue;
          let freeSlot = -1;
          for (let s = 0; s < pool.length; s++) {
            if (!usedSlots.has(s)) {
              freeSlot = s;
              break;
            }
          }
          if (freeSlot === -1) break;
          nextAssign.set(item.person.id, freeSlot);
          usedSlots.add(freeSlot);
        }
      }

      nearAssign.current = nextAssign;
    }

    if (paused && builtOnce.current && !colorsDirty.current) return;
    builtOnce.current = true;

    const pool = nearPoolRef.current;
    const activeSlots = new Set<number>();
    for (const kind of kinds) counts.current[kind] = 0;
    let farShadowCount = 0;
    const shadowMesh = shadowMeshRef.current;
    const updateColors = colorsDirty.current;
    const gameMode = useGame.getState().playerMode;
    const hornAlert = isCarHornAlertActive();
    clearActivePedestrians();

    const rigOptions: RigOptions = { armSwing: 1, idlePhase: 0 };

    for (let i = 0; i < visible.current.length; i++) {
      const person = visible.current[i];
      const position = pedestrianPosition(person, elapsed.current);
      const dx = focus.x - position.x;
      const dz = focus.z - position.z;
      const near = Math.hypot(dx, dz);
      if (near < 18) {
        recordActivePedestrian(position.x, position.z, 0.30 * person.build);
      }

      let wave = 0;
      if (person.greets && !position.waiting) {
        const close = near < 22 ? 1 : near < 30 ? (30 - near) / 8 : 0;
        const since = elapsed.current - person.idlePhase * 7;
        wave = waveFor(person, since) * close;
      }

      const rigSlot = nearAssign.current.get(person.id);
      if (rigSlot !== undefined && rigSlot < pool.length) {
        // Near field: Unified 19-bone SkinnedMesh adult
        activeSlots.add(rigSlot);
        const rig = pool[rigSlot];
        rig.root.visible = true;
        rig.root.position.set(position.x, PAVEMENT_TOP, position.z);
        // The body faces where it is looking: straight down the pavement on the
        // move, square to the glass when the walk has become a window shop.
        rig.root.rotation.set(0, position.facing, 0);

        const rawYaw = Math.atan2(dx, dz) - position.facing;
        const lookAtYaw = Math.atan2(Math.sin(rawYaw), Math.cos(rawYaw));
        const socialGlance =
          hornAlert && near < 18
            ? 0.85
            : gameMode === "walking" && near < 6.5
              ? (1 - near / 6.5) * 0.58
              : 0;
        rig.update(
          person,
          position.gait,
          position.walkingTime + person.idlePhase,
          position.waiting,
          wave,
          lookAtYaw,
          rain,
          socialGlance,
        );
        continue;
      }

      // Mid / far field: Sculpted instanced LOD crowd
      if (shadowMesh && farShadowCount < maxVisible) {
        shadowDummy.position.set(position.x, PAVEMENT_TOP + 0.006, position.z);
        shadowDummy.rotation.set(0, position.facing, 0);
        shadowDummy.scale.set(0.50 * person.build, 1, 0.44 * person.build);
        shadowDummy.updateMatrix();
        shadowMesh.setMatrixAt(farShadowCount++, shadowDummy.matrix);
      }
      const metrics = metricsFor(person);
      walker.position.set(position.x, PAVEMENT_TOP - (rain ? 0.02 : 0), position.z);
      walker.rotation.set(0, position.facing, 0);
      walker.scale.set(1, rain ? 0.985 : 1, 1);
      walker.updateMatrix();
      rigOptions.armSwing = person.armSwing;
      rigOptions.idlePhase = person.idlePhase;
      rigOptions.handsInPockets = person.handsInPockets;
      rigOptions.wave = wave;

      const pose = walkPose(metrics, position.gait, position.waiting, position.walkingTime + person.idlePhase, rigOptions);
      const appearance = {
        hairStyle: person.outfit.hairStyle,
        bag: person.outfit.bag,
        hasCoat: person.outfit.coat !== null,
        coatLength: person.outfit.coatLength,
        parts: detail.parts,
      };
      pedestrianMatrices(pose, metrics, appearance, walker.matrix, (part, matrix) => {
        const kind = meshKindFor(part);
        const mesh = meshes.current[kind];
        if (!mesh) return;
        const slot = counts.current[kind] ?? 0;
        if (slot >= maxInstancesForKind(kind, maxVisible)) return;
        mesh.setMatrixAt(slot, matrix);
        if (updateColors) {
          colour.set(bodyPartColor(person, part));
          mesh.setColorAt(slot, colour);
        }
        counts.current[kind] = slot + 1;
      });
    }

    for (let s = 0; s < pool.length; s++) {
      if (!activeSlots.has(s)) pool[s].root.visible = false;
    }

    for (const kind of kinds) {
      const mesh = meshes.current[kind];
      if (!mesh) continue;
      const count = counts.current[kind] ?? 0;
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      if (updateColors && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    if (shadowMesh) {
      shadowMesh.count = farShadowCount;
      shadowMesh.instanceMatrix.needsUpdate = true;
    }
    colorsDirty.current = false;
  });

  return (
    <group>
      <group ref={nearGroupRef} />
      <instancedMesh
        ref={shadowMeshRef}
        args={[shadowGeo, shadowMat, maxVisible]}
        castShadow={false}
        receiveShadow={false}
        renderOrder={1}
        frustumCulled={false}
        matrixAutoUpdate={false}
      />
      {kinds.map((kind) => (
        <instancedMesh
          key={kind}
          ref={(mesh) => {
            if (mesh) meshes.current[kind] = mesh;
            else delete meshes.current[kind];
          }}
          args={[geometries.get(kind), crowdMaterials.get(kind), maxInstancesForKind(kind, maxVisible)]}
          castShadow={detail.castShadows}
          receiveShadow={false}
          frustumCulled={false}
          matrixAutoUpdate={false}
        />
      ))}
    </group>
  );
}
