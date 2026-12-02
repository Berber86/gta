import { test } from "node:test";
import { strict as assert } from "node:assert";
import {
  canEnterVehicle,
  findCarExitPosition,
  groundHeightAt,
  isWalkable,
  PLAYER_RADIUS,
  resolveWalkMove,
} from "../src/game/player/walkable.ts";
import {
  computeWalkIntent,
  makeWalkInputState,
  WalkInputManager,
} from "../src/game/player/walkControls.ts";
import {
  advanceStrideGait,
  dampAngle,
  EXIT_CAR_MAX_SPEED,
  JOG_SPEED,
  playerWalkPose,
  solveWalkCameraRig,
  SPRINT_SPEED,
  stepWalkCameraPitch,
  stepWalkCameraYaw,
  targetWalkSpeed,
  WALK_CAM_PITCH_MAX,
  WALK_CAM_PITCH_MIN,
  WALK_MIN_SPEED,
} from "../src/game/player/walkSimulation.ts";
import { bodyMetrics } from "../src/game/cityLife/anatomy.ts";
import { createBuildingLots, PLAZA_SITES } from "../src/game/composition/districts.ts";
import { createLotSurfaces, parkedCars, PAVEMENT_TOP } from "../src/game/composition/lotSurfaces.ts";
import { createUtilityPoles } from "../src/game/composition/utilityLines.ts";
import { CITY_HALF_WIDTH, CROSS_STREETS, LANDMARKS, ROAD_END, ROAD_START, SIDE_STREETS } from "../src/game/world.ts";
import { car, player, useGame, walkInput } from "../src/game/store.ts";

test("streets, sidewalks and plaza walkways are walkable while buildings and props block movement", () => {
  for (const x of SIDE_STREETS) {
    assert.equal(isWalkable(x, -100), true, `avenue ${x} roadway`);
    assert.equal(isWalkable(x + 8.0, -100), true, `avenue ${x} sidewalk`);
  }
  for (const z of CROSS_STREETS) {
    assert.equal(isWalkable(30, z), true, `cross street ${z}`);
  }

  // Plaza walkable area vs central monument
  const clockPlaza = PLAZA_SITES[0];
  assert.equal(isWalkable(clockPlaza.x + 8, clockPlaza.z), true, "open area of Clock Square should be walkable");
  assert.equal(isWalkable(clockPlaza.x, clockPlaza.z), false, "Clock Tower base must block movement");

  // Arcadia central arch is open underneath while hall and columns block
  assert.equal(isWalkable(LANDMARKS[1].x, LANDMARKS[1].z), false, "Arcadia hall solid");
  assert.equal(isWalkable(LANDMARKS[1].x + 9.5, LANDMARKS[1].z), true, "under Arcadia arch should be walkable");
  assert.equal(isWalkable(LANDMARKS[1].x + 9.5, LANDMARKS[1].z + 11), false, "Arcadia arch pier solid");

  // Sample building lots & parked courtyard cars must block
  for (const lot of createBuildingLots().slice(0, 20)) {
    assert.equal(isWalkable(lot.x, lot.z), false, "building interior must not be walkable");
  }
  for (const parked of parkedCars(createLotSurfaces()).slice(0, 10)) {
    assert.equal(isWalkable(parked.x, parked.z), false, "parked car interior must block");
  }
  for (const pole of createUtilityPoles().slice(0, 10)) {
    assert.equal(isWalkable(pole.x, pole.z), false, "utility pole trunk must block walking");
  }

  // City boundaries
  assert.equal(isWalkable(CITY_HALF_WIDTH + 1, 0), false);
  assert.equal(isWalkable(0, ROAD_START + 1), false);
  assert.equal(isWalkable(0, ROAD_END - 1), false);
});

