import {
  CITY_HALF_WIDTH,
  CROSS_HALF,
  CROSS_STREETS,
  LANDMARKS,
  ROAD_END,
  ROAD_START,
  SIDE_STREETS,
} from "./world.ts";
import { createBuildingLots, PLAZA_SITES } from "./composition/districts.ts";
import {
  BODY_HALF_LENGTH,
  BODY_HALF_WIDTH,
  courtyardFences,
  parkedCars,
  PAVEMENT_FAR,
  PAVEMENT_NEAR,
  PAVEMENT_TOP,
} from "./composition/lotSurfaces.ts";
import { BUS_STOPS, streetPlanters } from "./composition/streetTrees.ts";
import { stridePhase, walkPose, type BodyMetrics, type WalkPose } from "./cityLife/anatomy.ts";
import type { CameraMode } from "./settings/preferences.ts";

export type ControlMode = "driving" | "walking";

export const PLAYER_RADIUS = 0.38;
export const WALK_SPEED = 1.75;
export const KEYBOARD_WALK_SPEED = 2.65;
export const JOG_SPEED = 3.85;
export const SPRINT_SPEED = 6.25;
/** Maximum car speed (m/s, ~18 km/h) at which the driver may step out. */
export const EXIT_MAX_SPEED = 5.0;
/** Maximum distance (m) from the player's centre to our car's body shell to enter it. */
export const ENTER_CAR_DISTANCE = 1.95;

export const CAR_HALF_WIDTH = 1.13;
export const CAR_HALF_LENGTH = 2.22;

export const CAMERA_PITCH_MIN = -0.06;
export const CAMERA_PITCH_MAX = 0.62;
export const DEFAULT_CAMERA_PITCH = 0.24;

const TAU = Math.PI * 2;
const CITY_MARGIN = 1.5;
const BUCKET_SIZE = 24;

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

export function wrapAngle(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  return (((angle + Math.PI) % TAU) + TAU) % TAU - Math.PI;
}

export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const delta = wrapAngle(target - current);
  const factor = 1 - Math.exp(-Math.max(0, lambda) * Math.max(0, dt));
  return wrapAngle(current + delta * factor);
}

/* ----------------------------------------------------- on-foot input state */

export type FootDigitalAction = "forward" | "backward" | "left" | "right" | "sprint";

export interface FootInputState {
  /** Analog thumbstick horizontal deflection in [-1, 1]; positive is right. */
  stickX: number;
  /** Analog thumbstick vertical deflection in [-1, 1]; positive is down (towards camera). */
  stickY: number;
  stickActive: boolean;
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
  lookDeltaX: number;
  lookDeltaY: number;
}

export function makeFootInputState(): FootInputState {
  return {
    stickX: 0,
    stickY: 0,
    stickActive: false,
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
    lookDeltaX: 0,
    lookDeltaY: 0,
  };
}

/** Radial deadzone that preserves smooth progression from 0 at the rim of the deadzone to 1 at full tilt. */
export function applyStickDeadzone(rawX: number, rawY: number, deadzone = 0.12): { x: number; y: number; magnitude: number } {
  if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) return { x: 0, y: 0, magnitude: 0 };
  const safeDeadzone = clamp(Number.isFinite(deadzone) ? deadzone : 0.12, 0, 0.85);
  const length = Math.hypot(rawX, rawY);
  if (length <= safeDeadzone || length <= 1e-6) return { x: 0, y: 0, magnitude: 0 };
  const clamped = Math.min(1, length);
  const scaled = (clamped - safeDeadzone) / (1 - safeDeadzone);
  const inv = scaled / length;
  return { x: rawX * inv, y: rawY * inv, magnitude: scaled };
}

export interface MoveIntent {
  /** Camera-relative right component in [-1, 1]. */
  right: number;
  /** Camera-relative forward component in [-1, 1]; positive moves away from camera. */
  forward: number;
  /** Normalized deflection in [0, 1]. */
  magnitude: number;
  analog: boolean;
  sprint: boolean;
}

/**
 * Multi-source input manager for on-foot controls (virtual thumbstick, sprint
 * touch button, touch camera drag, and keyboard fallback).
 */
export class FootInputManager {
  private readonly active: Record<FootDigitalAction, Set<string>> = {
    forward: new Set(),
    backward: new Set(),
    left: new Set(),
    right: new Set(),
    sprint: new Set(),
  };

