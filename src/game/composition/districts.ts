import { CROSS_HALF, CROSS_STREETS, LANDMARKS, ROAD_END, ROAD_START } from "../world.ts";
import { BUILDING_STYLES } from "../architecture/design.ts";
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
  { id: "north", name: "Северные ворота", minZ: -130, maxZ: ROAD_START, innerFloors: [2, 6], outerFloors: [3, 8], facadeVariants: [0, 2, 3, 5], signColor: "#496954", caption: "NORTH GATE" },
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

/**
 * A fifth of the lots borrow a style from outside the district palette. Every
 * district still has its own character (the palace row stays civic, the garden
 * rows stay low and brick), but the compact playable district is only two
 * blocks long, and without this it would show four of the six facades and never
 * a modern tower or an industrial shed.
 */
const GUEST_STYLE_CHANCE = 0.22;

function variant(random: Random, district: District): number {
  // The guest draw only picks trades the district itself never uses, so the
  // outsiders are recognisable as such instead of blurring every district into
  // the same soup.
  if (random.chance(GUEST_STYLE_CHANCE)) {
    const outsiders = BUILDING_STYLES.map((_, index) => index).filter((index) => !district.facadeVariants.includes(index));
    if (outsiders.length) return outsiders[random.integer(0, outsiders.length)];
  }
  return random.pick(district.facadeVariants) ?? 0;
}

/**
 * Corner lots a stone's throw from a crossing get a chance to rise well above
 * their neighbours; the resulting towers are what make the compact district
 * read as a skyline rather than a long wall of five-storey blocks.
 */
const CORNER_REACH = 22;
const CORNER_TOWER_CHANCE = 0.4;
const CORNER_TOWER_MIN = 9;
const CORNER_TOWER_MAX = 13;

function nearCrossing(z: number): boolean {
  return CROSS_STREETS.some((cross) => Math.abs(z - cross) <= CORNER_REACH);
}

function cornerTowerFloors(z: number, floors: number, random: Random): number {
  if (!nearCrossing(z) || !random.chance(CORNER_TOWER_CHANCE)) return floors;
  return Math.max(floors, random.integer(CORNER_TOWER_MIN, CORNER_TOWER_MAX + 1));
}

/**
 * Street frontage lines, measured from the central avenue centre.
 * Band A is the shopfront wall right behind the pavement; B is the taller
 * second row; C closes the block before the side avenue corridor, whose
 * sidewalks span 67.7..88.3; D is the low edge row beyond it, which leaves the
 * silhouette of the core visible.
 */
export const STREET_WALL = 11.3;
export const MID_BLOCK_WALL = 30;
export const REAR_BLOCK_WALL = 52;
export const EDGE_BLOCK_WALL = 89.3;
/** No building face may enter the drivable margin around an avenue centre. */
export const MIN_FRONTAGE = 10.3;

export interface RowSpec {
  /** Distance from the avenue centre to the building face. */
  front: number;
  width: readonly [number, number];
  depth: readonly [number, number];
  /** Between neighbouring buildings in a row: a tight seam or a service alley. */
  gap: readonly [number, number];
  alleyChance: number;
  alley: readonly [number, number];
  tankChance: number;
}

const ROWS: readonly RowSpec[] = [
  { front: STREET_WALL, width: [7, 21], depth: [11, 17], gap: [0.15, 0.9], alleyChance: 0.14, alley: [2.6, 4.4], tankChance: 0.25 },
  { front: MID_BLOCK_WALL, width: [8, 20], depth: [13, 18], gap: [0.4, 2.2], alleyChance: 0.12, alley: [3, 5], tankChance: 0.2 },
  { front: REAR_BLOCK_WALL, width: [10, 24], depth: [12, 14], gap: [1.2, 4], alleyChance: 0.1, alley: [3, 5], tankChance: 0.1 },
];

const EDGE_ROW: RowSpec = { front: EDGE_BLOCK_WALL, width: [16, 24], depth: [18, 26], gap: [2, 6], alleyChance: 0.05, alley: [4, 6], tankChance: 0 };

/** Landmark footprints: the layouts keep a margin so nothing grows inside them. */
const LANDMARK_HALF: readonly [number, number][] = [[15, 19], [16, 20]];

