import test from "node:test";
import assert from "node:assert/strict";
import {
  applyStickDeadzone,
  cameraBasis,
  CAMERA_PITCH_MAX,
  CAMERA_PITCH_MIN,
  canEnterPlayerCar,
  canExitPlayerCar,
  createInitialPedestrian,
  createWalkWorld,
  distanceToOrientedBox,
  EXIT_MAX_SPEED,
  findCarExitPoint,
  FootInputManager,
  groundHeightAt,
  isNearOtherCar,
  JOG_SPEED,
  makeFootInputState,
  playerCarBox,
  playerLocomotionPose,
  resolveMoveIntent,
  SPRINT_SPEED,
  stepPedestrian,
  targetSpeedForIntent,
  WALK_SPEED,
} from "../src/game/onFoot.ts";
import { createBuildingLots, PLAZA_SITES } from "../src/game/composition/districts.ts";
import { parkedCars, PAVEMENT_TOP } from "../src/game/composition/lotSurfaces.ts";
import { CITY_HALF_WIDTH, ROAD_END, ROAD_START, SIDE_STREETS } from "../src/game/world.ts";
import { bodyMetrics } from "../src/game/cityLife/anatomy.ts";
import { findClosestHazard, followingSpeed, isSpawnClear, type RoadVehicle } from "../src/game/cityLife/trafficFlow.ts";

test("virtual thumbstick deadzone filters jitter and scales smoothly to unit magnitude", () => {
  assert.deepEqual(applyStickDeadzone(0.05, -0.04, 0.12), { x: 0, y: 0, magnitude: 0 });
  const edge = applyStickDeadzone(0.13, 0, 0.12);
  assert.ok(edge.magnitude > 0 && edge.magnitude < 0.05);
  const full = applyStickDeadzone(2.5, 0, 0.12);
  assert.ok(Math.abs(full.x - 1) < 1e-9);
  assert.ok(Math.abs(full.magnitude - 1) < 1e-9);
  const diag = applyStickDeadzone(1, -1, 0.12);
  assert.ok(Math.abs(Math.hypot(diag.x, diag.y) - 1) < 1e-9);
});

test("on-foot input manager handles multi-touch sprint, thumbstick and reset cleanly", () => {
  const state = makeFootInputState();
  const manager = new FootInputManager(state);

  manager.setStick(0, -0.5);
  assert.equal(state.stickActive, true);
  const walkIntent = resolveMoveIntent(state);
  assert.ok(walkIntent.forward > 0.99 && Math.abs(walkIntent.right) < 1e-6);
  const gentleSpeed = targetSpeedForIntent(walkIntent);
  assert.ok(gentleSpeed > 0.5 && gentleSpeed <= WALK_SPEED);

  manager.setStick(0, -1);
  const jogSpeed = targetSpeedForIntent(resolveMoveIntent(state));
  assert.ok(Math.abs(jogSpeed - JOG_SPEED) < 1e-6);

  manager.press("sprint", "touch:2");
  manager.press("sprint", "key:ShiftLeft");
  manager.release("sprint", "key:ShiftLeft");
  assert.equal(state.sprint, true, "releasing keyboard sprint must not cancel held touch sprint");
  const sprintSpeed = targetSpeedForIntent(resolveMoveIntent(state));
  assert.ok(Math.abs(sprintSpeed - SPRINT_SPEED) < 1e-6);

  // Diagonal keyboard input is normalized rather than 41% faster.
  manager.clearStick();
  manager.press("forward", "key:KeyW");
  manager.press("right", "key:KeyD");
  const kbIntent = resolveMoveIntent(state);
  assert.ok(Math.abs(Math.hypot(kbIntent.right, kbIntent.forward) - 1) < 1e-9);

  manager.addLookDelta(40, -18);
  manager.clearAll();
  assert.deepEqual(state, makeFootInputState());
});

