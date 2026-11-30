import test from "node:test";
import assert from "node:assert/strict";
import {
  createBuildingLots,
  createCityBlocks,
  CROSS_STREET_NAMES,
  districtAt,
  DISTRICTS,
  EDGE_BLOCK_WALL,
  isPlazaReserved,
  MID_BLOCK_WALL,
  overlapsLandmark,
  overlapsPlaza,
  PLAZA_SITES,
  REAR_BLOCK_WALL,
  STREET_WALL,
} from "../src/game/composition/districts.ts";
import { createSkyline, isSkylineReserved, skylineBands, skylineClearsRoads } from "../src/game/composition/skyline.ts";
import { CROSS_HALF, CROSS_STREETS, DISTRICT_HALF_WIDTH, DISTRICT_ROAD_END, DISTRICT_ROAD_START, LANDMARKS, ROAD_END, ROAD_START, SIDE_STREETS, isDriveable } from "../src/game/world.ts";
import { BUILDING_STYLES, styleForBuilding } from "../src/game/architecture/design.ts";
import { DESTINATIONS } from "../src/game/navigation/destinations.ts";
import { findRoute } from "../src/game/navigation/routing.ts";

test("districts cover the complete city without gaps or overlap", () => {
  assert.equal(DISTRICTS.length, 5);
  assert.equal(DISTRICTS[0].maxZ, ROAD_START);
  assert.equal(DISTRICTS.at(-1)!.minZ, ROAD_END);
  for (let i = 0; i < DISTRICTS.length - 1; i++) assert.equal(DISTRICTS[i].minZ, DISTRICTS[i + 1].maxZ);
  assert.equal(new Set(DISTRICTS.map((district) => district.id)).size, DISTRICTS.length);
  for (let z = ROAD_END; z <= ROAD_START; z++) {
    const district = districtAt(z);
    assert.ok(z >= district.minZ && (z < district.maxZ || z === ROAD_START));
  }
  assert.equal(districtAt(NaN).id, "north");
  assert.equal(districtAt(1000).id, "north");
  assert.equal(districtAt(-1000).id, "south");
});

test("districts have intentional skyline and facade differences", () => {
  const solar = DISTRICTS.find((district) => district.id === "solar")!;
  const garden = DISTRICTS.find((district) => district.id === "garden")!;
  assert.ok(solar.innerFloors[0] > garden.innerFloors[0]);
  assert.ok(solar.outerFloors[1] > garden.outerFloors[1]);
  assert.notDeepEqual(solar.facadeVariants, garden.facadeVariants);
  for (const district of DISTRICTS) {
    assert.ok(district.innerFloors[0] <= district.innerFloors[1]);
    assert.ok(district.outerFloors[0] <= district.outerFloors[1]);
    assert.ok(district.facadeVariants.every((variant) => Number.isInteger(variant) && variant >= 0 && variant < 6));
  }
});

test("city blocks leave room for every existing crossing", () => {
  const blocks = createCityBlocks();
  assert.equal(blocks.length, CROSS_STREETS.length + 1);
  for (const [top, bottom] of blocks) {
    assert.ok(top > bottom);
    for (const cross of CROSS_STREETS) assert.ok(bottom >= cross + CROSS_HALF || top <= cross - CROSS_HALF);
  }
});