test("resolveWalkMove slides along walls and keeps clear of our parked car", () => {
  const lot = createBuildingLots().find((b) => b.x > 11 && b.x < 25 && b.z < 30 && b.z > -400)!;
  const wallX = lot.x - lot.d / 2;
  const startX = wallX - 0.5;
  const startZ = lot.z;
  // Moving diagonally into the wall should slide along Z without penetrating X
  const moved = resolveWalkMove(startX, startZ, wallX + 0.5, startZ + 1.2, PLAYER_RADIUS);
  assert.ok(moved.x <= wallX - PLAYER_RADIUS + 1e-3);
  assert.ok(moved.z > startZ + 0.5);
  assert.equal(isWalkable(moved.x, moved.z), true);

  // Colliding with our own parked car pushes clear around the shell
  const myCar = { x: 1.75, z: -20, heading: 0 };
  const resolved = resolveWalkMove(0.2, -20, 1.0, -20, PLAYER_RADIUS, myCar);
  assert.equal(isWalkable(resolved.x, resolved.z, PLAYER_RADIUS, myCar), true);
  assert.ok(resolved.x < myCar.x - 1.0);
});

test("groundHeightAt tracks raised sidewalks, plazas and street asphalt", () => {
  assert.equal(groundHeightAt(1.75, -40), 0, "roadway asphalt is at y=0");
  assert.equal(groundHeightAt(9.1, -40), PAVEMENT_TOP, "sidewalk slab is raised by 0.15m");
  assert.equal(groundHeightAt(9.1, CROSS_STREETS[1]), 0, "crosswalk road is back at y=0");
  assert.equal(groundHeightAt(PLAZA_SITES[0].x + 8, PLAZA_SITES[0].z), 0.035, "plaza paving height");
});

test("findCarExitPosition chooses driver door when open and falls back when blocked", () => {
  // Open road: left driver door at x = 1.75 - 1.65 = 0.10
  const openExit = findCarExitPosition(1.75, -20, 0);
  assert.ok(openExit.x < 1.75, "should exit on driver left side");
  assert.ok(isWalkable(openExit.x, openExit.z, PLAYER_RADIUS, { x: 1.75, z: -20, heading: 0 }));

  // Park car facing -Z right up against a west-side building (wall near x = -11.3)
  const lot = createBuildingLots().find((b) => b.x < 0 && b.z < 30 && b.z > -400 && Math.abs(b.x + b.d / 2 + 11.3) < 1.0)!;
  const wallFace = lot.x + lot.d / 2;
  const hugX = wallFace + 1.15;
  const tightExit = findCarExitPosition(hugX, lot.z, 0);
  assert.ok(tightExit.x > hugX, "when left door is against a building wall, fall back to passenger/other side");
  assert.equal(isWalkable(tightExit.x, tightExit.z, PLAYER_RADIUS, { x: hugX, z: lot.z, heading: 0 }), true);
});

test("canEnterVehicle only allows boarding our own car within close shell distance", () => {
  const myCar = { x: 1.75, z: -40, heading: 0 };
  const exit = findCarExitPosition(myCar.x, myCar.z, myCar.heading);
  assert.equal(canEnterVehicle(exit.x, exit.z, myCar.x, myCar.z, myCar.heading), true);
  assert.equal(canEnterVehicle(myCar.x + 2.5, myCar.z, myCar.x, myCar.z, myCar.heading), true);
  assert.equal(canEnterVehicle(myCar.x + 5.0, myCar.z, myCar.x, myCar.z, myCar.heading), false);

  // Standing right next to a static parked car far away from our car does NOT allow entering
  const parked = parkedCars(createLotSurfaces())[0];
  assert.equal(canEnterVehicle(parked.x - 1.6, parked.z, myCar.x, myCar.z, myCar.heading), false);
});