  private readonly state: FootInputState;

  constructor(state: FootInputState) {
    this.state = state;
  }

  press(action: FootDigitalAction, source: string): void {
    if (!source) return;
    this.active[action].add(source);
    this.sync(action);
  }

  release(action: FootDigitalAction, source: string): void {
    this.active[action].delete(source);
    this.sync(action);
  }

  setStick(rawX: number, rawY: number, deadzone = 0.12): void {
    const clean = applyStickDeadzone(rawX, rawY, deadzone);
    this.state.stickX = clean.x;
    this.state.stickY = clean.y;
    this.state.stickActive = clean.magnitude > 0;
  }

  clearStick(): void {
    this.state.stickX = 0;
    this.state.stickY = 0;
    this.state.stickActive = false;
  }

  addLookDelta(dx: number, dy: number): void {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    this.state.lookDeltaX += dx;
    this.state.lookDeltaY += dy;
  }

  consumeLookDelta(): { dx: number; dy: number } {
    const dx = this.state.lookDeltaX;
    const dy = this.state.lookDeltaY;
    this.state.lookDeltaX = 0;
    this.state.lookDeltaY = 0;
    return { dx, dy };
  }

  clearPrefix(prefix: string): void {
    if (!prefix) return;
    for (const action of this.actions()) {
      for (const source of this.active[action]) {
        if (source.startsWith(prefix)) this.active[action].delete(source);
      }
      this.sync(action);
    }
  }

  clearAll(): void {
    for (const action of this.actions()) {
      this.active[action].clear();
      this.sync(action);
    }
    this.clearStick();
    this.state.lookDeltaX = 0;
    this.state.lookDeltaY = 0;
  }

  private sync(action: FootDigitalAction): void {
    this.state[action] = this.active[action].size > 0;
  }

  private actions(): readonly FootDigitalAction[] {
    return ["forward", "backward", "left", "right", "sprint"];
  }
}

export const footInput = makeFootInputState();
export const footInputManager = new FootInputManager(footInput);

export function resolveMoveIntent(state: FootInputState): MoveIntent {
  if (state.stickActive) {
    const mag = clamp(Math.hypot(state.stickX, state.stickY), 0, 1);
    if (mag > 1e-4) {
      return {
        right: state.stickX / mag,
        forward: -state.stickY / mag,
        magnitude: mag,
        analog: true,
        sprint: state.sprint,
      };
    }
  }
  const dx = (state.right ? 1 : 0) - (state.left ? 1 : 0);
  const dz = (state.forward ? 1 : 0) - (state.backward ? 1 : 0);
  const length = Math.hypot(dx, dz);
  if (length <= 1e-4) {
    return { right: 0, forward: 0, magnitude: 0, analog: false, sprint: false };
  }
  return {
    right: dx / length,
    forward: dz / length,
    magnitude: 1,
    analog: false,
    sprint: state.sprint,
  };
}

export function targetSpeedForIntent(intent: MoveIntent): number {
  if (intent.magnitude <= 0) return 0;
  if (intent.sprint) return SPRINT_SPEED * (intent.analog ? Math.max(0.55, intent.magnitude) : 1);
  if (!intent.analog) return KEYBOARD_WALK_SPEED;
  if (intent.magnitude <= 0.62) {
    return WALK_SPEED * (intent.magnitude / 0.62);
  }
  const t = (intent.magnitude - 0.62) / 0.38;
  return WALK_SPEED + (JOG_SPEED - WALK_SPEED) * t;
}

/* ------------------------------------------- geometry & obstacle primitives */

export interface BoxObstacle {
  kind: "box";
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
}

export interface CircleObstacle {
  kind: "circle";
  x: number;
  z: number;
  radius: number;
}

export type StaticObstacle = BoxObstacle | CircleObstacle;

export interface OrientedBox {
  x: number;
  z: number;
  /** Heading in radians where 0 points towards -Z, matching `car.heading`. */
  heading: number;
  halfWidth: number;
  halfLength: number;
}

export interface CarPose {
  x: number;
  z: number;
  heading: number;
  speed: number;
}

export interface TrafficCarLike {
  x: number;
  z: number;
  axis: "x" | "z";
  dir?: -1 | 1;
  speed?: number;
}

export function playerCarBox(car: Pick<CarPose, "x" | "z" | "heading">): OrientedBox {
  return {
    x: car.x,
    z: car.z,
    heading: car.heading,
    halfWidth: CAR_HALF_WIDTH,
    halfLength: CAR_HALF_LENGTH,
  };
}

