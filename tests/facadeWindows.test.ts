import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {
  FACADE_DETAIL_MAX_X,
  STOREY,
  WINDOW_RHYTHMS,
  facadeRhythm,
  layoutFacadeWindows,
  usesFacadeDetail,
  windowRhythm,
} from "../src/game/architecture/facadeWindows.ts";
import { PANEL_PROUD, buildFacadePanel, buildWindowGlass, buildWindowTrim, windowLit } from "../src/game/architecture/facadeGeometry.ts";
import { BUILDING_STYLES, designBuilding, styleForBuilding, type BuildingInput } from "../src/game/architecture/design.ts";

const shop: BuildingInput = { x: 20, z: -50, w: 18, d: 16, h: 19.2, v: 2 };

function fixture(changes: Partial<BuildingInput> = {}): BuildingInput {
  return { ...shop, ...changes };
}

function triangles(geometry: THREE.BufferGeometry): number {
  const position = geometry.getAttribute("position");
  return position ? position.count / 3 : 0;
}

function triangleCentres(geometry: THREE.BufferGeometry): THREE.Vector3[] {
  const position = geometry.getAttribute("position");
  const centres: THREE.Vector3[] = [];
  for (let i = 0; i < position.count; i += 3) {
    const a = new THREE.Vector3().fromBufferAttribute(position, i);
    const b = new THREE.Vector3().fromBufferAttribute(position, i + 1);
    const c = new THREE.Vector3().fromBufferAttribute(position, i + 2);
    centres.push(a.add(b).add(c).multiplyScalar(1 / 3));
  }
  return centres;
}

test("every style has its own window rhythm", () => {
  const seen = new Set<string>();
  for (const style of BUILDING_STYLES) {
    const rhythm = windowRhythm(style);
    const signature = `${rhythm.width}/${rhythm.height}/${rhythm.pitch}/${rhythm.reveal}/${rhythm.mullions}`;
    assert.ok(!seen.has(signature), `${style} repeats another style's rhythm`);
    seen.add(signature);
    // A reveal has to be a real hole: 6 cm is a curtain-wall shadow gap, and
    // nothing here should be a painted rectangle on a flat wall.
    assert.ok(rhythm.reveal >= 0.06 && rhythm.reveal <= 0.24, `${style} reveal depth`);
    assert.ok(rhythm.height >= 1.5 && rhythm.height <= 2.5, `${style} opening height`);
    assert.ok(rhythm.firstSill >= 4.2, `${style} must start above the shopfront`);
  }
});

test("only the pavement frontage is worth modelled openings", () => {
  assert.ok(usesFacadeDetail(fixture({ x: 20 })));
  assert.ok(usesFacadeDetail(fixture({ x: -20 })));
  assert.equal(usesFacadeDetail(fixture({ x: FACADE_DETAIL_MAX_X + 1 })), false);
  assert.equal(usesFacadeDetail(fixture({ w: 4 })), false);
  assert.equal(usesFacadeDetail(fixture({ h: 6 })), false);
  assert.equal(usesFacadeDetail(fixture({ x: Number.NaN })), false);
});

test("the openings sit inside the facade, above the shopfront and off the corners", () => {
  for (const style of BUILDING_STYLES) {
    for (const width of [8, 12, 18, 24]) {
      const windows = layoutFacadeWindows(fixture({ w: width }), style);
      assert.ok(windows, `${style} at ${width} m`);
      const rhythm = windowRhythm(style);
      assert.ok(windows.openings.length > 0);
      let previousRow = -1;
      for (const opening of windows.openings) {
        assert.ok(opening.y >= rhythm.firstSill - 1e-9, `${style} opening below the shopfront`);
        assert.ok(opening.y + opening.height <= windows!.height, `${style} opening above the roof`);
        assert.ok(opening.z - opening.width / 2 >= windows!.zStart + 0.2, `${style} opening into the corner`);
        assert.ok(opening.z + opening.width / 2 <= windows!.zEnd - 0.2, `${style} opening into the corner`);
        previousRow = Math.max(previousRow, opening.y);
      }
      // Piers survive at every width: a style may stretch its openings, but never
      // so far that two windows share a mullion instead of a wall.
      const rowsOfOpenings = new Map<number, typeof windows.openings>();
      for (const opening of windows.openings) {
        const list = rowsOfOpenings.get(opening.y) ?? [];
        list.push(opening);
        rowsOfOpenings.set(opening.y, list);
      }
      for (const row of rowsOfOpenings.values()) {
        row.sort((a, b) => a.z - b.z);
        for (let i = 1; i < row.length; i++) {
          const gap = row[i].z - row[i].width / 2 - (row[i - 1].z + row[i - 1].width / 2);
          assert.ok(gap >= 0.4, `${style} at ${width} m leaves a ${gap.toFixed(2)} m pier`);
        }
      }
      // Storeys are on the city grid, so openings line up between neighbours.
      for (const opening of windows.openings) {
        const storey = (opening.y - rhythm.firstSill) / STOREY;
        assert.ok(Math.abs(storey - Math.round(storey)) < 1e-6, `${style} opening off the storey grid`);
      }
    }
  }
});

