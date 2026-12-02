import {
  CROSS_HALF,
  CROSS_STREETS,
  LANDMARKS,
  ROAD_END,
  ROAD_START,
  halfWidthForScope,
  roadEndForScope,
  roadStartForScope,
  SIDE_STREETS,
  type WorldScope,
} from "../world.ts";
import { createBuildingLots, createCityBlocks, PLAZA_SITES } from "../composition/districts.ts";
import {
  BODY_HALF_LENGTH,
  BODY_HALF_WIDTH,
  courtyardFences,
  createLotSurfaces,
  PALM_DEPTH,
  parkedCars,
  PAVEMENT_FAR,
  PAVEMENT_NEAR,
  PAVEMENT_TOP,
} from "../composition/lotSurfaces.ts";
import { BUS_STOPS, streetPlanters, streetTrees } from "../composition/streetTrees.ts";
import { createStreetLights } from "../graphics/streetLights.ts";
import { createUtilityPoles, createWarningSigns } from "../composition/utilityLines.ts";
import { createSpeedSigns } from "../graphics/streetDetails.ts";
import { createStorefront, shopName, type ShopKind, type Storefront } from "../storefronts/layout.ts";
import {
  clampToCountrysideRegion,
  countrysideGroundHeight,
  createCountrysideObstacles,
  isInsideCountrysideWalkRegion,
} from "../composition/countryside.ts";

export const PLAYER_RADIUS = 0.34;
export const PLAYER_CAR_HALF_WIDTH = 1.08;
export const PLAYER_CAR_HALF_LENGTH = 2.22;
/** Distance from the player car's outer shell within which boarding is allowed. */
export const ENTER_CAR_SHELL_DISTANCE = 1.85;

export interface BoxObstacle {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  onlyScope?: WorldScope;
}

export interface CircleObstacle {
  x: number;
  z: number;
  radius: number;
  onlyScope?: WorldScope;
}

export interface VehiclePose {
  x: number;
  z: number;
  heading: number;
}

function box(cx: number, cz: number, halfX: number, halfZ: number, onlyScope?: WorldScope): BoxObstacle {
  return { minX: cx - halfX, maxX: cx + halfX, minZ: cz - halfZ, maxZ: cz + halfZ, onlyScope };
}

/** Clear width of a shop doorway: the gap the player has to fit through. */
const SHOP_DOOR_WIDTH = 1.25;

/** A shop footprint, plus what the fascia calls it, for the HUD. */
export interface ShopRoom extends BoxObstacle {
  name: string;
  subtitle: string;
  kind: ShopKind;
  direction: -1 | 1;
  wallX: number;
}

/** Footprints of the shops the player can walk into, for ground height. */
const SHOP_ROOMS: ShopRoom[] = [];

/**
 * A shop you can enter is not a solid block any more: its front room is cut out
 * of the footprint, leaving the body of the building behind, the walls either
 * side of the room, and the shopfront wall broken only at the doorway.
 */
