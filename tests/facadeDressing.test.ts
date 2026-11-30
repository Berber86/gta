import test from "node:test";
import assert from "node:assert/strict";
import { planFacadeDressing } from "../src/game/architecture/facadeDressing.ts";
import { layoutFacadeWindows, usesFacadeDetail } from "../src/game/architecture/facadeWindows.ts";
import { PANEL_PROUD } from "../src/game/architecture/facadeGeometry.ts";
import { styleForBuilding, type BuildingInput } from "../src/game/architecture/design.ts";

function block(z: number, style: 2 | 3 | 0 | 1 = 2, changes: Partial<BuildingInput> = {}): BuildingInput {
  return { x: 20, z, w: 18, d: 16, h: 19.2, v: style, ...changes };
}

test("dressing hangs on modelled openings, above the shopfront", () => {
  const buildings = Array.from({ length: 12 }, (_, i) => block(-30 - i * 21));
  const dressing = planFacadeDressing(buildings);
  assert.ok(dressing.rails.length > 0, "some windows open onto a rail");
  assert.ok(dressing.planters.length > 0, "some sills carry a planter");
  assert.equal(dressing.posts.length, dressing.rails.length * 2);
  assert.equal(dressing.planting.length, dressing.planters.length);

  for (const building of buildings) {
    if (!usesFacadeDetail(building)) continue;
    const windows = layoutFacadeWindows(building, styleForBuilding(building))!;
    const mine = dressing.rails.filter((rail) => Math.abs(rail.x - (windows.faceX + windows.facing * (PANEL_PROUD + 0.05))) < 1e-6 && rail.z > windows.zStart && rail.z < windows.zEnd);
    for (const rail of mine) {
      const opening = windows.openings.find((o) => Math.abs(o.z - rail.z) < 1e-6 && Math.abs(o.y + 0.98 - rail.y) < 1e-6);
      assert.ok(opening, "every rail belongs to an opening");
      assert.ok(rail.depth <= opening.width + 0.11, "rail does not overrun its window");
      assert.ok(opening.y > 4.2, "nothing hangs over the shopfront");
    }
  }
});

test("dressing is deterministic, per style, and stays off the painted blocks", () => {
  const buildings = [block(-30), block(-52), block(-74, 3), block(-96, 3)];
  assert.deepEqual(planFacadeDressing(buildings), planFacadeDressing(buildings));
  assert.deepEqual(planFacadeDressing([]), { rails: [], posts: [], planters: [], planting: [], shutters: [], balconies: [], balconyRails: [] });
  // Deeper in the block there are no real openings to hang anything on.
  const painted = [block(-30, 2, { x: 60 })];
  assert.deepEqual(planFacadeDressing(painted), { rails: [], posts: [], planters: [], planting: [], shutters: [], balconies: [], balconyRails: [] });
  // A modern curtain wall gets neither rails nor planters.
  const modern = Array.from({ length: 6 }, (_, i) => block(-30 - i * 21, 1));
  assert.equal(planFacadeDressing(modern).rails.length, 0);

  const railLikely = planFacadeDressing(Array.from({ length: 12 }, (_, i) => block(-30 - i * 21, 3)));
  assert.ok(railLikely.rails.length > 0, "residential blocks dress their windows");
  assert.ok(railLikely.rails.length < 0.6 * 12 * 16, "not every window is dressed");
});

test("planters stand on a sill that is there", () => {
  const buildings = Array.from({ length: 20 }, (_, i) => block(-30 - i * 19));
  const dressing = planFacadeDressing(buildings);
  assert.ok(dressing.planters.length > 0);
  for (const planter of dressing.planters) {
    const held = buildings.some((building) => {
      const windows = layoutFacadeWindows(building, styleForBuilding(building));
      if (!windows || windows.rhythm.sill <= 0) return false;
      const x = windows.faceX + windows.facing * (windows.rhythm.sill + 0.16);
      if (Math.abs(planter.x - x) > 1e-6) return false;
      return windows.openings.some((opening) =>
        Math.abs(opening.z - planter.z) < 1e-6
        && Math.abs(opening.y + 0.1 - planter.y) < 1e-6
        && planter.depth <= opening.width);
    });
    assert.ok(held, "planter sits on a real sill of a real opening");
  }
});

