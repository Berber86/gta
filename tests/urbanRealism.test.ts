import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {
  formatLicensePlateCode,
  getCarBody,
  getCarGlass,
  getCarTrim,
  getLicensePlateTexture,
  getVehicleDimensions,
  type VehicleBodyClass,
} from "../src/game/carGeometry.ts";
import {
  createCourtyardFenceLayout,
  createPaintedCurbZones,
  createRoadStudLayout,
  createSculptedHydrantGeometry,
  createSlattedBinGeometry,
  createTowerCraneGeometry,
  createTowerCranePlacements,
  createUtilityGridLayout,
  createUtilityPoleGeometry,
  createWroughtIronFenceUnitGeometry,
} from "../src/game/graphics/urbanRealism.ts";
import { createHeroEyesGeometry, createHeroHeadGeometry } from "../src/game/hero/heroGeometry.ts";
import { createHeroTextures } from "../src/game/hero/heroTextures.ts";
import { CROSS_HALF, CROSS_STREETS, SIDE_STREETS } from "../src/game/world.ts";

function assertValidGeometry(geo: THREE.BufferGeometry, label: string, minVerts = 24) {
  const pos = geo.getAttribute("position");
  const norm = geo.getAttribute("normal");
  assert.ok(pos && pos.count >= minVerts, `${label}: expected >= ${minVerts} verts, got ${pos?.count}`);
  assert.ok(norm && norm.count === pos.count, `${label}: missing matching normals`);
  for (let i = 0; i < pos.count; i++) {
    assert.ok(
      Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)),
      `${label}: non-finite position at vertex ${i}`,
    );
  }
}

test("all three vehicle classes (sedan, suv, coupe) have distinct silhouettes and flush shutlines", () => {
  const classes: VehicleBodyClass[] = ["sedan", "suv", "coupe"];
  const heights: Record<VehicleBodyClass, number> = { sedan: 0, suv: 0, coupe: 0 };
  const lengths: Record<VehicleBodyClass, number> = { sedan: 0, suv: 0, coupe: 0 };

  for (const variant of classes) {
    const body = getCarBody(variant);
    const glass = getCarGlass(variant);
    const trim = getCarTrim(variant);
    const dims = getVehicleDimensions(variant);

    assertValidGeometry(body, `body:${variant}`, 200);
    assertValidGeometry(glass, `glass:${variant}`, 60);
    assertValidGeometry(trim, `trim:${variant}`, 24);

    body.computeBoundingBox();
    glass.computeBoundingBox();
    trim.computeBoundingBox();
    const bBox = body.boundingBox!;
    const gBox = glass.boundingBox!;
    const tBox = trim.boundingBox!;

    heights[variant] = Math.max(bBox.max.y, gBox.max.y);
    lengths[variant] = bBox.max.z - bBox.min.z;

    // Shutlines sit proud of the body flank by a few millimetres without floating
    assert.ok(tBox.max.x > bBox.max.x, `${variant}: trim must sit outside body flank`);
    assert.ok(tBox.max.x - bBox.max.x < 0.025, `${variant}: trim floats too far off flank`);
    assert.equal( dims.wheelPositions.length, 4);
  }

  // SUV is noticeably taller and longer than sedan; coupe has lower sportier roofline than sedan
  assert.ok(heights.suv > heights.sedan + 0.25, `SUV (${heights.suv}) should be taller than sedan (${heights.sedan})`);
  assert.ok(lengths.suv > lengths.sedan + 0.2, `SUV (${lengths.suv}) should be longer than sedan (${lengths.sedan})`);
  assert.ok(heights.coupe < heights.sedan - 0.04, `Coupe (${heights.coupe}) should sit lower than sedan (${heights.sedan})`);
});

test("license plate generator formats authentic codes and creates valid sRGB textures", () => {
  const codeA = formatLicensePlateCode(47);
  const codeB = formatLicensePlateCode(112);
  assert.match(codeA, /^[0-9]{2}[A-Z]{3}[0-9]{3}$/);
  assert.match(codeB, /^[0-9]{2}[A-Z]{3}[0-9]{3}$/);
  assert.notEqual(codeA, codeB);

  const tex = getLicensePlateTexture(7);
  assert.ok(tex instanceof THREE.Texture);
  assert.equal(tex.colorSpace, THREE.SRGBColorSpace);
});

