import { useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CarModel, CarModelHandle } from "./CarModel";
import { car, pedestrian, playerFocus, registerTrafficList, useGame } from "./store";
import { visibleAtDistance } from "./performance/sections";
import {
  findClosestHazard,
  findLeadVehicle,
  followingSpeed,
  isSpawnClear,
  limitFollowingMovement,
  recyclingTarget,
  type DynamicLaneObstacle,
} from "./cityLife/trafficFlow";
import { ROAD_START, ROAD_END, CROSS_STREETS, SIDE_STREETS, CITY_HALF_WIDTH } from "./world";
import { signalClock, advanceTraffic, advanceCrossTraffic } from "./trafficSignals";
import { rng } from "./textures";
import { useQuality } from "./performance/QualityContext";

export interface NPC {
  x: number;
  z: number;
  dir: -1 | 1; // direction along the selected axis
  axis: "x" | "z";
  intersection: number;
  speed: number;
  baseSpeed: number;
  color: string;
}

const COLORS = ["#1b1f2a", "#c7c9cc", "#6b1d1d", "#1f3a63", "#2f2f2f", "#8a6d3b", "#e8e6e1", "#294d2a"];
const LANES_SAME = [1.75, 5.25];
const LANES_ON = [-1.75, -5.25];

const r = rng(2024);
// Traffic is recycled ahead of the player (see recyclingTarget), so the count can
// stay modest while the road ahead is never empty.
const avenueTraffic: NPC[] = Array.from({ length: 30 }, (_, i) => {
  const same = i % 2 === 0;
  const lanes = same ? LANES_SAME : LANES_ON;
  const sp = same ? 11 + r() * 5 : 13 + r() * 6;
  return {
    axis: "z",
    intersection: -1,
    x: SIDE_STREETS[i % 3] + lanes[Math.floor(r() * lanes.length)],
    z: -30 - i * 22 - r() * 12,
    dir: same ? -1 : 1,
    speed: sp,
    baseSpeed: sp,
    color: COLORS[Math.floor(r() * COLORS.length)],
  };
});

// Cross-street cars take the opposing signal phase and cover all six districts.
const crossTraffic: NPC[] = CROSS_STREETS.map((z, i) => ({
  axis: "x",
  intersection: i,
  x: i % 2 ? 110 : -110,
  z: z + (i % 2 ? -2.4 : 2.4),
  dir: i % 2 ? -1 : 1,
  speed: 10 + i % 3,
  baseSpeed: 10 + i % 3,
  color: COLORS[(i * 3 + 1) % COLORS.length],
}));

export const traffic: NPC[] = [...avenueTraffic, ...crossTraffic];
registerTrafficList(traffic);

const carObstacle: DynamicLaneObstacle = { x: 0, z: 0, speed: 0, lateralClearance: 2.15 };
const pedestrianObstacle: DynamicLaneObstacle = { x: 0, z: 0, speed: 0, lateralClearance: 1.55 };
const parkedCarPoint = [{ x: 0, z: 0 }];
const activeObstacles: DynamicLaneObstacle[] = [carObstacle];

function NpcCar({ npc, detail, castShadow }: { npc: NPC; detail: boolean; castShadow: boolean }) {
  const g = useRef<THREE.Group>(null);
  const m = useRef<CarModelHandle>(null);
  const spin = useRef(0);
  const far = useRef(false);
  const [isFar, setFar] = useState(false);

  useFrame((_, rawDt) => {
    const dt = useGame.getState().paused ? 0 : Math.min(rawDt, 0.05);
    if (dt > 0) {
      const leadNpc = findLeadVehicle(npc, traffic);
      const lead = findClosestHazard(npc, leadNpc, activeObstacles);
      const desired = followingSpeed(npc, lead);
      const next = npc.axis === "z"
        ? advanceTraffic(signalClock.time, npc.z, npc.dir, npc.speed, desired, dt, CROSS_STREETS)
        : advanceCrossTraffic(signalClock.time, npc.x, npc.dir, npc.speed, desired, dt, SIDE_STREETS, npc.intersection);
      const limited = limitFollowingMovement(npc, next.z, next.speed, lead);
      npc.speed = limited.speed;
      const minimum = npc.axis === "z" ? ROAD_END + 6 : -CITY_HALF_WIDTH + 6;
      const maximum = npc.axis === "z" ? ROAD_START - 6 : CITY_HALF_WIDTH - 6;
      let position = limited.position;
      // Recycle far-behind cars ahead of the active player so the road ahead is
      // never empty, while keeping clear of both the player and their parked car.
      const playerPosition = npc.axis === "z" ? playerFocus.z : playerFocus.x;
      const recycle = recyclingTarget({
        position,
        playerPosition,
        head: maximum,
        tail: minimum,
        dir: npc.dir,
        behind: 190,
        ahead: 300,
      });
      if (recycle !== null && isSpawnClear(npc, recycle, traffic, playerFocus, 10, parkedCarPoint)) {
        position = recycle;
      } else if (position > maximum || position < minimum) {
        const spawn = position > maximum ? minimum : maximum;
        if (isSpawnClear(npc, spawn, traffic, playerFocus, 10, parkedCarPoint)) position = spawn;
        else {
          position = Math.max(minimum, Math.min(maximum, position));
          npc.speed = 0;
        }
      }
      if (npc.axis === "z") npc.z = position;
      else npc.x = position;
    }

    spin.current += (npc.speed / 0.34) * dt;
    const grp = g.current;
    if (grp) {
      grp.position.set(npc.x, 0, npc.z);
      grp.rotation.y = npc.axis === "z" ? (npc.dir === -1 ? Math.PI : 0) : npc.dir * Math.PI / 2;
      const distanceSquared = (npc.x - playerFocus.x) ** 2 + (npc.z - playerFocus.z) ** 2;
      grp.visible = visibleAtDistance(grp.visible, distanceSquared, 190, 210);
      // Cars far away drop their lights, plate and exhausts: a few dozen pixels
      // there, but several draw calls each across the whole street.
      const isFar = distanceSquared > 60 * 60;
      if (isFar !== far.current) {
        far.current = isFar;
        setFar(isFar);
      }
    }
    if (grp?.visible) m.current?.setWheels(spin.current, 0);
  });

  return (
    <group ref={g}>
      <CarModel ref={m} color={npc.color} castShadow={castShadow} detail={detail && !isFar} far={isFar} />
    </group>
  );
}

function SignalClock() {
  useFrame((_, delta) => {
    const state = useGame.getState();
    if (!state.paused) signalClock.time += Math.min(delta, 0.05);
    carObstacle.x = car.x;
    carObstacle.z = car.z;
    carObstacle.speed = Math.abs(car.speed);
    parkedCarPoint[0].x = car.x;
    parkedCarPoint[0].z = car.z;
    if (state.mode === "walking") {
      pedestrianObstacle.x = pedestrian.x;
      pedestrianObstacle.z = pedestrian.z;
      pedestrianObstacle.speed = 0;
      activeObstacles.length = 2;
      activeObstacles[1] = pedestrianObstacle;
    } else {
      activeObstacles.length = 1;
    }
  });
  return null;
}

export function Traffic() {
  // Traffic cars are the most numerous meshes in the scene, so the profile decides
  // whether they carry ornaments and shadows at all.
  const quality = useQuality();
  return (
    <>
      <SignalClock />
      {traffic.map((n, i) => (
        <NpcCar key={i} npc={n} detail={quality.trafficDetails} castShadow={quality.trafficShadows} />
      ))}
    </>
  );
}
