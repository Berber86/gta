import test from "node:test";
import assert from "node:assert/strict";
import {
  VEHICLE_ARCHETYPES,
  getVehicleDimensions,
  getVehicleVariant,
  getWheelAlloyGeometry,
  resolveVehicleArchetype,
} from "../src/game/vehicles/vehicleVariants.ts";
import {
  createCatenaryWirePoints,
  createCurbZones,
  createUtilityPoles,
  createWarningSigns,
} from "../src/game/composition/utilityLines.ts";
import { createSpeedSigns } from "../src/game/graphics/streetDetails.ts";
import { createStreetLights } from "../src/game/graphics/streetLights.ts";
import { createDistrictBanners } from "../src/game/composition/districtSigns.ts";
import { createSkyline } from "../src/game/composition/skyline.ts";
import { streetTrees } from "../src/game/composition/streetTrees.ts";
import { PALM_DEPTH, PAVEMENT_NEAR, PAVEMENT_TOP } from "../src/game/composition/lotSurfaces.ts";
import { CROSS_HALF, CROSS_STREETS, ROAD_END, ROAD_START, SIDE_STREETS, roadEndForScope, roadStartForScope } from "../src/game/world.ts";
import { soundEngine } from "../src/game/audio/soundEngine.ts";

test("all four vehicle archetypes have finite sculpted geometry within stall bounds", () => {
  for (const archetype of VEHICLE_ARCHETYPES) {
    const variant = getVehicleVariant(archetype);
    const dims = getVehicleDimensions(archetype);
    assert.equal(variant.archetype, archetype);
    assert.ok(dims.halfWidth <= 0.95 && dims.halfLength <= 2.36);
    assert.ok(dims.wheelRadius >= 0.32 && dims.wheelRadius <= 0.42);

    for (const part of [
      variant.body,
      variant.glass,
      variant.trim,
      variant.chrome,
      variant.taillights,
      variant.headlights,
      variant.plate,
    ]) {
      const pos = part.getAttribute("position");
      const norm = part.getAttribute("normal");
      assert.ok(pos && pos.count > 0);
      assert.ok(norm && norm.count === pos.count);
      for (let i = 0; i < pos.count; i++) {
        assert.ok(Number.isFinite(pos.getX(i)));
        assert.ok(Number.isFinite(pos.getY(i)));
        assert.ok(Number.isFinite(pos.getZ(i)));
      }
      part.computeBoundingBox();
      assert.ok(part.boundingBox);
    }

    variant.body.computeBoundingBox();
    const box = variant.body.boundingBox!;
    assert.ok(box.min.y > 0.15, `${archetype} body clears road`);
    assert.ok(Math.abs(box.max.x) <= 1.0, `${archetype} width within lane`);
    const wheelOuterX = dims.wheelX + dims.wheelWidth * 0.5;
    assert.ok(wheelOuterX <= box.max.x - 0.04, `${archetype} wheels stay tucked inside fenders`);
    // Tail lights sit flush on or proud of the rear bumper face
    variant.taillights.computeBoundingBox();
    assert.ok(variant.taillights.boundingBox!.min.z <= box.min.z + 0.02);
    // Head lights sit flush on the front nose without floating horns ahead of the bumper
    variant.headlights.computeBoundingBox();
    assert.ok(variant.headlights.boundingBox!.max.z >= box.max.z - 0.04);
    assert.ok(variant.headlights.boundingBox!.max.z <= box.max.z + 0.05, `${archetype} headlights stay flush with nose`);
  }

  const coupeBox = getVehicleVariant("coupe").body.boundingBox!;
  const suvBox = getVehicleVariant("suv").body.boundingBox!;
  assert.ok(suvBox.max.y > coupeBox.max.y + 0.25, "SUV stands noticeably taller than coupe");
});

test("resolveVehicleArchetype is deterministic and distributes across all archetypes", () => {
  const seen = new Set<string>();
  for (let i = 0; i < 40; i++) {
    const a = resolveVehicleArchetype(i * 0.73 + 0.19);
    const b = resolveVehicleArchetype(i * 0.73 + 0.19);
    assert.equal(a, b);
    seen.add(a);
  }
  assert.equal(seen.size, VEHICLE_ARCHETYPES.length);
  assert.ok(VEHICLE_ARCHETYPES.includes(resolveVehicleArchetype(NaN)));
});

test("utility poles stay on pavements clear of cross streets and yield finite catenary wires", () => {
  const poles = createUtilityPoles();
  assert.ok(poles.length > 20);
  for (const pole of poles) {
    assert.ok(Math.abs(pole.x - pole.avenue) >= PAVEMENT_NEAR);
    for (const cross of CROSS_STREETS) {
      assert.ok(Math.abs(pole.z - cross) >= CROSS_HALF + 4);
    }
  }

  const pts = createCatenaryWirePoints(poles);
  assert.ok(pts.length > 100 && pts.length % 6 === 0);
  for (let i = 0; i < pts.length; i += 3) {
    assert.ok(Number.isFinite(pts[i]));
    assert.ok(pts[i + 1] > PAVEMENT_TOP + 6, "wires remain safely overhead");
    assert.ok(Number.isFinite(pts[i + 2]));
  }
});