test("every block is built out from the street wall to the rear line", () => {
  const lots = createBuildingLots();
  // Four frontage lines: boulevard wall, mid-block, rear line and the far edge row.
  const faces = lots.map((lot) => Math.abs(lot.x) - lot.d / 2);
  assert.ok(faces.filter((face) => face < STREET_WALL + 1.5).length > 40);
  assert.ok(faces.filter((face) => face > MID_BLOCK_WALL - 1 && face < MID_BLOCK_WALL + 3).length > 20);
  assert.ok(faces.filter((face) => face > REAR_BLOCK_WALL - 1 && face < REAR_BLOCK_WALL + 3).length > 20);
  assert.ok(faces.filter((face) => face > EDGE_BLOCK_WALL - 1 && face < EDGE_BLOCK_WALL + 1).length > 30);
  // No building may start behind the far edge row and leave a bare strip.
  assert.ok(Math.max(...faces) < EDGE_BLOCK_WALL + 1);
  // The block interior is used: no 20-metre courtyard between the first two rows.
  const streetRow = lots.filter((lot) => Math.abs(lot.x) - lot.d / 2 < STREET_WALL + 1.5);
  const midRow = lots.filter((lot) => { const face = Math.abs(lot.x) - lot.d / 2; return face > MID_BLOCK_WALL - 1 && face < MID_BLOCK_WALL + 3; });
  const frontDepth = Math.max(...streetRow.map((lot) => lot.d));
  assert.ok(MID_BLOCK_WALL - (STREET_WALL + frontDepth) < 8);
  assert.ok(midRow.some((lot) => lot.h > 20));
});

test("buildings never overlap each other or a reserved footprint", () => {
  const lots = createBuildingLots();
  const centres = new Set(lots.map((lot) => `${lot.x.toFixed(2)}:${lot.z.toFixed(2)}`));
  assert.equal(centres.size, lots.length);
  // Sorting by face keeps the pairwise test linear instead of quadratic.
  const sorted = [...lots].sort((a, b) => a.x - b.x || a.z - b.z);
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length && sorted[j].x - sorted[i].x < 40; j++) {
      const a = sorted[i], b = sorted[j];
      const apart = Math.abs(a.x - b.x) >= (a.d + b.d) / 2 - 1e-6 || Math.abs(a.z - b.z) >= (a.w + b.w) / 2 - 1e-6;
      assert.ok(apart, `${a.x},${a.z} overlaps ${b.x},${b.z}`);
    }
  }
  for (const lot of lots) assert.equal(overlapsLandmark(lot), false);
});

test("street-facing walls line every avenue, not just the boulevard", () => {
  const lots = createBuildingLots();
  const facing = lots.filter((lot) => SIDE_STREETS.some((avenue) => {
    const face = Math.min(Math.abs(lot.x - lot.d / 2 - avenue), Math.abs(lot.x + lot.d / 2 - avenue));
    return face >= 10.9 && face <= 12.5;
  }));
  // Both sides of all three avenues get shopfront-worthy walls.
  for (const avenue of SIDE_STREETS) {
    for (const side of [-1, 1]) {
      const walls = facing.filter((lot) => Math.abs(lot.x - avenue) > 10 && Math.sign(lot.x - avenue) === side);
      assert.ok(walls.length > 8, `${avenue} side ${side}: ${walls.length}`);
    }
  }
});

test("building layout is reproducible, varied and clears reserved squares", () => {
  const lots = createBuildingLots();
  assert.deepEqual(lots, createBuildingLots());
  assert.notDeepEqual(lots, createBuildingLots(100));
  assert.ok(lots.length > 100);
  for (const lot of lots) {
    assert.ok([lot.x, lot.z, lot.w, lot.d, lot.h, lot.v].every(Number.isFinite));
    // Street frontage rows may be shallow, but never thin enough to read as a fence.
    assert.ok(lot.w >= 6 && lot.d >= 10 && lot.h > 0);
    assert.ok(!isPlazaReserved(lot));
    for (const plaza of PLAZA_SITES) assert.equal(overlapsPlaza(lot, plaza, 0.5), false);
    for (const avenue of SIDE_STREETS) assert.ok(Math.abs(lot.x - avenue) - lot.d / 2 >= 10.3);
  }
});

