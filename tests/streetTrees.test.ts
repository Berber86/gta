import test from "node:test";
import assert from "node:assert/strict";
import { streetTreeFits, streetTrees, TREE_OFFSET, TREE_PAD } from "../src/game/composition/streetTrees.ts";
import { createBuildingLots } from "../src/game/composition/districts.ts";
import { CROSS_HALF, CROSS_STREETS, ROAD_END, ROAD_START } from "../src/game/world.ts";
import { PAVEMENT_FAR, PAVEMENT_NEAR } from "../src/game/composition/lotSurfaces.ts";

const lots = createBuildingLots();
const trees = streetTrees(77);

test("street trees never stand inside a building", () => {
  assert.ok(trees.length > 10, `expected a tree row, got ${trees.length}`);
  for (const tree of trees) {
    assert.ok(
      streetTreeFits(lots, tree.x, tree.z),
      `tree at x ${tree.x} z ${tree.z} grows out of a lot`,
    );
  }
});

test("street trees stand on the pavement, clear of road and crosswalks", () => {
  for (const tree of trees) {
    const avenue = tree.side > 0 ? tree.x - TREE_OFFSET : tree.x + TREE_OFFSET;
    assert.ok([-78, 0, 78].includes(avenue), `tree x ${tree.x} is not on an avenue pavement`);
    assert.equal(TREE_OFFSET, (PAVEMENT_NEAR + PAVEMENT_FAR) / 2);
    for (const cross of CROSS_STREETS) {
      assert.ok(
        Math.abs(tree.z - cross) >= CROSS_HALF + TREE_PAD,
        `tree z ${tree.z} sits on the crosswalk at ${cross}`,
      );
    }
    assert.ok(tree.z > ROAD_END && tree.z < ROAD_START);
  }
});

test("the tree row is deterministic and well spaced", () => {
  assert.deepEqual(streetTrees(77), trees);
  // The slot grid is fixed, so a different seed moves the sides and sizes, not the z list.
  assert.notDeepEqual(streetTrees(12).map((t) => [t.x, t.s]), trees.map((t) => [t.x, t.s]));
  for (let i = 0; i < trees.length; i += 1) {
    for (let j = i + 1; j < trees.length; j += 1) {
      const a = trees[i];
      const b = trees[j];
      assert.ok(
        Math.abs(a.x - b.x) > 2 || Math.abs(a.z - b.z) > 2,
        `trees ${i} and ${j} are stacked on each other`,
      );
    }
  }
});