test("sculpted street props (fire hydrants, slatted bins, wrought-iron fences) are grounded high-detail 3D meshes", () => {
  const hydrant = createSculptedHydrantGeometry();
  const bin = createSlattedBinGeometry();
  const fence = createWroughtIronFenceUnitGeometry();

  assertValidGeometry(hydrant, "hydrant", 400);
  assertValidGeometry(bin, "slattedBin", 400);
  assertValidGeometry(fence, "wroughtIronFence", 300);

  hydrant.computeBoundingBox();
  bin.computeBoundingBox();
  fence.computeBoundingBox();

  assert.ok(Math.abs(hydrant.boundingBox!.min.y) < 0.02);
  assert.ok(hydrant.boundingBox!.max.y > 0.8 && hydrant.boundingBox!.max.y < 1.0);
  assert.ok(Math.abs(bin.boundingBox!.min.y) < 0.02);
  assert.ok(bin.boundingBox!.max.y > 1.0 && bin.boundingBox!.max.y < 1.25);
  assert.ok(fence.boundingBox!.max.y > 1.25 && fence.boundingBox!.max.y < 1.5);

  for (const span of createCourtyardFenceLayout()) {
    for (const cross of CROSS_STREETS) {
      assert.ok(Math.abs(span.z - cross) > CROSS_HALF + span.length * 0.5, "fence span must stay clear of cross streets");
    }
  }
});

test("utility poles, transformers and overhead catenary cables clear streets and intersections", () => {
  const poleGeo = createUtilityPoleGeometry();
  assertValidGeometry(poleGeo.wood, "pole.wood", 80);
  assertValidGeometry(poleGeo.hardware, "pole.hardware", 80);
  assertValidGeometry(poleGeo.transformer, "pole.transformer", 80);

  const grid = createUtilityGridLayout();
  assert.ok(grid.poles.length >= 60);
  assert.ok(grid.poles.some((p) => p.hasTransformer));
  assert.ok(grid.poles.some((p) => !p.hasTransformer));

  for (const p of grid.poles) {
    // Poles sit outside the 7.25 m roadway half-width and outside cross streets
    for (const avenue of SIDE_STREETS) {
      assert.ok(Math.abs(p.x - avenue) > 10.5, `pole at x=${p.x} encroaches roadway ${avenue}`);
    }
    for (const cross of CROSS_STREETS) {
      assert.ok(Math.abs(p.z - cross) >= CROSS_HALF + 6, `pole at z=${p.z} encroaches cross street ${cross}`);
    }
  }

  assert.equal(grid.wirePositions.length % 6, 0);
  assert.ok(grid.wirePositions.length >= 1800, "overhead cable network should include avenue and cross-tie spans");
  for (let i = 1; i < grid.wirePositions.length; i += 3) {
    const wireY = grid.wirePositions[i];
    assert.ok(wireY > 7.5 && wireY < 10.0, `wire height ${wireY} out of overhead clearance band`);
  }
});

test("skyline tower cranes, painted curbs and retroreflective road studs have valid placements", () => {
  const crane = createTowerCraneGeometry();
  assertValidGeometry(crane.steelYellow, "crane.steelYellow", 400);
  assertValidGeometry(crane.darkRigging, "crane.darkRigging", 80);
  assertValidGeometry(crane.counterweight, "crane.counterweight", 40);
  assert.ok(crane.beaconPos[1] > 50);

  const placements = createTowerCranePlacements();
  assert.equal(placements.length, 2);
  for (const c of placements) {
    for (const avenue of SIDE_STREETS) {
      assert.ok(Math.abs(c.x - avenue) > 20, "tower crane must stand inside building block, off avenues");
    }
  }

  const curbs = createPaintedCurbZones();
  assert.ok(curbs.filter((c) => c.kind === "red").length >= 60);
  assert.ok(curbs.filter((c) => c.kind === "yellow").length >= 20);
  for (const z of curbs) {
    assert.ok(SIDE_STREETS.some((av) => Math.abs(Math.abs(z.x - av) - 7.3) < 0.05));
  }

  const studs = createRoadStudLayout();
  assert.ok(studs.filter((s) => s.kind === "amber").length >= 300);
  assert.ok(studs.filter((s) => s.kind === "white").length >= 300);
  for (const s of studs) {
    for (const cross of CROSS_STREETS) {
      assert.ok(Math.abs(s.z - cross) >= CROSS_HALF + 3, "road studs must stop outside intersections");
    }
  }
});

test("playable hero now includes 3D wet-cornea eyeballs and sculpted 3D lips matching crowd fidelity", () => {
  const head = createHeroHeadGeometry();
  const eyes = createHeroEyesGeometry();
  assertValidGeometry(head, "heroHead", 900);
  assertValidGeometry(eyes, "heroEyes", 400);

  eyes.computeBoundingBox();
  const eb = eyes.boundingBox!;
  assert.ok(Math.abs(eb.max.x + eb.min.x) < 1e-4, "hero eyes must be bilaterally symmetric");
  assert.ok(eb.max.z > 0.08, "hero corneas must project into the front eye-socket plane");

  const textures = createHeroTextures();
  assert.ok(textures.eyeMap instanceof THREE.Texture);
  textures.dispose();
});
