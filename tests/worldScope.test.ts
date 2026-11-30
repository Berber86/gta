import assert from "node:assert/strict";
import test from "node:test";
import {
  CITY_HALF_WIDTH,
  CROSS_STREETS,
  DISTRICT_CROSS_STREETS,
  DISTRICT_HALF_WIDTH,
  DISTRICT_ROAD_END,
  DISTRICT_ROAD_START,
  DISTRICT_SIDE_STREETS,
  ROAD_END,
  ROAD_START,
  SIDE_STREETS,
  crossStreetsForScope,
  halfWidthForScope,
  inWorldScope,
  inWorldScopeXZ,
  isDriveable,
  roadEndForScope,
  roadStartForScope,
  sideStreetsForScope,
} from "../src/game/world.ts";
import { PLAYER_RADIUS, groundHeightAt, isWalkable, resolveWalkMove } from "../src/game/player/walkable.ts";
import { createPedestrians, createSidewalkSegments } from "../src/game/cityLife/pedestrians.ts";
import { DESTINATIONS, destinationsForScope, findDestination } from "../src/game/navigation/destinations.ts";
import { findRoute, nearestRoadPoint } from "../src/game/navigation/routing.ts";
import { createRoadArrows } from "../src/game/graphics/streetDetails.ts";
import { createSkyline } from "../src/game/composition/skyline.ts";
import { createBuildingDropWirePoints, createUtilityPoles } from "../src/game/composition/utilityLines.ts";
import { createBuildingLots } from "../src/game/composition/districts.ts";
import { PAVEMENT_TOP } from "../src/game/composition/lotSurfaces.ts";
import { useGame } from "../src/game/store.ts";

test("scope helpers expose compact single-avenue district bounds while preserving full-city bounds", () => {
  assert.equal(roadStartForScope("full"), ROAD_START);
  assert.equal(roadStartForScope("district"), DISTRICT_ROAD_START);
  assert.equal(roadEndForScope("full"), ROAD_END);
  assert.equal(roadEndForScope("district"), DISTRICT_ROAD_END);
  assert.equal(halfWidthForScope("full"), CITY_HALF_WIDTH);
  assert.equal(halfWidthForScope("district"), DISTRICT_HALF_WIDTH);
  assert.deepEqual(sideStreetsForScope("full"), SIDE_STREETS);
  assert.deepEqual(sideStreetsForScope("district"), DISTRICT_SIDE_STREETS);
  assert.deepEqual(crossStreetsForScope("full"), CROSS_STREETS);
  assert.deepEqual(crossStreetsForScope("district"), DISTRICT_CROSS_STREETS);
  assert.equal(inWorldScope(-70, "district"), true);
  assert.equal(inWorldScope(-140, "district"), true);
  assert.equal(inWorldScope(-155, "district"), false);
  assert.equal(inWorldScopeXZ(40, -130, "district"), true);
  assert.equal(inWorldScopeXZ(78, -130, "district"), false);
  assert.equal(inWorldScope(-500, "full"), true);
});

test("isDriveable respects compact district perimeter while keeping full city intact", () => {
  assert.equal(isDriveable(0, 0, "district"), true);
  assert.equal(isDriveable(55, -130, "district"), true);
  assert.equal(isDriveable(78, -130, "district"), false);
  assert.equal(isDriveable(0, -140, "district"), true);
  assert.equal(isDriveable(0, -155, "district"), false);
  assert.equal(isDriveable(0, -260, "district"), false);
  assert.equal(isDriveable(78, -130, "full"), true);
  assert.equal(isDriveable(0, -260, "full"), true);
});

test("on-foot walkability clamps movement inside the district perimeter and respects district props", () => {
  assert.equal(isWalkable(8, -70, PLAYER_RADIUS, undefined, "district"), true);
  assert.equal(isWalkable(8, -150, PLAYER_RADIUS, undefined, "district"), false);
  assert.equal(isWalkable(85, -70, PLAYER_RADIUS, undefined, "district"), false);
  assert.equal(isWalkable(8, -260, PLAYER_RADIUS, undefined, "full"), true);
  // District service fuel island blocks walking at (40, -140.4), whereas full city has a building at (38.4, -148.4)
  assert.equal(isWalkable(40, -140.4, PLAYER_RADIUS, undefined, "district"), false);
  assert.equal(isWalkable(38.4, -141, PLAYER_RADIUS, undefined, "full"), false);
  // District perimeter stucco garden walls and sidewalk utility cabinets block walking in district mode
  assert.equal(isWalkable(39.45, 44.1, PLAYER_RADIUS, undefined, "district"), false);
  assert.equal(isWalkable(-20.1, -120.8, PLAYER_RADIUS, undefined, "district"), false);
  assert.equal(isWalkable(-10.75, -22, PLAYER_RADIUS, undefined, "district"), false);
  assert.equal(isWalkable(10.75, -80, PLAYER_RADIUS, undefined, "district"), false);
  // The same barrier line is only built in district mode; pick a stretch the
  // full-city blocks leave as a service gap.
  assert.equal(isWalkable(-29.15, -139, PLAYER_RADIUS, undefined, "full"), true);
  assert.equal(isWalkable(-29.15, -139, PLAYER_RADIUS, undefined, "district"), false);

  const clamped = resolveWalkMove(8, DISTRICT_ROAD_END + 3, 0, -20, PLAYER_RADIUS, undefined, "district");
  assert.ok(clamped.z >= DISTRICT_ROAD_END + 1.2 + PLAYER_RADIUS - 1e-6);
  assert.ok(clamped.z <= DISTRICT_ROAD_START - 1.2 - PLAYER_RADIUS + 1e-6);

  // Cross-street sidewalks and driveway cutout have coherent elevations
  assert.equal(groundHeightAt(20, -138.7), 0.15);
  assert.equal(groundHeightAt(40, -138.7), 0);
});

