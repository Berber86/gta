import assert from "node:assert/strict";
import test from "node:test";
import {
  BEACH_STRUCTURES,
  BOAT_MOORING,
  CAPE_LIGHTHOUSE,
  COUNTRY_BARN,
  COUNTRYSIDE_PARKING_BAYS,
  COUNTRYSIDE_ROADS,
  COUNTRYSIDE_VILLAS,
  EMERALD_LAKE,
  ESTATE_STRUCTURES,
  isInsideEmeraldLakeBoatRegion,
  isInsideCountrysideWalkRegion,
  isOpenCityGateway,
  OCEAN_HIGHWAY_X,
  OCEAN_PIER,
  RESERVE_STRUCTURES,
  VALLEY_HIGHWAY_X,
} from "../src/game/composition/countryside.ts";
import { isDriveable } from "../src/game/world.ts";
import { outskirtsHeight } from "../src/game/outskirts.ts";
import {
  canEnterBoat,
  findBoatExitPosition,
  findCarExitPosition,
  groundHeightAt,
  isWalkable,
  PLAYER_RADIUS,
} from "../src/game/player/walkable.ts";
import { destinationsForScope, findDestination } from "../src/game/navigation/destinations.ts";
import { findRoute } from "../src/game/navigation/routing.ts";

const COUNTRYSIDE_DESTINATION_IDS = [
  "golden-beach",
  "cape-lighthouse",
  "country-estates",
  "emerald-lake",
] as const;

test("countryside highways, parking bays and destinations are active in full city mode and isolated from district mode", () => {
  const fullIds = destinationsForScope("full").map((d) => d.id);
  const districtIds = destinationsForScope("district").map((d) => d.id);

  for (const id of COUNTRYSIDE_DESTINATION_IDS) {
    assert.ok(fullIds.includes(id), `expected ${id} in full mode destinations`);
    assert.equal(districtIds.includes(id), false, `${id} must not appear in compact district mode`);
  }

  // Open gateways only in full mode
  assert.equal(isOpenCityGateway(-1, -260, "full"), true);
  assert.equal(isOpenCityGateway(-1, -520, "full"), true);
  assert.equal(isOpenCityGateway(1, -130, "full"), true);
  assert.equal(isOpenCityGateway(1, -390, "full"), true);
  assert.equal(isOpenCityGateway(1, 35, "full"), false);
  assert.equal(isOpenCityGateway(-1, -260, "district"), false);
  assert.equal(isOpenCityGateway(1, -130, "district"), false);

  // Every countryside road segment is continuously driveable in full mode and blocked in district mode
  for (const seg of COUNTRYSIDE_ROADS) {
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = seg.x0 + (seg.x1 - seg.x0) * t;
      const z = seg.z0 + (seg.z1 - seg.z0) * t;
      assert.equal(isDriveable(x, z, "full"), true, `${seg.id} should be driveable at (${x}, ${z})`);
      if (Math.abs(x) > 70) {
        assert.equal(isDriveable(x, z, "district"), false, `${seg.id} must not be driveable in district mode`);
      }
    }
  }

  // Seamless driveability right across the +-120 city gateway thresholds
  for (const x of [-124, -120, -116]) {
    assert.equal(isDriveable(x, -260, "full"), true);
    assert.equal(isDriveable(x, -520, "full"), true);
  }
  for (const x of [116, 120, 124]) {
    assert.equal(isDriveable(x, -130, "full"), true);
    assert.equal(isDriveable(x, -390, "full"), true);
  }

  // Parking bays are driveable in full mode and allow clean car exit onto walkable ground
  for (const bay of COUNTRYSIDE_PARKING_BAYS) {
    const cx = (bay.minX + bay.maxX) / 2;
    const cz = (bay.minZ + bay.maxZ) / 2;
    assert.equal(isDriveable(cx, cz, "full"), true, `${bay.id} center driveable`);
    assert.equal(isDriveable(cx, cz, "district"), false, `${bay.id} disabled in district`);
    const exit = findCarExitPosition(cx, cz, 0, [], "full");
    assert.equal(isWalkable(exit.x, exit.z, PLAYER_RADIUS, { x: cx, z: cz, heading: 0 }, "full"), true);
  }
});

