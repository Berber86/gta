import { test } from "node:test";
import { strict as assert } from "node:assert";
import {
  GREEN_SECONDS,
  SIGNAL_PERIOD,
  YELLOW_SECONDS,
  shouldStopForSignal,
  signalPhase,
  speedForSignal,
} from "../src/game/trafficSignals.ts";

test("signal phases cycle through green, yellow and red", () => {
  assert.equal(signalPhase(0, 0), "green");
  assert.equal(signalPhase(GREEN_SECONDS - 0.01, 0), "green");
  assert.equal(signalPhase(GREEN_SECONDS, 0), "yellow");
  assert.equal(signalPhase(GREEN_SECONDS + YELLOW_SECONDS, 0), "red");
  assert.equal(signalPhase(SIGNAL_PERIOD, 0), "green");
});

test("neighbouring intersections are offset", () => {
  assert.notEqual(signalPhase(20, 0), signalPhase(20, 1));
  assert.equal(signalPhase(0, 0), signalPhase(SIGNAL_PERIOD, 0));
});

test("red signals stop approaching traffic but not cars already in the crossing", () => {
  assert.equal(shouldStopForSignal("red", 25, 10), true);
  assert.equal(shouldStopForSignal("red", 8, 10), false);
  assert.equal(shouldStopForSignal("red", 80, 10), false);
  assert.equal(shouldStopForSignal("green", 25, 10), false);
});

test("yellow only stops traffic with enough braking room", () => {
  assert.equal(shouldStopForSignal("yellow", 35, 10), true);
  assert.equal(shouldStopForSignal("yellow", 13, 20), false);
});

test("target speed approaches zero at the stop line", () => {
  assert.equal(speedForSignal(11.5), 0);
  assert.ok(speedForSignal(20) > 0);
  assert.ok(speedForSignal(30) > speedForSignal(20));
  assert.equal(speedForSignal(NaN), 0);
});

test("traffic stops before a red intersection and resumes on green", async () => {
  const { advanceTraffic } = await import("../src/game/trafficSignals.ts");
  let vehicle = { z: -105, speed: 16 };
  for (let i = 0; i < 600; i++) {
    vehicle = advanceTraffic(35, vehicle.z, -1, vehicle.speed, 16, 1 / 60, [-130]);
    assert.ok(vehicle.z >= -118.50001);
  }
  assert.ok(vehicle.speed < 0.1);
  for (let i = 0; i < 300; i++) {
    vehicle = advanceTraffic(0, vehicle.z, -1, vehicle.speed, 16, 1 / 60, [-130]);
  }
  assert.ok(vehicle.z < -130);
  assert.ok(vehicle.speed > 5);
});

test("traffic stopping is stable at multiple frame rates", async () => {
  const { advanceTraffic } = await import("../src/game/trafficSignals.ts");
  for (const fps of [20, 30, 60, 120]) {
    let vehicle = { z: -105, speed: 16 };
    for (let i = 0; i < fps * 10; i++) {
      vehicle = advanceTraffic(35, vehicle.z, -1, vehicle.speed, 16, 1 / fps, [-130]);
      assert.ok(vehicle.z >= -118.50001, `crossed stop line at ${fps} FPS`);
    }
    assert.ok(vehicle.speed < 0.15);
  }
});

test("already crossing vehicles do not reverse at red", async () => {
  const { advanceTraffic } = await import("../src/game/trafficSignals.ts");
  const vehicle = advanceTraffic(35, -123, -1, 10, 16, 0.05, [-130]);
  assert.ok(vehicle.z < -123);
  assert.ok(vehicle.speed > 0);
});
