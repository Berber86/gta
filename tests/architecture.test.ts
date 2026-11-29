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
            // Fire escapes deliberately overhang the sidewalk like real ones, so their X setback is wider.
            const setbackX = detail.role.startsWith("fire-escape") ? 0.7 : 0.3;
            assert.ok(Math.abs(detail.x - input.x) + detail.width / 2 <= input.d / 2 + setbackX + 1e-9, detail.role);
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

test("fire escapes hang on the street wall of masonry and industrial buildings", () => {
  for (const v of [2, 4]) {
    let seen = 0;
    for (let z = -40; z > -200; z -= 13) {
      const input = fixture(v, { x: 20, z, h: 25.6, w: 12 });
      const escape = designBuilding(input).boxes.filter((box) => box.role.startsWith("fire-escape"));
      if (!escape.length) continue;
      seen += 1;
      assert.ok(escape.some((box) => box.role === "fire-escape-platform"));
      for (const part of escape) {
        assert.equal(Math.sign(part.x - input.x), -Math.sign(input.x));
        assert.ok(Math.abs(part.x - input.x) > input.d / 2);
        assert.ok(part.y > 3 && part.y < input.h);
      }
    }
    assert.ok(seen > 0, `variant ${v} should sometimes carry fire escapes`);
  }
});

test("floor detailing scales sensibly with height", () => {
  const low = fixture(2, { h: 9.6 });
  const tall = fixture(2, { h: 32 });
  assert.ok(roleCount(tall, "window-sill") > roleCount(low, "window-sill"));
  assert.ok(roleCount(tall, "masonry-band") > roleCount(low, "masonry-band"));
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
