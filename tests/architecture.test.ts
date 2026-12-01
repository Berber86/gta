import test from "node:test";
import { FACADE_PATTERNS, facadePattern } from "../src/game/architecture/facadePatterns.ts";
import assert from "node:assert/strict";
import {
  batchArchitecture,
  buildingSeed,
  BUILDING_STYLES,
  designBuilding,
  styleForBuilding,
  usesOriginalRoof,
  type BuildingInput,
} from "../src/game/architecture/design.ts";

const building: BuildingInput = { x: 20, z: -50, w: 20, d: 17.4, h: 25.6, v: 0 };

function fixture(variant: number, changes: Partial<BuildingInput> = {}): BuildingInput {
  return { ...building, v: variant, ...changes };
}

function roleCount(input: BuildingInput, role: string): number {
  return designBuilding(input).boxes.filter((detail) => detail.role === role).length;
}

test("each facade palette has a coherent architectural style", () => {
  assert.deepEqual(BUILDING_STYLES, ["civic", "modern", "masonry", "residential", "industrial", "art-deco"]);
  for (let v = 0; v < 6; v++) {
    assert.equal(styleForBuilding(fixture(v)), BUILDING_STYLES[v]);
    assert.equal(styleForBuilding(fixture(v + 6)), BUILDING_STYLES[v]);
  }
});

test("building designs are stable and independent of generation order", () => {
  const first = fixture(2, { x: -23, z: -250 });
  const second = fixture(5, { x: 45, z: -300 });
  const reference = designBuilding(first);
  designBuilding(second);
  assert.deepEqual(designBuilding(first), reference);
  assert.equal(buildingSeed(first), buildingSeed({ ...first }));
  assert.notEqual(buildingSeed(first), buildingSeed({ ...first, z: first.z - 1 }));
});

test("all architectural styles make distinct, identifiable details", () => {
  const signatures = ["civic-pilaster", "glazed-bay", "chimney", "residential-penthouse", "industrial-column", "deco-setback"];
  for (let v = 0; v < signatures.length; v++) {
    const design = designBuilding(fixture(v));
    assert.ok(design.boxes.length > 4, `style ${design.style} should contain details`);
    assert.ok(roleCount(fixture(v), signatures[v]) > 0, `style ${design.style} is missing ${signatures[v]}`);
    assert.ok(design.top > building.h);
  }
});

test("details are finite, positive and stay within the building plot", () => {
  for (const side of [-1, 1]) {
    for (let variant = 0; variant < 6; variant++) {
      for (const width of [6, 10, 20, 23]) {
        for (const height of [6.4, 12.8, 25.6, 38.4]) {
          const input = fixture(variant, { x: side * 21, w: width, h: height });
          const design = designBuilding(input);
          for (const detail of design.boxes) {
            assert.ok([detail.x, detail.y, detail.z, detail.width, detail.height, detail.depth].every(Number.isFinite));
            assert.ok(detail.width > 0 && detail.height > 0 && detail.depth > 0);
            // Small surface projections can extend beyond the wall, but remain in the plot setback.
            assert.ok(Math.abs(detail.x - input.x) + detail.width / 2 <= input.d / 2 + 0.3 + 1e-9, detail.role);
            assert.ok(Math.abs(detail.z - input.z) + detail.depth / 2 <= input.w / 2 + 0.3 + 1e-9, detail.role);
            assert.ok(detail.y - detail.height / 2 >= 0, detail.role);
            assert.ok(detail.y + detail.height / 2 <= design.top + 1e-9, detail.role);
          }
        }
      }
    }
  }
});

test("details face the street on either side of an avenue", () => {
  for (const x of [-20, 20]) {
    const input = fixture(4, { x });
    const columns = designBuilding(input).boxes.filter((box) => box.role === "industrial-column");
    assert.ok(columns.length >= 2);
    for (const column of columns) {
      assert.equal(Math.sign(column.x - x), -Math.sign(x));
      assert.ok(Math.abs(column.x - x) > input.d / 2);
    }
  }
});

test("floor detailing scales sensibly with height", () => {
  // Rear-row masonry: no modelled openings, so the painted sills carry the floors.
  const low = fixture(2, { h: 9.6, x: 46 });
  const tall = fixture(2, { h: 32, x: 46 });
  assert.ok(roleCount(tall, "window-sill") > roleCount(low, "window-sill"));
  assert.ok(roleCount(tall, "masonry-band") > roleCount(low, "masonry-band"));
});