test("facades are symmetric and punched to the roofline", () => {
  const windows = layoutFacadeWindows(fixture({ w: 20 }), "masonry")!;
  const first = windows.openings[0];
  const row = windows.openings.filter((o) => Math.abs(o.y - first.y) < 1e-9);
  const leftPier = row[0].z - row[0].width / 2 - windows.zStart;
  const rightPier = windows.zEnd - (row[row.length - 1].z + row[row.length - 1].width / 2);
  assert.ok(Math.abs(leftPier - rightPier) < 1e-6, "end piers must match");
  const rows = new Set(windows.openings.map((o) => o.y));
  assert.equal(rows.size, 4, "a 19.2 m masonry block gets four punched storeys");
  // No blank masonry band: the top punched storey sits in the top fifth of the
  // wall, so what is left above it is a parapet rather than a missing floor.
  const top = Math.max(...windows.openings.map((o) => o.y + o.height));
  assert.ok(top >= 19.2 * 0.72, `highest opening head is only at ${top.toFixed(1)} m`);
  for (const style of BUILDING_STYLES) {
    for (const h of [12.8, 22.4, 35.2, 41.6]) {
      const tall = layoutFacadeWindows(fixture({ h }), style);
      if (!tall) continue;
      const head = Math.max(...tall.openings.map((o) => o.y + o.height));
      assert.ok(head >= h * 0.72, `${style} at ${h} m leaves bare wall above ${head.toFixed(1)} m`);
      const storeys = new Set(tall.openings.map((o) => o.y)).size;
      assert.equal(storeys, Math.floor((h - tall.rhythm.height - 0.7 - tall.rhythm.firstSill) / STOREY) + 1);
    }
  }
  assert.equal(layoutFacadeWindows(fixture({ w: 5 }), "masonry"), null);
  assert.equal(layoutFacadeWindows(fixture({ h: 7 }), "masonry"), null);
});

test("the wall panel is punched where the openings are and solid everywhere else", () => {
  for (const style of BUILDING_STYLES) {
    const windows = layoutFacadeWindows(fixture(), style)!;
    const panel = buildFacadePanel(windows, 7.2, 12.8);
    const colours = panel.getAttribute("color");
    assert.ok(colours, "panel carries vertex colours for the shared material");
    for (const centre of triangleCentres(panel)) {
      const inOpening = windows.openings.some(
        (o) =>
          Math.abs(centre.z - o.z) < o.width / 2 - 1e-4 &&
          centre.y > o.y + 1e-4 &&
          centre.y < o.y + o.height - 1e-4,
      );
      assert.equal(inOpening, false, `${style} panel covers an opening`);
      assert.ok(Math.abs(centre.x - (windows.faceX + windows.facing * PANEL_PROUD)) < 1e-6);
    }
    const glass = buildWindowGlass(windows, 7, false);
    const lit = buildWindowGlass(windows, 7, true);
    assert.equal(triangles(glass) + triangles(lit), windows.openings.length * 2, `${style} one pane per opening`);
  }
});