export function trafficCarBox(npc: Pick<TrafficCarLike, "x" | "z" | "axis">): OrientedBox {
  return {
    x: npc.x,
    z: npc.z,
    heading: npc.axis === "x" ? Math.PI / 2 : 0,
    halfWidth: 0.96,
    halfLength: 2.32,
  };
}

/** Distance from a point on the ground to the surface of an oriented rectangle (0 inside). */
export function distanceToOrientedBox(px: number, pz: number, box: OrientedBox): number {
  const dx = px - box.x;
  const dz = pz - box.z;
  // Local frame aligned with heading: forward = (-sin h, -cos h), right = (cos h, -sin h).
  const rightX = Math.cos(box.heading);
  const rightZ = -Math.sin(box.heading);
  const fwdX = -Math.sin(box.heading);
  const fwdZ = -Math.cos(box.heading);
  const localX = dx * rightX + dz * rightZ;
  const localZ = dx * fwdX + dz * fwdZ;
  const overX = Math.max(0, Math.abs(localX) - box.halfWidth);
  const overZ = Math.max(0, Math.abs(localZ) - box.halfLength);
  return Math.hypot(overX, overZ);
}

/** Push a circle of `radius` out of an axis-aligned box, returning the resolved point. */
function pushOutOfBox(px: number, pz: number, radius: number, box: BoxObstacle): { x: number; z: number } {
  const dx = px - box.x;
  const dz = pz - box.z;
  const clampedX = clamp(dx, -box.halfX, box.halfX);
  const clampedZ = clamp(dz, -box.halfZ, box.halfZ);
  const outX = dx - clampedX;
  const outZ = dz - clampedZ;
  const distSq = outX * outX + outZ * outZ;
  if (distSq >= radius * radius) return { x: px, z: pz };
  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const push = (radius - dist) / dist;
    return { x: px + outX * push, z: pz + outZ * push };
  }
  // Centre lies inside the box: push out through the nearest face.
  const penX = box.halfX + radius - Math.abs(dx);
  const penZ = box.halfZ + radius - Math.abs(dz);
  if (penX < penZ) {
    return { x: box.x + (dx >= 0 ? 1 : -1) * (box.halfX + radius), z: pz };
  }
  return { x: px, z: box.z + (dz >= 0 ? 1 : -1) * (box.halfZ + radius) };
}

function pushOutOfCircle(px: number, pz: number, radius: number, circle: CircleObstacle): { x: number; z: number } {
  const dx = px - circle.x;
  const dz = pz - circle.z;
  const minDist = radius + circle.radius;
  const distSq = dx * dx + dz * dz;
  if (distSq >= minDist * minDist) return { x: px, z: pz };
  if (distSq < 1e-8) return { x: circle.x + minDist, z: circle.z };
  const dist = Math.sqrt(distSq);
  const scale = minDist / dist;
  return { x: circle.x + dx * scale, z: circle.z + dz * scale };
}

export function pushOutOfOrientedBox(px: number, pz: number, radius: number, box: OrientedBox): { x: number; z: number } {
  const dx = px - box.x;
  const dz = pz - box.z;
  const rightX = Math.cos(box.heading);
  const rightZ = -Math.sin(box.heading);
  const fwdX = -Math.sin(box.heading);
  const fwdZ = -Math.cos(box.heading);
  const localX = dx * rightX + dz * rightZ;
  const localZ = dx * fwdX + dz * fwdZ;
  const resolved = pushOutOfBox(localX, localZ, radius, {
    kind: "box",
    x: 0,
    z: 0,
    halfX: box.halfWidth,
    halfZ: box.halfLength,
  });
  return {
    x: box.x + resolved.x * rightX + resolved.z * fwdX,
    z: box.z + resolved.x * rightZ + resolved.z * fwdZ,
  };
}

function overlapsStatic(px: number, pz: number, radius: number, obstacle: StaticObstacle): boolean {
  if (obstacle.kind === "circle") {
    return Math.hypot(px - obstacle.x, pz - obstacle.z) < radius + obstacle.radius - 1e-4;
  }
  const overX = Math.max(0, Math.abs(px - obstacle.x) - obstacle.halfX);
  const overZ = Math.max(0, Math.abs(pz - obstacle.z) - obstacle.halfZ);
  return overX * overX + overZ * overZ < (radius - 1e-4) * (radius - 1e-4);
}