test("street-wall masonry hands its sills to the modelled openings", () => {
  // The pavement buildings are punched through in geometry; a painted sill would
  // sit a few centimetres off the stone one under every window.
  for (const x of [-20, 20]) {
    assert.equal(roleCount(fixture(2, { x }), "window-sill"), 0);
  }
  assert.ok(roleCount(fixture(2, { x: 46 }), "window-sill") > 0);
});

test("facade piers scale with building width", () => {
  const narrow = fixture(0, { w: 7 });
  const wide = fixture(0, { w: 22 });
  assert.ok(roleCount(wide, "civic-pilaster") > roleCount(narrow, "civic-pilaster"));
});

test("small or malformed masses do not create invalid geometry", () => {
  for (const changes of [
    { h: 0 },
    { w: 3 },
    { d: 3 },
    { x: NaN },
    { z: Infinity },
    { h: NaN },
  ]) {
    const result = designBuilding(fixture(0, changes));
    assert.deepEqual(result.boxes, []);
    assert.ok(Number.isFinite(result.top));
  }
});

test("only masonry retains the generic roof machinery", () => {
  for (let v = 0; v < 6; v++) {
    assert.equal(usesOriginalRoof(fixture(v)), v === 2);
  }
});

test("batches preserve every detail, grouping by material and section", () => {
  const inputs = [fixture(0), fixture(1, { z: -55 }), fixture(3, { z: -250 })];
  const batches = batchArchitecture(inputs);
  const expected = inputs.flatMap((input) => designBuilding(input).boxes);
  const actual = batches.flatMap((batch) => batch.boxes);
  assert.equal(actual.length, expected.length);
  for (const batch of batches) {
    assert.ok(batch.boxes.length > 0);
    assert.ok(batch.boxes.every((box) => box.material === batch.material));
    assert.equal(batch.key, `${batch.section}:${batch.material}`);
  }
  const serialized = (items: typeof actual) => items.map((item) => JSON.stringify(item)).sort();
  assert.deepEqual(serialized(actual), serialized(expected));
  assert.ok(new Set(batches.map((batch) => batch.section)).size >= 2);
});

test("batch generation is stable and rejects invalid section sizes", () => {
  const inputs = [fixture(5), fixture(3, { x: -25, z: -140 })];
  assert.deepEqual(batchArchitecture(inputs), batchArchitecture(inputs));
  assert.deepEqual(batchArchitecture([]), []);
  assert.throws(() => batchArchitecture(inputs, 0));
  assert.throws(() => batchArchitecture(inputs, NaN));
  assert.throws(() => batchArchitecture(inputs, Infinity));
});

test("existing street-facing details start above the shop floor", () => {
  for (let variant = 0; variant < 6; variant++) {
    for (const detail of designBuilding(fixture(variant)).boxes) {
      if (detail.role.includes("pier") || detail.role.includes("mullion") || detail.role.includes("column")) {
        assert.ok(detail.y - detail.height / 2 >= 3.4, detail.role);
      }
    }
  }
});


test("facade patterns provide distinct proportions without overlapping adjacent windows", () => {
  assert.equal(FACADE_PATTERNS.length, 6);
  assert.equal(new Set(FACADE_PATTERNS.map((pattern) => pattern.masonry)).size, 6);
  for (let variant = 0; variant < FACADE_PATTERNS.length; variant++) {
    const pattern = facadePattern(variant);
    assert.ok(pattern.windowWidth > 0 && pattern.windowWidth <= 0.4);
    assert.ok(pattern.windowHeight > 0 && pattern.windowHeight < 1);
    assert.ok(pattern.bays >= 2 && pattern.bays <= 3);
    assert.equal(facadePattern(variant + 6), pattern);
  }
  assert.equal(facadePattern(NaN), FACADE_PATTERNS[0]);
});