function carveShopRoom(boxes: BoxObstacle[], b: ReturnType<typeof createBuildingLots>[number], shop: Storefront): void {
  const { direction: dir, wallX: wall } = shop;
  const room = shop.interior;
  const roomMinZ = shop.centerZ - room.width / 2;
  const roomMaxZ = shop.centerZ + room.width / 2;
  const back = wall - dir * room.depth;
  const roomNearX = Math.min(wall, back);
  const roomFarX = Math.max(wall, back);
  const bodyMinX = b.x - b.d / 2;
  const bodyMaxX = b.x + b.d / 2;
  const bodyMinZ = b.z - b.w / 2;
  const bodyMaxZ = b.z + b.w / 2;

  // The rest of the building, behind the room.
  boxes.push({
    minX: dir === -1 ? roomFarX : bodyMinX,
    maxX: dir === -1 ? bodyMaxX : roomNearX,
    minZ: bodyMinZ,
    maxZ: bodyMaxZ,
  });
  // Wall piers either side of the room, as deep as the room itself.
  for (const [minZ, maxZ] of [[bodyMinZ, roomMinZ], [roomMaxZ, bodyMaxZ]] as const) {
    if (maxZ - minZ <= 0.01) continue;
    boxes.push({ minX: roomNearX, maxX: roomFarX, minZ, maxZ });
  }
  // The shopfront itself: glass to either side of the open door.
  const frontInner = wall - dir * 0.34;
  const frontMinX = Math.min(wall, frontInner);
  const frontMaxX = Math.max(wall, frontInner);
  const doorMinZ = shop.doorZ - SHOP_DOOR_WIDTH / 2;
  const doorMaxZ = shop.doorZ + SHOP_DOOR_WIDTH / 2;
  for (const [minZ, maxZ] of [[roomMinZ, doorMinZ], [doorMaxZ, roomMaxZ]] as const) {
    if (maxZ - minZ <= 0.01) continue;
    boxes.push({ minX: frontMinX, maxX: frontMaxX, minZ, maxZ });
  }
  // Counters, shelves and tables are solid too.
  for (const piece of room.fixtures) {
    if (!piece.solid) continue;
    boxes.push({
      minX: piece.x - piece.width / 2,
      maxX: piece.x + piece.width / 2,
      minZ: piece.z - piece.depth / 2,
      maxZ: piece.z + piece.depth / 2,
    });
  }

  // The floor is level with the pavement, so the threshold zone counts as shop
  // floor too; otherwise the player's feet drop at the doorway.
  const thresholdX = wall + dir * 0.45;
  SHOP_ROOMS.push({
    minX: Math.min(roomNearX, thresholdX),
    maxX: Math.max(roomFarX, thresholdX),
    minZ: roomMinZ,
    maxZ: roomMaxZ,
    name: shopName(shop).name,
    subtitle: shopName(shop).subtitle,
    kind: shop.style.kind,
    direction: dir,
    wallX: wall,
  });
}