test("curb zones and crossing warning signs align with avenues and crosswalks", () => {
  const curbs = createCurbZones();
  assert.ok(curbs.some((c) => c.kind === "red"));
  assert.ok(curbs.some((c) => c.kind === "yellow"));
  for (const curb of curbs) {
    assert.ok(curb.length > 3);
    assert.ok(SIDE_STREETS.some((av) => Math.abs(Math.abs(curb.x - av) - (PAVEMENT_NEAR + 0.05)) < 0.01));
  }

  const signs = createWarningSigns();
  const speedSigns = createSpeedSigns();
  const poles = createUtilityPoles();
  const lamps = createStreetLights();
  const palms: Array<{ x: number; z: number }> = [];
  for (const avenue of SIDE_STREETS) {
    for (const side of [-1, 1] as const) {
      const spacing = avenue === 0 ? 24 : 44;
      for (let z = ROAD_START - 6 + (side > 0 ? 0 : spacing / 2); z > ROAD_END + 2; z -= spacing) {
        if (CROSS_STREETS.some((c) => Math.abs(z - c) < CROSS_HALF + 4)) continue;
        palms.push({ x: avenue + side * PALM_DEPTH, z });
      }
    }
  }
  assert.equal(signs.length, SIDE_STREETS.length * CROSS_STREETS.length * 2);
  for (const sign of signs) {
    assert.ok(SIDE_STREETS.some((av) => Math.abs(Math.abs(sign.x - av) - 7.55) < 0.01));
  }
  for (const s of [...signs, ...speedSigns]) {
    for (const obstacle of [...poles, ...lamps, ...palms]) {
      assert.ok(Math.hypot(s.x - obstacle.x, s.z - obstacle.z) >= 2.2, `sign at (${s.x},${s.z}) clears (${obstacle.x},${obstacle.z})`);
    }
  }
  const trees = streetTrees(77);
  for (const b of createDistrictBanners()) {
    const innerX = b.x - b.side * 1.48;
    assert.ok(Math.abs(innerX) < Math.abs(b.x), "district banner hangs inward over curb lane");
    for (const tree of trees) {
      assert.ok(Math.hypot(innerX - tree.x, b.z - tree.z) >= 2.8, `banner ${b.id} clears tree canopy`);
    }
  }
});

test("district skyline frames road extensions tightly and vehicle wheel radii match archetype dimensions", () => {
  const districtSkyline = createSkyline(9006, "district");
  const zEnd = roadEndForScope("district");
  const zStart = roadStartForScope("district");
  const frontNorth = Math.max(...districtSkyline.filter((b) => b.facing === 1).map((b) => b.z));
  const frontSouth = Math.min(...districtSkyline.filter((b) => b.facing === -1).map((b) => b.z));
  assert.ok(zEnd - frontNorth <= 90, `north skyline distance ${zEnd - frontNorth} bridges horizon cleanly`);
  assert.ok(frontSouth - zStart <= 90, `south skyline distance ${frontSouth - zStart} bridges horizon cleanly`);

  for (const archetype of VEHICLE_ARCHETYPES) {
    const dims = getVehicleDimensions(archetype);
    const variant = getVehicleVariant(archetype);
    assert.equal(dims.wheelRadius, variant.dims.wheelRadius);
    assert.ok(dims.wheelRadius > 0.25 && dims.wheelRadius < 0.55);
    const alloy = getWheelAlloyGeometry(dims.wheelRadius, dims.wheelWidth, 1);
    const pos = alloy.getAttribute("position");
    assert.ok(pos && pos.count > 40, `${archetype} wheel alloy carries 5-spoke geometry`);
  }
});

test("procedural sound engine safely toggles and handles calls without DOM AudioContext", () => {
  const initial = soundEngine.isEnabled();
  assert.equal(typeof initial, "boolean");
  soundEngine.unlock();
  soundEngine.updateFrame({
    active: true,
    driving: true,
    speedAbs: 24,
    throttle: 0.8,
    braking: false,
    steeringAbs: 0.2,
    raining: false,
  });
  soundEngine.playImpact(0.6);
  soundEngine.playCarDoor();
  soundEngine.playShopBell();
  soundEngine.playFootstep(true);
  soundEngine.playHorn();
  soundEngine.playRepair();
  const next = soundEngine.toggle();
  assert.equal(next, !initial);
  soundEngine.setEnabled(initial);
  assert.equal(soundEngine.isEnabled(), initial);
});
