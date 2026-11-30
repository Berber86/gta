import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createBuildingLots, PLAZA_SITES } from "../src/game/composition/districts.ts";
import { inWorldScopeXZ, halfWidthForScope } from "../src/game/world.ts";

/**
 * The HUD's top row is markup and CSS, not game state, so it is checked as
 * markup: the shape of the row is what kept breaking on a phone, and rendering
 * it needs a WebGL context the tests do not have.
 */

const hud = readFileSync(new URL("../src/game/HUD.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");

test("the top row is a map and one dashboard block, not three loose chips", () => {
  const row = hud.slice(hud.indexOf('className="game-hud__top"'), hud.indexOf("<NavigationBanner />"));
  assert.ok(row.includes("<MiniMap />"), "the map left the top row");
  // The buttons and the status card live inside one wrapper, so they keep the
  // same width and right edge and can be pushed onto a second line as a unit.
  const dash = row.slice(row.indexOf('className="game-hud__dash"'));
  assert.ok(dash.includes("game-hud-actions"), "the buttons left the dashboard");
  assert.ok(dash.includes("<StatusCard"), "the status card left the dashboard");
  assert.ok(row.indexOf("game-hud__dash") < row.indexOf("<StatusCard"), "the card is outside the block");
});

test("the dashboard is a right-aligned column that wraps under the map", () => {
  const top = css.slice(css.indexOf(".game-hud__top {"), css.indexOf(".hud-card {"));
  assert.ok(/flex-wrap:\s*wrap/.test(top), "the row cannot wrap, so a phone squeezes the map");
  const dash = top.slice(top.indexOf(".game-hud__dash {"));
  assert.ok(/flex-direction:\s*column/.test(dash), "the dashboard is a row");
  assert.ok(/align-items:\s*flex-end/.test(dash), "the dashboard is not right-aligned");
  assert.ok(/margin-left:\s*auto/.test(dash), "the dashboard is not pushed to the edge");
  // The map is a fixed size and must not be squeezed by the dashboard.
  assert.ok(/\.game-hud__top > \.hud-card--map[\s\S]*?flex:\s*0 0 auto/.test(top), "the map can shrink");
});

test("the frame counter is optional and shares the button row", () => {
  const actions = hud.slice(hud.indexOf('className="game-hud-actions"'), hud.indexOf("<StatusCard"));
  assert.ok(actions.includes("<FpsCounter />"), "the counter left the button row");
  const counter = hud.slice(hud.indexOf("function FpsCounter"), hud.indexOf("const WORLD_SCOPE_CHOICES"));
  assert.ok(counter.includes("preferences.showFps"), "the counter ignores the setting");
  assert.ok(counter.includes("if (!show) return null;"), "the counter always draws");
});

test("the minimap draws the buildings, not only the roads", () => {
  const map = hud.slice(hud.indexOf("function MiniMap"), hud.indexOf("function FpsCounter"));
  assert.ok(map.includes("createBuildingLots"), "the map has no building outlines");
  assert.ok(map.includes("inWorldScopeXZ"), "the map draws buildings outside the chosen world");
  // Lots come from the same generator as the city, so a new block shows up on
  // the map without a second list to keep in sync.
  assert.ok(!/const blocks = \[\]/.test(map), "the blocks are a hand-written list");
  // And they are drawn before the roads, so the streets lie over the blocks
  // rather than disappearing under them.
  const blocksAt = map.indexOf("blocks.map");
  assert.ok(blocksAt > 0, "the map lost its blocks");
  const roadRects = map.slice(blocksAt).search(/sideStreets\.map|crossStreets\.map|halfWidth \* 2/);
  assert.ok(roadRects > 0, "the map lost its roads");
});

test("the lots the map draws are the lots the city builds", () => {
  const lots = createBuildingLots();
  assert.ok(lots.length > 100, `only ${lots.length} lots to draw`);
  // Every lot is inside the full city, and the district view drops the rest.
  const district = lots.filter((lot) => inWorldScopeXZ(lot.x, lot.z, "district"));
  const full = lots.filter((lot) => inWorldScopeXZ(lot.x, lot.z, "full"));
  assert.ok(district.length < full.length, "the district view draws the whole city");
  assert.ok(full.length === lots.length, "the full view drops buildings");
  for (const lot of lots) {
    assert.ok(Number.isFinite(lot.x) && Number.isFinite(lot.z), "a lot has no position");
    assert.ok(lot.w > 0 && lot.d > 0, "a lot has no footprint");
  }
  // The map filters with the same rule as the world, so a plaza that is not
  // part of the chosen view is not pinned on it either.
  for (const site of PLAZA_SITES) {
    const shown = inWorldScopeXZ(site.x, site.z, "district", 0, 0);
    assert.equal(shown, Math.abs(site.x) <= halfWidthForScope("district") && inWorldScopeXZ(site.x, site.z, "district"), `${site.name} is filtered twice`);
  }
});
