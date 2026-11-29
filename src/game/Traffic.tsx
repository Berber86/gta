import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CarModel, CarModelHandle } from "./CarModel";
import { car, focusPosition, useGame } from "./store";
import { visibleAtDistance } from "./performance/sections";
import { findLeadVehicle, followingSpeed, isSpawnClear, limitFollowingMovement, recyclingTarget, type LeadVehicle } from "./cityLife/trafficFlow";
import {
  ROAD_START,
  CROSS_STREETS,
  SIDE_STREETS,
  CITY_HALF_WIDTH,
  crossStreetsForScope,
  roadEndForScope,
  type WorldScope,
} from "./world";
import { signalClock, advanceTraffic, advanceCrossTraffic } from "./trafficSignals";
import { rng } from "./textures";
import { useQuality } from "./performance/QualityContext";
import { resolveVehicleArchetype, type VehicleArchetype } from "./vehicles/vehicleVariants";

export interface NPC {
  x: number;
  z: number;
  dir: -1 | 1; // direction along the selected axis
  axis: "x" | "z";
  intersection: number;
  speed: number;
  baseSpeed: number;
  color: string;
  archetype: VehicleArchetype;
}

const COLORS = ["#1b1f2a", "#c7c9cc", "#6b1d1d", "#1f3a63", "#2f2f2f", "#8a6d3b", "#e8e6e1", "#294d2a"];
const LANES_SAME = [1.75, 5.25];
const LANES_ON = [-1.75, -5.25];
const DISTRICT_AVENUE_COUNT = 10;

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
    archetype: resolveVehicleArchetype(i * 0.73 + r()),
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
  archetype: resolveVehicleArchetype(i * 1.19 + 0.35),
}));

export const traffic: NPC[] = [...avenueTraffic, ...crossTraffic];

const initialSnapshot = traffic.map((n) => ({ x: n.x, z: n.z, speed: n.speed }));

function configureTrafficForScope(scope: WorldScope): NPC[] {
  const crossList = crossStreetsForScope(scope);
  const crossSet = new Set<number>(crossList);
  const roadEnd = roadEndForScope(scope);
  const active: NPC[] = [];

  if (scope === "district") {
    for (let i = 0; i < avenueTraffic.length; i++) {
      const npc = avenueTraffic[i];
      if (i < DISTRICT_AVENUE_COUNT) {
        const span = ROAD_START - 12 - (roadEnd + 12);
        const slot = (i + 0.5) / DISTRICT_AVENUE_COUNT;
        npc.x = initialSnapshot[i].x;
        npc.z = ROAD_START - 12 - slot * span;
        npc.speed = npc.baseSpeed;
        active.push(npc);
      } else {
        // Park unused cars far off-map so collision queries ignore them.
        npc.z = -9999;
        npc.speed = 0;
      }
    }
    for (let i = 0; i < crossTraffic.length; i++) {
      const npc = crossTraffic[i];
      const base = initialSnapshot[avenueTraffic.length + i];
      if (crossSet.has(CROSS_STREETS[i])) {
        npc.x = base.x;
        npc.z = base.z;
        npc.speed = npc.baseSpeed;
        active.push(npc);
      } else {
        npc.z = -9999;
        npc.speed = 0;
      }
    }
    return active;
  }

  for (let i = 0; i < traffic.length; i++) {
    traffic[i].x = initialSnapshot[i].x;
    traffic[i].z = initialSnapshot[i].z;
    traffic[i].speed = initialSnapshot[i].speed;
  }
  return traffic;
}

function parkedLeadFor(npc: NPC, parked: { x: number; z: number }): LeadVehicle | null {
  const npcLat = npc.axis === "x" ? npc.z : npc.x;
  const carLat = npc.axis === "x" ? parked.z : parked.x;
  if (Math.abs(npcLat - carLat) > 1.9) return null;
  const npcLong = npc.axis === "x" ? npc.x : npc.z;
  const carLong = npc.axis === "x" ? parked.x : parked.z;
  const distance = (carLong - npcLong) * npc.dir;
  if (distance <= 0 || distance > 35) return null;
  return {
    vehicle: { x: parked.x, z: parked.z, axis: npc.axis, dir: npc.dir, speed: 0, baseSpeed: 0 },
    distance,
  };
}