/* --------------------------------------------------- city walkability map */

export interface WalkWorld {
  readonly obstacles: readonly StaticObstacle[];
  inCityBounds(x: number, z: number, radius?: number): boolean;
  canStandAt(
    x: number,
    z: number,
    playerCar?: Pick<CarPose, "x" | "z" | "heading"> | null,
    npcCars?: readonly TrafficCarLike[],
  ): boolean;
  resolvePosition(
    x: number,
    z: number,
    playerCar?: Pick<CarPose, "x" | "z" | "heading"> | null,
    npcCars?: readonly TrafficCarLike[],
  ): { x: number; z: number };
  groundHeightAt(x: number, z: number): number;
}

function buildCityObstacles(): StaticObstacle[] {
  const list: StaticObstacle[] = [];

  // 1. All procedural building lots (d is along X, w is along Z).
  for (const b of createBuildingLots()) {
    list.push({ kind: "box", x: b.x, z: b.z, halfX: b.d / 2, halfZ: b.w / 2 });
  }

  // 2. Landmarks: Solar Tower and Arcadia civic hall + arch piers.
  list.push({ kind: "box", x: LANDMARKS[0].x, z: LANDMARKS[0].z, halfX: 12, halfZ: 14 });
  list.push({ kind: "box", x: LANDMARKS[1].x, z: LANDMARKS[1].z, halfX: 9, halfZ: 12 });
  for (const side of [-1, 1]) {
    list.push({ kind: "box", x: LANDMARKS[1].x + 9.5, z: LANDMARKS[1].z + side * 11, halfX: 1.5, halfZ: 1.5 });
  }

  // 3. Plazas: keep the paved squares open to stroll across while making monuments,
  //    fountains and stone planters solid.
  for (const site of PLAZA_SITES) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        list.push({
          kind: "box",
          x: site.x + sx * (site.width / 2 - 3),
          z: site.z + sz * (site.length / 2 - 4),
          halfX: 1.35,
          halfZ: 1.35,
        });
      }
    }
    if (site.id === "clock") {
      list.push({ kind: "box", x: site.x, z: site.z, halfX: 4, halfZ: 4 });
    } else if (site.id === "garden") {
      list.push({ kind: "circle", x: site.x, z: site.z, radius: 4.9 });
      for (const side of [-1, 1]) {
        list.push({ kind: "box", x: site.x + side * 7, z: site.z + 5, halfX: 1.5, halfZ: 3 });
      }
    } else if (site.id === "fountain") {
      list.push({ kind: "circle", x: site.x, z: site.z, radius: 6.3 });
    }
  }

  // 4. Courtyard parked cars and fences.
  for (const parked of parkedCars()) {
    list.push({ kind: "box", x: parked.x, z: parked.z, halfX: BODY_HALF_WIDTH, halfZ: BODY_HALF_LENGTH });
  }
  for (const fence of courtyardFences()) {
    list.push({ kind: "box", x: fence.x, z: fence.z, halfX: 0.2, halfZ: fence.length / 2 });
  }

  // 5. Street planters and bus shelter rear panels.
  for (const planter of streetPlanters()) {
    list.push({ kind: "box", x: planter.x, z: planter.z, halfX: 0.5 * planter.size, halfZ: 0.5 * planter.size });
  }
  for (const stop of BUS_STOPS) {
    list.push({
      kind: "box",
      x: stop.side * (9.6 + 0.55),
      z: stop.z,
      halfX: 0.22,
      halfZ: 1.75,
    });
  }

  return list;
}

