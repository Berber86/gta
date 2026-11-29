import { useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CarModel, CarModelHandle } from "./CarModel";
import { type VehicleBodyClass } from "./carGeometry";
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
import { useSettings } from "./settings/store";

export interface NPC {
  x: number;
  z: number;
  dir: -1 | 1; // direction along the selected axis
  axis: "x" | "z";
  intersection: number;
  speed: number;
  baseSpeed: number;
  color: string;
  bodyClass: VehicleBodyClass;
  plateSeed: number;
}

const COLORS = [
  "#f4f5f7", // Pearl Alpine White (reference luxury coupe & pickup!)
  "#1a1e26", // Obsidian Metallic Black
  "#d2d7df", // Iridium Liquid Silver
  "#555d6b", // Selenite Gunmetal Grey
  "#eef0f4", // Glacier White
  "#1f3a63", // Midnight Sapphire Blue
  "#7d1d22", // Sunset Carmine Red
  "#c2b49a", // Champagne Quartz Metallic
  "#2d323a", // Graphite Satin
  "#234935", // British Racing Emerald
];

const BODY_CLASSES: VehicleBodyClass[] = [
  "sedan",
  "suv",
  "coupe",
  "sedan",
  "suv",
  "sedan",
  "coupe",
  "suv",
];

const LANES_SAME = [1.75, 5.25];
const LANES_ON = [-1.75, -5.25];

const r = rng(2024);
const avenueTraffic: NPC[] = Array.from({ length: 30 }, (_, i) => {
  const same = i % 2 === 0;
  const lanes = same ? LANES_SAME : LANES_ON;
  const bodyClass = BODY_CLASSES[i % BODY_CLASSES.length];
  const sp = (same ? 11 + r() * 5 : 13 + r() * 6) * (bodyClass === "coupe" ? 1.08 : bodyClass === "suv" ? 0.95 : 1.0);
  return {
    axis: "z",
    intersection: -1,
    x: SIDE_STREETS[i % 3] + lanes[Math.floor(r() * lanes.length)],
    z: -30 - i * 22 - r() * 12,
    dir: same ? -1 : 1,
    speed: sp,
    baseSpeed: sp,
    color: COLORS[Math.floor(r() * COLORS.length)],
    bodyClass,
    plateSeed: 100 + i * 17,
  };
});

const crossTraffic: NPC[] = CROSS_STREETS.map((z, i) => ({
  axis: "x",
  intersection: i,
  x: i % 2 ? 110 : -110,
  z: z + (i % 2 ? -2.4 : 2.4),
  dir: i % 2 ? -1 : 1,
  speed: 10 + (i % 3),
  baseSpeed: 10 + (i % 3),
  color: COLORS[(i * 3 + 1) % COLORS.length],
  bodyClass: BODY_CLASSES[(i + 1) % BODY_CLASSES.length],
  plateSeed: 700 + i * 23,
}));

export const traffic: NPC[] = [...avenueTraffic, ...crossTraffic];
registerTrafficList(traffic);

const carObstacle: DynamicLaneObstacle = { x: 0, z: 0, speed: 0, lateralClearance: 2.15 };
const pedestrianObstacle: DynamicLaneObstacle = { x: 0, z: 0, speed: 0, lateralClearance: 1.55 };
const parkedCarPoint = [{ x: 0, z: 0 }];
const activeObstacles: DynamicLaneObstacle[] = [carObstacle];

function NpcCar({
  npc,
  detail,
  castShadow,
  nightOrRain,
}: {
  npc: NPC;
  detail: boolean;
  castShadow: boolean;
  nightOrRain: boolean;
}) {
  const g = useRef<THREE.Group>(null);
  const m = useRef<CarModelHandle>(null);
  const spin = useRef(0);
  const far = useRef(false);
  const braking = useRef(false);
  const [isFar, setFar] = useState(false);

  useFrame((_, rawDt) => {
    const dt = useGame.getState().paused ? 0 : Math.min(rawDt, 0.05);
    if (dt > 0) {
      const prevSpeed = npc.speed;
      const leadNpc = findLeadVehicle(npc, traffic);
      const lead = findClosestHazard(npc, leadNpc, activeObstacles);
      const desired = followingSpeed(npc, lead);
      const next =
        npc.axis === "z"
          ? advanceTraffic(signalClock.time, npc.z, npc.dir, npc.speed, desired, dt, CROSS_STREETS)
          : advanceCrossTraffic(
              signalClock.time,
              npc.x,
              npc.dir,
              npc.speed,
              desired,
              dt,
              SIDE_STREETS,
              npc.intersection,
            );
      const limited = limitFollowingMovement(npc, next.z, next.speed, lead);
      npc.speed = limited.speed;
      braking.current =
        limited.speed < prevSpeed - dt * 1.4 || desired < npc.speed - 0.5 || npc.speed < 0.75;

      const minimum = npc.axis === "z" ? ROAD_END + 6 : -CITY_HALF_WIDTH + 6;
      const maximum = npc.axis === "z" ? ROAD_START - 6 : CITY_HALF_WIDTH - 6;
      let position = limited.position;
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
          braking.current = true;
        }
      }
      if (npc.axis === "z") npc.z = position;
      else npc.x = position;
    }

    const wheelRadius = npc.bodyClass === "suv" ? 0.38 : 0.345;
    spin.current += (npc.speed / wheelRadius) * dt;
    const grp = g.current;
    if (grp) {
      grp.position.set(npc.x, 0, npc.z);
      grp.rotation.y = npc.axis === "z" ? (npc.dir === -1 ? Math.PI : 0) : npc.dir * (Math.PI / 2);
      const distanceSquared = (npc.x - playerFocus.x) ** 2 + (npc.z - playerFocus.z) ** 2;
      grp.visible = visibleAtDistance(grp.visible, distanceSquared, 190, 210);
      const nextFar = distanceSquared > 65 * 65;
      if (nextFar !== far.current) {
        far.current = nextFar;
        setFar(nextFar);
      }
    }
    if (grp?.visible) {
      m.current?.setWheels(spin.current, 0);
      m.current?.setBrake(braking.current);
    }
  });

  return (
    <group ref={g}>
      <CarModel
        ref={m}
        color={npc.color}
        bodyClass={npc.bodyClass}
        plateSeed={npc.plateSeed}
        headlights={false}
        castShadow={castShadow}
        detail={detail && !isFar}
        far={isFar && !nightOrRain}
      />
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
  const quality = useQuality();
  const nightOrRain = useSettings(
    (s) => s.preferences.timeOfDay === "night" || s.preferences.weather === "rain",
  );
  return (
    <>
      <SignalClock />
      {traffic.map((n, i) => (
        <NpcCar
          key={i}
          npc={n}
          detail={quality.trafficDetails}
          castShadow={quality.trafficShadows}
          nightOrRain={nightOrRain}
        />
      ))}
    </>
  );
}