test("masonry and residential facades include wall relief such as downspouts and coping", () => {
  const masonryRoles = new Set(designBuilding(fixture(2, { w: 14, h: 18 })).boxes.map((box) => box.role));
  assert.ok(masonryRoles.has("downspout"));

  const residentialRoles = new Set(designBuilding(fixture(3, { w: 14, h: 18 })).boxes.map((box) => box.role));
  assert.ok(residentialRoles.has("downspout"));
  assert.ok(residentialRoles.has("residential-coping"));

  for (const variant of [2, 3]) {
    for (let z = 0; z < 6; z++) {
      const roles = new Set(designBuilding(fixture(variant, { w: 14, h: 22, z: -40 - z * 19 })).boxes.map((box) => box.role));
      assert.ok(roles.has("downspout"));
    }
  }
});

test("blocks of the same style are not copies of each other", () => {
  const signatures = new Set<string>();
  for (let k = 0; k < 10; k++) {
    const input = fixture(2, { z: -40 - k * 23, w: 18, h: 19.2 });
    const design = designBuilding(input);
    // Compare shapes only: the position of the block must not be what differs.
    const shape = design.boxes
      .map((box) => `${box.role}:${box.height.toFixed(1)}:${box.depth.toFixed(1)}`)
      .sort()
      .join("|");
    signatures.add(shape);
  }
  assert.ok(signatures.size >= 8, `only ${signatures.size} of 10 masonry blocks look different`);

  // The roof line of a residential block is individual too: cornice, coping and
  // penthouse are all bent by the building's own seed.
  const cornices = new Set<number>();
  for (let k = 0; k < 8; k++) {
    const input = fixture(3, { z: -40 - k * 27, w: 18, h: 19.2 });
    const cornice = designBuilding(input).boxes.find((box) => box.role === "residential-cornice");
    assert.ok(cornice);
    cornices.add(Number(cornice.height.toFixed(2)));
  }
  assert.ok(cornices.size >= 5, `only ${cornices.size} different cornice depths in 8 blocks`);
});

test("ornaments of one building share its stone tone, neighbours do not", () => {
  const tints = new Set<string>();
  for (let k = 0; k < 6; k++) {
    const design = designBuilding(fixture(2, { z: -40 - k * 26 }));
    const shared = new Set(design.boxes.map((box) => (box.tint ?? [0, 0, 0]).map((c) => c.toFixed(4)).join("/")));
    assert.equal(shared.size, 1, "one tint per building");
    const [r, g, b] = design.boxes[0].tint!;
    for (const channel of [r, g, b]) assert.ok(channel > 0.78 && channel < 1.22, `tint ${channel}`);
    tints.add([r, g, b].map((c) => c.toFixed(3)).join("/"));
  }
  assert.ok(tints.size >= 4, `only ${tints.size} of 6 neighbouring blocks share a tone`);
});

test("blocks off the shopfront line get a real front door and ground windows", () => {
  for (const variant of [0, 1, 2, 3, 4, 5]) {
    const input = fixture(variant, { x: 40, z: -64, w: 20, h: 19.2 });
    const design = designBuilding(input);
    const role = (name: string) => design.boxes.filter((box) => box.role === name);
    const doors = role("entrance-door");
    assert.equal(doors.length, 1, `${design.style} needs one front door`);
    assert.equal(role("entrance-step").length, 1);
    assert.equal(role("entrance-head").length, 1);
    assert.equal(role("entrance-jamb").length, 2, "entrance needs left and right dressed jambs");
    assert.equal(role("entrance-transom").length, 1, "entrance needs glazed transom");
    const [door] = doors;
    assert.ok(door.y - door.height / 2 >= 0, "door stands on the pavement");
    assert.ok(Math.abs(door.z - input.z) + door.depth / 2 <= input.w / 2, "door fits the frontage");
    assert.ok(door.height > 2 && door.height < 2.6, "a door is person height");
    // The ground floor is glazed, not blank: at least one window to each side
    // unless the frontage is too narrow for it.
    for (const window of role("ground-window")) {
      assert.ok(window.y + window.height / 2 < 4.2, "ground glazing stays under the first sill");
      assert.ok(Math.abs(window.z - door.z) > door.depth / 2 + window.depth / 2, "glazing clears the door");
    }
    assert.ok(role("ground-sill").length === role("ground-window").length);
    assert.ok(role("ground-mullion").length === role("ground-window").length);
  }
  // A building on the shopfront line keeps its storefront and gets no second door.
  const shopfront = designBuilding(fixture(2, { x: 20 }));
  assert.equal(shopfront.boxes.filter((box) => box.role === "entrance-door").length, 0);
});