export function groundHeightAt(x: number, z: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
  // Landmark plinth terraces (0.2 m high).
  if (Math.abs(x - LANDMARKS[0].x) <= 15 && Math.abs(z - LANDMARKS[0].z) <= 19) return 0.2;
  if (Math.abs(x - LANDMARKS[1].x) <= 16 && Math.abs(z - LANDMARKS[1].z) <= 20) return 0.2;

  // Raised avenue pavements (0.15 m high), stopping at cross-street kerbs.
  const inCrossRoad = CROSS_STREETS.some((cross) => Math.abs(z - cross) < CROSS_HALF);
  if (!inCrossRoad && z <= ROAD_START && z >= ROAD_END) {
    for (const avenue of SIDE_STREETS) {
      const offset = Math.abs(x - avenue);
      if (offset >= PAVEMENT_NEAR && offset <= PAVEMENT_FAR) return PAVEMENT_TOP;
    }
  }

  // Quarter-round kerb corners at intersections.
  for (const avenue of SIDE_STREETS) {
    if (Math.abs(x - avenue) > PAVEMENT_FAR + 1) continue;
    for (const cross of CROSS_STREETS) {
      if (Math.abs(z - cross) > CROSS_HALF + 3) continue;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const cx = avenue + sx * (PAVEMENT_NEAR + 2);
          const cz = cross + sz * (CROSS_HALF + 2);
          if (Math.hypot(x - cx, z - cz) <= 2.35) return PAVEMENT_TOP;
        }
      }
    }
  }

  // Stone-paved plazas sit slightly proud of courtyard ground.
  for (const plaza of PLAZA_SITES) {
    if (Math.abs(x - plaza.x) <= plaza.width / 2 && Math.abs(z - plaza.z) <= plaza.length / 2) {
      return 0.035;
    }
  }

  return 0;
}

let cachedWorld: WalkWorld | null = null;

export function createWalkWorld(): WalkWorld {
  if (cachedWorld) return cachedWorld;
  const obstacles = buildCityObstacles();
  const buckets = new Map<number, StaticObstacle[]>();

  const bucketKey = (z: number) => Math.floor(z / BUCKET_SIZE);
  for (const obstacle of obstacles) {
    const reachZ = obstacle.kind === "circle" ? obstacle.radius + 1.5 : obstacle.halfZ + 1.5;
    const minKey = bucketKey(obstacle.z - reachZ);
    const maxKey = bucketKey(obstacle.z + reachZ);
    for (let key = minKey; key <= maxKey; key++) {
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = [];
        buckets.set(key, bucket);
      }
      bucket.push(obstacle);
    }
  }

  const inCityBounds = (x: number, z: number, radius = PLAYER_RADIUS): boolean => (
    Number.isFinite(x)
    && Number.isFinite(z)
    && x >= -CITY_HALF_WIDTH + CITY_MARGIN + radius
    && x <= CITY_HALF_WIDTH - CITY_MARGIN - radius
    && z >= ROAD_END + CITY_MARGIN + radius
    && z <= ROAD_START - CITY_MARGIN - radius
  );

  const nearbyObstacles = (z: number): readonly StaticObstacle[] => buckets.get(bucketKey(z)) ?? [];

  const canStandAt: WalkWorld["canStandAt"] = (x, z, playerCar, npcCars) => {
    if (!inCityBounds(x, z, PLAYER_RADIUS)) return false;
    for (const obstacle of nearbyObstacles(z)) {
      if (overlapsStatic(x, z, PLAYER_RADIUS, obstacle)) return false;
    }
    if (playerCar && distanceToOrientedBox(x, z, playerCarBox(playerCar)) < PLAYER_RADIUS - 1e-3) {
      return false;
    }
    if (npcCars) {
      for (const npc of npcCars) {
        if (Math.abs(npc.x - x) > 4 || Math.abs(npc.z - z) > 4) continue;
        if (distanceToOrientedBox(x, z, trafficCarBox(npc)) < PLAYER_RADIUS - 1e-3) return false;
      }
    }
    return true;
  };

  const resolvePosition: WalkWorld["resolvePosition"] = (rawX, rawZ, playerCar, npcCars) => {
    const minX = -CITY_HALF_WIDTH + CITY_MARGIN + PLAYER_RADIUS;
    const maxX = CITY_HALF_WIDTH - CITY_MARGIN - PLAYER_RADIUS;
    const minZ = ROAD_END + CITY_MARGIN + PLAYER_RADIUS;
    const maxZ = ROAD_START - CITY_MARGIN - PLAYER_RADIUS;
    let x = clamp(rawX, minX, maxX);
    let z = clamp(rawZ, minZ, maxZ);

    // Two solver passes resolve corner wedges smoothly without sticking.
    for (let pass = 0; pass < 2; pass++) {
      if (playerCar) {
        const out = pushOutOfOrientedBox(x, z, PLAYER_RADIUS, playerCarBox(playerCar));
        x = out.x;
        z = out.z;
      }
      if (npcCars) {
        for (const npc of npcCars) {
          if (Math.abs(npc.x - x) > 4.2 || Math.abs(npc.z - z) > 4.2) continue;
          const out = pushOutOfOrientedBox(x, z, PLAYER_RADIUS, trafficCarBox(npc));
          x = out.x;
          z = out.z;
        }
      }
      for (const obstacle of nearbyObstacles(z)) {
        const out = obstacle.kind === "circle"
          ? pushOutOfCircle(x, z, PLAYER_RADIUS, obstacle)
          : pushOutOfBox(x, z, PLAYER_RADIUS, obstacle);
        x = out.x;
        z = out.z;
      }
      x = clamp(x, minX, maxX);
      z = clamp(z, minZ, maxZ);
    }
    return { x, z };
  };

  cachedWorld = {
    obstacles,
    inCityBounds,
    canStandAt,
    resolvePosition,
    groundHeightAt,
  };
  return cachedWorld;
}