export function overlapsLandmark(building: Pick<BuildingLot, "x" | "z" | "w" | "d">, margin = 2): boolean {
  return LANDMARKS.some((landmark, index) => {
    const [halfDepth, halfWidth] = LANDMARK_HALF[index] ?? [15, 19];
    return Math.abs(building.x - landmark.x) < building.d / 2 + halfDepth + margin
      && Math.abs(building.z - landmark.z) < building.w / 2 + halfWidth + margin;
  });
}

function floorsFor(district: District, row: RowSpec, random: Random): number {
  if (row.front === STREET_WALL) return floors(random, district.innerFloors);
  if (row.front === MID_BLOCK_WALL) return floors(random, district.outerFloors);
  if (row.front === REAR_BLOCK_WALL) return floors(random, [2, Math.max(2, Math.min(4, district.outerFloors[1] - 3))]);
  return floors(random, [2, Math.max(2, Math.min(5, district.innerFloors[1]))]);
}

/**
 * Preserve the road grid while varying the masses and reserving focal-point lots.
 *
 * Every block is filled by three frontage rows instead of one deep slab with a
 * bare courtyard, and the side avenues get a wall on both sides. Rows are placed
 * by their face line, so buildings never intrude into a drivable corridor and
 * never overlap each other.
 */
export function createBuildingLots(seed = 99): BuildingLot[] {
  const random = new Random(seed);
  const list: BuildingLot[] = [];
  const push = (lot: BuildingLot) => {
    if (isPlazaReserved(lot) || overlapsLandmark(lot)) return;
    list.push(lot);
  };

  for (const side of [-1, 1]) {
    for (const [a, b] of createCityBlocks()) {
      for (const row of ROWS) {
        let z = a - 1;
        while (z > b + 6) {
          const width = Math.min(row.width[0] + random.next() * (row.width[1] - row.width[0]), z - b - 1);
          if (width < 6) break;
          const centerZ = z - width / 2;
          const district = districtAt(centerZ);
          const depth = row.depth[0] + random.next() * (row.depth[1] - row.depth[0]);
          // Slight setback variation keeps the wall from looking extruded, while
          // the face stays at or behind the frontage line.
          const setback = row.front === STREET_WALL ? random.next() * 0.5 : random.next() * 1.4;
          const baseFloors = floorsFor(district, row, random);
          const towerFloors = row.front === STREET_WALL ? cornerTowerFloors(centerZ, baseFloors, random) : baseFloors;
          push({
            x: side * (row.front + setback + depth / 2),
            z: centerZ,
            w: width,
            d: depth,
            h: towerFloors * 3.2,
            v: variant(random, district),
            tank: random.chance(row.tankChance),
          });
          const alley = random.chance(row.alleyChance) ? row.alley : row.gap;
          z -= width + alley[0] + random.next() * (alley[1] - alley[0]);
        }
      }
      // The low edge row lines the far side of each side avenue.
      let z = a - 6;
      while (z > b + 6) {
        const width = Math.min(EDGE_ROW.width[0] + random.next() * (EDGE_ROW.width[1] - EDGE_ROW.width[0]), z - b - 1);
        if (width < 8) break;
        const centerZ = z - width / 2;
        const district = districtAt(centerZ);
        const depth = EDGE_ROW.depth[0] + random.next() * (EDGE_ROW.depth[1] - EDGE_ROW.depth[0]);
        push({
          x: side * (EDGE_ROW.front + depth / 2),
          z: centerZ,
          w: width,
          d: depth,
          h: floorsFor(district, EDGE_ROW, random) * 3.2,
          v: variant(random, district),
          tank: false,
        });
        z -= width + EDGE_ROW.gap[0] + random.next() * (EDGE_ROW.gap[1] - EDGE_ROW.gap[0]);
      }
    }
  }
  return list;
}

/** Cross streets have individual names rather than the same repeated label. */
export const CROSS_STREET_NAMES: readonly string[] = [
  "NORTH GATE", "SOLAR AVENUE", "GARDEN WAY", "CIVIC AVENUE", "MARKET STREET", "SOUTH GATE",
];