function NpcCar({
  npc,
  activeList,
  roadEnd,
  crossList,
  detail,
  castShadow,
}: {
  npc: NPC;
  activeList: readonly NPC[];
  roadEnd: number;
  crossList: readonly number[];
  detail: boolean;
  castShadow: boolean;
}) {
  const g = useRef<THREE.Group>(null);
  const m = useRef<CarModelHandle>(null);
  const spin = useRef(0);
  const far = useRef(false);
  const [isFar, setFar] = useState(false);

  useFrame((_, rawDt) => {
    const state = useGame.getState();
    const dt = state.paused ? 0 : Math.min(rawDt, 0.05);
    const focus = focusPosition();
    if (dt > 0) {
      const trafficLead = findLeadVehicle(npc, activeList);
      const parkedLead = state.playerMode === "walking" ? parkedLeadFor(npc, car) : null;
      const lead = !parkedLead || (trafficLead && trafficLead.distance < parkedLead.distance) ? trafficLead : parkedLead;
      const desired = followingSpeed(npc, lead);
      const next = npc.axis === "z"
        ? advanceTraffic(signalClock.time, npc.z, npc.dir, npc.speed, desired, dt, crossList)
        : advanceCrossTraffic(signalClock.time, npc.x, npc.dir, npc.speed, desired, dt, SIDE_STREETS, npc.intersection);
      const limited = limitFollowingMovement(npc, next.z, next.speed, lead);
      npc.speed = limited.speed;
      const minimum = npc.axis === "z" ? roadEnd + 6 : -CITY_HALF_WIDTH + 6;
      const maximum = npc.axis === "z" ? ROAD_START - 6 : CITY_HALF_WIDTH - 6;
      let position = limited.position;
      // Recycle far-behind cars ahead of the player so the road ahead is never
      // empty; fall back to the old end-of-road wrap when that is not possible.
      const playerPosition = npc.axis === "z" ? focus.z : focus.x;
      const recycle = recyclingTarget({
        position,
        playerPosition,
        head: maximum,
        tail: minimum,
        dir: npc.dir,
        behind: 190,
        ahead: 300,
      });
      const spawnOk = (target: number) =>
        isSpawnClear(npc, target, activeList, focus) && isSpawnClear(npc, target, activeList, car);
      if (recycle !== null && spawnOk(recycle)) {
        position = recycle;
      } else if (position > maximum || position < minimum) {
        const spawn = position > maximum ? minimum : maximum;
        if (spawnOk(spawn)) position = spawn;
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
      const distanceSquared = (npc.x - focus.x) ** 2 + (npc.z - focus.z) ** 2;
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
      <CarModel
        ref={m}
        color={npc.color}
        archetype={npc.archetype}
        castShadow={castShadow}
        detail={detail && !isFar}
        far={isFar}
      />
    </group>
  );
}

function SignalClock() {
  useFrame((_, delta) => {
    if (!useGame.getState().paused) signalClock.time += Math.min(delta, 0.05);
  });
  return null;
}

export function Traffic({ scope = "full" }: { scope?: WorldScope }) {
  // Traffic cars are the most numerous meshes in the scene, so the profile decides
  // whether they carry ornaments and shadows at all.
  const quality = useQuality();
  const roadEnd = roadEndForScope(scope);
  const crossList = useMemo(() => crossStreetsForScope(scope), [scope]);
  const activeList = useMemo(() => configureTrafficForScope(scope), [scope]);

  useLayoutEffect(() => {
    configureTrafficForScope(scope);
  }, [scope]);

  return (
    <>
      <SignalClock />
      {activeList.map((n, i) => (
        <NpcCar
          key={`${scope}-${i}`}
          npc={n}
          activeList={activeList}
          roadEnd={roadEnd}
          crossList={crossList}
          detail={quality.trafficDetails}
          castShadow={quality.trafficShadows}
        />
      ))}
    </>
  );
}
