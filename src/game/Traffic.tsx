import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CarModel, CarModelHandle } from "./CarModel";
import { car, focusPosition, useGame } from "./store";
import { visibleAtDistance } from "./performance/sections";
import { findLeadVehicle, followingSpeed, isSpawnClear, limitFollowingMovement, recyclingTarget, type LeadVehicle } from "./cityLife/trafficFlow";
import {
  CROSS_STREETS,
  SIDE_STREETS,
  crossStreetsForScope,
  halfWidthForScope,
  roadEndForScope,
  roadStartForScope,
  sideStreetsForScope,
  type WorldScope,
} from "./world";
import { signalClock, advanceTraffic, advanceCrossTraffic } from "./trafficSignals";
import { rng } from "./textures";
import { useQuality } from "./performance/QualityContext";
import { getVehicleDimensions, resolveVehicleArchetype, type VehicleArchetype } from "./vehicles/vehicleVariants";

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

interface TurnManeuver {
  cx: number;
  cz: number;
  radius: number;
  theta: number;
  toCoord: number;
  kind: "avenue-south" | "avenue-north" | "cross-east" | "cross-west";
}

const COLORS = ["#1b1f2a", "#c7c9cc", "#6b1d1d", "#1f3a63", "#2f2f2f", "#8a6d3b", "#e8e6e1", "#294d2a"];
const LANES_SAME = [1.75, 5.25];
const LANES_ON = [-1.75, -5.25];
const DISTRICT_AVENUE_COUNT = 8;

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

const initialSnapshot = traffic.map((n) => ({
  x: n.x,
  z: n.z,
  dir: n.dir,
  speed: n.speed,
}));