/* ------------------------------------------- camera & pedestrian stepping */

export interface PedestrianState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  /** Facing yaw in radians (0 faces -Z, matching `car.heading` and minimap). */
  heading: number;
  speed: number;
  /** Accumulated walking distance / stride time for non-skating foot placement. */
  strideClock: number;
  idleClock: number;
  camYaw: number;
  camPitch: number;
  manualLookHold: number;
  sprinting: boolean;
  hitCooldown: number;
}

export function createInitialPedestrian(): PedestrianState {
  return {
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vz: 0,
    heading: 0,
    speed: 0,
    strideClock: 0,
    idleClock: 0,
    camYaw: 0,
    camPitch: DEFAULT_CAMERA_PITCH,
    manualLookHold: 0,
    sprinting: false,
    hitCooldown: 0,
  };
}

/**
 * Orthonormal ground-plane vectors for a camera yaw where yaw = 0 looks along -Z:
 * forward = (-sin yaw, -cos yaw), right = (cos yaw, -sin yaw).
 */
export function cameraBasis(camYaw: number): {
  fwdX: number;
  fwdZ: number;
  rightX: number;
  rightZ: number;
} {
  return {
    fwdX: -Math.sin(camYaw),
    fwdZ: -Math.cos(camYaw),
    rightX: Math.cos(camYaw),
    rightZ: -Math.sin(camYaw),
  };
}

export function pedestrianCameraDistance(mode: CameraMode): number {
  if (mode === "near") return 2.35;
  if (mode === "far") return 4.15;
  return 2.95;
}

const LOOK_SENSITIVITY_X = 0.0052;
const LOOK_SENSITIVITY_Y = 0.0042;