function buildStaticObstacles(): { boxes: readonly BoxObstacle[]; circles: readonly CircleObstacle[] } {
  const boxes: BoxObstacle[] = [];
  const circles: CircleObstacle[] = [];

  for (const b of createBuildingLots()) {
    const isReplacedServiceTower = Math.abs(b.x - 38.4) < 2 && Math.abs(b.z + 148.4) < 2;
    const shop = isReplacedServiceTower ? null : createStorefront(b);
    if (shop?.walkIn) {
      carveShopRoom(boxes, b, shop);
      continue;
    }
    boxes.push(box(b.x, b.z, b.d / 2, b.w / 2, isReplacedServiceTower ? "full" : undefined));
  }

  // Solar Tower shaft (City.tsx Landmarks)
  boxes.push(box(LANDMARKS[0].x, LANDMARKS[0].z, 12, 14));

  // Arcadia Hall + two arch piers (players can walk through the central arch!)
  boxes.push(box(LANDMARKS[1].x, LANDMARKS[1].z, 9, 12));
  for (const side of [-1, 1]) {
    boxes.push(box(LANDMARKS[1].x + 9.5, LANDMARKS[1].z + side * 11, 1.5, 1.5));
  }

  // Plazas (Plazas.tsx)
  for (const site of PLAZA_SITES) {
    if (site.id === "clock") {
      // Central Clock Tower stepped podium & shaft
      boxes.push(box(site.x, site.z, 3.35, 3.35));
      // 4 corner chamfered travertine palm planters
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          boxes.push(box(site.x + sx * 8.8, site.z + sz * 12.2, 1.66, 1.66));
        }
      }
      // Western Pergola Belvedere balustrade wall, colonnade columns & semicircular fountain basin
      boxes.push(box(site.x - 11.48, site.z, 0.42, 15.6));
      for (const cz of [-7.5, -4.6, -1.9, 1.9, 4.6, 7.5]) {
        circles.push({ x: site.x - 9.95, z: site.z + cz, radius: 0.34 });
      }
      circles.push({ x: site.x - 9.35, z: site.z, radius: 2.48 });
      // North & South sculpted stone curbs, corner balustrades & floral troughs
      for (const sz of [-1, 1]) {
        boxes.push(box(site.x - 0.2, site.z + sz * 15.74, 11.4, 0.36));
        boxes.push(box(site.x - 1.3, site.z + sz * 15.08, 2.25, 0.52));
      }
      // East Boulevard monumental entrance piers & heritage bollards (central 10.4m opening is clear)
      for (const sz of [-1, 1]) {
        boxes.push(box(site.x + 11.35, site.z + sz * 13.7, 0.68, 0.68));
      }
      for (const bz of [-11.6, -9.6, -7.6, -5.6, 5.6, 7.6, 9.6, 11.6]) {
        circles.push({ x: site.x + 11.55, z: site.z + bz, radius: 0.22 });
      }
      // North-East octagonal Espresso Kiosk & two striped-parasol bistro tables
      circles.push({ x: site.x + 8.45, z: site.z + 11.15, radius: 1.46 });
      circles.push({ x: site.x + 6.35, z: site.z + 12.45, radius: 0.68 });
      circles.push({ x: site.x + 8.55, z: site.z + 8.25, radius: 0.68 });
      // 6 slatted park benches & 8 twin-arm heritage lampposts
      boxes.push(box(site.x - 3.8, site.z - 12.7, 1.08, 0.34));
      boxes.push(box(site.x + 3.6, site.z - 12.7, 1.08, 0.34));
      boxes.push(box(site.x - 3.8, site.z + 12.7, 1.08, 0.34));
      boxes.push(box(site.x + 2.6, site.z + 12.7, 1.08, 0.34));
      boxes.push(box(site.x - 7.4, site.z - 5.3, 0.34, 1.08));
      boxes.push(box(site.x - 7.4, site.z + 5.3, 0.34, 1.08));
      for (const [lx, lz] of [
        [10.2, -5.8],
        [10.2, 5.8],
        [3.2, -11.2],
        [3.2, 11.2],
        [-6.2, -11.2],
        [-6.2, 11.2],
        [-6.8, -3.4],
        [-6.8, 3.4],
      ] as const) {
        circles.push({ x: site.x + lx, z: site.z + lz, radius: 0.28 });
      }
    } else {
      if (site.id === "garden") {
        circles.push({ x: site.x, z: site.z, radius: 5.0 });
        for (const side of [-1, 1]) {
          boxes.push(box(site.x + side * 7, site.z + 5, 1.5, 3));
        }
      } else if (site.id === "fountain") {
        circles.push({ x: site.x, z: site.z, radius: 6.4 });
      }
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          boxes.push(box(site.x + sx * (site.width / 2 - 2.4), site.z + sz * (site.length / 2 - 2.6), 1.35, 1.35));
        }
      }
      for (const side of [-1, 1]) {
        boxes.push(box(site.x + side * 6.8, site.z - site.length / 2 + 3.0, 1.1, 0.34));
        boxes.push(box(site.x + side * 6.8, site.z + site.length / 2 - 3.0, 1.1, 0.34));
      }
    }
  }

  // Parked cars in courtyard stalls
  for (const car of parkedCars(createLotSurfaces())) {
    boxes.push(box(car.x, car.z, BODY_HALF_WIDTH + 0.08, BODY_HALF_LENGTH + 0.08));
  }

  // Courtyard fences
  for (const fence of courtyardFences()) {
    boxes.push(box(fence.x, fence.z, 0.24, fence.length / 2));
  }

  // Sidewalk shelters, planters, trees, lamp posts
  for (const stop of BUS_STOPS) {
    boxes.push(box(stop.side * 8.85, stop.z, 0.72, 1.9));
  }
  for (const planter of streetPlanters(883)) {
    boxes.push(box(planter.x, planter.z, 0.52 * planter.size, 0.52 * planter.size));
  }
  for (const tree of streetTrees(77)) {
    circles.push({ x: tree.x, z: tree.z, radius: 0.36 * tree.s });
  }
  for (const lamp of createStreetLights()) {
    circles.push({ x: lamp.x, z: lamp.z, radius: 0.18 });
  }
  for (const pole of createUtilityPoles()) {
    circles.push({ x: pole.x, z: pole.z, radius: 0.21 });
  }
  for (const sign of [...createSpeedSigns(), ...createWarningSigns()]) {
    circles.push({ x: sign.x, z: sign.z, radius: 0.11 });
  }
  for (const avenue of SIDE_STREETS) {
    for (const side of [-1, 1] as const) {
      const spacing = avenue === 0 ? 24 : 44;
      for (let z = ROAD_START - 6 + (side > 0 ? 0 : spacing / 2); z > ROAD_END + 2; z -= spacing) {
        if (CROSS_STREETS.some((c) => Math.abs(z - c) < CROSS_HALF + 4)) continue;
        if (avenue === 0 && BUS_STOPS.some((s) => s.side === side && Math.abs(s.z - z) < 3.8)) continue;
        circles.push({ x: avenue + side * PALM_DEPTH, z, radius: 0.34 });
      }
    }
  }

  // District Auto Service bay columns, fuel island, and rear garage on Solar Ave East
  boxes.push(box(40, -140.4, 4.4, 0.75, "district"));
  boxes.push(box(40, -145.6, 7.2, 2.2, "district"));

  // District stucco garden walls and alley gates
  for (const g of [
    [-28.3, 26.0, 2.6],
    [27.1, 26.0, 3.2],
    [-50.0, 26.0, 2.7],
    [49.6, 26.0, 2.9],
    [27.1, -120.8, 3.2],
    [50.0, -120.8, 2.8],
  ] as const) {
    boxes.push(box(g[0], g[1], g[2], 0.25, "district"));
  }
  boxes.push(box(-20.1, -120.8, 8.1, 0.25, "district"));
  boxes.push(box(-49.4, -139.0, 3.0, 0.25, "district"));
  boxes.push(box(-29.15, -139.0, 1.85, 0.25, "district"));
  boxes.push(box(27.5, -139.0, 3.2, 0.25, "district"));
  for (const [cx, cz] of [[-10.75, -22], [10.75, -80]] as const) {
    boxes.push(box(cx, cz, 0.28, 0.44, "district"));
  }

  // Full-city countryside buildings, lighthouse, pier/beach structures & reserve towers
  const countryside = createCountrysideObstacles();
  for (const cb of countryside.boxes) {
    boxes.push({ ...cb, onlyScope: "full" });
  }
  for (const cc of countryside.circles) {
    circles.push({ ...cc, onlyScope: "full" });
  }

  return { boxes, circles };
}