test("district pedestrian population stays strictly on central avenue within district blocks", () => {
  const fullSegments = createSidewalkSegments("full");
  const districtSegments = createSidewalkSegments("district");
  assert.ok(districtSegments.length > 0 && districtSegments.length < fullSegments.length);
  for (const seg of districtSegments) {
    assert.equal(seg.avenue, 0);
    assert.ok(seg.minZ >= DISTRICT_ROAD_END);
    assert.ok(seg.maxZ <= DISTRICT_ROAD_START);
  }

  const districtPeople = createPedestrians(48301, "district");
  const fullPeople = createPedestrians(48301, "full");
  assert.ok(districtPeople.length > 0 && districtPeople.length < fullPeople.length / 2);
  for (const person of districtPeople) {
    assert.equal(person.segment.avenue, 0);
    assert.ok(person.segment.minZ >= DISTRICT_ROAD_END);
  }
});

test("destinationsForScope and routing stay strictly inside compact district", () => {
  const districtDestinations = destinationsForScope("district");
  assert.deepEqual(
    districtDestinations.map((d) => d.id).sort(),
    ["clock-square", "north-gateway", "service"],
  );
  assert.equal(destinationsForScope("full").length, DESTINATIONS.length);

  const svc = findDestination("service", "district");
  assert.ok(svc);
  assert.deepEqual({ x: svc.x, z: svc.z }, { x: 40, z: -130 });
  assert.equal(isDriveable(svc.x, svc.z, "district"), true);

  const route = findRoute({ x: 1.75, z: 0 }, svc, "district");
  assert.ok(route);
  for (const pt of route.points) {
    assert.ok(Math.abs(pt.x) <= DISTRICT_HALF_WIDTH);
    assert.ok(pt.z >= DISTRICT_ROAD_END && pt.z <= DISTRICT_ROAD_START);
  }
  const clampedRoad = nearestRoadPoint({ x: 75, z: -130 }, "district");
  assert.deepEqual(clampedRoad, { x: DISTRICT_HALF_WIDTH, z: -130 });

  const arrows = createRoadArrows();
  assert.ok(arrows.some((a) => a.kind === "combo" && inWorldScopeXZ(a.x, a.z, "district")));
  assert.ok(arrows.some((a) => a.kind === "left" && inWorldScopeXZ(a.x, a.z, "district")));
  assert.ok(arrows.some((a) => a.x === 1.75 && a.z === -64 && a.yaw === 0));

  const districtSkyline = createSkyline(9006, "district");
  assert.ok(districtSkyline.some((b) => b.z < -230 && b.z > -380));

  const districtPoles = createUtilityPoles().filter((p) => inWorldScopeXZ(p.x, p.z, "district", -2, -2));
  assert.ok(districtPoles.some((p) => p.z < -105));
  const dropPts = createBuildingDropWirePoints(districtPoles, createBuildingLots());
  assert.ok(dropPts.length > 0 && dropPts.length % 6 === 0);
  for (let i = 1; i < dropPts.length; i += 3) {
    assert.ok(dropPts[i] > PAVEMENT_TOP + 6.2);
  }
});

test("useGame tracks worldScope defaults, selection, start and returnToMenu", () => {
  const initial = useGame.getState().worldScope;
  assert.equal(initial, "district");

  useGame.getState().setWorldScope("full");
  assert.equal(useGame.getState().worldScope, "full");

  useGame.getState().start("district");
  assert.equal(useGame.getState().phase, "playing");
  assert.equal(useGame.getState().worldScope, "district");

  useGame.getState().returnToMenu();
  assert.equal(useGame.getState().phase, "menu");
  assert.equal(useGame.getState().worldScope, "district");
});