export function stepPedestrian(
  state: PedestrianState,
  manager: FootInputManager,
  inputState: FootInputState,
  dt: number,
  world: WalkWorld,
  playerCar?: Pick<CarPose, "x" | "z" | "heading"> | null,
  npcCars?: readonly TrafficCarLike[],
): void {
  if (!Number.isFinite(dt) || dt <= 0) return;
  const step = Math.min(dt, 0.05);

  // 1. Touch / pointer camera orbit.
  const look = manager.consumeLookDelta();
  if (look.dx !== 0 || look.dy !== 0) {
    state.camYaw = wrapAngle(state.camYaw - look.dx * LOOK_SENSITIVITY_X);
    state.camPitch = clamp(state.camPitch + look.dy * LOOK_SENSITIVITY_Y, CAMERA_PITCH_MIN, CAMERA_PITCH_MAX);
    state.manualLookHold = 1.6;
  } else {
    state.manualLookHold = Math.max(0, state.manualLookHold - step);
  }

  // 2. Camera-relative desired velocity.
  const intent = resolveMoveIntent(inputState);
  const targetSpeed = targetSpeedForIntent(intent);
  const basis = cameraBasis(state.camYaw);
  const dirX = basis.rightX * intent.right + basis.fwdX * intent.forward;
  const dirZ = basis.rightZ * intent.right + basis.fwdZ * intent.forward;
  const targetVX = dirX * targetSpeed;
  const targetVZ = dirZ * targetSpeed;

  const accelRate = targetSpeed > state.speed ? 16 : 20;
  const blend = 1 - Math.exp(-accelRate * step);
  state.vx += (targetVX - state.vx) * blend;
  state.vz += (targetVZ - state.vz) * blend;
  if (targetSpeed === 0 && Math.hypot(state.vx, state.vz) < 0.03) {
    state.vx = 0;
    state.vz = 0;
  }

  // 3. Move & resolve collisions against buildings, plazas, parked cars and our car.
  const prevX = state.x;
  const prevZ = state.z;
  const resolved = world.resolvePosition(
    state.x + state.vx * step,
    state.z + state.vz * step,
    playerCar,
    npcCars,
  );
  state.x = resolved.x;
  state.z = resolved.z;

  const movedX = state.x - prevX;
  const movedZ = state.z - prevZ;
  const actualSpeed = Math.hypot(movedX, movedZ) / step;
  const commandedSpeed = Math.hypot(state.vx, state.vz);
  state.speed = Math.min(commandedSpeed, actualSpeed + 0.15);
  state.sprinting = intent.sprint && state.speed > WALK_SPEED + 0.5;

  // 4. Smoothly step onto kerbs and plinths.
  const groundY = world.groundHeightAt(state.x, state.z);
  state.y += (groundY - state.y) * (1 - Math.exp(-18 * step));

  // 5. Turn character towards actual movement direction, and gently turn camera on corners.
  if (commandedSpeed > 0.12) {
    const desiredHeading = Math.atan2(-state.vx, -state.vz);
    state.heading = dampAngle(state.heading, desiredHeading, 13, step);
    if (state.manualLookHold <= 0 && Math.abs(intent.right) > 0.08 && intent.forward >= -0.25) {
      state.camYaw = wrapAngle(state.camYaw - intent.right * 0.9 * step * (0.5 + 0.5 * intent.magnitude));
    }
  }

  // 6. Advance animation clocks strictly from moved speed so feet never skate.
  state.idleClock += step;
  if (state.speed > 0.08) {
    // At running speed, stride length grows so cadence rises naturally rather than buzzing.
    const runShare = clamp((state.speed - WALK_SPEED) / (SPRINT_SPEED - WALK_SPEED), 0, 1);
    const effectiveStrideLengthScale = 1 + runShare * 0.55;
    state.strideClock += (state.speed / effectiveStrideLengthScale) * step;
  }
  state.hitCooldown = Math.max(0, state.hitCooldown - step);
}

/**
 * Full-body pose for our hero character: uses the exact IK knee/ankle rig from
 * `anatomy.ts` for standing and walking, and smoothly blends into an athletic
 * jog/sprint posture (higher knee lift, longer reach, runner's bent elbows and
 * forward torso lean) as speed increases.
 */
export function playerLocomotionPose(metrics: BodyMetrics, state: PedestrianState): WalkPose {
  const standing = state.speed < 0.1;
  const runFactor = clamp((state.speed - WALK_SPEED) / (SPRINT_SPEED - WALK_SPEED), 0, 1);
  const adaptedMetrics: BodyMetrics = runFactor > 0
    ? {
        ...metrics,
        stride: metrics.stride * (1 + runFactor * 0.48),
        footLift: metrics.footLift * (1 + runFactor * 1.45),
      }
    : metrics;
  const phase = stridePhase(state.strideClock, 1, 0);
  const base = walkPose(adaptedMetrics, phase, standing, state.idleClock, {
    armSwing: 1 + runFactor * 0.55,
    idlePhase: 0.4,
  });
  if (standing || runFactor <= 0.01) return base;

  // Runner's posture: slightly deeper forward lean and folded forearms.
  const extraLean = runFactor * 0.11;
  const shiftForward = (y: number) => (y - base.hip.y) * Math.sin(extraLean);
  const spine = {
    ...base.spine,
    waist: { ...base.spine.waist, z: base.spine.waist.z + shiftForward(base.spine.waist.y) },
    chest: { ...base.spine.chest, z: base.spine.chest.z + shiftForward(base.spine.chest.y) },
    neck: { ...base.spine.neck, z: base.spine.neck.z + shiftForward(base.spine.neck.y) },
    head: { ...base.spine.head, z: base.spine.head.z + shiftForward(base.spine.head.y) },
  };

  const foldArm = (arm: WalkPose["arms"]["left"], side: -1 | 1) => {
    const shoulder = {
      x: spine.chest.x + side * adaptedMetrics.shoulderHalfWidth * 0.92,
      y: spine.chest.y - adaptedMetrics.headRadius * 0.16,
      z: spine.chest.z,
    };
    const swing = clamp(arm.swing * (1 + runFactor * 0.45), -0.78, 0.78);
    const bend = arm.bend + runFactor * 0.95;
    const elbow = {
      x: shoulder.x + side * runFactor * 0.02,
      y: shoulder.y - Math.cos(swing) * adaptedMetrics.upperArm,
      z: shoulder.z + Math.sin(swing) * adaptedMetrics.upperArm,
    };
    const fore = swing + bend;
    const hand = {
      x: elbow.x - side * runFactor * 0.03,
      y: elbow.y - Math.cos(fore) * (adaptedMetrics.forearm + adaptedMetrics.handLength * 0.5),
      z: elbow.z + Math.sin(fore) * (adaptedMetrics.forearm + adaptedMetrics.handLength * 0.5),
    };
    return { shoulder, elbow, hand, swing, bend };
  };

  return {
    ...base,
    lean: base.lean + extraLean,
    spine,
    arms: {
      left: foldArm(base.arms.left, -1),
      right: foldArm(base.arms.right, 1),
    },
  };
}