const STATIC_OBSTACLES = buildStaticObstacles();
const BLOCK_SPANS = createCityBlocks().map(([top, bottom]) => [Math.max(bottom, ROAD_END), Math.min(top, ROAD_START)] as const);

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function insideCityBounds(x: number, z: number, radius: number, scope: WorldScope = "full"): boolean {
  if (isInsideCountrysideWalkRegion(x, z, radius, scope)) return true;
  const halfWidth = halfWidthForScope(scope);
  const minX = -halfWidth + 1.2;
  const maxX = halfWidth - 1.2;
  const minZ = roadEndForScope(scope) + 1.2;
  const maxZ = roadStartForScope(scope) - 1.2;
  return x >= minX + radius && x <= maxX - radius && z >= minZ + radius && z <= maxZ - radius;
}

function circleIntersectsBox(cx: number, cz: number, radius: number, b: BoxObstacle): boolean {
  const nearestX = clamp(cx, b.minX, b.maxX);
  const nearestZ = clamp(cz, b.minZ, b.maxZ);
  const dx = cx - nearestX;
  const dz = cz - nearestZ;
  return dx * dx + dz * dz < radius * radius;
}

/** Local vehicle coordinates: localX across right (+), localZ along forward (-Z at heading 0). */
function worldToCarLocal(px: number, pz: number, vehicle: VehiclePose): { localX: number; localZ: number } {
  const dx = px - vehicle.x;
  const dz = pz - vehicle.z;
  const cos = Math.cos(vehicle.heading);
  const sin = Math.sin(vehicle.heading);
  return {
    localX: dx * cos - dz * sin,
    localZ: -dx * sin - dz * cos,
  };
}