test("reveals are deep, sills only where the style wants them", () => {
  const masonry = layoutFacadeWindows(fixture(), "masonry")!;
  const trim = buildWindowTrim(masonry, new THREE.Color("#d8cbb2"), new THREE.Color("#3b2a24"));
  const box = new THREE.Box3().setFromBufferAttribute(trim.getAttribute("position") as THREE.BufferAttribute);
  // The reveal tube spans from the wall plane out to the panel, and the sill
  // projects past it: the whole point of the geometry is this depth.
  const tip = masonry.faceX + masonry.facing * masonry.rhythm.sill;
  const far = masonry.facing > 0 ? box.max.x : box.min.x;
  const near = masonry.facing > 0 ? box.min.x : box.max.x;
  assert.ok(Math.abs(near - masonry.faceX) < 0.03, "reveal reaches the wall plane");
  assert.ok(Math.abs(far - tip) < 0.02, `sill projects ${(far - masonry.faceX).toFixed(3)} m`);
  const modern = layoutFacadeWindows(fixture({ v: 1 }), "modern")!;
  const modernTrim = buildWindowTrim(modern, new THREE.Color("#7f8489"), new THREE.Color("#2c2e32"));
  // Per opening, a flush curtain wall carries only the shadow gap and its bars;
  // the masonry one also has a slab of stone under every window.
  const perWindow = (geo: THREE.BufferGeometry, windows: typeof masonry) => triangles(geo) / windows.openings.length;
  assert.ok(
    perWindow(modernTrim, modern) < perWindow(trim, masonry),
    "a flush curtain wall carries fewer pieces per opening than a masonry one",
  );
});

test("lit windows are stable and a minority of the wall", () => {
  const windows = layoutFacadeWindows(fixture({ w: 24, h: 25.6 }), "masonry")!;
  const lit = windows.openings.filter((opening) => windowLit(opening, 1234));
  assert.ok(lit.length > 0, "somebody has a light on");
  assert.ok(lit.length < windows.openings.length * 0.6, "not every flat is lit");
  for (const opening of windows.openings) {
    assert.equal(windowLit(opening, 1234), windowLit(opening, 1234), "deterministic per window");
  }
});

test("the style of a building decides its rhythm", () => {
  for (let variant = 0; variant < 6; variant++) {
    const style = styleForBuilding(fixture({ v: variant }));
    assert.equal(windowRhythm(style).width, WINDOW_RHYTHMS[style].width);
  }
});

test("street furniture lands on the piers, never inside an opening", () => {
  const placed: string[] = [];
  for (const variant of [2, 3]) {
    for (const side of [-1, 1] as const) {
      for (const w of [12, 18, 24, 30]) {
        for (let k = 0; k < 6; k++) {
          const input: BuildingInput = { x: side * 22, z: -60 - k * 7, w, d: 16, h: 22.4 + k, v: variant };
          const style = styleForBuilding(input);
          const windows = layoutFacadeWindows(input, style)!;
          const details = designBuilding(input).boxes.filter((item) => item.role === "ac-unit" || item.role === "ac-bracket");
          for (const unit of details) {
            placed.push(unit.role);
            const z0 = unit.z - unit.width / 2;
            const z1 = unit.z + unit.width / 2;
            const y0 = unit.y - unit.height / 2;
            const y1 = unit.y + unit.height / 2;
            for (const opening of windows.openings) {
              const overlapZ = Math.min(z1, opening.z + opening.width / 2) - Math.max(z0, opening.z - opening.width / 2);
              const overlapY = Math.min(y1, opening.y + opening.height) - Math.max(y0, opening.y);
              assert.ok(!(overlapZ > 0 && overlapY > 0), `${unit.role} overlaps a window at z=${unit.z.toFixed(2)} y=${unit.y.toFixed(2)}`);
            }
            // Hung on the pier, in front of the wall, below the sill.
            const faceX = input.x - Math.sign(input.x) * input.d / 2;
            // `width` is the projection off the wall; `depth` runs along the frontage.
            const proud = (unit.x + (unit.width / 2) * windows.facing - faceX) * windows.facing;
            assert.ok(proud > 0.2 && proud < 0.4, `${unit.role} stands ${proud.toFixed(2)} m off the wall`);
            // Hung just under a sill, not floating between storeys.
            const sills = [...new Set(windows.openings.map((opening) => opening.y))];
            assert.ok(sills.some((sill) => y1 <= sill + 1e-6 && y1 > sill - 1.2), "unit hangs under a sill");
          }
        }
      }
    }
  }
  assert.ok(placed.length >= 12, `only ${placed.length} air conditioners ended up on the avenue`);
  assert.ok(placed.includes("ac-bracket"), "units need brackets to hang from");
});