test("camera basis and camera-relative walking match screen directions at any yaw", () => {
  for (const yaw of [0, Math.PI / 2, -Math.PI / 2, Math.PI, 0.73]) {
    const b = cameraBasis(yaw);
    assert.ok(Math.abs(Math.hypot(b.fwdX, b.fwdZ) - 1) < 1e-9);
    assert.ok(Math.abs(Math.hypot(b.rightX, b.rightZ) - 1) < 1e-9);
    assert.ok(Math.abs(b.fwdX * b.rightX + b.fwdZ * b.rightZ) < 1e-9);
  }

  const world = createWalkWorld();
  const state = makeFootInputState();
  const manager = new FootInputManager(state);
  const ped = createInitialPedestrian();
  ped.x = 0;
  ped.z = -40;
  ped.camYaw = Math.PI / 2; // camera looks along -X

  // Push stick forward (up on screen -> stickY = -1): player should walk towards -X.
  manager.setStick(0, -1);
  for (let i = 0; i < 20; i++) stepPedestrian(ped, manager, state, 1 / 60, world, null);
  assert.ok(ped.x < -0.5, `expected movement along -X, got x=${ped.x}`);
  assert.ok(Math.abs(ped.z + 40) < 0.05);

  // Swipe look clamps vertical camera pitch within safe limits.
  manager.addLookDelta(0, 99999);
  stepPedestrian(ped, manager, state, 1 / 60, world, null);
  assert.equal(ped.camPitch, CAMERA_PITCH_MAX);
  manager.addLookDelta(0, -99999);
  stepPedestrian(ped, manager, state, 1 / 60, world, null);
  assert.equal(ped.camPitch, CAMERA_PITCH_MIN);
});

test("pedestrian can explore sidewalks and plazas, steps onto kerbs, and never enters buildings", () => {
  const world = createWalkWorld();

  // Avenue pavements sit at 0.15 m while roadway asphalt sits at 0 m.
  for (const avenue of SIDE_STREETS) {
    assert.equal(groundHeightAt(avenue, -50), 0);
    assert.equal(groundHeightAt(avenue + 9.1, -50), PAVEMENT_TOP);
    assert.equal(world.canStandAt(avenue + 8.3, -50), true);
  }

  // Plazas are walkable around their monuments, while central monuments/fountains block overlap.
  for (const plaza of PLAZA_SITES) {
    assert.equal(world.canStandAt(plaza.x, plaza.z), false, `${plaza.id} centre monument must be solid`);
    assert.equal(world.canStandAt(plaza.x - Math.sign(plaza.x) * (plaza.width / 2 - 2), plaza.z), true, `${plaza.id} apron must be walkable`);
  }

  // Every building centre is blocked, and walking into a facade slides outside it.
  const buildings = createBuildingLots();
  for (const b of buildings.slice(0, 40)) {
    assert.equal(world.canStandAt(b.x, b.z), false);
  }
  const shop = buildings.find((b) => Math.abs(b.x) < 25 && b.z < -20 && b.z > -110)!;
  const streetX = Math.sign(shop.x) * (Math.abs(shop.x) - shop.d / 2 - 1.2);
  const state = makeFootInputState();
  const manager = new FootInputManager(state);
  const ped = createInitialPedestrian();
  ped.x = streetX;
  ped.z = shop.z;
  ped.camYaw = shop.x > 0 ? -Math.PI / 2 : Math.PI / 2; // face straight into the building wall
  manager.setStick(0, -1);
  for (let i = 0; i < 90; i++) stepPedestrian(ped, manager, state, 1 / 60, world, null);
  const clearanceFromWall = Math.abs(ped.x - shop.x) - shop.d / 2;
  assert.ok(clearanceFromWall >= 0.37, `pedestrian clipped into building: clearance=${clearanceFromWall}`);

  // Outer city barriers clamp movement inside the city limits.
  const clamped = world.resolvePosition(CITY_HALF_WIDTH + 30, ROAD_START + 30);
  assert.ok(Math.abs(clamped.x) < CITY_HALF_WIDTH && clamped.z < ROAD_START);
  const clampedSouth = world.resolvePosition(-CITY_HALF_WIDTH - 30, ROAD_END - 30);
  assert.ok(Math.abs(clampedSouth.x) < CITY_HALF_WIDTH && clampedSouth.z > ROAD_END);
});

