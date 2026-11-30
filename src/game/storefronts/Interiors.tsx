import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { SectionGroup, groupZ } from "../performance/Culling";
import { INTERIOR_RANGE as interiorRange, INTERIOR_SHELL_RANGE as shellRange } from "../performance/cullingRules";
import { focusPosition } from "../store";
import { useSettings } from "../settings/store";
import { surfaceLighting } from "../graphics/surfaceLighting";
import { FINISH_MATERIALS, shopLampResponse, shopSpillResponse, type InteriorFinish } from "./interiorLighting";
import type { InteriorRoom } from "./interior";
import { buildSection } from "./interiorGeometry";
import type { InteriorBatch } from "./layout";
import type { SurfaceRelief } from "./surfaceRelief";

/**
 * The rooms behind the shopfronts, drawn from the merged section geometry: a
 * block of shops you can walk into costs four draw calls instead of four
 * hundred.
 */

/** Every furniture mesh a section can carry, with the material it is drawn in. */
const FURNITURE_MESHES: ReadonlyArray<{
  finish: InteriorFinish;
  key: "fixtures" | "fixturesWood" | "fixturesMetal" | "fixturesStone" | "fixturesPorcelain";
}> = [
  { finish: "matte", key: "fixtures" },
  { finish: "wood", key: "fixturesWood" },
  { finish: "metal", key: "fixturesMetal" },
  { finish: "stone", key: "fixturesStone" },
  { finish: "porcelain", key: "fixturesPorcelain" },
];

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
  floorRelief,
  plasterRelief,
  boardTexture,
  emission,
}: {
  batch: InteriorBatch;
  sectionSize: number;
  floorTexture: THREE.Texture;
  plasterTexture: THREE.Texture;
  floorRelief: SurfaceRelief;
  plasterRelief: SurfaceRelief;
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
            // The boards have a joint to catch the light and a varnish that is
            // duller in the worn strip down the middle of the room.
            bumpMap={floorRelief.bump}
            bumpScale={2.4}
            roughnessMap={floorRelief.roughness}
            vertexColors
            roughness={1}
            metalness={0}
            // A room is not lit by the sky. The scene's environment map is the
            // outdoors, and with no occlusion inside a shop it flooded every
            // interior surface with the same blue-orange wash the street gets;
            // the room's own light is the baked vertex colour and its lamp.
            envMapIntensity={0.22}
            emissive="#4a3c2c"
            // A shop is brighter than the street it faces, and from the
            // pavement the glass is the only light the room gets: at the old
            // 0.12 the room behind a window was a black rectangle.
            emissiveIntensity={0.18 + emission * 0.22}
            side={THREE.DoubleSide}
          />
        </mesh>
      ) : null}
      {geometry.walls ? (
        <mesh geometry={geometry.walls} receiveShadow>
          <meshStandardMaterial
            map={plasterTexture}
            // Trowel work, so the wall has swells a few tenths of a millimetre
            // high: the point is not to see them, it is to stop the wall from
            // being the same value at every pixel.
            bumpMap={plasterRelief.bump}
            bumpScale={1.2}
            roughnessMap={plasterRelief.roughness}
            vertexColors
            roughness={1}
            metalness={0}
            envMapIntensity={0.16}
            emissive="#4a4030"
            emissiveIntensity={0.16 + emission * 0.2}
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
      {FURNITURE_MESHES.map(({ finish, key }) => {
        const furniture = geometry[key];
        if (!furniture) return null;
        return (
          <mesh key={key} geometry={furniture} receiveShadow>
            <meshStandardMaterial
              vertexColors
              roughness={FINISH_MATERIALS[finish].roughness}
              metalness={FINISH_MATERIALS[finish].metalness}
              // Metal needs the room's own reflection to look like metal; the
              // matte pieces would only pick up a grey film from it.
              envMapIntensity={finish === "metal" ? 0.6 : finish === "porcelain" ? 0.4 : 0.18}
              side={THREE.DoubleSide}
            />
          </mesh>
        );
      })}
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
            opacity={0.22}
            depthWrite={false}
            side={THREE.DoubleSide}
            envMapIntensity={0.9}
          />
        </mesh>
      ) : null}
      {geometry.glow ? (
        <mesh geometry={geometry.glow} renderOrder={2}>
          <meshBasicMaterial
            vertexColors
            transparent
            opacity={0.34 + emission * 0.18}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ) : null}
      {geometry.lamps ? (
        // The bulb is the one thing in the room that is allowed to be brighter
        // than white — but at 0.6 + emission * 3.2 with tone mapping switched
        // off it was eight times white at night, and the bloom turned every
        // pendant into a white tube down the middle of the shot. Kept inside
        // the tone mapper and driven a little past 1, it reads as a filament
        // with a hot centre and a warm edge, the way the reference's do.
        <mesh geometry={geometry.lamps}>
          <meshStandardMaterial
            color="#ffe8c4"
            emissive="#ffc487"
            emissiveIntensity={1.15 + emission * 1.5}
            roughness={0.35}
            toneMapped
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
  floorRelief,
  plasterRelief,
  boardTexture,
  sectionSize,
}: {
  batches: readonly InteriorBatch[];
  floorTexture: THREE.Texture;
  plasterTexture: THREE.Texture;
  floorRelief: SurfaceRelief;
  plasterRelief: SurfaceRelief;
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
        floorRelief={floorRelief}
        plasterRelief={plasterRelief}
        boardTexture={boardTexture}
        emission={emission}
      />
    ))}
  </>;
}

