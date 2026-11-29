import test from "node:test";
import assert from "node:assert/strict";
import {
  VEHICLE_ARCHETYPES,
  getVehicleDimensions,
  getVehicleVariant,
  resolveVehicleArchetype,
} from "../src/game/vehicles/vehicleVariants.ts";
import {
  createCatenaryWirePoints,
  createCurbZones,
  createUtilityPoles,
  createWarningSigns,
} from "../src/game/composition/utilityLines.ts";
import { PAVEMENT_NEAR, PAVEMENT_TOP } from "../src/game/composition/lotSurfaces.ts";
import { CROSS_HALF, CROSS_STREETS, SIDE_STREETS } from "../src/game/world.ts";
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
    // Tail lights sit flush on or proud of the rear bumper face
    variant.taillights.computeBoundingBox();
    assert.ok(variant.taillights.boundingBox!.min.z <= box.min.z + 0.02);
    // Head lights sit flush on or proud of the front bumper face
    variant.headlights.computeBoundingBox();
    assert.ok(variant.headlights.boundingBox!.max.z >= box.max.z - 0.04);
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
  assert.equal(signs.length, SIDE_STREETS.length * CROSS_STREETS.length * 2);
  for (const sign of signs) {
    assert.ok(SIDE_STREETS.some((av) => Math.abs(Math.abs(sign.x - av) - 7.55) < 0.01));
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
  soundEngine.playFootstep(true);
  const next = soundEngine.toggle();
  assert.equal(next, !initial);
  soundEngine.setEnabled(initial);
  assert.equal(soundEngine.isEnabled(), initial);
});