test("GPS navigation routes cleanly from downtown to every global countryside location", () => {
  const origin = { x: 1.75, z: 0 };
  for (const id of COUNTRYSIDE_DESTINATION_IDS) {
    const dest = findDestination(id, "full");
    assert.ok(dest, `missing destination ${id}`);
    assert.equal(isDriveable(dest.x, dest.z, "full"), true);
    const route = findRoute(origin, dest, "full");
    assert.ok(route && route.points.length >= 3, `expected multi-segment route to ${id}`);
    assert.ok(route.distance > 250, `expected countryside route distance > 250 m for ${id}`);
    for (let i = 1; i < route.points.length; i++) {
      const a = route.points[i - 1];
      const b = route.points[i];
      assert.equal(
        isDriveable((a.x + b.x) / 2, (a.z + b.z) / 2, "full"),
        true,
        `route segment ${i} to ${id} must stay on driveable roads`,
      );
    }
  }
});

test("beaches, ocean pier, country villas, and emerald lake dock have accurate walkability and elevations", () => {
  // Golden Beach sand is walkable in full mode, blocked in district mode
  assert.equal(isWalkable(-282, -355, PLAYER_RADIUS, null, "full"), true);
  assert.equal(isWalkable(-282, -355, PLAYER_RADIUS, null, "district"), false);

  // Wooden Ocean Pier & widened mid-pier Amusement Plaza are walkable at y = 1.35 m, while rides, kiosks & deep water block
  assert.equal(isWalkable(OCEAN_HIGHWAY_X - 30, OCEAN_PIER.z, PLAYER_RADIUS, null, "full"), true);
  assert.equal(isWalkable(-292, OCEAN_PIER.z - 1.2, PLAYER_RADIUS, null, "full"), true, "pier south promenade past kiosk stays clear");
  assert.equal(isWalkable(-292, OCEAN_PIER.z + 2.65, PLAYER_RADIUS, null, "full"), false, "pier gelato kiosk blocks walking");
  assert.equal(isWalkable(-304.3, OCEAN_PIER.z - 2.75, PLAYER_RADIUS, null, "full"), false, "pier fish & chips grill blocks walking");
  assert.equal(isWalkable(-328, OCEAN_PIER.z + 5.2, PLAYER_RADIUS, null, "full"), true, "north amusement pier apron in front of Ferris wheel is walkable");
  assert.equal(groundHeightAt(-328, OCEAN_PIER.z + 5.2), OCEAN_PIER.deckY);
  assert.equal(isWalkable(-328, OCEAN_PIER.z + 9.3, PLAYER_RADIUS, null, "full"), false, "Ferris wheel boarding structure blocks walking");
  assert.equal(isWalkable(-328, OCEAN_PIER.z - 8.2, PLAYER_RADIUS, null, "full"), false, "Vintage carousel pavilion blocks walking");
  assert.equal(isWalkable(OCEAN_PIER.tipX + 4, OCEAN_PIER.z, PLAYER_RADIUS, null, "full"), true);
  assert.equal(groundHeightAt(OCEAN_PIER.tipX + 4, OCEAN_PIER.z), OCEAN_PIER.deckY);
  assert.equal(isWalkable(-350, OCEAN_PIER.z - 12, PLAYER_RADIUS, null, "full"), false, "deep ocean beside pier must block walking");

  // Golden Beach forecourt compass medallion & Muscle Beach gym are walkable; Surf Shop, Cabanas, Firepit, Skate Bowl & parked beach cars block
  assert.equal(isWalkable(-249.2, OCEAN_PIER.z, PLAYER_RADIUS, null, "full"), true, "pier forecourt compass plaza is walkable");
  assert.equal(isWalkable(-245.2, OCEAN_PIER.z, PLAYER_RADIUS, null, "full"), true, "central beach parking stalls stay open for player");
  assert.equal(isWalkable(-245.2, -356.5, PLAYER_RADIUS, null, "full"), false, "parked beach pickup blocks collisions");
  assert.equal(isWalkable(BEACH_STRUCTURES.muscleGym.x, BEACH_STRUCTURES.muscleGym.z, PLAYER_RADIUS, null, "full"), true);
  assert.equal(isWalkable(BEACH_STRUCTURES.surfShop.x, BEACH_STRUCTURES.surfShop.z, PLAYER_RADIUS, null, "full"), false);
  assert.equal(isWalkable(BEACH_STRUCTURES.cabanas.x, BEACH_STRUCTURES.cabanas.z, PLAYER_RADIUS, null, "full"), false);
  assert.equal(isWalkable(BEACH_STRUCTURES.firepit.x, BEACH_STRUCTURES.firepit.z, PLAYER_RADIUS, null, "full"), false);
  assert.equal(isWalkable(BEACH_STRUCTURES.skateBowl.x, BEACH_STRUCTURES.skateBowl.z, PLAYER_RADIUS, null, "full"), false);

  // Cape Sunset Lighthouse western cliffside overlook terrace is walkable 360 degrees & approach ramp climbs smoothly
  assert.equal(isWalkable(CAPE_LIGHTHOUSE.x - 17.5, CAPE_LIGHTHOUSE.z, PLAYER_RADIUS, null, "full"), true);
  assert.equal(groundHeightAt(CAPE_LIGHTHOUSE.x - 17.5, CAPE_LIGHTHOUSE.z), CAPE_LIGHTHOUSE.terraceY);
  const rampMidY = groundHeightAt(-276.5, -525.5);
  assert.ok(rampMidY > 0.45 && rampMidY < CAPE_LIGHTHOUSE.terraceY, "stone lighthouse approach ramp climbs smoothly");

  // Emerald Lake fishing dock is walkable at y = 0.46 m, while open lake water blocks
  assert.equal(isWalkable(EMERALD_LAKE.dockMaxX - 2, EMERALD_LAKE.z, PLAYER_RADIUS, null, "full"), true);
  assert.equal(groundHeightAt(EMERALD_LAKE.dockMaxX - 2, EMERALD_LAKE.z), EMERALD_LAKE.dockY);
  assert.equal(isWalkable(EMERALD_LAKE.x + 8, EMERALD_LAKE.z, PLAYER_RADIUS, null, "full"), false, "deep lake water must block walking");
  assert.equal(isWalkable(VALLEY_HIGHWAY_X + 20, -165, PLAYER_RADIUS, null, "full"), true, "estate grounds should be walkable");

  // Solid countryside buildings & pools block walking, while coastal villa driveways remain clear
  const coastalVillas = COUNTRYSIDE_VILLAS.filter((v) => v.x < -150);
  assert.equal(coastalVillas.length, 4, "expected 4 coastal Malibu villas along Ocean Highway");
  for (const villa of COUNTRYSIDE_VILLAS) {
    assert.equal(isWalkable(villa.x, villa.z, PLAYER_RADIUS, null, "full"), false, `${villa.id} interior must block`);
    if (villa.x < -150) {
      assert.equal(isWalkable(villa.x - 14, villa.z, PLAYER_RADIUS, null, "full"), true, `${villa.id} forecourt must be walkable`);
    }
  }
  assert.equal(isWalkable(COUNTRY_BARN.x, COUNTRY_BARN.z, PLAYER_RADIUS, null, "full"), false);
  assert.equal(isWalkable(ESTATE_STRUCTURES.winery.x, ESTATE_STRUCTURES.winery.z, PLAYER_RADIUS, null, "full"), false);
  assert.equal(isWalkable(ESTATE_STRUCTURES.winery.x - 8, ESTATE_STRUCTURES.winery.z, PLAYER_RADIUS, null, "full"), true, "winery pergola tasting patio is walkable");
  assert.equal(isWalkable(ESTATE_STRUCTURES.farmstand.x, ESTATE_STRUCTURES.farmstand.z, PLAYER_RADIUS, null, "full"), false);
  assert.equal(isWalkable(ESTATE_STRUCTURES.corral.x, ESTATE_STRUCTURES.corral.z, PLAYER_RADIUS, null, "full"), false);
  assert.equal(isWalkable(ESTATE_STRUCTURES.tractor.x, ESTATE_STRUCTURES.tractor.z, PLAYER_RADIUS, null, "full"), false);
  assert.equal(isWalkable(CAPE_LIGHTHOUSE.x, CAPE_LIGHTHOUSE.z, PLAYER_RADIUS, null, "full"), false);
  assert.equal(isWalkable(BEACH_STRUCTURES.capeCafe.x, BEACH_STRUCTURES.capeCafe.z, PLAYER_RADIUS, null, "full"), false);
  assert.equal(isWalkable(BEACH_STRUCTURES.beachBar.x, BEACH_STRUCTURES.beachBar.z, PLAYER_RADIUS, null, "full"), false);
  assert.equal(isWalkable(RESERVE_STRUCTURES.watchtower.x, RESERVE_STRUCTURES.watchtower.z, PLAYER_RADIUS, null, "full"), false);
  assert.equal(isWalkable(RESERVE_STRUCTURES.lakeGazebo.x, RESERVE_STRUCTURES.lakeGazebo.z, PLAYER_RADIUS, null, "full"), false);
  assert.equal(isWalkable(RESERVE_STRUCTURES.lakeGazebo.x, RESERVE_STRUCTURES.lakeGazebo.z - 3.2, PLAYER_RADIUS, null, "full"), true, "lakeside gazebo perimeter stays walkable");

  // Terrain drops below sea level under the ocean while keeping far eastern ridges elevated
  assert.ok(outskirtsHeight(-420, -350) < -1.5, "ocean basin floor must sit below sea level");
  assert.ok(outskirtsHeight(540, -320) > 20, "far eastern mountain ridges must remain elevated");
});