test("WalkInputManager preserves multi-source holds and joystick bounds", () => {
  const state = makeWalkInputState();
  const manager = new WalkInputManager(state);

  manager.press("forward", "key:KeyW");
  manager.press("forward", "key:ArrowUp");
  manager.release("forward", "key:KeyW");
  assert.equal(state.forward, true);
  manager.release("forward", "key:ArrowUp");
  assert.equal(state.forward, false);

  manager.press("sprint", "touch:1");
  manager.press("sprint", "key:ShiftLeft");
  manager.clearPrefix("key:");
  assert.equal(state.sprint, true);
  manager.release("sprint", "touch:1");
  assert.equal(state.sprint, false);

  manager.setJoystick(2, 2);
  assert.ok(Math.abs(Math.hypot(state.joyX, state.joyY) - 1) < 1e-6);
  manager.setJoystick(NaN, 0.5);
  assert.deepEqual([state.joyX, state.joyY], [0, 0]);

  manager.addLookDelta(0.2, -0.1);
  assert.deepEqual(manager.consumeLookDelta(), { dyaw: 0.2, dpitch: -0.1 });
  assert.deepEqual(manager.consumeLookDelta(), { dyaw: 0, dpitch: 0 });
});

test("computeWalkIntent transforms joystick and keyboard relative to camera yaw", () => {
  const state = makeWalkInputState();
  const manager = new WalkInputManager(state);

  // Radial deadzone suppresses thumb jitter
  manager.setJoystick(0.05, 0.05);
  assert.equal(computeWalkIntent(state, 0).magnitude, 0);

  // Forward at camYaw = 0 moves toward -Z
  manager.setJoystick(0, 1);
  const north = computeWalkIntent(state, 0);
  assert.ok(Math.abs(north.dirX) < 1e-6);
  assert.ok(Math.abs(north.dirZ + 1) < 1e-6);
  assert.equal(north.magnitude, 1);

  // Forward when camera faces -X (camYaw = +PI/2) moves toward -X
  const west = computeWalkIntent(state, Math.PI / 2);
  assert.ok(Math.abs(west.dirX + 1) < 1e-6);
  assert.ok(Math.abs(west.dirZ) < 1e-6);

  // Keyboard diagonal is normalized to unit length
  manager.setJoystick(0, 0);
  manager.press("forward", "key:KeyW");
  manager.press("right", "key:KeyD");
  const diag = computeWalkIntent(state, 0);
  assert.ok(Math.abs(Math.hypot(diag.dirX, diag.dirZ) - 1) < 1e-6);
  assert.ok(diag.dirX > 0.7 && diag.dirZ < -0.7);
});

test("walkSimulation speed curve, angle damping, camera orbit and pose blending are stable", () => {
  assert.equal(targetWalkSpeed(0, false), 0);
  assert.ok(targetWalkSpeed(0.2, false) >= WALK_MIN_SPEED);
  assert.ok(Math.abs(targetWalkSpeed(1, false) - JOG_SPEED) < 1e-6);
  assert.ok(Math.abs(targetWalkSpeed(1, true) - SPRINT_SPEED) < 1e-6);

  // Angle damping takes shortest path across +-PI
  const turned = dampAngle(Math.PI - 0.1, -Math.PI + 0.1, 20, 0.1);
  assert.ok(Math.abs(turned) > 2.8, `expected wrap near +-PI, got ${turned}`);

  // Walking backwards toward camera does not spin camera yaw
  const backYaw = stepWalkCameraYaw(0.5, 0, 0, 0, -1, 1, 0.1);
  assert.equal(backYaw, 0.5);
  // Walking right gently turns camera clockwise
  const rightYaw = stepWalkCameraYaw(0, 0, 0, 1, 0, 1, 0.2);
  assert.ok(rightYaw < 0);

  // Pose blending keeps joints finite and plants feet side-by-side at idle
  const metrics = bodyMetrics(1.78, 1);
  const idle = playerWalkPose(metrics, 0, 1.5, 0, 0);
  assert.ok(Math.abs(idle.legs.left.ankle.z - idle.legs.right.ankle.z) < 0.1);
  assert.ok(Math.abs(idle.legs.left.ankle.y - metrics.ankleHeight) < 1e-9);

  const running = playerWalkPose(metrics, advanceStrideGait(0, 5, 0.2), 1.5, 1, 1.4);
  assert.ok(Number.isFinite(running.hip.y));
  assert.ok(Number.isFinite(running.arms.right.hand.z));
});

