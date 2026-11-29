import test from "node:test";
import assert from "node:assert/strict";
import { BODY_PARTS, bodyPartColor, bodyPartPose } from "../src/game/cityLife/appearance.ts";
import { createPedestrians } from "../src/game/cityLife/pedestrians.ts";
import { createPalmFrondGeometry, palmTrunkPose } from "../src/game/vegetation/palmGeometry.ts";

test("palm frond has a rooted, curved and textured surface", () => {
  const geometry = createPalmFrondGeometry(12);
  const positions = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv");
  assert.equal(positions.count, 26);
  assert.equal(uv.count, positions.count);
  assert.equal(geometry.index?.count, 72);
  assert.equal(positions.getX(0), 0);
  assert.equal(positions.getY(0), 0);
  assert.ok(positions.getY(12) > 0);
  assert.ok(positions.getY(24) < -1);
  assert.ok(Math.abs(positions.getX(24) - 4.6) < 1e-6);
  assert.equal(uv.getX(0), 0);
  assert.equal(uv.getX(24), 1);
  assert.ok(geometry.boundingSphere && geometry.boundingSphere.radius > 2);
  geometry.dispose();
});

test("frond segment count is bounded and indices reference valid vertices", () => {
  for (const segments of [-4, 0, NaN, Infinity, 2, 20, 10000]) {
    const geometry = createPalmFrondGeometry(segments);
    const position = geometry.getAttribute("position");
    assert.ok(position.count >= 6 && position.count <= 130);
    for (let i = 0; i < geometry.index!.count; i++) assert.ok(geometry.index!.getX(i) < position.count);
    geometry.dispose();
  }
});

test("leaning palm trunk is rooted on the ground and crown meets its tip", () => {
  for (const lean of [-0.2, 0, 0.2]) {
    const height = 11, x = 10;
    const p = palmTrunkPose(x, -20, height, lean);
    assert.ok(Math.abs(p.centerX + Math.sin(lean) * height / 2 - x) < 1e-9);
    assert.ok(Math.abs(p.centerY - Math.cos(lean) * height / 2) < 1e-9);
    assert.ok(Math.abs(p.topX - (p.centerX - Math.sin(lean) * height / 2)) < 1e-9);
    assert.ok(Math.abs(p.topY - (p.centerY + Math.cos(lean) * height / 2)) < 1e-9);
  }
});

test("all body parts have finite positive dimensions and valid colors", () => {
  for (const person of createPedestrians().slice(0, 25)) for (const gait of [-1, 0, 1, NaN]) for (const key of BODY_PARTS) {
    const pose = bodyPartPose(key, person, gait);
    assert.ok([...pose.position, ...pose.scale, pose.rotationX, pose.rotationZ].every(Number.isFinite));
    assert.ok(pose.scale.every((dimension) => dimension > 0));
    assert.match(bodyPartColor(person, key), /^#[0-9a-f]{6}$/i);
  }
});

test("feet and hands stay attached to their animated limbs", () => {
  const person = createPedestrians()[0];
  for (const gait of [-1, -0.4, 0, 0.4, 1]) for (const side of ["left", "right"] as const) {
    const leg = bodyPartPose(side === "left" ? "leftLeg" : "rightLeg", person, gait);
    const shoe = bodyPartPose(side === "left" ? "leftShoe" : "rightShoe", person, gait);
    const hand = bodyPartPose(side === "left" ? "leftHand" : "rightHand", person, gait);
    const forearm = bodyPartPose(side === "left" ? "leftForearm" : "rightForearm", person, gait);
    assert.ok(Math.abs(shoe.position[1] - (leg.position[1] - Math.cos(leg.rotationX) * leg.scale[1] / 2)) < 1e-9);
    assert.ok(Math.abs(shoe.position[2] - (leg.position[2] + Math.sin(leg.rotationX) * leg.scale[1] / 2 + 0.035)) < 1e-9);
    assert.ok(Math.hypot(hand.position[1] - forearm.position[1], hand.position[2] - forearm.position[2]) < person.height * 0.09);
  }
});

test("standing shoes touch the ground and clothing is varied", () => {
  const people = createPedestrians();
  const shoe = bodyPartPose("leftShoe", people[0], 0);
  assert.ok(Math.abs(shoe.position[1] - shoe.scale[1] / 2) < 1e-9);
  assert.ok(people.some((p) => bodyPartColor(p, "leftForearm") === p.shirt));
  assert.ok(people.some((p) => bodyPartColor(p, "leftForearm") === p.skin));
});