test("emerald lake swim raft, suspension bridge and waterfall deck are walkable with accurate elevations", () => {
  const raftCenterX = (EMERALD_LAKE.raftMinX + EMERALD_LAKE.raftMaxX) / 2;
  const raftCenterZ = (EMERALD_LAKE.raftMinZ + EMERALD_LAKE.raftMaxZ) / 2;

  // Floating cedar swim raft is walkable at raft level, blocked in compact district mode
  assert.equal(isWalkable(raftCenterX, raftCenterZ, PLAYER_RADIUS, null, "full"), true, "swim raft deck must be walkable");
  assert.equal(isWalkable(raftCenterX, raftCenterZ, PLAYER_RADIUS, null, "district"), false, "swim raft must be out of district mode");
  assert.equal(groundHeightAt(raftCenterX, raftCenterZ), EMERALD_LAKE.raftY);
  assert.equal(isWalkable(EMERALD_LAKE.raftMinX + 0.4, EMERALD_LAKE.raftMinZ + 0.4, PLAYER_RADIUS, null, "full"), true, "raft rim stays walkable");
  // Deep emerald water beside the raft blocks walking
  assert.equal(isWalkable(raftCenterX + 9, raftCenterZ, PLAYER_RADIUS, null, "full"), false, "open lake water beside raft must block");

  // Sloped pontoon gangway bridges the fishing dock and the swim raft
  const gangwayY = groundHeightAt(301.5, -344);
  assert.ok(gangwayY < EMERALD_LAKE.dockY && gangwayY > EMERALD_LAKE.raftY, "gangway ramps between dock and raft heights");
  assert.equal(isWalkable(301.5, -344, PLAYER_RADIUS, null, "full"), true, "gangway must be walkable");

  // North-cove suspension footbridge arches smoothly from shore to shore
  const sb = RESERVE_STRUCTURES.suspensionBridge;
  const bridgeMidX = (sb.minX + sb.maxX) / 2;
  assert.equal(isWalkable(bridgeMidX, sb.z, PLAYER_RADIUS, null, "full"), true, "suspension bridge deck must be walkable");
  assert.equal(isWalkable(bridgeMidX, sb.z, PLAYER_RADIUS, null, "district"), false);
  assert.ok(
    Math.abs(groundHeightAt(bridgeMidX, sb.z) - sb.archY) < 1e-6,
    "suspension bridge crest sits at archY",
  );
  assert.ok(groundHeightAt(sb.minX, sb.z) < 0.12, "suspension bridge lands low on the west shore");
  assert.ok(groundHeightAt(sb.maxX, sb.z) < 0.12, "suspension bridge lands low on the east shore");

  // Cantilevered waterfall viewing deck hovers over the lake shallows at deck height
  const wd = RESERVE_STRUCTURES.waterfallDeck;
  const deckCenterX = (wd.minX + wd.maxX) / 2;
  const deckCenterZ = (wd.minZ + wd.maxZ) / 2;
  assert.equal(isWalkable(deckCenterX, deckCenterZ, PLAYER_RADIUS, null, "full"), true, "waterfall deck must be walkable");
  assert.equal(isWalkable(deckCenterX, deckCenterZ, PLAYER_RADIUS, null, "district"), false);
  assert.equal(groundHeightAt(deckCenterX, deckCenterZ), wd.deckY);
  assert.equal(isWalkable(wd.minX + 0.6, wd.minZ + 0.6, PLAYER_RADIUS, null, "full"), true, "deck corner stays walkable");
  assert.equal(isWalkable(deckCenterX, EMERALD_LAKE.z, PLAYER_RADIUS, null, "full"), false, "open water below deck must block");

  // Sloped boardwalk ramp climbs smoothly from the bridge to the viewing deck
  const rampY = groundHeightAt(331, -310);
  assert.ok(rampY > 0.35 && rampY < wd.deckY - 0.1, "boardwalk ramp climbs toward the waterfall deck");
  assert.equal(isWalkable(331, -310, PLAYER_RADIUS, null, "full"), true, "boardwalk ramp must be walkable");
});

