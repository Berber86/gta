import test from "node:test";
import assert from "node:assert/strict";
import { paintWearPixels } from "../src/game/roadSurface/paintWear.ts";

const SIZE = 64;
const mask = paintWearPixels(SIZE, 2211);
const at = (x: number, y: number) => mask[(y * SIZE + x) * 4] / 255;

test("the paint mask is reproducible and grey", () => {
  const again = paintWearPixels(SIZE, 2211);
  assert.deepEqual(again, mask);
  const other = paintWearPixels(SIZE, 9);
  assert.notDeepEqual(other, mask, "the seed has to change the wear");
  for (let i = 0; i < mask.length; i += 4) {
    assert.equal(mask[i], mask[i + 1], "alphaMap reads green, so the mask has to be neutral");
    assert.equal(mask[i], mask[i + 2]);
    assert.equal(mask[i + 3], 255);
  }
});

test("most of a marking is painted, with chips worn through it", () => {
  let painted = 0;
  let chipped = 0;
  for (let y = SIZE / 4; y < (SIZE * 3) / 4; y++) {
    for (let x = SIZE / 4; x < (SIZE * 3) / 4; x++) {
      const value = at(x, y);
      if (value > 0.5) painted++;
      if (value < 0.2) chipped++;
    }
  }
  const total = (SIZE / 2) * (SIZE / 2);
  assert.ok(painted / total > 0.55, `only ${((painted / total) * 100).toFixed(0)}% of the paint is there`);
  assert.ok(painted / total < 0.99, "a marking with no chips at all is still a printed rectangle");
  assert.ok(chipped > total * 0.01, "the tyres never once wore through the paint");
});

test("the edges of a marking are eroded, the middle is not", () => {
  const mean = (from: number, to: number) => {
    let sum = 0;
    let count = 0;
    for (let y = 0; y < SIZE; y++) {
      for (let x = from; x < to; x++) {
        sum += at(x, y);
        count++;
      }
    }
    return sum / count;
  };
  const edge = mean(0, 2);
  const middle = mean(SIZE / 2 - 6, SIZE / 2 + 6);
  assert.ok(edge < 0.3, `the border of the mask is still solid (${edge.toFixed(2)})`);
  assert.ok(middle > edge + 0.3, `edge ${edge.toFixed(2)} is not much darker than middle ${middle.toFixed(2)}`);
});

test("the mask validates its inputs", () => {
  assert.throws(() => paintWearPixels(4), /between 8 and 512/);
  assert.throws(() => paintWearPixels(17.5), /integer/);
  assert.throws(() => paintWearPixels(SIZE, 1, { coverage: 0 }), /Coverage/);
  assert.throws(() => paintWearPixels(SIZE, 1, { chips: 2 }), /Chips/);
});
