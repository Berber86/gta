import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { SectionGroup, groupZ } from "../performance/Culling";
import { INTERIOR_RANGE as interiorRange, INTERIOR_SHELL_RANGE as shellRange } from "../performance/cullingRules";
import { useQuality } from "../performance/QualityContext";
import { focusPosition } from "../store";
import { useSettings } from "../settings/store";
import { surfaceLighting } from "../graphics/surfaceLighting";
import { getNpcTextureAtlas } from "../cityLife/npcTextures";
import { HeroBarista } from "./HeroBarista";
import type { InteriorRoom } from "./interior";
import { buildSection } from "./interiorGeometry";
import type { InteriorBatch } from "./layout";
import { createShopkeeperRig, type ShopkeeperRig } from "./shopkeeperRig";
import { createShopkeeperPedestrian, shopkeeperWave, type ShopkeeperSpec } from "./shopkeepers";

/**
 * The rooms behind the shopfronts, drawn from the merged section geometry: a
 * block of shops you can walk into costs four draw calls instead of four
 * hundred.
 */

/** A room is only visible through its own glass, and only from close by. */
const INTERIOR_RANGE = interiorRange;
/** The room itself — floor, walls, band — is cheap and reaches much further. */
const SHELL_RANGE = shellRange;

/** Build order, so nine sections do not tessellate on the same frame. */
let sectionOrder = 0;

function createContactShadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const g = ctx.createRadialGradient(32, 32, 6, 32, 32, 31);
  g.addColorStop(0, "rgba(18,14,10,0.85)");
  g.addColorStop(0.55, "rgba(18,14,10,0.42)");
  g.addColorStop(1, "rgba(18,14,10,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/** One section of rooms, tessellated once and then kept. */
function InteriorSection({
  batch,
  sectionSize,
  floorTexture,
  plasterTexture,
  boardTexture,
  shadowTexture,
  emission,
}: {
  batch: InteriorBatch;
  sectionSize: number;
  floorTexture: THREE.Texture;
  plasterTexture: THREE.Texture;
  boardTexture: THREE.Texture;
  shadowTexture: THREE.Texture | null;
  emission: number;
}) {
  const tier = useQuality().tier;
  const high = tier === "high";
  const interiorCullRange = high ? INTERIOR_RANGE : tier === "medium" ? 44 : 34;
  const z = groupZ(batch.section, sectionSize);
  const span = useMemo(() => ({ from: batch.from, to: batch.to }), [batch.from, batch.to]);
  const [geometry, setGeometry] = useState<ReturnType<typeof buildSection> | null>(null);
  const visible = useRef(false);
  // Modulo the section count, so a remount never inherits a long delay.
  const order = useRef(sectionOrder++ % 9);
  const frames = useRef(0);
  const baristas = useMemo(
    () => batch.rooms.map((room) => room.barista).filter((b): b is NonNullable<InteriorRoom["barista"]> => Boolean(b)),
    [batch.rooms],
  );

  // The shopfront wall is cut open, so a room that is not built yet is a hole
  // onto the void. Every section therefore gets built once, a couple of frames
  // apart, rather than when the camera happens to come within range: the street
  // is whole from the start and nothing pops in.
  useFrame(() => {
    if (geometry || visible.current) return;
    frames.current += 1;
    if (frames.current < order.current * 2) return;
    visible.current = true;
    setGeometry(buildSection(batch.rooms));
  });
  useEffect(() => () => {
    if (!geometry) return;
    for (const part of Object.values(geometry)) part?.dispose();
  }, [geometry]);

  if (!geometry) return <SectionGroup z={z} range={SHELL_RANGE} from={span.from} to={span.to}>{null}</SectionGroup>;
  return (
    <SectionGroup z={z} range={SHELL_RANGE} from={span.from} to={span.to}>
      {geometry.floors ? (
        <mesh geometry={geometry.floors} receiveShadow={high}>
          <meshStandardMaterial
            map={floorTexture}
            vertexColors
            roughness={0.78}
            metalness={0}
            emissive="#4a3c2c"
            emissiveIntensity={0.20 + emission * 0.24}
          />
        </mesh>
      ) : null}
      {geometry.walls ? (
        <mesh geometry={geometry.walls} receiveShadow={high}>
          <meshStandardMaterial
            map={plasterTexture}
            vertexColors
            roughness={0.94}
            metalness={0}
            emissive="#4a4030"
            emissiveIntensity={0.19 + emission * 0.22}
          />
        </mesh>
      ) : null}
      <SectionGroup z={z} range={interiorCullRange} from={span.from} to={span.to}>
      {geometry.shadows ? (
        <mesh geometry={geometry.shadows} renderOrder={0}>
          <meshBasicMaterial map={shadowTexture ?? null} vertexColors transparent opacity={shadowTexture ? 0.34 : 0.28} depthWrite={false} />
        </mesh>
      ) : null}
      {geometry.fixtures ? (
        <mesh geometry={geometry.fixtures} receiveShadow={high}>
          <meshStandardMaterial
            vertexColors
            roughness={0.68}
            metalness={0.04}
            emissive="#2e2216"
            emissiveIntensity={0.13 + emission * 0.16}
          />
        </mesh>
      ) : null}
      {geometry.metals ? (
        <mesh geometry={geometry.metals} receiveShadow={high}>
          <meshStandardMaterial vertexColors roughness={0.24} metalness={0.84} envMapIntensity={1.25} />
        </mesh>
      ) : null}
      {baristas.map((b, idx) => (
        <SectionGroup key={idx} z={b.z} range={high ? 80 : 45} from={b.z - 6} to={b.z + 6}>
          <HeroBarista x={b.x} y={b.y} z={b.z} yaw={b.yaw} />
        </SectionGroup>
      ))}
      {geometry.boards ? (
        <mesh geometry={geometry.boards} renderOrder={1}>
          <meshStandardMaterial
            map={boardTexture}
            roughness={0.86}
            metalness={0}
            emissive="#d8d6c8"
            emissiveMap={boardTexture}
            emissiveIntensity={0.22 + emission * 0.26}
          />
        </mesh>
      ) : null}
      {geometry.glazing ? (
        <mesh geometry={geometry.glazing} renderOrder={1}>
          <meshStandardMaterial
            vertexColors
            color="#e4f0f2"
            roughness={0.04}
            metalness={0.24}
            transparent
            opacity={0.11}
            depthWrite={false}
            side={high ? THREE.DoubleSide : THREE.FrontSide}
            envMapIntensity={1.55}
          />
        </mesh>
      ) : null}
      {geometry.glow ? (
        <mesh geometry={geometry.glow} renderOrder={2}>
          <meshBasicMaterial
            vertexColors
            transparent
            opacity={0.58 + emission * 0.3}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
      ) : null}
      {geometry.lamps ? (
        <mesh geometry={geometry.lamps}>
          <meshStandardMaterial
            color="#ffe3b4"
            emissive="#ffbe6e"
            emissiveIntensity={0.7 + emission * 3.4}
            toneMapped={false}
          />
        </mesh>
      ) : null}
      </SectionGroup>
    </SectionGroup>
  );
}

const SHOPKEEPER_POOL_BY_TIER = {
  high: { poolSize: 6, radius: 42 },
  medium: { poolSize: 4, radius: 30 },
  low: { poolSize: 2, radius: 22 },
} as const;

/**
 * Pooled articulated shopkeepers bound dynamically to the nearest walk-in shops
 * behind their counters, with trade-specific aprons, props, and work gestures.
 */
function ShopkeeperPool({ shopkeepers, emission }: { shopkeepers: readonly ShopkeeperSpec[]; emission: number }) {
  const tier = useQuality().tier;
  const config = SHOPKEEPER_POOL_BY_TIER[tier];
  const atlas = useMemo(() => getNpcTextureAtlas(), []);
  const entries = useMemo(
    () => shopkeepers.map((spec, index) => ({ spec, person: createShopkeeperPedestrian(spec, index) })),
    [shopkeepers],
  );
  const groupRef = useRef<THREE.Group>(null);
  const poolRef = useRef<ShopkeeperRig[]>([]);
  const slotEntryRef = useRef<Array<number>>([]); // pool slot -> entries index (-1 if idle)
  const assignTimer = useRef(1);
  const elapsed = useRef(0);
  const nearbyIndices = useRef<number[]>([]);
  const nearbyDists = useRef<number[]>([]);

  useLayoutEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    const lightweight = tier !== "high";
    const pool: ShopkeeperRig[] = [];
    const slotIndices: number[] = [];
    for (let i = 0; i < config.poolSize; i++) {
      const rig = createShopkeeperRig(atlas, lightweight);
      rig.setInteriorFill(emission);
      rig.root.visible = false;
      group.add(rig.root);
      pool.push(rig);
      slotIndices.push(-1);
    }
    poolRef.current = pool;
    slotEntryRef.current = slotIndices;
    assignTimer.current = 1;
    return () => {
      for (const rig of pool) {
        group.remove(rig.root);
        rig.dispose();
      }
      poolRef.current = [];
      slotEntryRef.current = [];
    };
  }, [atlas, config.poolSize, tier]);

  useEffect(() => {
    for (const rig of poolRef.current) {
      rig.setInteriorFill(emission);
    }
  }, [emission]);

  useFrame((_, delta) => {
    const pool = poolRef.current;
    if (pool.length === 0 || entries.length === 0) return;
    elapsed.current += Math.min(delta, 0.05);
    assignTimer.current += delta;

    const focus = focusPosition();
    const maxDistSq = config.radius * config.radius;

    if (assignTimer.current >= 0.16) {
      assignTimer.current = 0;
      const picks = nearbyIndices.current;
      const dists = nearbyDists.current;
      picks.length = 0;
      dists.length = 0;

      for (let i = 0; i < entries.length; i++) {
        const s = entries[i].spec;
        const dx = focus.x - s.x;
        const dz = focus.z - s.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > maxDistSq) continue;
        // Insert into small sorted top-K list (K <= 6).
        let pos = picks.length;
        while (pos > 0 && d2 < dists[pos - 1]) pos--;
        if (pos < pool.length) {
          picks.splice(pos, 0, i);
          dists.splice(pos, 0, d2);
          if (picks.length > pool.length) {
            picks.length = pool.length;
            dists.length = pool.length;
          }
        }
      }

      const slots = slotEntryRef.current;
      const keptSlots = new Set<number>();
      const assignedEntries = new Set<number>();
      // Keep existing rig bindings stable while their shop stays in top K.
      for (let s = 0; s < pool.length; s++) {
        const idx = slots[s];
        if (idx >= 0 && picks.includes(idx)) {
          keptSlots.add(s);
          assignedEntries.add(idx);
        }
      }
      // Bind newly entered shops into free slots.
      for (const idx of picks) {
        if (assignedEntries.has(idx)) continue;
        let freeSlot = -1;
        for (let s = 0; s < pool.length; s++) {
          if (!keptSlots.has(s)) {
            freeSlot = s;
            break;
          }
        }
        if (freeSlot === -1) break;
        slots[freeSlot] = idx;
        keptSlots.add(freeSlot);
        assignedEntries.add(idx);
        pool[freeSlot].bindShopkeeper(entries[idx].spec, entries[idx].person);
      }
      for (let s = 0; s < pool.length; s++) {
        if (!keptSlots.has(s)) {
          slots[s] = -1;
          pool[s].root.visible = false;
        }
      }
    }

    const slots = slotEntryRef.current;
    for (let s = 0; s < pool.length; s++) {
      const idx = slots[s];
      if (idx < 0) continue;
      const rig = pool[s];
      const { spec, person } = entries[idx];
      rig.root.visible = true;
      rig.root.position.set(spec.x, spec.y, spec.z);
      rig.root.rotation.set(0, spec.yaw, 0);

      const dx = focus.x - spec.x;
      const dz = focus.z - spec.z;
      const d2 = dx * dx + dz * dz;
      let lookAtYaw = 0;
      let customerProximity = 0;
      if (d2 < 121) {
        let rel = Math.atan2(dx, dz) - spec.yaw;
        while (rel > Math.PI) rel -= Math.PI * 2;
        while (rel < -Math.PI) rel += Math.PI * 2;
        if (Math.cos(rel) > 0.1) {
          lookAtYaw = Math.max(-0.72, Math.min(0.72, rel));
          const dist = Math.sqrt(d2);
          customerProximity = Math.max(0, Math.min(1, 1 - (dist - 2.5) / 7.5));
        }
      }
      const wave = shopkeeperWave(spec, elapsed.current, d2) * customerProximity;
      rig.update(spec, person, elapsed.current + person.idlePhase, lookAtYaw, customerProximity, wave);
    }
  });

  return <group ref={groupRef} />;
}

