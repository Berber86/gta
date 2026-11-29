import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { car, useGame } from "../store";
import { createPedestrians, nearestPedestrians, pedestrianPosition, type Pedestrian } from "./pedestrians";

const MAX_VISIBLE = 40;
const VISIBILITY_RADIUS = 115;
const walker = new THREE.Object3D();
const part = new THREE.Object3D();
const color = new THREE.Color();
const worldMatrix = new THREE.Matrix4();

type Part = "torso" | "head" | "hair" | "leftArm" | "rightArm" | "leftLeg" | "rightLeg" | "leftShoe" | "rightShoe" | "leftHand" | "rightHand";
const PARTS: readonly Part[] = ["torso", "head", "hair", "leftArm", "rightArm", "leftLeg", "rightLeg", "leftShoe", "rightShoe", "leftHand", "rightHand"];

function partColor(person: Pedestrian, key: Part): string {
  switch (key) {
    case "torso": return person.shirt;
    case "head": case "leftHand": case "rightHand": return person.skin;
    case "hair": return person.hair;
    case "leftArm": case "rightArm": return person.shirt;
    case "leftLeg": case "rightLeg": return person.trousers;
    case "leftShoe": case "rightShoe": return "#292b2c";
  }
}

/** Build limb transforms around their joints, then place them in walker space. */
function setPart(key: Part, person: Pedestrian, gait: number) {
  const h = person.height;
  const b = person.build;
  const swing = gait * 0.45;
  part.rotation.set(0, 0, 0);
  switch (key) {
    case "torso":
      part.position.set(0, h * 0.66, 0);
      part.scale.set(0.37 * b, h * 0.30, 0.21 * b);
      break;
    case "head":
      part.position.set(0, h * 0.91, 0);
      part.scale.set(0.22 * b, h * 0.14, 0.20 * b);
      break;
    case "hair":
      part.position.set(0, h * 0.988, 0.008);
      part.scale.set(0.225 * b, h * 0.045, 0.205 * b);
      break;
    case "leftArm": case "rightArm": {
      const side = key === "leftArm" ? -1 : 1;
      const angle = swing * side;
      const length = h * 0.27;
      part.position.set(side * 0.23 * b, h * 0.78 - Math.cos(angle) * length / 2, Math.sin(angle) * length / 2);
      part.rotation.x = angle;
      part.scale.set(0.11 * b, length, 0.12 * b);
      break;
    }
    case "leftLeg": case "rightLeg": {
      const side = key === "leftLeg" ? -1 : 1;
      const angle = -swing * side;
      const length = h * 0.35;
      part.position.set(side * 0.095 * b, h * 0.38 - Math.cos(angle) * length / 2, Math.sin(angle) * length / 2);
      part.rotation.x = angle;
      part.scale.set(0.145 * b, length, 0.15 * b);
      break;
    }
    case "leftHand": case "rightHand": {
      const side = key === "leftHand" ? -1 : 1;
      const angle = swing * side;
      const length = h * 0.27;
      part.position.set(side * 0.23 * b, h * 0.78 - Math.cos(angle) * length, Math.sin(angle) * length);
      part.scale.set(0.095 * b, h * 0.055, 0.095 * b);
      break;
    }
    case "leftShoe": case "rightShoe": {
      const side = key === "leftShoe" ? -1 : 1;
      const angle = -swing * side;
      part.position.set(side * 0.095 * b, h * 0.04 + Math.max(0, -gait * side) * 0.06, Math.sin(angle) * h * 0.35 + 0.025);
      part.scale.set(0.15 * b, h * 0.055, 0.23 * b);
      break;
    }
  }
  part.updateMatrix();
}

export function Pedestrians() {
  const people = useMemo(() => createPedestrians(), []);
  const meshes = useRef<Partial<Record<Part, THREE.InstancedMesh>>>({});
  const elapsed = useRef(0);
  const refresh = useRef(1);
  const visible = useRef<Pedestrian[]>([]);
  useLayoutEffect(() => {
    for (const key of PARTS) {
      const mesh = meshes.current[key];
      if (mesh) mesh.count = 0;
    }
  }, []);
  useFrame((_, delta) => {
    if (!useGame.getState().paused) elapsed.current += Math.min(delta, 0.05);
    refresh.current += delta;
    if (refresh.current >= 0.4) {
      refresh.current = 0;
      visible.current = nearestPedestrians(people, elapsed.current, car.x, car.z, VISIBILITY_RADIUS, MAX_VISIBLE);
    }
    visible.current.forEach((person, index) => {
      const pos = pedestrianPosition(person, elapsed.current);
      walker.position.set(pos.x, 0.15, pos.z);
      walker.rotation.set(0, pos.direction === 1 ? 0 : Math.PI, 0);
      walker.scale.set(1, 1, 1);
      walker.updateMatrix();
      for (const key of PARTS) {
        const mesh = meshes.current[key];
        if (!mesh) continue;
        setPart(key, person, pos.gait);
        mesh.setMatrixAt(index, worldMatrix.multiplyMatrices(walker.matrix, part.matrix));
        color.set(partColor(person, key));
        mesh.setColorAt(index, color);
      }
    });
    for (const key of PARTS) {
      const mesh = meshes.current[key];
      if (!mesh) continue;
      mesh.count = visible.current.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  });
  return <group>
    {PARTS.map((key) => <instancedMesh
      key={key}
      ref={(mesh) => { if (mesh) meshes.current[key] = mesh; else delete meshes.current[key]; }}
      args={[undefined, undefined, MAX_VISIBLE]}
      frustumCulled={false}
    >
      <boxGeometry />
      <meshStandardMaterial color="#ffffff" roughness={0.92} />
    </instancedMesh>)}
  </group>;
}