test("downspouts keep clear of the opening bays", () => {
  for (const variant of [2, 3]) {
    const input: BuildingInput = { x: 22, z: -70, w: 26, d: 16, h: 24, v: variant };
    const windows = layoutFacadeWindows(input, styleForBuilding(input))!;
    const pipes = designBuilding(input).boxes.filter((item) => item.role === "downspout");
    assert.ok(pipes.length > 0);
    const firstLeft = Math.min(...windows.openings.map((opening) => opening.z - opening.width / 2));
    const firstRight = Math.max(...windows.openings.map((opening) => opening.z + opening.width / 2));
    for (const pipe of pipes) {
      assert.ok(pipe.z - pipe.width / 2 >= firstRight || pipe.z + pipe.width / 2 <= firstLeft, "pipe runs over glass");
      assert.ok(pipe.z - pipe.width / 2 >= windows.zStart && pipe.z + pipe.width / 2 <= windows.zEnd);
    }
  }
});

test("two neighbours in the same style get different windows", () => {
  const signatures = new Set<string>();
  const base = WINDOW_RHYTHMS.masonry;
  for (let k = 0; k < 14; k++) {
    const input: BuildingInput = { x: 20, z: -40 - k * 21, w: 18, d: 16, h: 19.2, v: 2 };
    const style = styleForBuilding(input);
    const rhythm = facadeRhythm(input, style);
    // The style still owns the window: the bend stays inside a sixth.
    assert.ok(rhythm.width > base.width * 0.85 && rhythm.width < base.width * 1.15, `width ${rhythm.width}`);
    assert.ok(rhythm.height > base.height * 0.9 && rhythm.height < base.height * 1.1);
    assert.ok(rhythm.reveal >= 0.06 && rhythm.reveal <= 0.24, `reveal ${rhythm.reveal}`);
    assert.ok(rhythm.pitch > rhythm.width + 0.5, "bays keep their pier");
    assert.equal(rhythm.firstSill, base.firstSill, "the storey grid is shared with the whole street");
    assert.deepEqual(facadeRhythm(input, style), rhythm, "deterministic per building");

    const windows = layoutFacadeWindows(input, style)!;
    for (const opening of windows.openings) {
      const storey = (opening.y - windows.rhythm.firstSill) / STOREY;
      assert.ok(Math.abs(storey - Math.round(storey)) < 1e-6);
    }
    signatures.add(`${rhythm.width.toFixed(2)}/${rhythm.pitch.toFixed(2)}/${rhythm.mullions}/${rhythm.sill.toFixed(2)}`);
  }
  assert.ok(signatures.size >= 10, `only ${signatures.size} of 14 neighbours differ`);

  // And the same wall does not move when its neighbours change.
  const alone = layoutFacadeWindows(fixture({ z: -70 }), "masonry")!;
  const crowded = layoutFacadeWindows({ ...fixture({ z: -70 }), w: 18 }, "masonry")!;
  assert.deepEqual(alone.openings, crowded.openings);
});

test("walk-in shop openings cut through the ground floor of the facade panel", () => {
  const windows = layoutFacadeWindows(fixture({ w: 18 }), "masonry")!;
  const shopOpening = { zMin: -5.5, zMax: 5.5, height: 2.95 };
  const panel = buildFacadePanel(windows, 7.2, 12.8, undefined, shopOpening);
  const centres = triangleCentres(panel);
  assert.ok(centres.length > 0, "upper masonry and side piers still exist");
  for (const centre of centres) {
    const insideShopBay =
      centre.z > shopOpening.zMin + 1e-4 &&
      centre.z < shopOpening.zMax - 1e-4 &&
      centre.y < shopOpening.height - 1e-4;
    assert.equal(insideShopBay, false, `facade panel covered shop opening at z=${centre.z.toFixed(2)}, y=${centre.y.toFixed(2)}`);
  }
  assert.ok(
    centres.some((c) => c.z < shopOpening.zMin && c.y < 1.5),
    "left masonry pier still reaches the sidewalk",
  );
  assert.ok(
    centres.some((c) => c.y > shopOpening.height && c.y < windows.rhythm.firstSill),
    "masonry band above the shopfront fascia stays intact",
  );
  panel.dispose();
});
