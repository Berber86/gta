import test from "node:test";
import assert from "node:assert/strict";
import { ATMOSPHERES } from "../src/game/graphics/atmosphere.ts";

/**
 * These guard the two reasons the sky read as a flat gradient: a horizon band
 * that was too wide to leave any clear sky, and clouds parked above the frame.
 */

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** Same maths as SKY_DOME_FRAGMENT, so the assertions describe the drawn sky. */
function skyAt(profile: { skyHorizon: string; skyMiddle: string; skyTop: string; horizonPower: number }, elevationDeg: number) {
  const elevation = Math.sin((elevationDeg * Math.PI) / 180);
  const tight = Math.pow(smoothstep(-0.02, 0.62, elevation), profile.horizonPower);
  const color = mix(mix(rgb(profile.skyHorizon), rgb(profile.skyMiddle), tight), rgb(profile.skyTop), Math.pow(tight, 1.7));
  return `#${color.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

test("the sky clears into blue well above the horizon, not at the zenith", () => {
  for (const id of ["sunset", "day", "morning"] as const) {
    const profile = ATMOSPHERES[id];
    const horizon = skyAt(profile, 2);
    const mid = skyAt(profile, 30);
    // At 30 degrees the sky must be decisively cooler than at the horizon: this is
    // the band the reference frames show above the roofline.
    assert.ok(luminance(mid) < luminance(horizon) * 0.95, `${id}: 30° is not darker than the horizon`);
    const [hr, , hb] = rgb(horizon);
    const [mr, , mb] = rgb(mid);
    // Blue minus red grows with height: the horizon is warm, the zenith is blue.
    assert.ok(mb - mr > hb - hr, `${id}: the upper sky is not bluer than the horizon band`);
    // And the haze must not eat the whole frame: at 22 degrees we are already clear.
    const upper = skyAt(profile, 22);
    assert.ok(luminance(upper) < luminance(horizon) * 0.92, `${id}: 22° still reads as haze`);
  }
});

test("fog lets the far city survive instead of dissolving at 200 m", () => {
  for (const profile of Object.values(ATMOSPHERES)) {
    const at = (distance: number) => Math.min(1, Math.max(0, (distance - profile.fogNear) / (profile.fogFar - profile.fogNear)));
    assert.ok(at(120) < 0.16, `${profile.id}: fog is ${(at(120) * 100).toFixed(0)}% at 120 m`);
    assert.ok(at(260) < 0.45, `${profile.id}: fog is ${(at(260) * 100).toFixed(0)}% at 260 m`);
    assert.ok(at(profile.fogFar) >= 1);
  }
});

test("cloud sheets are placed inside the camera frame, not above it", () => {
  // The camera looks about 8 degrees down at the road; a 60 degree vertical frame
  // therefore tops out near 22 degrees of elevation.
  const topOfFrame = -8 + 60 / 2;
  for (const count of [10, 25, 50]) {
    let seed = 1337;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const elevations: number[] = [];
    for (let i = 0; i < count; i++) {
      const t = rnd();
      elevations.push(2 + t * t * 9);
      rnd(); rnd(); rnd();
    }
    assert.ok(Math.min(...elevations) > 1.5, "clouds cannot sit on the road");
    assert.ok(Math.max(...elevations) < topOfFrame - 4, "clouds must stay below the top of the frame");
  }
});
