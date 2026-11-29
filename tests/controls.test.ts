import { test } from "node:test";
import { strict as assert } from "node:assert";
import { InputManager, makeInputState } from "../src/game/controls.ts";

test("fresh input state is neutral", () => {
  assert.deepEqual(makeInputState(), {
    steer: 0,
    throttle: 0,
    brake: 0,
    left: false,
    right: false,
    gas: false,
    stop: false,
  });
});

test("press and release update the matching action", () => {
  const state = makeInputState();
  const manager = new InputManager(state);
  manager.press("gas", "key:KeyW");
  assert.equal(state.gas, true);
  assert.equal(state.stop, false);
  manager.release("gas", "key:KeyW");
  assert.equal(state.gas, false);
});

test("releasing one of two keyboard shortcuts leaves the action pressed", () => {
  const state = makeInputState();
  const manager = new InputManager(state);
  manager.press("gas", "key:KeyW");
  manager.press("gas", "key:ArrowUp");
  manager.release("gas", "key:KeyW");
  assert.equal(state.gas, true);
  manager.release("gas", "key:ArrowUp");
  assert.equal(state.gas, false);
});

test("keyboard release cannot cancel an active touch", () => {
  const state = makeInputState();
  const manager = new InputManager(state);
  manager.press("left", "touch:4");
  manager.press("left", "key:KeyA");
  manager.release("left", "key:KeyA");
  assert.equal(state.left, true);
  manager.release("left", "touch:4");
  assert.equal(state.left, false);
});

test("multiple touches can hold the same action", () => {
  const state = makeInputState();
  const manager = new InputManager(state);
  manager.press("gas", "touch:1");
  manager.press("gas", "touch:2");
  manager.release("gas", "touch:1");
  assert.equal(state.gas, true);
  manager.release("gas", "touch:2");
  assert.equal(state.gas, false);
});

test("repeated keydown does not require repeated keyup", () => {
  const state = makeInputState();
  const manager = new InputManager(state);
  manager.press("right", "key:KeyD");
  manager.press("right", "key:KeyD");
  assert.equal(manager.sources("right").length, 1);
  manager.release("right", "key:KeyD");
  assert.equal(state.right, false);
});

test("clearing a source removes it from all actions", () => {
  const state = makeInputState();
  const manager = new InputManager(state);
  manager.press("left", "controller:1");
  manager.press("gas", "controller:1");
  manager.press("gas", "key:KeyW");
  manager.clearSource("controller:1");
  assert.equal(state.left, false);
  assert.equal(state.gas, true);
});

test("prefix clearing only removes matching sources", () => {
  const state = makeInputState();
  const manager = new InputManager(state);
  manager.press("gas", "key:KeyW");
  manager.press("gas", "touch:1");
  manager.press("left", "key:KeyA");
  manager.clearPrefix("key:");
  assert.equal(state.left, false);
  assert.equal(state.gas, true);
  assert.deepEqual(manager.sources("gas"), ["touch:1"]);
});

test("clearing an empty prefix does not cancel every input", () => {
  const state = makeInputState();
  const manager = new InputManager(state);
  manager.press("gas", "touch:1");
  manager.clearPrefix("");
  assert.equal(state.gas, true);
});

test("clearing all resets digital and analogue controls", () => {
  const state = makeInputState();
  const manager = new InputManager(state);
  manager.press("left", "key:KeyA");
  manager.press("stop", "touch:2");
  state.steer = 0.5;
  state.throttle = 0.7;
  state.brake = 0.2;
  manager.clearAll();
  assert.deepEqual(state, makeInputState());
  assert.deepEqual(manager.sources("left"), []);
});

test("unknown releases and empty source presses do nothing", () => {
  const state = makeInputState();
  const manager = new InputManager(state);
  manager.release("gas", "missing");
  manager.press("gas", "");
  assert.equal(state.gas, false);
});

test("returned source lists cannot mutate internal state", () => {
  const state = makeInputState();
  const manager = new InputManager(state);
  manager.press("right", "touch:1");
  const copy = manager.sources("right") as string[];
  copy.pop();
  assert.equal(state.right, true);
  assert.deepEqual(manager.sources("right"), ["touch:1"]);
});
