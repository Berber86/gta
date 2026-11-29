import assert from "node:assert/strict";
import test from "node:test";
import {
  CROSS_STREETS,
  DISTRICT_CROSS_STREETS,
  DISTRICT_ROAD_END,
  ROAD_END,
  ROAD_START,
  crossStreetsForScope,
  inWorldScope,
  isDriveable,
  roadEndForScope,
} from "../src/game/world.ts";
import { PLAYER_RADIUS, isWalkable, resolveWalkMove } from "../src/game/player/walkable.ts";
import { createPedestrians, createSidewalkSegments } from "../src/game/cityLife/pedestrians.ts";
import { DESTINATIONS, destinationsForScope } from "../src/game/navigation/destinations.ts";
import { useGame } from "../src/game/store.ts";

test("scope helpers expose smaller district bounds while preserving full-city bounds", () => {
  assert.equal(roadEndForScope("full"), ROAD_END);
  assert.equal(roadEndForScope("district"), DISTRICT_ROAD_END);
  assert.deepEqual(crossStreetsForScope("full"), CROSS_STREETS);
  assert.deepEqual(crossStreetsForScope("district"), DISTRICT_CROSS_STREETS);
  assert.equal(inWorldScope(-70, "district"), true);
  assert.equal(inWorldScope(-195, "district"), false);
  assert.equal(inWorldScope(-500, "full"), true);
});

test("isDriveable respects district perimeter while keeping full city intact", () => {
  assert.equal(isDriveable(0, 0, "district"), true);
  assert.equal(isDriveable(78, -130, "district"), true);
  assert.equal(isDriveable(0, -155, "district"), true);
  assert.equal(isDriveable(0, -165, "district"), false);
  assert.equal(isDriveable(0, -260, "district"), false);
  assert.equal(isDriveable(0, -260, "full"), true);
});

test("on-foot walkability clamps movement inside the district perimeter", () => {
  assert.equal(isWalkable(8, -70, PLAYER_RADIUS, undefined, "district"), true);
  assert.equal(isWalkable(8, -260, PLAYER_RADIUS, undefined, "district"), false);
  assert.equal(isWalkable(8, -260, PLAYER_RADIUS, undefined, "full"), true);

  const clamped = resolveWalkMove(8, DISTRICT_ROAD_END + 3, 0, -20, PLAYER_RADIUS, undefined, "district");
  assert.ok(clamped.z >= DISTRICT_ROAD_END + 1.2 + PLAYER_RADIUS - 1e-6);
  assert.ok(clamped.z <= ROAD_START);
});

test("district pedestrian population stays strictly inside district blocks", () => {
  const fullSegments = createSidewalkSegments("full");
  const districtSegments = createSidewalkSegments("district");
  assert.ok(districtSegments.length > 0 && districtSegments.length < fullSegments.length);
  for (const seg of districtSegments) {
    assert.ok(seg.minZ >= DISTRICT_ROAD_END);
    assert.ok(seg.maxZ <= ROAD_START);
  }

  const districtPeople = createPedestrians(48301, "district");
  const fullPeople = createPedestrians(48301, "full");
  assert.ok(districtPeople.length > 0 && districtPeople.length < fullPeople.length / 2);
  for (const person of districtPeople) {
    assert.ok(person.segment.minZ >= DISTRICT_ROAD_END);
  }
});

test("destinationsForScope filters out landmarks beyond the active scope", () => {
  const districtDestinations = destinationsForScope("district");
  assert.deepEqual(
    districtDestinations.map((d) => d.id).sort(),
    ["clock-square", "north-gateway", "service"],
  );
  assert.equal(destinationsForScope("full").length, DESTINATIONS.length);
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
