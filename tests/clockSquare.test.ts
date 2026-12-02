import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {
  buildClockSquareArchitecture,
  buildClockSquareVegetation,
  CLOCK_SQUARE_LIGHT_POOLS,
  createClockDialTextures,
  createClockSquareCourtTextures,
} from "../src/game/composition/clockSquareGeometry.ts";
import { PLAZA_SITES } from "../src/game/composition/districts.ts";
import { createPigeons } from "../src/game/cityLife/pigeons.ts";
import { groundHeightAt, isWalkable } from "../src/game/player/walkable.ts";

test("Clock Square merged architectural meshes have finite attributes and landmark proportions", () => {
  const arch = buildClockSquareArchitecture();
  const keys = Object.keys(arch) as Array<keyof typeof arch>;
  assert.equal(keys.length, 10);

  for (const key of keys) {
    const geo = arch[key];
    const pos = geo.getAttribute("position");
    const norm = geo.getAttribute("normal");
    const uv = geo.getAttribute("uv");
    assert.ok(pos && pos.count >= 12, `${key} should have non-trivial geometry`);
    assert.ok(norm && norm.count === pos.count, `${key} should have matching normals`);
    assert.ok(uv && uv.count === pos.count, `${key} should have matching UVs`);
    for (let i = 0; i < pos.count; i++) {
      assert.ok(
        Number.isFinite(pos.getX(i)) &&
          Number.isFinite(pos.getY(i)) &&
          Number.isFinite(pos.getZ(i)),
        `${key} vertex ${i} must be finite`,
      );
    }
  }

  // Bronze spire weathervane crowns the campanile around ~29.6m
  arch.bronze.computeBoundingBox();
  const bronzeBox = arch.bronze.boundingBox!;
  assert.ok(bronzeBox.max.y > 29.3 && bronzeBox.max.y < 30.2);

  // Limestone masonry spans from Western Belvedere (-11.8m) to East Boulevard Ramp (+14.3m)
  arch.limestone.computeBoundingBox();
  const stoneBox = arch.limestone.boundingBox!;
  assert.ok(stoneBox.min.x < -11.4 && stoneBox.max.x > 14.0);
  assert.ok(stoneBox.min.z < -15.5 && stoneBox.max.z > 15.5);

  assert.ok(CLOCK_SQUARE_LIGHT_POOLS.length >= 10);
  Object.values(arch).forEach((g) => g.dispose());
});

test("Clock Square vegetation scales across quality tiers and stays clear of neighbouring lots", () => {
  const low = buildClockSquareVegetation("low");
  const high = buildClockSquareVegetation("high");

  const lowFronds = low.palmFronds.getAttribute("position").count;
  const highFronds = high.palmFronds.getAttribute("position").count;
  assert.ok(highFronds > lowFronds, "high tier should build higher-detail palm fronds than low tier");

  // Palm crowns carry vertex colors and stay clear of North/South buildings (|z| < 16.5m)
  assert.ok(high.palmCrowns.getAttribute("color"), "palm crowns must retain vertex colors");
  high.palmFronds.computeBoundingBox();
  const frondBox = high.palmFronds.boundingBox!;
  assert.ok(frondBox.max.y > 12.5, "framing corner palms should rise above 12.5m");
  assert.ok(
    frondBox.min.z > -16.6 && frondBox.max.z < 16.5,
    "corner palm fronds must not clip into north or south buildings",
  );

  Object.values(low).forEach((g) => g.dispose());
  Object.values(high).forEach((g) => g.dispose());
});

test("Clock Square court mosaic and backlit Roman clock dial textures use sRGB flipY maps", () => {
  const court = createClockSquareCourtTextures(false);
  assert.equal(court.map.colorSpace, THREE.SRGBColorSpace);
  assert.equal(court.map.flipY, true);
  assert.equal(court.normalMap.flipY, true);
  assert.equal(court.roughnessMap.flipY, true);

  const dial = createClockDialTextures();
  assert.equal(dial.map.colorSpace, THREE.SRGBColorSpace);
  assert.equal(dial.map.flipY, true);
  assert.equal(dial.emissiveMap.flipY, true);

  // Verify center of dial glows warmly while outer bezel rim has low emission
  const emData = dial.emissiveMap.image.data as Uint8Array;
  const S = dial.emissiveMap.image.width;
  const innerIdx = (Math.floor(S * 0.35) * S + Math.floor(S * 0.5)) * 4;
  const rimIdx = (Math.floor(S * 0.01) * S + Math.floor(S * 0.5)) * 4;
  assert.ok(emData[innerIdx] > 160, "inner milk-glass dial should emit warm backlight");
  assert.ok(emData[rimIdx] < 40, "outer bezel rim should remain dark at night");

  court.map.dispose();
  court.normalMap.dispose();
  court.roughnessMap.dispose();
  dial.map.dispose();
  dial.emissiveMap.dispose();
});

test("Clock Square boulevard ramp, promenade walkability, obstacles, and pigeon clearings align", () => {
  const clock = PLAZA_SITES.find((p) => p.id === "clock")!;
  assert.ok(clock);

  // Smooth elevation ramp from plaza (x = -13.5 -> 0.035m) up to boulevard sidewalk (x = -11.3 -> 0.15m)
  const hPlaza = groundHeightAt(-13.6, clock.z);
  const hMidRamp = groundHeightAt(-12.4, clock.z);
  const hSidewalk = groundHeightAt(-11.2, clock.z);
  assert.equal(hPlaza, 0.035);
  assert.equal(hSidewalk, 0.15);
  assert.ok(hMidRamp > 0.07 && hMidRamp < 0.12, `expected smooth mid-ramp height, got ${hMidRamp}`);

  // Solid architectural features block walkability
  assert.equal(isWalkable(clock.x, clock.z, undefined, null, "district"), false, "Clock Tower podium");
  assert.equal(isWalkable(clock.x - 9.35, clock.z, undefined, null, "district"), false, "Western fountain basin");
  assert.equal(isWalkable(clock.x + 8.45, clock.z + 11.15, undefined, null, "district"), false, "Espresso kiosk");
  assert.equal(isWalkable(clock.x + 8.8, clock.z + 12.2, undefined, null, "district"), false, "Corner palm planter");

  // Grand boulevard promenade & compass-rose circular walkway remain wide open
  assert.equal(isWalkable(clock.x + 8, clock.z, undefined, null, "district"), true);
  assert.equal(isWalkable(clock.x + 12.4, clock.z, undefined, null, "district"), true, "Boulevard threshold ramp");
  assert.equal(isWalkable(clock.x, clock.z + 6.5, undefined, null, "district"), true);
  assert.equal(isWalkable(clock.x - 5.2, clock.z, undefined, null, "district"), true);

  // Every pigeon spawned on Clock Square stands on clear walkable paving
  const districtBirds = createPigeons(31, "district").filter(
    (b) => Math.abs(b.x - clock.x) <= clock.width / 2 && Math.abs(b.z - clock.z) <= clock.length / 2,
  );
  assert.ok(districtBirds.length >= 4);
  for (const bird of districtBirds) {
    assert.equal(
      isWalkable(bird.x, bird.z, 0.15, null, "district"),
      true,
      `Clock Square pigeon at (${bird.x.toFixed(2)}, ${bird.z.toFixed(2)}) must stand on open paving`,
    );
  }
});