/* ------------------------------- enter & exit rules (our player car only) */

export function canExitPlayerCar(car: Pick<CarPose, "speed">): boolean {
  return Number.isFinite(car.speed) && Math.abs(car.speed) <= EXIT_MAX_SPEED;
}

/**
 * Find a clear spot on the ground right beside our car's door. Prefers the left
 * (driver's) door, then the right door, then the corners and ends of the car.
 */
export function findCarExitPoint(
  car: Pick<CarPose, "x" | "z" | "heading">,
  world: WalkWorld,
  npcCars?: readonly TrafficCarLike[],
): { x: number; z: number; heading: number } {
  const rightX = Math.cos(car.heading);
  const rightZ = -Math.sin(car.heading);
  const fwdX = -Math.sin(car.heading);
  const fwdZ = -Math.cos(car.heading);

  // Local offsets (across: -left / +right, along: +forward / -rear).
  const candidates: ReadonlyArray<[number, number]> = [
    [-1.72, 0.15],
    [1.72, 0.15],
    [-1.78, -1.25],
    [1.78, -1.25],
    [-1.78, 1.25],
    [1.78, 1.25],
    [0, -3.05],
    [0, 3.05],
    [-2.25, 0],
    [2.25, 0],
  ];

  for (const [across, along] of candidates) {
    const x = car.x + rightX * across + fwdX * along;
    const z = car.z + rightZ * across + fwdZ * along;
    if (world.canStandAt(x, z, car, npcCars)) {
      return { x, z, heading: car.heading };
    }
  }

  // Fallback: resolve from the driver's door so the player still lands outside walls.
  const fallback = world.resolvePosition(
    car.x - rightX * 1.85,
    car.z - rightZ * 1.85,
    car,
    npcCars,
  );
  return { x: fallback.x, z: fallback.z, heading: car.heading };
}

/**
 * Only our own car (`playerCar`) may be entered. Standing beside traffic or
 * courtyard-parked cars never satisfies this check.
 */
export function canEnterPlayerCar(
  playerPosition: { x: number; z: number },
  playerCar: Pick<CarPose, "x" | "z" | "heading">,
): boolean {
  if (![playerPosition.x, playerPosition.z, playerCar.x, playerCar.z, playerCar.heading].every(Number.isFinite)) {
    return false;
  }
  return distanceToOrientedBox(playerPosition.x, playerPosition.z, playerCarBox(playerCar)) <= ENTER_CAR_DISTANCE;
}

/** Used only to show an informative message if the player tries to board another car. */
export function isNearOtherCar(
  playerPosition: { x: number; z: number },
  npcCars: readonly TrafficCarLike[],
): boolean {
  for (const npc of npcCars) {
    if (Math.abs(npc.x - playerPosition.x) > 4 || Math.abs(npc.z - playerPosition.z) > 4) continue;
    if (distanceToOrientedBox(playerPosition.x, playerPosition.z, trafficCarBox(npc)) <= 1.8) {
      return true;
    }
  }
  for (const parked of parkedCars()) {
    if (Math.abs(parked.x - playerPosition.x) > 3.5 || Math.abs(parked.z - playerPosition.z) > 4.5) continue;
    const overX = Math.max(0, Math.abs(playerPosition.x - parked.x) - BODY_HALF_WIDTH);
    const overZ = Math.max(0, Math.abs(playerPosition.z - parked.z) - BODY_HALF_LENGTH);
    if (Math.hypot(overX, overZ) <= 1.7) return true;
  }
  return false;
}
