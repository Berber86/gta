import type { WorldScope } from "../world.ts";

export interface CountrysideRoadSegment {
  id: string;
  /** Axis-aligned segment endpoints (`x0 === x1` or `z0 === z1`). */
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  halfWidth: number;
  label: string;
}

export interface CountrysideParkingBay {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface CountrysideVillaSpec {
  id: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  yaw: number;
  style: "coastal" | "mediterranean" | "chalet";
  wallColor: string;
  roofColor: string;
  trimColor: string;
  hasPool?: boolean;
  poolOffsetX?: number;
  poolOffsetZ?: number;
}

export interface CountrysideObstacleBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface CountrysideObstacleCircle {
  x: number;
  z: number;
  radius: number;
}

/**
 * Four cross-street gateways that open into the countryside in `"full"` city mode:
 * - West (`x = -120`): `z = -260` (Golden Beach) and `z = -520` (Cape Lighthouse)
 * - East (`x = +120`): `z = -130` (Sunny Hills Estates) and `z = -390` (Emerald Lake)
 */
export const OPEN_WEST_CROSS_Z: readonly number[] = [-260, -520];
export const OPEN_EAST_CROSS_Z: readonly number[] = [-130, -390];

export const OCEAN_HIGHWAY_X = -235;
export const VALLEY_HIGHWAY_X = 240;

/** Walkable timber ocean pier coordinates on Golden Beach (including mid-pier Amusement Plaza). */
export const OCEAN_PIER = {
  z: -335,
  halfWidth: 4.1,
  amusementMinX: -344,
  amusementMaxX: -314,
  amusementHalfWidth: 13.5,
  rampStartX: -248,
  rampEndX: -262,
  tipX: -374,
  deckY: 1.35,
} as const;

/** Half-width of the walkable Ocean Pier deck at world `x` (widens at the mid-pier Amusement Plaza). */
export function oceanPierHalfWidthAt(x: number): number {
  if (x >= OCEAN_PIER.amusementMinX && x <= OCEAN_PIER.amusementMaxX) {
    return OCEAN_PIER.amusementHalfWidth;
  }
  return OCEAN_PIER.halfWidth;
}

/** Cape Sunset Lighthouse headland coordinates. */
export const CAPE_LIGHTHOUSE = {
  x: -306,
  z: -528,
  terraceRadius: 21,
  terraceY: 1.4,
  towerRadius: 3.1,
  towerHeight: 23.5,
} as const;

/** Emerald Lake, walkable wooden fishing dock & floating swim raft coordinates. */
export const EMERALD_LAKE = {
  x: 318,
  z: -340,
  radiusX: 31,
  radiusZ: 42,
  waterY: -0.14,
  dockMinX: 268,
  dockMaxX: 304,
  dockHalfWidth: 2.35,
  dockY: 0.46,
  raftMinX: 297.5,
  raftMaxX: 306.5,
  raftMinZ: -354.5,
  raftMaxZ: -346.0,
  raftY: 0.34,
} as const;

export const COUNTRYSIDE_ROADS: readonly CountrysideRoadSegment[] = [
  {
    id: "west-north-causeway",
    x0: -235,
    z0: -260,
    x1: -120,
    z1: -260,
    halfWidth: 9.5,
    label: "Пляжное шоссе",
  },
  {
    id: "west-south-causeway",
    x0: -235,
    z0: -520,
    x1: -120,
    z1: -520,
    halfWidth: 9.5,
    label: "Мысовая дорога",
  },
  {
    id: "ocean-highway",
    x0: OCEAN_HIGHWAY_X,
    z0: -555,
    x1: OCEAN_HIGHWAY_X,
    z1: -225,
    halfWidth: 10.3,
    label: "Океанский бульвар",
  },
  {
    id: "east-north-road",
    x0: 120,
    z0: -130,
    x1: 240,
    z1: -130,
    halfWidth: 9.5,
    label: "Усадебный тракт",
  },
  {
    id: "east-south-road",
    x0: 120,
    z0: -390,
    x1: 240,
    z1: -390,
    halfWidth: 9.5,
    label: "Заповедная дорога",
  },
  {
    id: "valley-highway",
    x0: VALLEY_HIGHWAY_X,
    z0: -425,
    x1: VALLEY_HIGHWAY_X,
    z1: -95,
    halfWidth: 10.3,
    label: "Долинное шоссе",
  },
];

export const COUNTRYSIDE_PARKING_BAYS: readonly CountrysideParkingBay[] = [
  // Beachfront pull-in right beside the Ocean Pier entrance
  { id: "beach-parking", minX: -251, maxX: -234, minZ: -362, maxZ: -308 },
  // Cape Sunset Lighthouse scenic overlook bay
  { id: "lighthouse-parking", minX: -266, maxX: -234, minZ: -542, maxZ: -504 },
  // Sunny Hills Country Estates gravel forecourt
  { id: "estates-parking", minX: 234, maxX: 262, minZ: -188, maxZ: -142 },
  // Emerald Lake trailhead & dock parking
  { id: "lake-parking", minX: 234, maxX: 262, minZ: -362, maxZ: -318 },
];

/** Stone beach-access staircases connecting the coastal boardwalk (`y = 0.12 m`) down to the sand. */
export const BEACH_ACCESS_STAIRS_Z: readonly number[] = [-278, -312, -358, -404, -448];

/** Dramatic offshore granite sea-stacks rising out of the ocean off Cape Sunset. */
export const OFFSHORE_SEA_STACKS = [
  { x: -348, z: -512, radius: 5.8, height: 8.6 },
  { x: -364, z: -538, radius: 7.4, height: 11.8 },
  { x: -342, z: -556, radius: 4.9, height: 6.9 },
] as const;

export const COUNTRYSIDE_VILLAS: readonly CountrysideVillaSpec[] = [
  // Coastal Malibu-style oceanview villas along Ocean Highway (with private driveways to x = -235)
  {
    id: "coastal-villa-north",
    x: -186,
    z: -302,
    width: 15.5,
    depth: 11,
    height: 7.0,
    yaw: -Math.PI / 2,
    style: "coastal",
    wallColor: "#f2eee6",
    roofColor: "#3e484f",
    trimColor: "#8b623f",
    hasPool: true,
    poolOffsetX: -2.5,
    poolOffsetZ: -14.2,
  },
  {
    id: "coastal-villa-bay",
    x: -186,
    z: -386,
    width: 16,
    depth: 11.5,
    height: 7.1,
    yaw: -Math.PI / 2,
    style: "coastal",
    wallColor: "#ede7dc",
    roofColor: "#465159",
    trimColor: "#946842",
    hasPool: true,
    poolOffsetX: -2.5,
    poolOffsetZ: 14.6,
  },
  {
    id: "coastal-villa-mid",
    x: -188,
    z: -454,
    width: 16.5,
    depth: 11.5,
    height: 7.3,
    yaw: -Math.PI / 2,
    style: "coastal",
    wallColor: "#ebe4d8",
    roofColor: "#394349",
    trimColor: "#9a6c45",
    hasPool: true,
    poolOffsetX: -2.5,
    poolOffsetZ: -14.8,
  },
  {
    id: "coastal-villa-south",
    x: -184,
    z: -494,
    width: 15,
    depth: 11,
    height: 6.8,
    yaw: -Math.PI / 2,
    style: "mediterranean",
    wallColor: "#ead7be",
    roofColor: "#a25438",
    trimColor: "#6d4c34",
    hasPool: true,
    poolOffsetX: -2.0,
    poolOffsetZ: 14.0,
  },
  // Sunny Hills Country Houses & Estates in the Eastern Valley
  {
    id: "estate-manor-main",
    x: 286,
    z: -165,
    width: 18,
    depth: 12.5,
    height: 7.6,
    yaw: -Math.PI / 2,
    style: "mediterranean",
    wallColor: "#ecdcc4",
    roofColor: "#9f4e34",
    trimColor: "#6e4e35",
    hasPool: true,
    poolOffsetX: 14.5,
    poolOffsetZ: 0,
  },
  {
    id: "estate-villa-north",
    x: 282,
    z: -112,
    width: 14.5,
    depth: 10.5,
    height: 6.6,
    yaw: -Math.PI / 2,
    style: "mediterranean",
    wallColor: "#e6d2b8",
    roofColor: "#a7583b",
    trimColor: "#5e432e",
  },
  {
    id: "estate-chalet-west-1",
    x: 196,
    z: -166,
    width: 13.5,
    depth: 10,
    height: 6.4,
    yaw: Math.PI / 2,
    style: "chalet",
    wallColor: "#d6be9c",
    roofColor: "#584437",
    trimColor: "#463428",
  },
  {
    id: "estate-chalet-west-2",
    x: 198,
    z: -204,
    width: 14,
    depth: 10.5,
    height: 6.8,
    yaw: Math.PI / 2,
    style: "chalet",
    wallColor: "#cbb292",
    roofColor: "#4b3c32",
    trimColor: "#3c2e24",
    hasPool: true,
    poolOffsetX: -12,
    poolOffsetZ: 0,
  },
  {
    id: "estate-villa-south",
    x: 286,
    z: -214,
    width: 15.5,
    depth: 11,
    height: 7.0,
    yaw: -Math.PI / 2,
    style: "mediterranean",
    wallColor: "#efe1cb",
    roofColor: "#9a4b32",
    trimColor: "#6a4b34",
  },
  {
    id: "lakeside-lodge",
    x: 204,
    z: -336,
    width: 15,
    depth: 11,
    height: 6.9,
    yaw: Math.PI / 2,
    style: "chalet",
    wallColor: "#c7ab88",
    roofColor: "#42372f",
    trimColor: "#352920",
  },
];

export const COUNTRY_BARN = {
  x: 316,
  z: -126,
  width: 15,
  depth: 11,
  height: 8.4,
  siloX: 326,
  siloZ: -121,
  siloRadius: 2.5,
  windmillX: 325,
  windmillZ: -140,
} as const;

export const ESTATE_STRUCTURES = {
  winery: { x: 324, z: -165, halfX: 5.2, halfZ: 4.0 },
  farmstand: { x: 266, z: -152, halfX: 2.2, halfZ: 3.2 },
  corral: { x: 286, z: -142, halfX: 9.5, halfZ: 7.5 },
  tractor: { x: 305, z: -134, halfX: 1.7, halfZ: 2.5 },
} as const;

export const BEACH_STRUCTURES = {
  surfShop: { x: -258.5, z: -268, halfX: 2.6, halfZ: 3.3 },
  lifeguard: { x: -274, z: -294, halfX: 2.4, halfZ: 2.4 },
  cabanas: { x: -256.8, z: -316, halfX: 1.5, halfZ: 4.8 },
  beachBar: { x: -260, z: -378, halfX: 4.2, halfZ: 3.4 },
  firepit: { x: -270, z: -390, radius: 1.35 },
  muscleGym: { x: -261.5, z: -402 },
  volleyball: { x: -274, z: -424 },
  skateBowl: { x: -260, z: -444, halfX: 4.6, halfZ: 6.2 },
  capeCafe: { x: -271.5, z: -511, halfX: 2.8, halfZ: 3.4 },
  keeperHouse: { x: -295, z: -535, halfX: 4.6, halfZ: 3.6 },
} as const;

export const COUNTRYSIDE_BEACH_CARS = [
  { x: -245.2, z: -356.5, yaw: Math.PI / 2, archetype: "pickup" as const, color: "#28929b", surfRack: true },
  { x: -245.2, z: -350.5, yaw: Math.PI / 2, archetype: "coupe" as const, color: "#e05a42", surfRack: false },
  { x: -245.2, z: -319.5, yaw: Math.PI / 2, archetype: "suv" as const, color: "#f1ede4", surfRack: true },
  { x: -245.2, z: -313.5, yaw: Math.PI / 2, archetype: "sedan" as const, color: "#2e659c", surfRack: false },
] as const;

export const COUNTRYSIDE_SCENIC_CARS = [
  // Cape Sunset Lighthouse overlook parking
  { x: -258.0, z: -537.5, yaw: Math.PI / 2, archetype: "coupe" as const, color: "#d99b38" },
  { x: -258.0, z: -508.5, yaw: Math.PI / 2, archetype: "suv" as const, color: "#345f7d" },
  // Sunny Hills Country Estates & Winery parking
  { x: 255.5, z: -183.5, yaw: -Math.PI / 2, archetype: "pickup" as const, color: "#8c3b2b" },
  { x: 255.5, z: -146.5, yaw: -Math.PI / 2, archetype: "sedan" as const, color: "#e8e3d5" },
  // Emerald Lake Reserve trailhead parking
  { x: 255.5, z: -357.5, yaw: -Math.PI / 2, archetype: "suv" as const, color: "#3b6b4c" },
  { x: 255.5, z: -322.5, yaw: -Math.PI / 2, archetype: "pickup" as const, color: "#c98b3c" },
] as const;

export const RESERVE_STRUCTURES = {
  watchtower: { x: 274, z: -286, halfX: 2.7, halfZ: 2.7 },
  lakeGazebo: { x: 282, z: -308, tableRadius: 1.45 },
  visitorChalet: { x: 269.5, z: -322, halfX: 3.2, halfZ: 3.8 },
  boathouse: { x: 274, z: -352, halfX: 3.8, halfZ: 3.0 },
  campsite: { x: 276, z: -386, fireRadius: 1.25 },
  camperTrailer: { x: 266.5, z: -382, halfX: 1.5, halfZ: 2.4 },
  suspensionBridge: { minX: 304, maxX: 326, z: -296.5, halfWidth: 1.9, archY: 0.92 },
  waterfallDeck: { minX: 330, maxX: 343, minZ: -332, maxZ: -318, deckY: 1.45 },
  waterfall: { x: 349, z: -340 },
} as const;

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/** True if a city-edge cross-street barrier at `(side * halfW, z)` opens onto a countryside road. */
export function isOpenCityGateway(side: -1 | 1, z: number, scope: WorldScope = "full"): boolean {
  if (scope !== "full") return false;
  if (side === -1) return OPEN_WEST_CROSS_Z.some((cz) => Math.abs(z - cz) < 1);
  return OPEN_EAST_CROSS_Z.some((cz) => Math.abs(z - cz) < 1);
}

/** True when `(x, z)` lies inside one of the authored countryside basins where generic random houses/trees shouldn't intrude. */
export function isCountrysideSceneryReserved(x: number, z: number, scope: WorldScope = "full"): boolean {
  if (scope !== "full") return false;
  // West Ocean, Beach, Causeways & Cape Lighthouse basin
  if (x < -118 && z >= -605 && z <= -190) return true;
  // East Countryside Estates, Valley Highway & Emerald Lake basin
  if (x > 118 && x <= 392 && z >= -455 && z <= -75) return true;
  return false;
}

/** Grades `outskirtsHeight` smoothly down to coastal sea-bed on the West and flat valley floor on the East. */
export function shapeOutskirtsTerrain(x: number, z: number, baseHeight: number): number {
  // West coastal shelf & ocean basin (z in [-615, -180], x < -120)
  if (x < -120 && z >= -620 && z <= -175) {
    const northBlend = smoothstep01((-175 - z) / 42);
    const southBlend = smoothstep01((z - -620) / 42);
    const coastalMask = northBlend * southBlend;
    if (coastalMask > 0) {
      const bluffDip = smoothstep01((-124 - x) / 16) * 0.1;
      const seaSlope = smoothstep01((-252 - x) / 92);
      const coastalElevation = 0.015 - bluffDip - seaSlope * 2.65;
      return baseHeight * (1 - coastalMask) + coastalElevation * coastalMask;
    }
  }

  // East countryside valley (x in [120, 445], z in [-468, -62])
  // Beyond x = 445 the terrain rises back to full mountain ridge height (so x = 540 remains > 20 m).
  if (x > 120 && x < 448 && z >= -468 && z <= -62) {
    const northBlend = smoothstep01((-62 - z) / 34);
    const southBlend = smoothstep01((z - -468) / 34);
    const eastMountainRise = 1 - smoothstep01((x - 374) / 70);
    const valleyMask = northBlend * southBlend * eastMountainRise;
    if (valleyMask > 0) {
      const innerDip = smoothstep01((x - 124) / 18) * (1 - smoothstep01((x - 355) / 22));
      const floorY = 0.015 - innerDip * 0.11;
      return baseHeight * (1 - valleyMask) + floorY * valleyMask;
    }
  }

  return baseHeight;
}

/** Driveability check for countryside highways, causeways, and scenic parking turnouts (`scope === "full"` only). */
export function isCountrysideDriveable(x: number, z: number, scope: WorldScope = "full"): boolean {
  if (scope !== "full") return false;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;

  for (const seg of COUNTRYSIDE_ROADS) {
    const minX = Math.min(seg.x0, seg.x1);
    const maxX = Math.max(seg.x0, seg.x1);
    const minZ = Math.min(seg.z0, seg.z1);
    const maxZ = Math.max(seg.z0, seg.z1);
    if (seg.z0 === seg.z1) {
      // Bridge seamlessly across the x = +-120 city threshold (`+-3 m` overlap)
      const padMin = minX === -120 || minX === 120 ? 3 : 0;
      const padMax = maxX === -120 || maxX === 120 ? 3 : 0;
      if (x >= minX - padMin && x <= maxX + padMax && Math.abs(z - seg.z0) <= seg.halfWidth) {
        return true;
      }
    } else if (seg.x0 === seg.x1) {
      if (z >= minZ && z <= maxZ && Math.abs(x - seg.x0) <= seg.halfWidth) {
        return true;
      }
    }
  }

  for (const bay of COUNTRYSIDE_PARKING_BAYS) {
    if (x >= bay.minX && x <= bay.maxX && z >= bay.minZ && z <= bay.maxZ) {
      return true;
    }
  }

  return false;
}

/** True if `(x, z)` is inside the deep water of Emerald Lake (excluding the dock, floating swim raft & waterfall deck). */
export function isInsideEmeraldLakeWater(x: number, z: number, radius = 0): boolean {
  // 1. Walkable wooden fishing dock
  if (
    x >= EMERALD_LAKE.dockMinX - 0.5 &&
    x <= EMERALD_LAKE.dockMaxX - radius &&
    Math.abs(z - EMERALD_LAKE.z) <= EMERALD_LAKE.dockHalfWidth - radius
  ) {
    return false;
  }
  // 2. Pontoon gangway + Floating Cedar Swim Raft south of the dock tip
  if (x >= 299.5 + radius && x <= 303.5 - radius && z >= -346.5 && z <= EMERALD_LAKE.z) {
    return false;
  }
  if (
    x >= EMERALD_LAKE.raftMinX + radius &&
    x <= EMERALD_LAKE.raftMaxX - radius &&
    z >= EMERALD_LAKE.raftMinZ + radius &&
    z <= EMERALD_LAKE.raftMaxZ - radius
  ) {
    return false;
  }
  // 3. Northeast Shore Boardwalk Ramp & Cantilevered Waterfall Viewing Deck
  const wd = RESERVE_STRUCTURES.waterfallDeck;
  if (x >= 325 + radius && x <= 336 - radius && z >= -319 && z <= -295) {
    return false;
  }
  if (
    x >= wd.minX + radius &&
    x <= wd.maxX - radius &&
    z >= wd.minZ + radius &&
    z <= wd.maxZ + 0.5
  ) {
    return false;
  }

  const rx = Math.max(1, EMERALD_LAKE.radiusX - 1.5 - radius);
  const rz = Math.max(1, EMERALD_LAKE.radiusZ - 1.5 - radius);
  const dx = (x - EMERALD_LAKE.x) / rx;
  const dz = (z - EMERALD_LAKE.z) / rz;
  return dx * dx + dz * dz < 1;
}

/** Mooring for the playable motorboat at the north edge of the fishing dock. */
export const BOAT_MOORING: { x: number; z: number; heading: number } = { x: 296.5, z: -334.2, heading: -0.35 };

/** Navigable surface for the motorboat: open emerald water only, never over the
 * fishing dock, gangway, swim raft, waterfall deck or its boardwalk ramp. */
const BOAT_EXCLUSION_BOXES = [
  {
    minX: EMERALD_LAKE.dockMinX - 0.8,
    maxX: EMERALD_LAKE.dockMaxX + 0.8,
    minZ: EMERALD_LAKE.z - EMERALD_LAKE.dockHalfWidth - 0.7,
    maxZ: EMERALD_LAKE.z + EMERALD_LAKE.dockHalfWidth + 0.7,
  },
  { minX: 299.5, maxX: 303.5, minZ: -346.5, maxZ: -340 },
  {
    minX: EMERALD_LAKE.raftMinX - 0.7,
    maxX: EMERALD_LAKE.raftMaxX + 0.7,
    minZ: EMERALD_LAKE.raftMinZ - 0.7,
    maxZ: EMERALD_LAKE.raftMaxZ + 0.7,
  },
  {
    minX: RESERVE_STRUCTURES.waterfallDeck.minX - 0.7,
    maxX: RESERVE_STRUCTURES.waterfallDeck.maxX + 0.7,
    minZ: RESERVE_STRUCTURES.waterfallDeck.minZ - 0.7,
    maxZ: RESERVE_STRUCTURES.waterfallDeck.maxZ + 0.7,
  },
  {
    minX: 325,
    maxX: 336,
    minZ: -319,
    maxZ: -295,
  },
] as const;

/** True if a hull of `radius` can float at `(x, z)` on Emerald Lake. */
export function isInsideEmeraldLakeBoatRegion(x: number, z: number, radius = 0): boolean {
  const rx = Math.max(1, EMERALD_LAKE.radiusX - 2.1 - radius);
  const rz = Math.max(1, EMERALD_LAKE.radiusZ - 2.1 - radius);
  const dx = (x - EMERALD_LAKE.x) / rx;
  const dz = (z - EMERALD_LAKE.z) / rz;
  if (dx * dx + dz * dz >= 1) return false;
  for (const b of BOAT_EXCLUSION_BOXES) {
    if (x > b.minX - radius && x < b.maxX + radius && z > b.minZ - radius && z < b.maxZ + radius) {
      return false;
    }
  }
  return true;
}

/** Walkable outer regions in `"full"` city mode outside the urban block perimeter. */
export function isInsideCountrysideWalkRegion(x: number, z: number, radius = 0, scope: WorldScope = "full"): boolean {
  if (scope !== "full") return false;

  // 1. West coastal causeways bridging from city sidewalks/streets (`x = -120`) to Ocean Highway
  for (const cz of OPEN_WEST_CROSS_Z) {
    if (x >= -248 + radius && x <= -114 && Math.abs(z - cz) <= 13.5 - radius) {
      return true;
    }
  }

  // 2. Walkable Wooden Ocean Pier & mid-pier Amusement Plaza extending out over the ocean at z = -335
  const pierHalfW = oceanPierHalfWidthAt(x);
  if (
    x >= OCEAN_PIER.tipX + radius &&
    x <= OCEAN_PIER.rampStartX + 4 &&
    Math.abs(z - OCEAN_PIER.z) <= pierHalfW - radius
  ) {
    return true;
  }

  // 2b. Full 360-degree Cape Sunset Lighthouse stone overlook terrace
  if (Math.hypot(x - CAPE_LIGHTHOUSE.x, z - CAPE_LIGHTHOUSE.z) <= CAPE_LIGHTHOUSE.terraceRadius - 0.8 - radius) {
    return true;
  }

  // 3. West Coastal Zone (Villas, Boardwalk, Golden Sand Beach up to shallow surf line x = -323, and Cape Lighthouse)
  if (x >= -323 + radius && x <= -146 - radius && z >= -562 + radius && z <= -220 - radius) {
    return true;
  }

  // 4. East country roads bridging from city (`x = +120`) to Valley Highway
  for (const cz of OPEN_EAST_CROSS_Z) {
    if (x >= 114 && x <= 252 - radius && Math.abs(z - cz) <= 13.5 - radius) {
      return true;
    }
  }

  // 5. East Countryside Valley (Sunny Hills Estates, Barn, Pine Forest, Campsite & Lakeside)
  if (x >= 146 + radius && x <= 370 - radius && z >= -435 + radius && z <= -88 - radius) {
    if (isInsideEmeraldLakeWater(x, z, radius)) return false;
    return true;
  }

  return false;
}

/** Clamp helper used by `pushOut` so countryside on-foot collision resolution stays in the active zone. */
export function clampToCountrysideRegion(
  x: number,
  z: number,
  radius: number,
): { x: number; z: number } | null {
  // Pier deck & mid-pier Amusement Plaza over the ocean
  const pierHalfW = oceanPierHalfWidthAt(x);
  if (x < -314 && Math.abs(z - OCEAN_PIER.z) <= pierHalfW + 3.5) {
    return {
      x: Math.max(OCEAN_PIER.tipX + radius, Math.min(-246, x)),
      z: Math.max(OCEAN_PIER.z - pierHalfW + radius, Math.min(OCEAN_PIER.z + pierHalfW - radius, z)),
    };
  }
  // Cape Sunset Lighthouse western overlook terrace
  const lhDist = Math.hypot(x - CAPE_LIGHTHOUSE.x, z - CAPE_LIGHTHOUSE.z);
  if (x < -318 && lhDist <= CAPE_LIGHTHOUSE.terraceRadius + 4) {
    const maxR = CAPE_LIGHTHOUSE.terraceRadius - 0.8 - radius;
    if (lhDist <= maxR) return { x, z };
    const k = maxR / (lhDist || 1);
    return {
      x: CAPE_LIGHTHOUSE.x + (x - CAPE_LIGHTHOUSE.x) * k,
      z: CAPE_LIGHTHOUSE.z + (z - CAPE_LIGHTHOUSE.z) * k,
    };
  }
  // West coast & causeways
  if (x < -118) {
    if (x > -148) {
      const nearNorth = Math.abs(z - OPEN_WEST_CROSS_Z[0]) < Math.abs(z - OPEN_WEST_CROSS_Z[1]);
      const cz = nearNorth ? OPEN_WEST_CROSS_Z[0] : OPEN_WEST_CROSS_Z[1];
      return {
        x,
        z: Math.max(cz - 13.5 + radius, Math.min(cz + 13.5 - radius, z)),
      };
    }
    return {
      x: Math.max(-323 + radius, Math.min(-146 - radius, x)),
      z: Math.max(-562 + radius, Math.min(-220 - radius, z)),
    };
  }
  // East countryside & roads
  if (x > 118) {
    if (x < 148) {
      const nearNorth = Math.abs(z - OPEN_EAST_CROSS_Z[0]) < Math.abs(z - OPEN_EAST_CROSS_Z[1]);
      const cz = nearNorth ? OPEN_EAST_CROSS_Z[0] : OPEN_EAST_CROSS_Z[1];
      return {
        x,
        z: Math.max(cz - 13.5 + radius, Math.min(cz + 13.5 - radius, z)),
      };
    }
    let px = Math.max(146 + radius, Math.min(370 - radius, x));
    let pz = Math.max(-435 + radius, Math.min(-88 - radius, z));
    // Decide the ejection by the player's center point rather than the shrunken
    // collision circle, so standing on the gangway, swim raft or waterfall deck
    // never teleports the on-foot player back to shore.
    if (isInsideEmeraldLakeWater(px, pz, 0)) {
      const rx = EMERALD_LAKE.radiusX - 1.2;
      const rz = EMERALD_LAKE.radiusZ - 1.2;
      const dx = (px - EMERALD_LAKE.x) / rx;
      const dz = (pz - EMERALD_LAKE.z) / rz;
      const len = Math.hypot(dx, dz) || 1;
      px = EMERALD_LAKE.x + (dx / len) * (rx + radius + 0.05);
      pz = EMERALD_LAKE.z + (dz / len) * (rz + radius + 0.05);
    }
    return { x: px, z: pz };
  }
  return null;
}

/** Static solid obstacles for countryside buildings, lighthouse, pier pavilions, barn, and forest structures. */
export function createCountrysideObstacles(): {
  boxes: readonly CountrysideObstacleBox[];
  circles: readonly CountrysideObstacleCircle[];
} {
  const boxes: CountrysideObstacleBox[] = [];
  const circles: CountrysideObstacleCircle[] = [];

  for (const v of COUNTRYSIDE_VILLAS) {
    // Yaw is +-PI/2 so world X span is `depth`, world Z span is `width`
    const halfX = (Math.abs(Math.sin(v.yaw)) > 0.7 ? v.depth : v.width) / 2;
    const halfZ = (Math.abs(Math.sin(v.yaw)) > 0.7 ? v.width : v.depth) / 2;
    boxes.push({
      minX: v.x - halfX,
      maxX: v.x + halfX,
      minZ: v.z - halfZ,
      maxZ: v.z + halfZ,
    });
    // Attached side garage wing on coastal villas (opposite side from pool)
    if (v.x < -150) {
      const garageSign = (v.poolOffsetZ ?? -1) < 0 ? 1 : -1;
      const gz = v.z + garageSign * (halfZ + 2.9);
      boxes.push({
        minX: v.x - halfX * 0.82,
        maxX: v.x + halfX * 0.65,
        minZ: gz - 3.0,
        maxZ: gz + 3.0,
      });
    }
    if (v.hasPool) {
      const px = v.x + (v.poolOffsetX ?? 0);
      const pz = v.z + (v.poolOffsetZ ?? 0);
      boxes.push({ minX: px - 3.8, maxX: px + 3.8, minZ: pz - 5.4, maxZ: pz + 5.4 });
    }
  }

  // Pier-side Gelato Kiosk, Fish & Chips Grill, Giant Ferris Wheel, Retro Arcade & Vintage Carousel
  boxes.push({
    minX: -294.2,
    maxX: -289.8,
    minZ: OCEAN_PIER.z + 1.55,
    maxZ: OCEAN_PIER.z + 3.75,
  });
  boxes.push({
    minX: -307.2,
    maxX: -301.4,
    minZ: OCEAN_PIER.z - 3.85,
    maxZ: OCEAN_PIER.z - 1.65,
  });
  boxes.push({
    minX: -335.6,
    maxX: -320.4,
    minZ: OCEAN_PIER.z + 6.4,
    maxZ: OCEAN_PIER.z + 12.2,
  });
  boxes.push({
    minX: -342.8,
    maxX: -337.6,
    minZ: OCEAN_PIER.z + 7.2,
    maxZ: OCEAN_PIER.z + 11.8,
  });
  circles.push({ x: -328, z: OCEAN_PIER.z - 8.2, radius: 4.45 });

  // Twin Travertine Wave Fountains flanking the Pier Entrance Plaza (leaves central 10 m clear)
  circles.push({ x: -248.4, z: OCEAN_PIER.z - 7.4, radius: 1.75 });
  circles.push({ x: -248.4, z: OCEAN_PIER.z + 7.4, radius: 1.75 });

  // Parked Beach Cruisers & Scenic Overlook / Winery / Lake Cars in outer parking stalls
  for (const car of [...COUNTRYSIDE_BEACH_CARS, ...COUNTRYSIDE_SCENIC_CARS]) {
    boxes.push({
      minX: car.x - 2.28,
      maxX: car.x + 2.28,
      minZ: car.z - 1.05,
      maxZ: car.z + 1.05,
    });
  }

  // Country red barn, grain silo, windmill tower, winery, farmstand, tractor & horse corral
  boxes.push({
    minX: COUNTRY_BARN.x - COUNTRY_BARN.depth / 2,
    maxX: COUNTRY_BARN.x + COUNTRY_BARN.depth / 2,
    minZ: COUNTRY_BARN.z - COUNTRY_BARN.width / 2,
    maxZ: COUNTRY_BARN.z + COUNTRY_BARN.width / 2,
  });
  circles.push({ x: COUNTRY_BARN.siloX, z: COUNTRY_BARN.siloZ, radius: COUNTRY_BARN.siloRadius });
  circles.push({ x: COUNTRY_BARN.windmillX, z: COUNTRY_BARN.windmillZ, radius: 2.2 });
  for (const es of [ESTATE_STRUCTURES.winery, ESTATE_STRUCTURES.farmstand, ESTATE_STRUCTURES.corral, ESTATE_STRUCTURES.tractor]) {
    boxes.push({
      minX: es.x - es.halfX,
      maxX: es.x + es.halfX,
      minZ: es.z - es.halfZ,
      maxZ: es.z + es.halfZ,
    });
  }

  // Golden Beach surf shop, lifeguard tower, changing cabanas, beach bar, firepit, skate bowl, cape cafe & keeper's cottage
  for (const bs of [
    BEACH_STRUCTURES.surfShop,
    BEACH_STRUCTURES.lifeguard,
    BEACH_STRUCTURES.cabanas,
    BEACH_STRUCTURES.beachBar,
    BEACH_STRUCTURES.skateBowl,
    BEACH_STRUCTURES.capeCafe,
    BEACH_STRUCTURES.keeperHouse,
  ]) {
    boxes.push({
      minX: bs.x - bs.halfX,
      maxX: bs.x + bs.halfX,
      minZ: bs.z - bs.halfZ,
      maxZ: bs.z + bs.halfZ,
    });
  }
  circles.push({
    x: BEACH_STRUCTURES.firepit.x,
    z: BEACH_STRUCTURES.firepit.z,
    radius: BEACH_STRUCTURES.firepit.radius,
  });
  circles.push({ x: CAPE_LIGHTHOUSE.x, z: CAPE_LIGHTHOUSE.z, radius: CAPE_LIGHTHOUSE.towerRadius + 0.35 });

  // Nature reserve ranger watchtower, lakeside gazebo picnic table, boathouse & campfire ring
  circles.push({
    x: RESERVE_STRUCTURES.lakeGazebo.x,
    z: RESERVE_STRUCTURES.lakeGazebo.z,
    radius: RESERVE_STRUCTURES.lakeGazebo.tableRadius,
  });
  // Granite waterfall massif — no walking through solid rock
  circles.push({
    x: RESERVE_STRUCTURES.waterfall.x,
    z: RESERVE_STRUCTURES.waterfall.z,
    radius: 6.2,
  });
  boxes.push({
    minX: RESERVE_STRUCTURES.watchtower.x - RESERVE_STRUCTURES.watchtower.halfX,
    maxX: RESERVE_STRUCTURES.watchtower.x + RESERVE_STRUCTURES.watchtower.halfX,
    minZ: RESERVE_STRUCTURES.watchtower.z - RESERVE_STRUCTURES.watchtower.halfZ,
    maxZ: RESERVE_STRUCTURES.watchtower.z + RESERVE_STRUCTURES.watchtower.halfZ,
  });
  boxes.push({
    minX: RESERVE_STRUCTURES.visitorChalet.x - RESERVE_STRUCTURES.visitorChalet.halfX,
    maxX: RESERVE_STRUCTURES.visitorChalet.x + RESERVE_STRUCTURES.visitorChalet.halfX,
    minZ: RESERVE_STRUCTURES.visitorChalet.z - RESERVE_STRUCTURES.visitorChalet.halfZ,
    maxZ: RESERVE_STRUCTURES.visitorChalet.z + RESERVE_STRUCTURES.visitorChalet.halfZ,
  });
  boxes.push({
    minX: RESERVE_STRUCTURES.boathouse.x - RESERVE_STRUCTURES.boathouse.halfX,
    maxX: RESERVE_STRUCTURES.boathouse.x + RESERVE_STRUCTURES.boathouse.halfX,
    minZ: RESERVE_STRUCTURES.boathouse.z - RESERVE_STRUCTURES.boathouse.halfZ,
    maxZ: RESERVE_STRUCTURES.boathouse.z + RESERVE_STRUCTURES.boathouse.halfZ,
  });
  boxes.push({
    minX: RESERVE_STRUCTURES.camperTrailer.x - RESERVE_STRUCTURES.camperTrailer.halfX,
    maxX: RESERVE_STRUCTURES.camperTrailer.x + RESERVE_STRUCTURES.camperTrailer.halfX,
    minZ: RESERVE_STRUCTURES.camperTrailer.z - RESERVE_STRUCTURES.camperTrailer.halfZ,
    maxZ: RESERVE_STRUCTURES.camperTrailer.z + RESERVE_STRUCTURES.camperTrailer.halfZ,
  });
  circles.push({
    x: RESERVE_STRUCTURES.campsite.x,
    z: RESERVE_STRUCTURES.campsite.z,
    radius: RESERVE_STRUCTURES.campsite.fireRadius,
  });

  return { boxes, circles };
}

/** Ground surface elevation across beaches, wooden ocean pier, lighthouse terrace, villas, and lake dock. */
export function countrysideGroundHeight(x: number, z: number): number | null {
  // 1. Walkable Wooden Ocean Pier, Amusement Plaza & Approach Ramp (z around -335)
  const pierHalfW = oceanPierHalfWidthAt(x);
  if (Math.abs(z - OCEAN_PIER.z) <= pierHalfW + 0.25 && x <= OCEAN_PIER.rampStartX && x >= OCEAN_PIER.tipX - 1) {
    if (x >= OCEAN_PIER.rampEndX) {
      const t = (OCEAN_PIER.rampStartX - x) / (OCEAN_PIER.rampStartX - OCEAN_PIER.rampEndX);
      return 0.12 + Math.max(0, Math.min(1, t)) * (OCEAN_PIER.deckY - 0.12);
    }
    return OCEAN_PIER.deckY;
  }

  // 2. Coastal Timber Promenade along Golden Beach
  if (x >= -253 && x <= -245.5 && z >= -548 && z <= -228) {
    return 0.12;
  }

  // 3. Cape Sunset Lighthouse headland stone terrace & stone approach ramp from parking
  const lhDist = Math.hypot(x - CAPE_LIGHTHOUSE.x, z - CAPE_LIGHTHOUSE.z);
  if (lhDist <= CAPE_LIGHTHOUSE.terraceRadius) {
    return CAPE_LIGHTHOUSE.terraceY;
  }
  if (x >= -287 && x <= -266 && z >= -529.5 && z <= -521.5) {
    const t = smoothstep01((-266 - x) / 21);
    return 0.04 + t * (CAPE_LIGHTHOUSE.terraceY - 0.04);
  }
  if (lhDist <= CAPE_LIGHTHOUSE.terraceRadius + 8) {
    const t = 1 - smoothstep01((lhDist - CAPE_LIGHTHOUSE.terraceRadius) / 8);
    return 0.04 + t * (CAPE_LIGHTHOUSE.terraceY - 0.04);
  }

  // 4. Golden Sand Beach gentle slope down to shallow ocean surf
  if (x < -253 && x >= -328 && z >= -510 && z <= -225) {
    const sandT = smoothstep01((-253 - x) / 72);
    return 0.08 - sandT * 0.22;
  }

  // 5. Emerald Lake Wooden Fishing Dock, Pontoon Gangway & Floating Swim Raft
  if (
    x >= EMERALD_LAKE.dockMinX &&
    x <= EMERALD_LAKE.dockMaxX + 0.3 &&
    Math.abs(z - EMERALD_LAKE.z) <= EMERALD_LAKE.dockHalfWidth + 0.2
  ) {
    if (x < EMERALD_LAKE.dockMinX + 5) {
      const t = (x - EMERALD_LAKE.dockMinX) / 5;
      return 0.03 + t * (EMERALD_LAKE.dockY - 0.03);
    }
    return EMERALD_LAKE.dockY;
  }
  if (x >= 299.3 && x <= 303.7 && z >= -346.2 && z <= -342.1) {
    const t = smoothstep01((-342.1 - z) / 4.1);
    return EMERALD_LAKE.dockY + t * (EMERALD_LAKE.raftY - EMERALD_LAKE.dockY);
  }
  if (
    x >= EMERALD_LAKE.raftMinX - 0.2 &&
    x <= EMERALD_LAKE.raftMaxX + 0.2 &&
    z >= EMERALD_LAKE.raftMinZ - 0.2 &&
    z <= EMERALD_LAKE.raftMaxZ + 0.2
  ) {
    return EMERALD_LAKE.raftY;
  }

  // 6. Emerald Lake North-Cove Suspension Footbridge & Cantilevered Waterfall Viewing Deck
  const sb = RESERVE_STRUCTURES.suspensionBridge;
  if (x >= sb.minX && x <= sb.maxX && Math.abs(z - sb.z) <= sb.halfWidth + 0.2) {
    const u = (x - sb.minX) / (sb.maxX - sb.minX);
    return 0.06 + Math.sin(u * Math.PI) * (sb.archY - 0.06);
  }
  const wd = RESERVE_STRUCTURES.waterfallDeck;
  if (x >= wd.minX - 0.2 && x <= wd.maxX + 0.2 && z >= wd.minZ - 0.2 && z <= wd.maxZ + 0.2) {
    return wd.deckY;
  }
  if (x >= 325.5 && x <= 336.5 && z > wd.maxZ && z <= -296) {
    const t = smoothstep01((-296 - z) / (-296 - wd.maxZ));
    return 0.06 + t * (wd.deckY - 0.06);
  }

  if (x < -120 || x > 120) {
    return 0.02;
  }

  return null;
}