/**
 * The rooms behind the shopfronts. Each section is built when the camera first
 * comes near it, so the whole street does not stop to tessellate at once.
 */
export function Interiors({
  batches,
  floorTexture,
  plasterTexture,
  boardTexture,
  sectionSize,
}: {
  batches: readonly InteriorBatch[];
  floorTexture: THREE.Texture;
  plasterTexture: THREE.Texture;
  boardTexture: THREE.Texture;
  sectionSize: number;
}) {
  const time = useSettings((state) => state.preferences.timeOfDay);
  const weather = useSettings((state) => state.preferences.weather);
  const emission = surfaceLighting(time, weather).shopEmission;
  const shadowTexture = useMemo(() => createContactShadowTexture(), []);
  useEffect(() => () => shadowTexture?.dispose(), [shadowTexture]);
  const shopkeepers = useMemo(
    () =>
      batches.flatMap((batch) =>
        batch.rooms.map((room) => room.shopkeeper).filter((s): s is ShopkeeperSpec => Boolean(s)),
      ),
    [batches],
  );

  return <>
    {batches.map((batch) => (
      <InteriorSection
        key={batch.key}
        batch={batch}
        sectionSize={sectionSize}
        floorTexture={floorTexture}
        plasterTexture={plasterTexture}
        boardTexture={boardTexture}
        shadowTexture={shadowTexture}
        emission={emission}
      />
    ))}
    <ShopkeeperPool shopkeepers={shopkeepers} emission={emission} />
  </>;
}

