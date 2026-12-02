import test from "node:test";
import assert from "node:assert/strict";
import {
  cellVisible,
  INITIAL_STREAM_STATE,
  nextStreamState,
  type StreamState,
} from "../src/game/performance/cullingRules.ts";

test("cellVisible accepts a cell the camera is inside", () => {
  assert.equal(cellVisible(0, 0, 100, 10, -30, 50), true);
});

test("cellVisible rejects a cell whose nearest edge is past the range", () => {
  assert.equal(cellVisible(0, 0, 100, 0, 400, 200), false);
  assert.equal(cellVisible(0, 0, 100, 0, 250, 200), true);
});

test("cellVisible measures diagonal cells by their nearest corner", () => {
  // 400x400 cell centred on the origin; camera at (300, 300): nearest point is
  // (200, 200), ~141.4 m away — the cell centre would read as ~424 m.
  assert.equal(cellVisible(0, 0, 200, 300, 300, 141.5), true);
  assert.equal(cellVisible(0, 0, 200, 300, 300, 141), false);
});

test("cellVisible rejects invalid input", () => {
  assert.equal(cellVisible(0, 0, 100, 0, 0, Number.NaN), false);
  assert.equal(cellVisible(0, 0, 100, 0, 0, 0), false);
  assert.equal(cellVisible(Number.NaN, 0, 100, 0, 0, 50), false);
});

test("visible keeps the subtree mounted and clears the hidden timer", () => {
  const mounted: StreamState = { mounted: true, hiddenFor: 0 };
  assert.deepEqual(nextStreamState(mounted, true, 1 / 60, 1.25), mounted);
  const partiallyHidden = nextStreamState({ mounted: true, hiddenFor: 0.9 }, true, 1 / 60, 1.25);
  assert.deepEqual(partiallyHidden, { mounted: true, hiddenFor: 0 });
});

test("unmount only happens after the full hysteresis elapses", () => {
  let state = INITIAL_STREAM_STATE;
  for (let i = 0; i < 74; i += 1) state = nextStreamState(state, false, 1 / 60, 1.25);
  assert.equal(state.mounted, true);
  state = nextStreamState(state, false, 1 / 60, 1.25);
  assert.equal(state.mounted, false);
  assert.equal(state.hiddenFor, 0);
});

test("an unmounted section stays unmounted while hidden and remounts on re-entry", () => {
  const unmounted: StreamState = { mounted: false, hiddenFor: 0 };
  assert.deepEqual(nextStreamState(unmounted, false, 1 / 60, 1.25), unmounted);
  assert.deepEqual(nextStreamState(unmounted, true, 0, 1.25), { mounted: true, hiddenFor: 0 });
});

test("non-finite deltas from tab throttling never unmount instantly", () => {
  const mounted: StreamState = { mounted: true, hiddenFor: 0 };
  assert.deepEqual(nextStreamState(mounted, false, Number.NaN, 1.25), mounted);
  assert.equal(nextStreamState(mounted, false, Number.POSITIVE_INFINITY, 1.25).mounted, true);
});

test("initial streaming state is mounted so the first frame renders with content", () => {
  assert.deepEqual(INITIAL_STREAM_STATE, { mounted: true, hiddenFor: 0 });
});