function circleIntersectsVehicle(cx: number, cz: number, radius: number, vehicle: VehiclePose): boolean {
  const { localX, localZ } = worldToCarLocal(cx, cz, vehicle);
  const nearestX = clamp(localX, -PLAYER_CAR_HALF_WIDTH, PLAYER_CAR_HALF_WIDTH);
  const nearestZ = clamp(localZ, -PLAYER_CAR_HALF_LENGTH, PLAYER_CAR_HALF_LENGTH);
  const dx = localX - nearestX;
  const dz = localZ - nearestZ;
  return dx * dx + dz * dz < radius * radius;
}

/** True if the player can stand at (x, z) without colliding with city geometry. */
/**
 * Which shop the player is standing in, or null in the open air. Stepping into
 * the doorway counts only once you are past the shopfront, so the plaque matches
 * what you can see rather than flickering at the threshold.
 */
export function shopRoomAt(x: number, z: number): ShopRoom | null {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  for (const room of SHOP_ROOMS) {
    if (x < room.minX || x > room.maxX || z < room.minZ || z > room.maxZ) continue;
    // u grows inwards from the frontage: negative means still on the pavement.
    if ((room.wallX - x) * room.direction < 0.25) continue;
    return room;
  }
  return null;
}

export function isWalkable(
  x: number,
  z: number,
  radius = PLAYER_RADIUS,
  vehicle?: VehiclePose | null,
  scope: WorldScope = "full",
): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(radius) || radius < 0) return false;
  if (!insideCityBounds(x, z, radius, scope)) return false;

  for (const b of STATIC_OBSTACLES.boxes) {
    if (b.onlyScope && b.onlyScope !== scope) continue;
    if (z + radius <= b.minZ || z - radius >= b.maxZ) continue;
    if (circleIntersectsBox(x, z, radius, b)) return false;
  }
  for (const c of STATIC_OBSTACLES.circles) {
    if (c.onlyScope && c.onlyScope !== scope) continue;
    const r = radius + c.radius;
    const dx = x - c.x;
    const dz = z - c.z;
    if (dx * dx + dz * dz < r * r) return false;
  }
  if (vehicle && circleIntersectsVehicle(x, z, radius, vehicle)) return false;
  return true;
}