/**
 * One lamp that follows the player into whichever shop they are standing in, so
 * a room is lit from inside without paying for a light per shop.
 */
export function ShopInteriorLight({ rooms }: { rooms: readonly InteriorRoom[] }) {
  const tier = useQuality().tier;
  const high = tier === "high";
  const [activeRoom, setActiveRoom] = useState<InteriorRoom | null>(null);
  const time = useSettings((state) => state.preferences.timeOfDay);
  const weather = useSettings((state) => state.preferences.weather);
  const emission = surfaceLighting(time, weather).shopEmission;
  const timer = useRef(0);

  useFrame((_, delta) => {
    timer.current += delta;
    if (timer.current < 0.25) return;
    timer.current = 0;
    const focus = focusPosition();
    let best: InteriorRoom | null = null;
    let bestDistance = Infinity;
    const reachX = high ? 12 : 3.2;
    const reachZ = high ? 8 : 2.2;
    for (const room of rooms) {
      const dx = Math.abs(focus.x - room.centerX);
      const dz = Math.abs(focus.z - room.centerZ);
      if (dx > room.depth / 2 + reachX || dz > room.width / 2 + reachZ) continue;
      const distance = dx * dx + dz * dz;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = room;
      }
    }
    if (best !== activeRoom) setActiveRoom(best);
  });

  if (!activeRoom) return null;
  return (
    <pointLight
      color="#ffd7a3"
      position={[
        activeRoom.centerX - activeRoom.direction * activeRoom.depth * 0.18,
        activeRoom.floorY + activeRoom.height - 0.62,
        activeRoom.centerZ,
      ]}
      intensity={(high ? 28 : 20) + emission * (high ? 34 : 24)}
      distance={high ? 10 : 7.5}
      decay={2}
    />
  );
}