test("exiting and entering is restricted strictly to our car, with smart door fallback", () => {
  const world = createWalkWorld();

  // Cannot bail out at highway speed; can step out when stopped or rolling slowly.
  assert.equal(canExitPlayerCar({ speed: EXIT_MAX_SPEED + 2 }), false);
  assert.equal(canExitPlayerCar({ speed: 0 }), true);
  assert.equal(canExitPlayerCar({ speed: -2.5 }), true);

  // Open road: exits at the left (driver's) door and stands within re-entry reach.
  const ourCar = { x: 1.75, z: -60, heading: 0, speed: 0 };
  const openExit = findCarExitPoint(ourCar, world);
  assert.ok(openExit.x < ourCar.x - 1.2, "driver's left door should be chosen when clear");
  assert.equal(world.canStandAt(openExit.x, openExit.z, ourCar), true);
  assert.equal(canEnterPlayerCar(openExit, ourCar), true);

  // Parked flush with a building wall on the driver's left side: falls back to right door!
  const leftWallBuilding = createBuildingLots().find((b) => b.x < -11 && b.x > -25 && b.z < -20 && b.z > -110)!;
  const wallFaceX = leftWallBuilding.x + leftWallBuilding.d / 2;
  const carAgainstLeftWall = {
    x: wallFaceX + 1.35, // left flank is only ~22 cm from the wall, too tight for a person
    z: leftWallBuilding.z,
    heading: 0, // facing -Z, so left door faces -X (into the wall)
    speed: 0,
  };
  const smartExit = findCarExitPoint(carAgainstLeftWall, world);
  assert.ok(smartExit.x > carAgainstLeftWall.x + 1.2, "must exit via passenger door when driver door is blocked");
  assert.equal(world.canStandAt(smartExit.x, smartExit.z, carAgainstLeftWall), true);

  // Our parked car is solid when walking into it.
  const pushedOffCar = world.resolvePosition(ourCar.x, ourCar.z, ourCar);
  assert.ok(distanceToOrientedBox(pushedOffCar.x, pushedOffCar.z, playerCarBox(ourCar)) >= 0.37);

  // Standing beside an NPC traffic car or a courtyard parked car NEVER allows entering a car!
  const npc: TrafficCarLikeForTest = { x: -1.75, z: -200, axis: "z" };
  const besideNpc = { x: npc.x - 1.4, z: npc.z };
  assert.equal(isNearOtherCar(besideNpc, [npc]), true);
  assert.equal(canEnterPlayerCar(besideNpc, ourCar), false, "must NOT be able to enter NPC traffic cars");

  const courtyardCar = parkedCars()[0];
  const besideParked = { x: courtyardCar.x + 1.3, z: courtyardCar.z };
  assert.equal(isNearOtherCar(besideParked, []), true);
  assert.equal(canEnterPlayerCar(besideParked, ourCar), false, "must NOT be able to enter courtyard parked cars");
});

interface TrafficCarLikeForTest {
  x: number;
  z: number;
  axis: "x" | "z";
}

test("NPC traffic brakes for our parked car and walking player, and avoids spawning on parked car", () => {
  const npc: RoadVehicle = { x: 1.75, z: -20, axis: "z", dir: -1, speed: 14, baseSpeed: 14 };
  const parkedAhead = { x: 1.75, z: -32, speed: 0, lateralClearance: 2.15 };
  const hazard = findClosestHazard(npc, null, [parkedAhead]);
  assert.ok(hazard !== null && Math.abs(hazard.distance - 12) < 1e-6);
  assert.ok(followingSpeed(npc, hazard) < npc.baseSpeed);

  const walkerInCrosswalk = { x: 2.1, z: -26, speed: 0, lateralClearance: 1.55 };
  const closer = findClosestHazard(npc, hazard, [parkedAhead, walkerInCrosswalk]);
  assert.ok(closer !== null && Math.abs(closer.distance - 6) < 1e-6);
  assert.equal(followingSpeed(npc, closer), 0);

  // Even when the player has walked 80 m away, traffic cannot respawn on top of our parked car.
  const playerFarAway = { x: -30, z: -120 };
  const ourParkedCar = { x: 1.75, z: -40 };
  assert.equal(isSpawnClear(npc, -42, [], playerFarAway, 10, [ourParkedCar]), false);
  assert.equal(isSpawnClear(npc, -90, [], playerFarAway, 10, [ourParkedCar]), true);
});

test("hero locomotion pose transitions cleanly from standing to walking to sprinting", () => {
  const metrics = bodyMetrics(1.79, 1.04);
  const ped = createInitialPedestrian();
  const idlePose = playerLocomotionPose(metrics, ped);

  ped.speed = WALK_SPEED;
  ped.strideClock = 0.35;
  const walkingPose = playerLocomotionPose(metrics, ped);

  ped.speed = SPRINT_SPEED;
  ped.sprinting = true;
  const sprintPose = playerLocomotionPose(metrics, ped);

  assert.equal(idlePose.activity, 0);
  assert.equal(walkingPose.activity, 1);
  assert.ok(sprintPose.lean > walkingPose.lean, "sprinting leans the torso forward");
  assert.ok(sprintPose.arms.right.bend > walkingPose.arms.right.bend + 0.5, "sprinting folds the elbows");
});