/** Push a point out of overlapping boxes/circles/vehicle so sliding never jams. */
function pushOut(
  x: number,
  z: number,
  radius: number,
  vehicle?: VehiclePose | null,
  scope: WorldScope = "full",
): { x: number; z: number } {
  const halfWidth = halfWidthForScope(scope);
  const minX = -halfWidth + 1.2;
  const maxX = halfWidth - 1.2;
  const minZ = roadEndForScope(scope) + 1.2;
  const maxZ = roadStartForScope(scope) - 1.2;
  const clampBounds = (cx: number, cz: number) => {
    if (scope === "full") {
      const outer = clampToCountrysideRegion(cx, cz, radius);
      if (outer) return outer;
    }
    return {
      x: clamp(cx, minX + radius, maxX - radius),
      z: clamp(cz, minZ + radius, maxZ - radius),
    };
  };
  let { x: px, z: pz } = clampBounds(x, z);

  for (let pass = 0; pass < 2; pass++) {
    for (const b of STATIC_OBSTACLES.boxes) {
      if (b.onlyScope && b.onlyScope !== scope) continue;
      if (pz + radius <= b.minZ || pz - radius >= b.maxZ) continue;
      if (px + radius <= b.minX || px - radius >= b.maxX) continue;
      const nx = clamp(px, b.minX, b.maxX);
      const nz = clamp(pz, b.minZ, b.maxZ);
      const dx = px - nx;
      const dz = pz - nz;
      const distSq = dx * dx + dz * dz;
      if (distSq >= radius * radius) continue;
      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        const push = radius - dist + 1e-4;
        px += (dx / dist) * push;
        pz += (dz / dist) * push;
      } else {
        // Center is inside the box: push out through the nearest edge.
        const toLeft = Math.abs(px - b.minX);
        const toRight = Math.abs(b.maxX - px);
        const toBottom = Math.abs(pz - b.minZ);
        const toTop = Math.abs(b.maxZ - pz);
        const minEdge = Math.min(toLeft, toRight, toBottom, toTop);
        if (minEdge === toLeft) px = b.minX - radius - 1e-4;
        else if (minEdge === toRight) px = b.maxX + radius + 1e-4;
        else if (minEdge === toBottom) pz = b.minZ - radius - 1e-4;
        else pz = b.maxZ + radius + 1e-4;
      }
    }

    for (const c of STATIC_OBSTACLES.circles) {
      if (c.onlyScope && c.onlyScope !== scope) continue;
      const minD = radius + c.radius;
      const dx = px - c.x;
      const dz = pz - c.z;
      const distSq = dx * dx + dz * dz;
      if (distSq >= minD * minD) continue;
      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        const push = minD - dist + 1e-4;
        px += (dx / dist) * push;
        pz += (dz / dist) * push;
      } else {
        px += minD + 1e-4;
      }
    }

    if (vehicle) {
      const { localX, localZ } = worldToCarLocal(px, pz, vehicle);
      const nx = clamp(localX, -PLAYER_CAR_HALF_WIDTH, PLAYER_CAR_HALF_WIDTH);
      const nz = clamp(localZ, -PLAYER_CAR_HALF_LENGTH, PLAYER_CAR_HALF_LENGTH);
      const ldx = localX - nx;
      const ldz = localZ - nz;
      const distSq = ldx * ldx + ldz * ldz;
      if (distSq < radius * radius) {
        let pushLX = 0;
        let pushLZ = 0;
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist + 1e-4;
          pushLX = (ldx / dist) * push;
          pushLZ = (ldz / dist) * push;
        } else {
          const dSide = PLAYER_CAR_HALF_WIDTH - Math.abs(localX);
          const dEnd = PLAYER_CAR_HALF_LENGTH - Math.abs(localZ);
          if (dSide < dEnd) pushLX = (localX >= 0 ? 1 : -1) * (dSide + radius + 1e-4);
          else pushLZ = (localZ >= 0 ? 1 : -1) * (dEnd + radius + 1e-4);
        }
        const cos = Math.cos(vehicle.heading);
        const sin = Math.sin(vehicle.heading);
        // Inverse of worldToCarLocal: right = (cos, -sin), forward = (-sin, -cos)
        px += pushLX * cos - pushLZ * sin;
        pz += -pushLX * sin - pushLZ * cos;
      }
    }

    const clamped = clampBounds(px, pz);
    px = clamped.x;
    pz = clamped.z;
  }

  return { x: px, z: pz };
}

/** Smoothly resolves on-foot movement with wall sliding and obstacle push-out. */
export function resolveWalkMove(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  radius = PLAYER_RADIUS,
  vehicle?: VehiclePose | null,
  scope: WorldScope = "full",
): { x: number; z: number } {
  if (![fromX, fromZ, toX, toZ, radius].every(Number.isFinite)) return { x: fromX, z: fromZ };
  if (isWalkable(toX, toZ, radius, vehicle, scope)) return { x: toX, z: toZ };

  const pushed = pushOut(toX, toZ, radius, vehicle, scope);
  if (isWalkable(pushed.x, pushed.z, radius, vehicle, scope)) return pushed;

  if (isWalkable(toX, fromZ, radius, vehicle, scope)) return { x: toX, z: fromZ };
  if (isWalkable(fromX, toZ, radius, vehicle, scope)) return { x: fromX, z: toZ };

  return isWalkable(fromX, fromZ, radius, vehicle, scope)
    ? { x: fromX, z: fromZ }
    : pushOut(fromX, fromZ, radius, vehicle, scope);
}

