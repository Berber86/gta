import test from "node:test";
import assert from "node:assert/strict";
import {
  createBuildingLots,
  createCityBlocks,
  CROSS_STREET_NAMES,
  districtAt,
  DISTRICTS,
  isPlazaReserved,
  overlapsPlaza,
  PLAZA_SITES,
} from "../src/game/composition/districts.ts";
import { createSkyline, isSkylineReserved, skylineClearsRoads } from "../src/game/composition/skyline.ts";
import { CROSS_HALF, CROSS_STREETS, LANDMARKS, ROAD_END, ROAD_START, SIDE_STREETS, isDriveable } from "../src/game/world.ts";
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

test("building layout is reproducible, varied and clears reserved squares", () => {
  const lots = createBuildingLots();
  assert.deepEqual(lots, createBuildingLots());
  assert.notDeepEqual(lots, createBuildingLots(100));
  assert.ok(lots.length > 100);
  for (const lot of lots) {
    assert.ok([lot.x, lot.z, lot.w, lot.d, lot.h, lot.v].every(Number.isFinite));
    assert.ok(lot.w >= 6 && lot.d >= 12 && lot.h > 0);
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
  assert.equal(skyline.length, 24);
  assert.deepEqual(skyline, createSkyline());
  assert.notDeepEqual(skyline, createSkyline(1));
  assert.ok(skyline.some((building) => building.z > ROAD_START));
  assert.ok(skyline.some((building) => building.z < ROAD_END));
  for (const building of skyline) {
    assert.ok(skylineClearsRoads(building));
    assert.ok(building.height >= 32);
    assert.ok(building.roofHeight > 0);
    assert.ok(isSkylineReserved(building.x, building.z));
    assert.equal(building.facing, building.z > ROAD_START ? -1 : 1);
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