test("focal plazas and their corners are outside the drivable corridors", () => {
  assert.equal(PLAZA_SITES.length, 3);
  assert.equal(new Set(PLAZA_SITES.map((site) => site.id)).size, 3);
  for (const site of PLAZA_SITES) {
    for (const x of [site.x - site.width / 2, site.x, site.x + site.width / 2]) {
      for (const z of [site.z - site.length / 2, site.z, site.z + site.length / 2]) {
        assert.equal(isDriveable(x, z), false, `${site.id}: ${x}, ${z}`);
      }
    }
    for (const cross of CROSS_STREETS) assert.ok(Math.abs(site.z - cross) > CROSS_HALF + site.length / 2);
    for (const landmark of LANDMARKS) assert.ok(Math.hypot(site.x - landmark.x, site.z - landmark.z) > 60);
  }
});

test("plaza reservation detects actual footprint overlap and respects its margin", () => {
  const site = PLAZA_SITES[0];
  assert.equal(overlapsPlaza({ x: site.x, z: site.z, d: 4, w: 4 }, site), true);
  const adjacent = { x: site.x + site.width / 2 + 2.2, z: site.z, d: 4, w: 4 };
  assert.equal(overlapsPlaza(adjacent, site), false);
  assert.equal(overlapsPlaza(adjacent, site, 0.5), true);
  assert.equal(overlapsPlaza({ x: 100, z: -100, d: 4, w: 4 }, site), false);
});

test("every new plaza is navigable from the existing road network", () => {
  const ids = ["clock-square", "sculpture-garden", "fountain-square"];
  for (let i = 0; i < ids.length; i++) {
    const destination = DESTINATIONS.find((item) => item.id === ids[i]);
    assert.ok(destination);
    assert.equal(destination.z, PLAZA_SITES[i].destinationZ);
    assert.equal(isDriveable(destination.x, destination.z), true);
    assert.ok(findRoute({ x: 1.75, z: 0 }, destination));
  }
});

test("each intersection has its own street label", () => {
  assert.equal(CROSS_STREET_NAMES.length, CROSS_STREETS.length);
  assert.equal(new Set(CROSS_STREET_NAMES).size, CROSS_STREET_NAMES.length);
  assert.ok(CROSS_STREET_NAMES.every((name) => name.length > 3));
});

test("skyline frames both exits without obstructing road extensions", () => {
  const skyline = createSkyline();
  // Four rows deep at each end of the boulevard, with the columns that fit
  // between the cross-street sightlines.
  assert.equal(skyline.length, 2 * 4 * 6);
  assert.deepEqual(skyline, createSkyline());
  assert.notDeepEqual(skyline, createSkyline(1));
  assert.ok(skyline.some((building) => building.z > ROAD_START));
  assert.ok(skyline.some((building) => building.z < ROAD_END));
  for (const building of skyline) {
    assert.ok(skylineClearsRoads(building));
    assert.ok(building.height >= 30);
    assert.ok(building.roofHeight > 0);
    assert.ok(isSkylineReserved(building.x, building.z));
    assert.equal(building.facing, building.z > ROAD_START ? -1 : 1);
  }
});

test("skyline is a deck, not a picket fence: rows rise and windows keep their rhythm", () => {
  const skyline = createSkyline();
  const rowHeights = (row: number) => {
    const rowZ = [...new Set(skyline.filter((b) => b.facing === 1).map((b) => Math.round(b.z)))].sort((a, b) => a - b);
    // Rows run away from the camera, so row 0 is the nearest.
    const z = rowZ[rowZ.length - 1 - row];
    return skyline.filter((b) => Math.round(b.z) === z).map((b) => b.height);
  };
  // Each row behind the first has to stand above the one in front of it, or it is
  // hidden behind it and the deck stays one row deep on screen.
  for (let row = 1; row < 4; row++) {
    const front = rowHeights(row - 1), back = rowHeights(row);
    assert.ok(Math.min(...back) > Math.max(...front), `row ${row}: ${Math.min(...back)} vs ${Math.max(...front)}`);
  }

  // A window band is a window, not a ribbon across the whole facade: the widest
  // tower is 96 m of frontage and used to get a single 77 m band.
  const bands = skylineBands(skyline);
  const widest = skyline.reduce((best, b) => (b.width > best.width ? b : best), skyline[0]);
  assert.ok(bands.every((band) => band.width <= 2.4), "no band may span more than one bay");
  assert.ok(bands.filter((band) => band.facing === widest.facing).length > skyline.length * 4);
  // Every band sits on a wall, not floating off the roof or through the middle.
  for (const band of bands) {
    const owner = skyline.find((b) => band.y >= b.y + 5 && band.y <= b.y + b.height - 2);
    assert.ok(owner, `band at ${band.y}`);
  }
});

