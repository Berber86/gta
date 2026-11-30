import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { SectionGroup, groupZ } from "../performance/Culling";
import { INTERIOR_RANGE as interiorRange, INTERIOR_SHELL_RANGE as shellRange } from "../performance/cullingRules";
import { focusPosition } from "../store";
import { useSettings } from "../settings/store";
import { surfaceLighting } from "../graphics/surfaceLighting";
import type { InteriorRoom } from "./interior";
import { buildSection } from "./interiorGeometry";
import type { InteriorBatch } from "./layout";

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

/** One section of rooms, tessellated once and then kept. */
function InteriorSection({
  batch,
  sectionSize,
  floorTexture,
  plasterTexture,
  boardTexture,
  emission,
}: {
  batch: InteriorBatch;
  sectionSize: number;
  floorTexture: THREE.Texture;
  plasterTexture: THREE.Texture;
  boardTexture: THREE.Texture;
  emission: number;
}) {
  const z = groupZ(batch.section, sectionSize);
  const span = useMemo(() => ({ from: batch.from, to: batch.to }), [batch.from, batch.to]);
  const [geometry, setGeometry] = useState<ReturnType<typeof buildSection> | null>(null);
  const visible = useRef(false);
  // Modulo the section count, so a remount never inherits a long delay.
  const order = useRef(sectionOrder++ % 9);
  const frames = useRef(0);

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
        <mesh geometry={geometry.floors} receiveShadow>
          <meshStandardMaterial
            map={floorTexture}
            vertexColors
            roughness={0.82}
            metalness={0}
            emissive="#4a3c2c"
            // A shop is brighter than the street it faces, and from the
            // pavement the glass is the only light the room gets: at the old
            // 0.12 the room behind a window was a black rectangle.
            emissiveIntensity={0.26 + emission * 0.35}
            side={THREE.DoubleSide}
          />
        </mesh>
      ) : null}
      {geometry.walls ? (
        <mesh geometry={geometry.walls} receiveShadow>
          <meshStandardMaterial
            map={plasterTexture}
            vertexColors
            roughness={0.94}
            metalness={0}
            emissive="#4a4030"
            emissiveIntensity={0.24 + emission * 0.3}
            side={THREE.DoubleSide}
          />
        </mesh>
      ) : null}
      <SectionGroup z={z} range={INTERIOR_RANGE} from={span.from} to={span.to}>
      {geometry.shadows ? (
        <mesh geometry={geometry.shadows} renderOrder={0}>
          <meshBasicMaterial vertexColors transparent opacity={0.42} depthWrite={false} />
        </mesh>
      ) : null}
      {geometry.fixtures ? (
        <mesh geometry={geometry.fixtures} receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.72} metalness={0.06} side={THREE.DoubleSide} />
        </mesh>
      ) : null}
      {geometry.boards ? (
        <mesh geometry={geometry.boards} renderOrder={1}>
          <meshStandardMaterial
            map={boardTexture}
            roughness={0.86}
            metalness={0}
            emissive="#d8d6c8"
            emissiveMap={boardTexture}
            emissiveIntensity={0.14 + emission * 0.2}
            side={THREE.DoubleSide}
          />
        </mesh>
      ) : null}
      {geometry.glazing ? (
        <mesh geometry={geometry.glazing} renderOrder={1}>
          <meshStandardMaterial
            vertexColors
            color="#dbe9ea"
            roughness={0.05}
            metalness={0.2}
            transparent
            // A shop's interior glazing is nearly invisible: at 0.22 the
            // pastry case and the display canisters were milky white slabs
            // sitting in front of the things they were supposed to show.
            opacity={0.12}
            depthWrite={false}
            side={THREE.DoubleSide}
            envMapIntensity={0.8}
          />
        </mesh>
      ) : null}
      {geometry.glow ? (
        <mesh geometry={geometry.glow} renderOrder={2}>
          <meshBasicMaterial
            vertexColors
            transparent
            // Lit pieces are accents — a bulb in a shade, the strip under a
            // shelf — not light sources in their own right. Blended additively
            // at full strength they were a white bar across the back wall.
            opacity={0.34 + emission * 0.2}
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
            emissiveIntensity={0.6 + emission * 3.2}
            toneMapped={false}
          />
        </mesh>
      ) : null}
      </SectionGroup>
    </SectionGroup>
  );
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

  return <>
    {batches.map((batch) => (
      <InteriorSection
        key={batch.key}
        batch={batch}
        sectionSize={sectionSize}
        floorTexture={floorTexture}
        plasterTexture={plasterTexture}
        boardTexture={boardTexture}
        emission={emission}
      />
    ))}
  </>;
}

/**
 * One lamp that follows the player into whichever shop they are standing in, so
 * a room is lit from inside without paying for a light per shop.
 */
export function ShopInteriorLight({ rooms }: { rooms: readonly InteriorRoom[] }) {
  const light = useRef<THREE.PointLight>(null);
  const time = useSettings((state) => state.preferences.timeOfDay);
  const weather = useSettings((state) => state.preferences.weather);
  const emission = surfaceLighting(time, weather).shopEmission;
  const timer = useRef(0);

  useFrame((_, delta) => {
    const lamp = light.current;
    if (!lamp) return;
    timer.current += delta;
    if (timer.current < 0.2) return;
    timer.current = 0;
    const focus = focusPosition();
    let best: InteriorRoom | null = null;
    let bestDistance = Infinity;
    for (const room of rooms) {
      const dx = Math.abs(focus.x - room.centerX);
      const dz = Math.abs(focus.z - room.centerZ);
      // The room the player is standing in, or the one they are walking past on
      // the pavement: light from a window is what you see from the street.
      if (dx > room.depth / 2 + 4.5 || dz > room.width / 2 + 4.5) continue;
      const distance = dx * dx + dz * dz;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = room;
      }
    }
    if (!best) {
      lamp.intensity = 0;
      return;
    }
    // Hung over the counter rather than the middle of the room: that is where
    // the work happens, and it is what the street sees through the window.
    lamp.position.set(
      best.centerX - best.direction * best.depth * 0.18,
      best.floorY + best.height - 0.62,
      best.centerZ,
    );
    lamp.intensity = 28 + emission * 34;
  });

  return <pointLight ref={light} color="#ffd7a3" intensity={0} distance={10} decay={2} />;
}