test("shutters belong to a household, not to a window", () => {
  const buildings = Array.from({ length: 16 }, (_, i) => block(-30 - i * 20, 3));
  const dressing = planFacadeDressing(buildings);
  assert.ok(dressing.shutters.length > 0, "some residential blocks are shuttered");
  assert.equal(dressing.shutters.length % 2, 0, "shutters come in pairs");

  const byBuilding = new Map<string, typeof dressing.shutters>();
  for (const building of buildings) {
    const windows = layoutFacadeWindows(building, styleForBuilding(building))!;
    const mine = dressing.shutters.filter((shutter) => shutter.z > windows.zStart && shutter.z < windows.zEnd
      && Math.abs(shutter.x - (windows.faceX + windows.facing * (PANEL_PROUD + 0.03))) < 1e-6);
    if (!mine.length) continue;
    // One colour for the whole block.
    assert.equal(new Set(mine.map((shutter) => (shutter.tint ?? []).join("/"))).size, 1);
    // Both leaves of a pair sit outside the opening they serve.
    for (const shutter of mine) {
      const opening = windows.openings.find((o) => Math.abs(o.z - shutter.z) < o.width / 2 + 0.4 && Math.abs(o.y + o.height * 0.53 - shutter.y) < 0.4);
      assert.ok(opening, "shutter flanks a window");
      const inner = Math.abs(shutter.z - opening!.z) - shutter.depth / 2;
      assert.ok(inner >= opening!.width / 2 - 1e-6, "the shutter clears the glass");
    }
    byBuilding.set(`${building.z}`, mine);
  }
  assert.ok(byBuilding.size >= 2, "more than one block is shuttered");
  const tints = new Set([...byBuilding.values()].map((list) => (list[0].tint ?? []).join("/")));
  assert.ok(tints.size >= 2 || byBuilding.size === 1, "neighbouring households pick different paint");
});

test("balconies project under a residential window with a rail on the edge", () => {
  const buildings = Array.from({ length: 24 }, (_, i) => block(-30 - i * 19, 3));
  const dressing = planFacadeDressing(buildings);
  assert.ok(dressing.balconies.length > 0, "some flats have a balcony");
  assert.equal(dressing.balconyRails.length, dressing.balconies.length * 3, "front bar and two returns");

  for (const balcony of dressing.balconies) {
    const host = buildings.find((building) => {
      const windows = layoutFacadeWindows(building, styleForBuilding(building));
      if (!windows) return false;
      const x = windows.faceX + windows.facing * (1.15 / 2 + 0.02);
      if (Math.abs(balcony.x - x) > 1e-6) return false;
      return windows.openings.some((opening) =>
        Math.abs(opening.z - balcony.z) < 1e-6
        && Math.abs(opening.y - 0.08 - balcony.y) < 1e-6
        && opening.width + 0.25 - balcony.depth < 1e-6
        && opening.y > 6);
    });
    assert.ok(host, "balcony belongs to a real residential window");
  }
  // Rail bars sit on the three outer edges, above the slab.
  for (const rail of dressing.balconyRails) {
    assert.ok(rail.y > 4.2 && rail.y < 20, "rail is at hand height above the street");
  }
  // And only residential blocks get them.
  for (const style of [0, 1, 2, 4, 5] as const) {
    const others = Array.from({ length: 8 }, (_, i) => block(-30 - i * 21, style));
    assert.equal(planFacadeDressing(others).balconies.length, 0, `style ${style} keeps its wall flat`);
  }
});
