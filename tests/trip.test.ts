import { test } from "node:test";
import { strict as assert } from "node:assert";
import { emptyTrip, formatTripTime, TripRecorder } from "../src/game/telemetry/trip.ts";

test("new trips have empty statistics", () => {
  assert.deepEqual(emptyTrip(), {
    distanceMetres: 0,
    seconds: 0,
    topSpeedKmh: 0,
    impacts: 0,
  });
});

test("records motion, elapsed time, top speed and impacts", () => {
  const recorder = new TripRecorder();
  recorder.reset({ x: 0, z: 0 });
  recorder.update({ x: 3, z: 4 }, 45, 0.05);
  recorder.update({ x: 3, z: 5 }, 30, 0.05);
  recorder.impact();
  const stats = recorder.snapshot();
  assert.equal(stats.distanceMetres, 6);
  assert.equal(stats.seconds, 0.1);
  assert.equal(stats.topSpeedKmh, 45);
  assert.equal(stats.impacts, 1);
});

test("reset starts a new session", () => {
  const recorder = new TripRecorder();
  recorder.impact();
  recorder.update({ x: 0, z: 0 }, 100, 0.1);
  recorder.reset({ x: 10, z: 10 });
  assert.deepEqual(recorder.snapshot(), emptyTrip());
  recorder.update({ x: 10, z: 12 }, 20, 0.1);
  assert.equal(recorder.snapshot().distanceMetres, 2);
});

test("teleportation is not counted as driven distance", () => {
  const recorder = new TripRecorder();
  recorder.reset({ x: 0, z: 0 });
  recorder.update({ x: 100, z: 100 }, 0, 0.05);
  assert.equal(recorder.snapshot().distanceMetres, 0);
});

test("invalid inputs and paused time do not change a trip", () => {
  const recorder = new TripRecorder();
  recorder.reset({ x: 0, z: 0 });
  recorder.update({ x: NaN, z: 0 }, 20, 0.1);
  recorder.update({ x: 1, z: 0 }, 20, 0);
  recorder.update({ x: 1, z: 0 }, 20, -1);
  assert.deepEqual(recorder.snapshot(), emptyTrip());
});

test("snapshots are independent copies", () => {
  const recorder = new TripRecorder();
  const snapshot = recorder.snapshot();
  snapshot.impacts = 99;
  assert.equal(recorder.snapshot().impacts, 0);
});

test("duration formatting handles minutes and hours", () => {
  assert.equal(formatTripTime(9), "00:09");
  assert.equal(formatTripTime(75), "01:15");
  assert.equal(formatTripTime(3661), "1:01:01");
  assert.equal(formatTripTime(-1), "00:00");
  assert.equal(formatTripTime(NaN), "00:00");
});
