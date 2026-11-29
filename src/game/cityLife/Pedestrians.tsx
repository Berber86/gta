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

const MAX_VISIBLE = 48;
const VISIBILITY_RADIUS = 120;
/** Where the pavement surface sits above the road; the rig works from the ground up. */
const PAVEMENT_TOP = 0.15;

/** A greeting lasts two and a half seconds and repeats about every twelve. */
function waveFor(person: Pedestrian, since: number): number {
  const cycle = 12 + (person.id % 5) * 1.7;
  const t = ((since % cycle) + cycle) % cycle;
  if (t > 2.6) return 0;
  // Ease in and out, so the arm never teleports into position.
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

export function Pedestrians() {
  const quality = useQuality();
  const detail = useMemo(() => pedestrianDetail(quality.tier), [quality.tier]);
  const maxVisible = Math.min(MAX_VISIBLE, quality.pedestrians);
  const people = useMemo(() => createPedestrians(), []);
  const rain = useSettings((state) => state.preferences.weather) === "rain";
  const gl = useThree((state) => state.gl);
  const meshes = useRef<Partial<Record<MeshKind, THREE.InstancedMesh>>>({});
  const elapsed = useRef(0);
  const refresh = useRef(1);
  const visible = useRef<Pedestrian[]>([]);
  const counts = useRef<Partial<Record<MeshKind, number>>>({});

  // Geometry is per tier, not per person: a coarse shell for a phone, a rounder
  // one for a desktop, and the same seven draw calls either way.
  const kinds = useMemo(() => MESH_KIND_LIST, []);
  // One texture for every head in the crowd: the material multiplies it by each
  // person's skin colour, so the features sit on any complexion.
  const face = useMemo(() => faceTexture(), []);
  const geometries = useMemo(() => {
    const built = new Map<MeshKind, THREE.BufferGeometry>();
    for (const kind of kinds) built.set(kind, createPartGeometry(kind, detail));
    return built;
  }, [kinds, detail]);
  useLayoutEffect(() => () => {
    for (const geometry of geometries.values()) geometry.dispose();
  }, [geometries]);

  useLayoutEffect(() => {
    for (const mesh of Object.values(meshes.current)) {
      if (!mesh) continue;
      mesh.count = 0;
      // Colours are written with setColorAt on the very first frame; allocate the
      // buffer now rather than letting three build it mid-frame at 6 FPS.
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(maxVisible * 3).fill(1), 3);
    }
  }, [maxVisible]);

  useFrame((_, delta) => {
    const focus = focusPosition();
    if (!useGame.getState().paused) elapsed.current += Math.min(delta, 0.05);
    refresh.current += delta;
    if (refresh.current >= 0.35) {
      refresh.current = 0;
      visible.current = nearestPedestrians(people, elapsed.current, focus.x, focus.z, VISIBILITY_RADIUS, maxVisible);
      for (const kind of kinds) counts.current[kind] = 0;
    }

    const rigOptions: RigOptions = { armSwing: 1, idlePhase: 0 };
    visible.current.forEach((person) => {
      const position = pedestrianPosition(person, elapsed.current);
      const metrics = metricsFor(person);
      walker.position.set(position.x, PAVEMENT_TOP - (rain ? 0.02 : 0), position.z);
      // Facing: the model looks down +z, and the pavement runs along z.
      walker.rotation.set(0, position.direction === 1 ? 0 : Math.PI, 0);
      // In the rain a walker hunches: a little shorter, a little further forward.
      walker.scale.set(1, rain ? 0.985 : 1, 1);
      walker.updateMatrix();
      rigOptions.armSwing = person.armSwing;
      rigOptions.idlePhase = person.idlePhase;
      rigOptions.handsInPockets = person.handsInPockets;
      // A greeting only starts when the car is near enough to notice, and ramps
      // in over half a second so a pedestrian never snaps into a wave.
      if (person.greets && !position.waiting) {
        const dz = position.z - focus.z;
        const dx = position.x - focus.x;
        const near = Math.hypot(dx, dz);
        const close = near < 22 ? 1 : near < 30 ? (30 - near) / 8 : 0;
        const since = elapsed.current - person.idlePhase * 7;
        rigOptions.wave = (waveFor(person, since) * close) as number;
      } else {
        rigOptions.wave = 0;
      }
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
        mesh.setMatrixAt(slot, matrix);
        colour.set(bodyPartColor(person, part));
        mesh.setColorAt(slot, colour);
        counts.current[kind] = slot + 1;
      });
    });

    for (const kind of kinds) {
      const mesh = meshes.current[kind];
      if (!mesh) continue;
      const count = counts.current[kind] ?? 0;
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  });

  return <group>
    {kinds.map((kind) => (
      <instancedMesh
        key={kind}
        ref={(mesh) => { if (mesh) meshes.current[kind] = mesh; else delete meshes.current[kind]; }}
        args={[geometries.get(kind), undefined, maxVisible]}
        castShadow={detail.castShadows}
        receiveShadow={false}
        frustumCulled={false}
        // Pedestrians are small and often behind a bush or a bench: the sort would
        // cost more than the occasional wrong ordering between two of them.
        matrixAutoUpdate={false}
      >
        {kind === "head"
          ? <meshStandardMaterial map={face} roughness={0.78} metalness={0} envMapIntensity={0.35} />
          : <meshStandardMaterial roughness={0.88} metalness={0.02} envMapIntensity={gl.capabilities.isWebGL2 ? 0.6 : 0.4} />}
      </instancedMesh>
    ))}
  </group>;
}