test("useGame allows exiting and re-entering only our car at safe speeds and range", () => {
  const store = useGame.getState();
  store.start();
  assert.equal(useGame.getState().playerMode, "driving");
  assert.equal(useGame.getState().canExitCar, true);

  // Cannot exit while driving fast
  car.speed = EXIT_CAR_MAX_SPEED + 4;
  assert.equal(store.exitCar(), false);
  assert.equal(useGame.getState().playerMode, "driving");

  // Can exit when slowed down
  car.speed = 3.0;
  walkInput.joyX = 0.5;
  assert.equal(store.exitCar(), true);
  assert.equal(useGame.getState().playerMode, "walking");
  assert.equal(car.speed, 0, "car stops upon exit");
  assert.equal(walkInput.joyX, 0, "stale walk inputs cleared on exit");
  assert.equal(useGame.getState().canEnterCar, true);

  // Walk far away (e.g. near a parked car): cannot enter any other car
  const parked = parkedCars(createLotSurfaces())[0];
  player.x = parked.x - 1.6;
  player.z = parked.z;
  assert.equal(store.enterCar(), false);
  assert.equal(useGame.getState().playerMode, "walking");

  // Walk back beside our own car: can enter again
  player.x = car.x - 1.6;
  player.z = car.z;
  assert.equal(store.enterCar(), true);
  assert.equal(useGame.getState().playerMode, "driving");
  assert.equal(useGame.getState().canEnterCar, false);
});

test("a shop door is a hole you can walk through, and the glass is not", async () => {
  const { createBuildingLots } = await import("../src/game/composition/districts.ts");
  const { createStorefront } = await import("../src/game/storefronts/layout.ts");
  const { halfWidthForScope, roadEndForScope, roadStartForScope } = await import("../src/game/world.ts");
  // Only shops inside the walkable block: the lots beyond the map edge are
  // scenery and are out of bounds on purpose.
  const zTop = roadStartForScope("district") - 6;
  const zBottom = roadEndForScope("district") + 6;
  const halfWidth = halfWidthForScope("district") - 6;
  const shops = createBuildingLots()
    .filter((b) => b.z < zTop && b.z > zBottom && Math.abs(b.x) < halfWidth)
    .map((b) => ({ b, shop: createStorefront(b) }))
    .filter((entry) => entry.shop?.walkIn)
    .slice(0, 24) as Array<{ b: ReturnType<typeof createBuildingLots>[number]; shop: NonNullable<ReturnType<typeof createStorefront>> }>;
  assert.ok(shops.length > 6, `only ${shops.length} shops can be entered`);
  let entered = 0;
  for (const { shop } of shops) {
    const dir = shop.direction;
    const wall = shop.wallX;
    const into = (u: number) => wall - dir * u;
    // Standing on the pavement outside the door.
    assert.ok(isWalkable(into(-1.2), shop.doorZ, PLAYER_RADIUS), "the pavement outside a shop door is blocked");
    // Through the opening, one step at a time.
    for (let u = -1.2; u <= 1.2; u += 0.05) {
      assert.ok(isWalkable(into(u), shop.doorZ, PLAYER_RADIUS), `the doorway is blocked at ${u.toFixed(2)} m`);
    }
    // The pane either side of the door is solid: no walking through the glass.
    const pane = shop.panels.find((panel) => panel.kind === "glass" && Math.abs(panel.z - shop.doorZ) > 1.4);
    if (pane) {
      assert.equal(isWalkable(into(0.3), pane.z, PLAYER_RADIUS), false, "a player walked through the shop window");
    }
    // The floor inside is level with the pavement, not the road.
    assert.equal(groundHeightAt(into(1.0), shop.doorZ), 0.15);
    // There is standing room deep in the room, even if the counter is in the way.
    let deep = false;
    for (let u = 1.2; u < shop.interior.depth - 0.2 && !deep; u += 0.2) {
      for (let dv = -(shop.interior.width / 2 - 0.5); dv <= shop.interior.width / 2 - 0.5; dv += 0.25) {
        if (isWalkable(into(u), shop.centerZ + dv, PLAYER_RADIUS)) {
          deep = true;
          break;
        }
      }
    }
    assert.ok(deep, "there is nowhere to stand inside the shop");
    if (isWalkable(into(1.0), shop.doorZ, PLAYER_RADIUS)) entered += 1;
  }
  assert.ok(entered > shops.length * 0.6, `only ${entered} of ${shops.length} shops can be stepped into`);
});