/**
 * One lamp that follows the player into whichever shop they are standing in, so
 * a room is lit from inside without paying for a light per shop.
 *
 * The room is already lit: the pendants, the window and the street's bounce are
 * baked into the section's vertex colours, and the pendants themselves are drawn
 * as bulbs. This light is the extra that keeps the bar and the player's own body
 * from reading flat when they are standing inside it, and the numbers it runs on
 * live in `shopLampResponse` so the balance can be tested without a renderer.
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
    const response = shopLampResponse(emission);
    lamp.color.set(response.colour);
    lamp.distance = response.distance;
    // Hung under the ceiling, a little behind the middle of the room. Moved
    // forward from the counter: a bulb sitting over the bar's stone top lit a
    // band of it to white and left the room in front of it untouched.
    lamp.position.set(
      best.centerX - best.direction * best.depth * 0.08,
      best.floorY + best.height - 0.55,
      best.centerZ,
    );
    // A candle's worth of light in the room, not a searchlight. See
    // shopLampResponse: at 1 m this is about 1.2 times the sun outside.
    lamp.intensity = response.intensity;
  });

  return <pointLight ref={light} color="#ffe6c8" intensity={0} distance={7.5} decay={2} />;
}

/**
 * The pool of light a walk-in shop throws onto the pavement in front of its own
 * doorway. One light, the nearest open shop, so a lit room reads from the
 * street without a light per frontage.
 */
export function ShopSpillLight({ rooms }: { rooms: readonly InteriorRoom[] }) {
  const light = useRef<THREE.PointLight>(null);
  const time = useSettings((state) => state.preferences.timeOfDay);
  const weather = useSettings((state) => state.preferences.weather);
  const emission = surfaceLighting(time, weather).shopEmission;
  const response = useMemo(() => shopSpillResponse(emission), [emission]);
  const timer = useRef(0);

  useFrame((_, delta) => {
    const lamp = light.current;
    if (!lamp) return;
    timer.current += delta;
    if (timer.current < 0.25) return;
    timer.current = 0;
    const focus = focusPosition();
    let best: InteriorRoom | null = null;
    let bestDistance = Infinity;
    for (const room of rooms) {
      // The shop whose door the player is standing in front of, from either
      // side of the pavement.
      const dx = Math.abs(focus.x - room.centerX);
      const dz = Math.abs(focus.z - room.centerZ);
      if (dx > room.depth / 2 + 6 || dz > room.width / 2 + 3) continue;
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
    // Just outside the glass, a metre up: the doorway's own light.
    lamp.position.set(
      best.centerX + best.direction * (best.depth / 2 + 1.1),
      best.floorY + 1.0,
      best.centerZ,
    );
    lamp.intensity = response.intensity;
    lamp.distance = response.distance;
    lamp.color.set(response.colour);
  });

  return <pointLight ref={light} color={response.colour} intensity={0} distance={response.distance} decay={2} />;
}