test("lake reserve visitor chalet and teardrop camper trailer block on-foot collisions", () => {
  const chalet = RESERVE_STRUCTURES.visitorChalet;
  const camper = RESERVE_STRUCTURES.camperTrailer;

  // Solid structures block walking at their footprints
  assert.equal(isWalkable(chalet.x, chalet.z, PLAYER_RADIUS, null, "full"), false, "visitor chalet interior must block");
  assert.equal(isWalkable(camper.x, camper.z, PLAYER_RADIUS, null, "full"), false, "teardrop camper interior must block");

  // Chalet footprint corners block, entrances and forecourts stay walkable
  assert.equal(isWalkable(chalet.x - chalet.halfX + 0.2, chalet.z - chalet.halfZ + 0.2, PLAYER_RADIUS, null, "full"), false);
  assert.equal(isWalkable(chalet.x - chalet.halfX - 2.2, chalet.z, PLAYER_RADIUS, null, "full"), true, "chalet entrance forecourt stays walkable");
  assert.equal(isWalkable(chalet.x, chalet.z - chalet.halfZ - 2.0, PLAYER_RADIUS, null, "full"), true, "chalet trailhead approach stays walkable");

  // Camper trailer sides block, the campsite apron beside it stays walkable
  assert.equal(isWalkable(camper.x - camper.halfX + 0.1, camper.z, PLAYER_RADIUS, null, "full"), false);
  assert.equal(isWalkable(camper.x + camper.halfX + 2.4, camper.z, PLAYER_RADIUS, null, "full"), true, "camper side apron stays walkable");

  // District mode keeps them fully absent
  assert.equal(isWalkable(chalet.x, chalet.z, PLAYER_RADIUS, null, "district"), false);
  assert.equal(isWalkable(camper.x, camper.z, PLAYER_RADIUS, null, "district"), false);
});

