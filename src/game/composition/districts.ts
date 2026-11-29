import { CROSS_HALF, CROSS_STREETS, LANDMARKS, ROAD_END, ROAD_START } from "../world.ts";
import { Random } from "../graphics/random.ts";

export type DistrictId = "north" | "solar" | "garden" | "civic" | "south";

export interface District {
  id: DistrictId;
  name: string;
  minZ: number;
  maxZ: number;
  innerFloors: readonly [number, number];
  outerFloors: readonly [number, number];
  facadeVariants: readonly number[];
  signColor: string;
  caption: string;
}

/** Vary height, materials and skyline in coherent districts instead of uniform noise. */
export const DISTRICTS: readonly District[] = [
  { id: "north", name: "Северные ворота", minZ: -130, maxZ: ROAD_START, innerFloors: [2, 5], outerFloors: [3, 7], facadeVariants: [0, 2, 3, 5], signColor: "#496954", caption: "NORTH GATE" },
  { id: "solar", name: "Солнечный квартал", minZ: -260, maxZ: -130, innerFloors: [4, 8], outerFloors: [7, 12], facadeVariants: [0, 1, 4, 5], signColor: "#51627a", caption: "SOLAR DISTRICT" },
  { id: "garden", name: "Садовый район", minZ: -390, maxZ: -260, innerFloors: [2, 5], outerFloors: [3, 6], facadeVariants: [2, 3, 5], signColor: "#526c4a", caption: "GARDEN DISTRICT" },
  { id: "civic", name: "Культурный квартал", minZ: -520, maxZ: -390, innerFloors: [3, 7], outerFloors: [5, 9], facadeVariants: [0, 2, 3, 5], signColor: "#785d50", caption: "CIVIC DISTRICT" },
  { id: "south", name: "Южный район", minZ: ROAD_END, maxZ: -520, innerFloors: [2, 5], outerFloors: [3, 7], facadeVariants: [1, 2, 3, 4], signColor: "#53666a", caption: "SOUTH DISTRICT" },
];

export function districtAt(z: number): District {
  if (!Number.isFinite(z)) return DISTRICTS[0];
  return DISTRICTS.find((district) => z >= district.minZ && z < district.maxZ)
    ?? (z >= ROAD_START ? DISTRICTS[0] : DISTRICTS[DISTRICTS.length - 1]);
}

export interface PlazaSite {
  id: "clock" | "garden" | "fountain";
  name: string;
  x: number;
  z: number;
  width: number;
  length: number;
  destinationZ: number;
}

/** Reserved lots are behind the sidewalk, clear of every drivable corridor. */
export const PLAZA_SITES: readonly PlazaSite[] = [
  { id: "clock", name: "Часовая площадь", x: -25.5, z: -70, width: 24, length: 32, destinationZ: -70 },
  { id: "garden", name: "Сад скульптур", x: 25.5, z: -325, width: 24, length: 32, destinationZ: -325 },
  { id: "fountain", name: "Площадь фонтана", x: -25.5, z: -580, width: 24, length: 32, destinationZ: -580 },
];

export interface BuildingLot {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  v: number;
  tank: boolean;
}

/** Rectangle overlap, including an optional extra margin around the plaza. */
export function overlapsPlaza(building: Pick<BuildingLot, "x" | "z" | "w" | "d">, plaza: PlazaSite, margin = 0): boolean {
  return Math.abs(building.x - plaza.x) < building.d / 2 + plaza.width / 2 + margin
    && Math.abs(building.z - plaza.z) < building.w / 2 + plaza.length / 2 + margin;
}

export function isPlazaReserved(building: Pick<BuildingLot, "x" | "z" | "w" | "d">): boolean {
  return PLAZA_SITES.some((plaza) => overlapsPlaza(building, plaza, 0.5));
}

/** Same block edges are shared by buildings, pavement and composition. */
export function createCityBlocks(): Array<[number, number]> {
  const crossings = [...CROSS_STREETS].sort((a, b) => b - a);
  const edges = [ROAD_START + 20, ...crossings.flatMap((cross) => [cross + CROSS_HALF, cross - CROSS_HALF]), ROAD_END - 20];
  const blocks: Array<[number, number]> = [];
  for (let i = 0; i + 1 < edges.length; i += 2) blocks.push([edges[i], edges[i + 1]]);
  return blocks;
}

function floors(random: Random, range: readonly [number, number]): number {
  return random.integer(range[0], range[1] + 1);
}

function variant(random: Random, district: District): number {
  return random.pick(district.facadeVariants) ?? 0;
}

/** Preserve the road grid while varying the masses and reserving focal-point lots. */
export function createBuildingLots(seed = 99): BuildingLot[] {
  const random = new Random(seed);
  const list: BuildingLot[] = [];
  for (const side of [-1, 1]) {
    for (const [a, b] of createCityBlocks()) {
      let z = a - 1;
      while (z > b + 6) {
        const width = Math.min(9 + random.next() * 14, z - b - 1);
        if (width < 6) break;
        const depth = 12 + random.next() * 8;
        const centerZ = z - width / 2;
        const district = districtAt(centerZ);
        const inner: BuildingLot = {
          x: side * (11.3 + depth / 2), z: centerZ, w: width, d: depth,
          h: floors(random, district.innerFloors) * 3.2, v: variant(random, district), tank: random.chance(0.25),
        };
        const outerDepth = 15 + random.next() * 6;
        const outer: BuildingLot = {
          x: side * (35 + outerDepth / 2), z: centerZ, w: Math.max(6, width - 2), d: outerDepth,
          h: floors(random, district.outerFloors) * 3.2, v: variant(random, district), tank: random.chance(0.2),
        };
        const nearLandmark = LANDMARKS.some((landmark) => Math.sign(landmark.x) === side && Math.abs(centerZ - landmark.z) < 32);
        if (!nearLandmark) {
          if (!isPlazaReserved(inner)) list.push(inner);
          if (!isPlazaReserved(outer)) list.push(outer);
        }
        z -= width + 0.6 + random.next() * 3;
      }
    }
  }
  // Keep the city edge lower than the business core to reveal its silhouette.
  for (const side of [-1, 1]) {
    for (const [a, b] of createCityBlocks()) {
      for (let z = a - 12; z > b + 12; z -= 24) {
        const district = districtAt(z);
        list.push({
          x: side * 104, z, w: 18 + random.next() * 4, d: 20,
          h: Math.min(8, floors(random, district.outerFloors)) * 3.2,
          v: variant(random, district), tank: false,
        });
      }
    }
  }
  return list;
}

/** Cross streets have individual names rather than the same repeated label. */
export const CROSS_STREET_NAMES: readonly string[] = [
  "NORTH GATE", "SOLAR AVENUE", "GARDEN WAY", "CIVIC AVENUE", "MARKET STREET", "SOUTH GATE",
];