test("suburban scenery cannot overlap a reserved skyline footprint", () => {
  for (const building of createSkyline()) {
    assert.ok(isSkylineReserved(building.x + building.width / 2 - 0.1, building.z));
    assert.ok(isSkylineReserved(building.x, building.z + building.depth / 2 - 0.1));
  }
  assert.equal(isSkylineReserved(NaN, 0), false);
  assert.equal(isSkylineReserved(0, 0), false);
});

import { createDistrictBanners } from "../src/game/composition/districtSigns.ts";
import { createStreetLights } from "../src/game/graphics/streetLights.ts";

test("district banners attach to existing central lamps, one per district", () => {
  const banners = createDistrictBanners();
  const lights = createStreetLights();
  assert.equal(banners.length, DISTRICTS.length);
  assert.deepEqual(createDistrictBanners(), banners);
  assert.equal(new Set(banners.map((banner) => banner.id)).size, DISTRICTS.length);
  for (const banner of banners) {
    const district = DISTRICTS.find((item) => item.id === banner.id)!;
    assert.ok(banner.z >= district.minZ && banner.z < district.maxZ);
    assert.ok(lights.some((lamp) => lamp.x === banner.x && lamp.z === banner.z));
    assert.equal(banner.title, district.caption);
  }
});

test("the compact district shows every facade trade and a skyline of its own", () => {
  const lots = createBuildingLots();
  const inScope = lots.filter((lot) => lot.z <= DISTRICT_ROAD_START && lot.z >= DISTRICT_ROAD_END && Math.abs(lot.x) <= DISTRICT_HALF_WIDTH);
  assert.ok(inScope.length > 40, `the compact map keeps ${inScope.length} lots`);

  const styles = new Map<string, number>();
  for (const lot of inScope) {
    const style = styleForBuilding({ ...lot });
    styles.set(style, (styles.get(style) ?? 0) + 1);
  }
  assert.equal(styles.size, BUILDING_STYLES.length, `only ${[...styles.keys()].join(", ")} in the district`);
  for (const style of BUILDING_STYLES) {
    assert.ok((styles.get(style) ?? 0) >= 1, `${style} never shows up in the compact district`);
  }
  const counts = [...styles.values()];
  assert.ok(Math.max(...counts) <= inScope.length * 0.5, "no single trade owns the district");

  const heights = inScope.map((lot) => lot.h).sort((a, b) => a - b);
  assert.ok(heights[0] <= 9.6, "the district keeps its low-rise grain");
  assert.ok(heights[heights.length - 1] >= 28.8, "a corner tower breaks the skyline");
  const tall = heights.filter((height) => height >= 28.8).length;
  assert.ok(tall <= inScope.length * 0.2, "towers stay a minority");

  // The district's own palette still leads, so it does not turn into soup.
  const north = DISTRICTS.find((district) => district.id === "north")!;
  const palette = inScope.filter((lot) => lot.z >= -130).map((lot) => styleForBuilding({ ...lot }));
  const inPalette = palette.filter((style) => north.facadeVariants.includes(BUILDING_STYLES.indexOf(style))).length;
  assert.ok(inPalette / palette.length >= 0.6, "most of the district is still built in its own trades");
});