test("playable motorboat: water region, mooring and boarding rules", () => {
  // Open water is navigable
  assert.equal(isInsideEmeraldLakeBoatRegion(EMERALD_LAKE.x, EMERALD_LAKE.z), true, "lake centre is navigable");
  assert.equal(isInsideEmeraldLakeBoatRegion(BOAT_MOORING.x, BOAT_MOORING.z, 1.35), true, "mooring stays legal for the hull radius");

  // The dock, gangway, swim raft, waterfall deck and its ramp are not
  assert.equal(isInsideEmeraldLakeBoatRegion(EMERALD_LAKE.dockMinX + 1, EMERALD_LAKE.z), false, "dock is not navigable");
  assert.equal(isInsideEmeraldLakeBoatRegion(301.5, -344), false, "pontoon gangway is not navigable");
  const raftX = (EMERALD_LAKE.raftMinX + EMERALD_LAKE.raftMaxX) / 2;
  const raftZ = (EMERALD_LAKE.raftMinZ + EMERALD_LAKE.raftMaxZ) / 2;
  assert.equal(isInsideEmeraldLakeBoatRegion(raftX, raftZ), false, "swim raft is not navigable");
  const wd = RESERVE_STRUCTURES.waterfallDeck;
  assert.equal(isInsideEmeraldLakeBoatRegion((wd.minX + wd.maxX) / 2, (wd.minZ + wd.maxZ) / 2), false, "waterfall deck is not navigable");
  assert.equal(isInsideEmeraldLakeBoatRegion(331, -310), false, "boardwalk ramp is not navigable");

  // Dry land and the city far outside the lake are not navigable either
  assert.equal(isInsideEmeraldLakeBoatRegion(318, -290), false, "lake shore blocks the hull");
  assert.equal(isInsideEmeraldLakeBoatRegion(0, 0), false, "city blocks the hull");

  // Boarding shell: standing on the dock edge is close enough to step aboard
  assert.equal(canEnterBoat(296.5, EMERALD_LAKE.z + EMERALD_LAKE.dockHalfWidth, BOAT_MOORING.x, BOAT_MOORING.z, BOAT_MOORING.heading), true);
  assert.equal(canEnterBoat(318, -340, BOAT_MOORING.x, BOAT_MOORING.z, BOAT_MOORING.heading), false, "mid-lake is out of reach");

  // Stepping off is only possible near dry ground/the dock, never mid-lake
  const nearDock = findBoatExitPosition(BOAT_MOORING.x, BOAT_MOORING.z, BOAT_MOORING.heading, "full");
  assert.ok(nearDock, "boat at the mooring offers at least one walkable exit spot");
  assert.equal(isWalkable(nearDock.x, nearDock.z, PLAYER_RADIUS, null, "full"), true);
  assert.equal(findBoatExitPosition(EMERALD_LAKE.x, EMERALD_LAKE.z, 0, "full"), null, "mid-lake exit would be swimming");

  // District mode has no lake and therefore no boating
  assert.equal(findBoatExitPosition(BOAT_MOORING.x, BOAT_MOORING.z, BOAT_MOORING.heading, "district"), null);
  assert.equal(isInsideCountrysideWalkRegion(BOAT_MOORING.x, BOAT_MOORING.z, PLAYER_RADIUS, "district"), false);
});