function configureTrafficForScope(scope: WorldScope): NPC[] {
  const crossList = crossStreetsForScope(scope);
  const crossSet = new Set<number>(crossList);
  const active: NPC[] = [];

  if (scope === "district") {
    const southSlots = [16, -24, -64, -104];
    const northSlots = [-108, -68, -28, 12];
    let southIdx = 0;
    let northIdx = 0;
    for (let i = 0; i < avenueTraffic.length; i++) {
      const npc = avenueTraffic[i];
      if (i < DISTRICT_AVENUE_COUNT) {
        const same = i % 2 === 0;
        const idx = same ? southIdx++ : northIdx++;
        const lane = same ? (idx % 2 === 0 ? 1.75 : 5.25) : (idx % 2 === 0 ? -1.75 : -5.25);
        npc.dir = same ? -1 : 1;
        npc.x = lane;
        npc.z = same ? southSlots[idx] : northSlots[idx];
        npc.speed = Math.min(13.5, npc.baseSpeed);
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
        npc.dir = base.dir;
        npc.x = base.dir === 1 ? -34 : 34;
        npc.z = base.z;
        npc.speed = Math.min(10.5, npc.baseSpeed);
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
    traffic[i].dir = initialSnapshot[i].dir;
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

function evaluateTurn(turn: TurnManeuver): { x: number; z: number; yaw: number; steer: number } {
  const { cx, cz, radius, theta, kind } = turn;
  if (kind === "avenue-south") {
    const x = cx + radius * Math.cos(theta);
    const z = cz - radius * Math.sin(theta);
    const vx = -Math.sin(theta);
    const vz = -Math.cos(theta);
    return { x, z, yaw: Math.atan2(vx, vz), steer: -0.34 };
  }
  if (kind === "avenue-north") {
    const x = cx - radius * Math.cos(theta);
    const z = cz + radius * Math.sin(theta);
    const vx = Math.sin(theta);
    const vz = Math.cos(theta);
    return { x, z, yaw: Math.atan2(vx, vz), steer: -0.34 };
  }
  if (kind === "cross-east") {
    const x = cx + radius * Math.sin(theta);
    const z = cz + radius * Math.cos(theta);
    const vx = Math.cos(theta);
    const vz = -Math.sin(theta);
    return { x, z, yaw: Math.atan2(vx, vz), steer: 0.38 };
  }
  const x = cx - radius * Math.sin(theta);
  const z = cz - radius * Math.cos(theta);
  const vx = -Math.cos(theta);
  const vz = Math.sin(theta);
  return { x, z, yaw: Math.atan2(vx, vz), steer: 0.38 };
}

function NpcCar({
  npc,
  scope,
  activeList,
  roadStart,
  roadEnd,
  halfWidth,
  sideStreets,
  crossList,
  detail,
  castShadow,
  farDistance,
  visibilityNear,
  visibilityFar,
}: {
  npc: NPC;
  scope: WorldScope;
  activeList: readonly NPC[];
  roadStart: number;
  roadEnd: number;
  halfWidth: number;
  sideStreets: readonly number[];
  crossList: readonly number[];
  detail: boolean;
  castShadow: boolean;
  farDistance: number;
  visibilityNear: number;
  visibilityFar: number;
}) {
  const g = useRef<THREE.Group>(null);
  const m = useRef<CarModelHandle>(null);
  const spin = useRef(0);
  const far = useRef(false);
  const braking = useRef(false);
  const turn = useRef<TurnManeuver | null>(null);
  const [isFar, setFar] = useState(false);
  const farThresholdSq = farDistance * farDistance;
  const wheelRadius = useMemo(() => getVehicleDimensions(npc.archetype).wheelRadius, [npc.archetype]);

  useFrame((_, rawDt) => {
    const state = useGame.getState();
    const dt = state.paused ? 0 : Math.min(rawDt, 0.05);
    const focus = focusPosition();
    let yawOverride: number | null = null;
    let wheelSteer = 0;

    if (dt > 0) {
      if (turn.current) {
        braking.current = false;
        const t = turn.current;
        const turnSpeed = 7.4;
        npc.speed = turnSpeed;
        t.theta += (turnSpeed / t.radius) * dt;
        if (t.theta >= Math.PI) {
          if (t.kind === "avenue-south" || t.kind === "avenue-north") {
            npc.x = t.toCoord;
            npc.z = t.cz;
            npc.dir = t.kind === "avenue-south" ? 1 : -1;
          } else {
            npc.z = t.toCoord;
            npc.x = t.cx;
            npc.dir = t.kind === "cross-east" ? -1 : 1;
          }
          turn.current = null;
        } else {
          const pose = evaluateTurn(t);
          npc.x = pose.x;
          npc.z = pose.z;
          yawOverride = pose.yaw;
          wheelSteer = pose.steer;
        }
      } else {
        const trafficLead = findLeadVehicle(npc, activeList);
        const playerObstacle = state.playerMode !== "driving" || Math.abs(car.speed) < npc.speed + 2.5
          ? parkedLeadFor(npc, car)
          : null;
        const lead = !playerObstacle || (trafficLead && trafficLead.distance < playerObstacle.distance)
          ? trafficLead
          : playerObstacle;
        const desired = followingSpeed(npc, lead);
        const next = npc.axis === "z"
          ? advanceTraffic(signalClock.time, npc.z, npc.dir, npc.speed, desired, dt, crossList)
          : advanceCrossTraffic(signalClock.time, npc.x, npc.dir, npc.speed, desired, dt, sideStreets, npc.intersection);
        const limited = limitFollowingMovement(npc, next.z, next.speed, lead);
        const prevSpeed = npc.speed;
        npc.speed = limited.speed;
        braking.current = limited.speed < prevSpeed - 0.03 || desired < npc.speed - 0.6 || (npc.speed < 0.8 && desired < 1.0);

        if (scope === "district") {
          if (npc.axis === "z") {
            npc.z = limited.position;
            if (npc.dir === -1 && npc.z <= -130.5) {
              const toX = Math.abs(npc.x - 1.75) < 0.5 ? -5.25 : -1.75;
              const laneClear = !activeList.some(
                (other) => other !== npc && other.axis === "z" && Math.abs(other.x - toX) < 2.2 && Math.abs(other.z - npc.z) < 9,
              );
              if (laneClear) {
                turn.current = {
                  cx: (npc.x + toX) / 2,
                  cz: -130.5,
                  radius: Math.abs(npc.x - toX) / 2,
                  theta: 0,
                  toCoord: toX,
                  kind: "avenue-south",
                };
              } else {
                npc.z = -130.5;
                npc.speed = 0;
                braking.current = true;
              }
            } else if (npc.dir === 1 && npc.z >= 35.5) {
              const toX = Math.abs(npc.x + 1.75) < 0.5 ? 5.25 : 1.75;
              const laneClear = !activeList.some(
                (other) => other !== npc && other.axis === "z" && Math.abs(other.x - toX) < 2.2 && Math.abs(other.z - npc.z) < 9,
              );
              if (laneClear) {
                turn.current = {
                  cx: (npc.x + toX) / 2,
                  cz: 35.5,
                  radius: Math.abs(npc.x - toX) / 2,
                  theta: 0,
                  toCoord: toX,
                  kind: "avenue-north",
                };
              } else {
                npc.z = 35.5;
                npc.speed = 0;
                braking.current = true;
              }
            }
          } else {
            npc.x = limited.position;
            const cz = crossList[npc.intersection] ?? CROSS_STREETS[npc.intersection];
            if (npc.dir === 1 && npc.x >= halfWidth - 15) {
              turn.current = {
                cx: halfWidth - 15,
                cz,
                radius: Math.abs(npc.z - cz),
                theta: 0,
                toCoord: cz - 2.4,
                kind: "cross-east",
              };
            } else if (npc.dir === -1 && npc.x <= -halfWidth + 15) {
              turn.current = {
                cx: -halfWidth + 15,
                cz,
                radius: Math.abs(npc.z - cz),
                theta: 0,
                toCoord: cz + 2.4,
                kind: "cross-west",
              };
            }
          }
        } else {
          const minimum = npc.axis === "z" ? roadEnd + 6 : -halfWidth + 6;
          const maximum = npc.axis === "z" ? roadStart - 6 : halfWidth - 6;
          let position = limited.position;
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
              braking.current = true;
            }
          }
          if (npc.axis === "z") npc.z = position;
          else npc.x = position;
        }
      }
    } else if (turn.current) {
      const pose = evaluateTurn(turn.current);
      yawOverride = pose.yaw;
      wheelSteer = pose.steer;
    }

    spin.current += (npc.speed / wheelRadius) * dt;
    const grp = g.current;
    if (grp) {
      grp.position.set(npc.x, 0, npc.z);
      grp.rotation.y = yawOverride !== null
        ? yawOverride
        : npc.axis === "z"
          ? (npc.dir === -1 ? Math.PI : 0)
          : npc.dir * Math.PI / 2;
      const distanceSquared = (npc.x - focus.x) ** 2 + (npc.z - focus.z) ** 2;
      grp.visible = visibleAtDistance(grp.visible, distanceSquared, visibilityNear, visibilityFar);
      const isFar = distanceSquared > farThresholdSq;
      if (isFar !== far.current) {
        far.current = isFar;
        setFar(isFar);
      }
    }
    if (grp?.visible) {
      m.current?.setWheels(spin.current, wheelSteer);
      m.current?.setBrake(braking.current);
      const blinkOn = turn.current && Math.sin(signalClock.time * Math.PI * 3.8) > 0;
      const turnDir: -1 | 0 | 1 = blinkOn
        ? (turn.current!.kind === "avenue-south" || turn.current!.kind === "avenue-north" ? -1 : 1)
        : 0;
      m.current?.setTurnSignal?.(turnDir);
    }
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
  const quality = useQuality();
  const roadStart = roadStartForScope(scope);
  const roadEnd = roadEndForScope(scope);
  const halfWidth = halfWidthForScope(scope);
  const sideStreets = useMemo(() => sideStreetsForScope(scope), [scope]);
  const crossList = useMemo(() => crossStreetsForScope(scope), [scope]);
  const activeList = useMemo(() => configureTrafficForScope(scope), [scope]);

  useLayoutEffect(() => {
    configureTrafficForScope(scope);
  }, [scope]);

  const visibilityNear = quality.tier === "high" ? 190 : quality.tier === "medium" ? 135 : 105;
  const visibilityFar = quality.tier === "high" ? 210 : quality.tier === "medium" ? 155 : 120;
  return (
    <>
      <SignalClock />
      {activeList.map((n, i) => (
        <NpcCar
          key={`${scope}-${i}`}
          npc={n}
          scope={scope}
          activeList={activeList}
          roadStart={roadStart}
          roadEnd={roadEnd}
          halfWidth={halfWidth}
          sideStreets={sideStreets}
          crossList={crossList}
          detail={quality.trafficDetails}
          castShadow={quality.trafficShadows}
          farDistance={quality.tier === "high" ? 78 : quality.tier === "medium" ? 30 : 20}
          visibilityNear={visibilityNear}
          visibilityFar={visibilityFar}
        />
      ))}
    </>
  );
}