/** Surface elevation at (x, z) so feet stay grounded on sidewalks, plazas, piers and asphalt. */
export function groundHeightAt(x: number, z: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;

  const outerGround = countrysideGroundHeight(x, z);
  if (outerGround !== null) return outerGround;

  // A shop floor is laid level with the pavement, so the player walks in without
  // a step and stands on boards rather than on the void under the building.
  for (const room of SHOP_ROOMS) {
    if (x >= room.minX && x <= room.maxX && z >= room.minZ && z <= room.maxZ) return PAVEMENT_TOP;
  }

  // Raised sidewalk strips along the three avenues
  const onPavementBand = SIDE_STREETS.some((avenue) => {
    const dist = Math.abs(x - avenue);
    return dist >= PAVEMENT_NEAR && dist <= PAVEMENT_FAR;
  });
  if (onPavementBand && BLOCK_SPANS.some(([minZ, maxZ]) => z >= minZ && z <= maxZ)) {
    return PAVEMENT_TOP;
  }

  // Cross-street kerbside sidewalks between avenue edges (with driveway cutout at x in [35, 45], z < -138)
  const inCrossSidewalkBand = CROSS_STREETS.some((cross) => {
    const dist = Math.abs(z - cross);
    return dist >= CROSS_HALF && dist <= CROSS_HALF + 1.45;
  });
  if (inCrossSidewalkBand && Math.abs(x) >= PAVEMENT_FAR - 0.1 && !(z < -138 && x >= 35 && x <= 45)) {
    return PAVEMENT_TOP;
  }

  // Quarter-round corner curbs at intersections
  for (const avenue of SIDE_STREETS) {
    for (const cross of CROSS_STREETS) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const cx = avenue + sx * (PAVEMENT_NEAR + 2);
          const cz = cross + sz * (CROSS_HALF + 2);
          if ((x - cx) ** 2 + (z - cz) ** 2 <= 2.4 * 2.4) return PAVEMENT_TOP;
        }
      }
    }
  }

  // Landmark plinths
  if (Math.abs(x - LANDMARKS[0].x) <= 15 && Math.abs(z - LANDMARKS[0].z) <= 19) return 0.2;
  if (Math.abs(x - LANDMARKS[1].x) <= 16 && Math.abs(z - LANDMARKS[1].z) <= 20) return 0.2;

  // Plaza stone base + sloped boulevard threshold ramp bridging sidewalk (0.15m) to plaza (0.035m)
  for (const site of PLAZA_SITES) {
    if (Math.abs(x - site.x) <= site.width / 2 && Math.abs(z - site.z) <= site.length / 2) return 0.035;
    const innerEdge = Math.abs(site.x) - site.width / 2;
    const ax = Math.abs(x);
    if (
      x * site.x > 0 &&
      ax >= PAVEMENT_FAR &&
      ax <= innerEdge &&
      Math.abs(z - site.z) <= site.length / 2
    ) {
      const t = (innerEdge - ax) / (innerEdge - PAVEMENT_FAR);
      return 0.035 + t * (PAVEMENT_TOP - 0.035);
    }
  }

  return 0;
}

/** True only when the player is standing right beside their own car. */
export function canEnterVehicle(
  playerX: number,
  playerZ: number,
  carX: number,
  carZ: number,
  carHeading: number,
  maxShellDistance = ENTER_CAR_SHELL_DISTANCE,
): boolean {
  if (![playerX, playerZ, carX, carZ, carHeading, maxShellDistance].every(Number.isFinite)) return false;
  const { localX, localZ } = worldToCarLocal(playerX, playerZ, { x: carX, z: carZ, heading: carHeading });
  const nearestX = clamp(localX, -PLAYER_CAR_HALF_WIDTH, PLAYER_CAR_HALF_WIDTH);
  const nearestZ = clamp(localZ, -PLAYER_CAR_HALF_LENGTH, PLAYER_CAR_HALF_LENGTH);
  return Math.hypot(localX - nearestX, localZ - nearestZ) <= maxShellDistance;
}

