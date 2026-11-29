import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CarModel, CarModelHandle } from "./CarModel";
import { car } from "./store";
import { rng } from "./textures";

export interface NPC {
  x: number;
  z: number;
  dir: -1 | 1; // -1 = same direction as player (toward -Z)
  speed: number;
  baseSpeed: number;
  color: string;
}

const COLORS = ["#1b1f2a", "#c7c9cc", "#6b1d1d", "#1f3a63", "#2f2f2f", "#8a6d3b", "#e8e6e1", "#294d2a"];
const LANES_SAME = [1.75, 5.25];
const LANES_ON = [-1.75, -5.25];

const r = rng(2024);
export const traffic: NPC[] = Array.from({ length: 14 }, (_, i) => {
  const same = i % 2 === 0;
  const lanes = same ? LANES_SAME : LANES_ON;
  const sp = same ? 11 + r() * 5 : 13 + r() * 6;
  return {
    x: lanes[Math.floor(r() * lanes.length)],
    z: -40 - i * 38 - r() * 20,
    dir: same ? -1 : 1,
    speed: sp,
    baseSpeed: sp,
    color: COLORS[Math.floor(r() * COLORS.length)],
  };
});

function NpcCar({ npc, index }: { npc: NPC; index: number }) {
  const g = useRef<THREE.Group>(null);
  const m = useRef<CarModelHandle>(null);
  const spin = useRef(0);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    npc.speed = THREE.MathUtils.damp(npc.speed, npc.baseSpeed, 0.5, dt);
    npc.z += npc.dir * npc.speed * dt;

    // keep distance from same-lane cars ahead
    for (const o of traffic) {
      if (o === npc || o.dir !== npc.dir || o.x !== npc.x) continue;
      const ahead = (o.z - npc.z) * npc.dir;
      if (ahead > 0 && ahead < 9) npc.speed = Math.min(npc.speed, o.speed * 0.9);
    }

    // respawn relative to player
    if (npc.z > car.z + 70) {
      const lanes = npc.dir === -1 ? LANES_SAME : LANES_ON;
      npc.x = lanes[Math.floor(Math.random() * lanes.length)];
      npc.z = car.z - 260 - Math.random() * 160 - index * 3;
      npc.speed = npc.baseSpeed;
    } else if (npc.z < car.z - 520) {
      npc.z = car.z - 200 - Math.random() * 100;
    }

    spin.current += (npc.speed / 0.34) * dt;
    const grp = g.current;
    if (grp) {
      grp.position.set(npc.x, 0, npc.z);
      grp.rotation.y = npc.dir === -1 ? Math.PI : 0;
    }
    m.current?.setWheels(spin.current, 0);
  });

  return (
    <group ref={g}>
      <CarModel ref={m} color={npc.color} castShadow />
    </group>
  );
}

export function Traffic() {
  return (
    <>
      {traffic.map((n, i) => (
        <NpcCar key={i} npc={n} index={i} />
      ))}
    </>
  );
}