test("on-foot camera tilts steeply upward to frame tall landmarks like the Clock Tower without ground clipping", () => {
  // Pointer upward drag (dpitch < 0) and camUp keyboard tilt reach negative skyward pitch
  const state = makeWalkInputState();
  const manager = new WalkInputManager(state);
  manager.press("camUp", "key:KeyR");
  assert.equal(computeWalkIntent(state, 0).camTilt, -1);
  manager.release("camUp", "key:KeyR");
  manager.press("camDown", "key:KeyC");
  assert.equal(computeWalkIntent(state, 0).camTilt, 1);

  const pitchedUp = stepWalkCameraPitch(0.28, -1, -0.85, 0.5);
  assert.equal(pitchedUp, WALK_CAM_PITCH_MIN);
  assert.ok(WALK_CAM_PITCH_MIN <= -1.05, "expected skyward pitch clamp beyond -60 deg");
  assert.equal(stepWalkCameraPitch(0.28, 1, 0.9, 0.5), WALK_CAM_PITCH_MAX);

  // Continuity across camPitch = 0 (zero positional or aim jump)
  const rigPlus = solveWalkCameraRig({
    playerX: 46,
    playerY: 0.035,
    playerZ: -20,
    camYaw: 0,
    camPitch: 1e-5,
    baseDist: 3.9,
    resolveHoriz: (d) => d,
    groundAt: () => 0.035,
  });
  const rigMinus = solveWalkCameraRig({
    playerX: 46,
    playerY: 0.035,
    playerZ: -20,
    camYaw: 0,
    camPitch: -1e-5,
    baseDist: 3.9,
    resolveHoriz: (d) => d,
    groundAt: () => 0.035,
  });
  assert.ok(Math.abs(rigPlus.camY - rigMinus.camY) < 1e-3, "camera Y must be continuous across zero pitch");
  assert.ok(Math.abs(rigPlus.lookY - rigMinus.lookY) < 1e-3, "lookTarget Y must be continuous across zero pitch");

  // Full skyward tilt on Clock Square (standing 10 m south of the ~29.65 m Clock Tower)
  const skyRig = solveWalkCameraRig({
    playerX: 46,
    playerY: 0.035,
    playerZ: -20,
    camYaw: 0,
    camPitch: WALK_CAM_PITCH_MIN,
    baseDist: 3.9,
    resolveHoriz: (d) => d,
    groundAt: () => 0.15, // even over raised curb behind player
  });
  assert.ok(skyRig.camY >= 0.15 + 0.38 - 1e-6, "skyward camera must never dip below ground cushion");
  const horizSpan = Math.hypot(skyRig.lookX - skyRig.camX, skyRig.lookZ - skyRig.camZ);
  const elevDeg = (Math.atan2(skyRig.lookY - skyRig.camY, horizSpan) * 180) / Math.PI;
  assert.ok(elevDeg > 58, `expected >58 deg upward elevation to frame the Clock Tower, got ${elevDeg.toFixed(1)} deg`);
});