/** Pick a clear door-side exit spot around our car (left driver door first). */
export function findCarExitPosition(
  carX: number,
  carZ: number,
  carHeading: number,
  dynamicObstacles: readonly { x: number; z: number; halfX: number; halfZ: number }[] = [],
  scope: WorldScope = "full",
): { x: number; z: number } {
  const cos = Math.cos(carHeading);
  const sin = Math.sin(carHeading);
  const vehicle: VehiclePose = { x: carX, z: carZ, heading: carHeading };

  // Local offsets: x = right (+)/left (-), z = forward (+)/backward (-)
  const candidates: readonly [number, number][] = [
    [-1.65, 0.1],  // driver door (left)
    [1.65, 0.1],   // passenger door (right)
    [-2.15, 0.1],  // wider left
    [2.15, 0.1],   // wider right
    [0, -2.95],    // behind trunk
    [0, 2.95],     // ahead of hood
    [-1.65, -1.6], // rear-left
    [1.65, -1.6],  // rear-right
  ];

  const isClearOfDynamic = (wx: number, wz: number) =>
    !dynamicObstacles.some((obs) =>
      Math.abs(wx - obs.x) < obs.halfX + PLAYER_RADIUS && Math.abs(wz - obs.z) < obs.halfZ + PLAYER_RADIUS);

  for (const [lx, lz] of candidates) {
    const wx = carX + lx * cos - lz * sin;
    const wz = carZ - lx * sin - lz * cos;
    if (isWalkable(wx, wz, PLAYER_RADIUS, vehicle, scope) && isClearOfDynamic(wx, wz)) {
      return { x: wx, z: wz };
    }
  }

  for (const [lx, lz] of candidates) {
    const wx = carX + lx * cos - lz * sin;
    const wz = carZ - lx * sin - lz * cos;
    if (isWalkable(wx, wz, PLAYER_RADIUS * 0.7, vehicle, scope)) {
      return { x: wx, z: wz };
    }
  }

  return pushOut(carX, carZ, PLAYER_RADIUS, vehicle, scope);
}

/** Motorboat shell size (half extents) for boarding and exit checks. */
export const BOAT_HALF_WIDTH = 1.05;
export const BOAT_HALF_LENGTH = 2.45;
export const ENTER_BOAT_SHELL_DISTANCE = 1.9;

/** True when the walking player is close enough to the motorboat to step aboard. */
export function canEnterBoat(
  playerX: number,
  playerZ: number,
  boatX: number,
  boatZ: number,
  boatHeading: number,
  maxShellDistance = ENTER_BOAT_SHELL_DISTANCE,
): boolean {
  if (![playerX, playerZ, boatX, boatZ, boatHeading, maxShellDistance].every(Number.isFinite)) return false;
  const { localX, localZ } = worldToCarLocal(playerX, playerZ, { x: boatX, z: boatZ, heading: boatHeading });
  const nearestX = clamp(localX, -BOAT_HALF_WIDTH, BOAT_HALF_WIDTH);
  const nearestZ = clamp(localZ, -BOAT_HALF_LENGTH, BOAT_HALF_LENGTH);
  return Math.hypot(localX - nearestX, localZ - nearestZ) <= maxShellDistance;
}

/**
 * Pick a shore/dockside spot to step off the motorboat. The boat can only
 * float on open Emerald Lake water, so any walkable point is dry land or the
 * boardwalk — the search walks the 16 compass directions outward from the hull.
 * Returns null when the player would have to swim for it.
 */
export function findBoatExitPosition(
  boatX: number,
  boatZ: number,
  boatHeading: number,
  scope: WorldScope = "full",
): { x: number; z: number } | null {
  const vehicle: VehiclePose = { x: boatX, z: boatZ, heading: boatHeading };
  const distances = [2.4, 3.1, 3.8, 4.5, 5.2, 6.0];
  // Prefer stepping off the stern/bow or the dock-facing side
  const preferred = [boatHeading, boatHeading + Math.PI, boatHeading + Math.PI / 2, boatHeading - Math.PI / 2];
  const directions = [...preferred, ...Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2)];
  for (const radius of distances) {
    for (const angle of directions) {
      // Heading convention: forward is -Z rotated by heading
      const wx = boatX - Math.sin(angle) * radius;
      const wz = boatZ - Math.cos(angle) * radius;
      if (isWalkable(wx, wz, PLAYER_RADIUS, vehicle, scope)) {
        return { x: wx, z: wz };
      }
    }
  }
  return null;
}
