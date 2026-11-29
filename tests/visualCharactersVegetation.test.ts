import test from "node:test";
import assert from "node:assert/strict";
import { BODY_PARTS, bodyPartColor, bodyPartPose } from "../src/game/cityLife/appearance.ts";
import { createPedestrians } from "../src/game/cityLife/pedestrians.ts";
import {
  createPalmCrownGeometry,
  createPalmFrondGeometry,
  createPalmTrunkGeometry,
  frondDetail,
  frondHalfWidth,
  frondSpine,
  palmFrondPoses,
  palmTrunkPose,
} from "../src/game/vegetation/palmGeometry.ts";

test("palm frond is a folded blade that starts at the crown and droops past it", () => {
  const geometry = createPalmFrondGeometry(12);
  const positions = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv");
  // Five columns per row keep a raised midrib, so the blade is not a flat ribbon.
  assert.equal(positions.count, 13 * 5);
  assert.equal(uv.count, positions.count);
  assert.equal(geometry.index?.count, 12 * 4 * 6);
  // First row is the petiole: centred on the spine and pinned to the crown.
  assert.ok(Math.abs(positions.getX(0)) < 1e-9);
  assert.ok(Math.abs(positions.getZ(2)) < 1e-9);
  assert.ok(Math.abs(positions.getY(2)) < 1e-9);
  // Tip row reaches the configured length and falls below the crown.
  const tip = 12 * 5 + 2;
  assert.ok(Math.abs(positions.getX(tip) - 5.8) < 1e-6);
  assert.ok(positions.getY(tip) < -1);
  // The blade arches above the crown line before drooping.
  assert.ok(positions.getY(4 * 5 + 2) > 0.2);
  // Midrib sits above the leaf edges at the widest point.
  const mid = 6 * 5 + 2, edge = 6 * 5;
  assert.ok(positions.getY(mid) > positions.getY(edge));
  assert.ok(Math.abs(positions.getZ(mid)) < Math.abs(positions.getZ(edge)));
  // u runs along the blade, v across it, so the texture follows the fold.
  assert.equal(uv.getX(12 * 5), 1);
  assert.equal(uv.getY(6 * 5), 0);
  assert.equal(uv.getY(6 * 5 + 2), 0.5);
  assert.equal(uv.getY(6 * 5 + 4), 1);
  assert.ok(geometry.boundingSphere && geometry.boundingSphere.radius > 2);
  geometry.dispose();
});

test("frond profile is tapered, symmetric and floored at the petiole", () => {
  assert.equal(frondHalfWidth(0, 1), 0);
  assert.ok(frondHalfWidth(0.5, 1) > 0.3);
  assert.ok(frondHalfWidth(1, 1) < frondHalfWidth(0.5, 1));
  assert.ok(frondHalfWidth(NaN, 1) >= 0);
  const spine = frondSpine(0.5, 5, 2);
  assert.ok(spine.x > 0 && spine.y > 0);
  assert.ok(frondSpine(1, 5, 2).y < 0);
});

test("frond segment count is bounded and indices reference valid vertices", () => {
  for (const segments of [-4, 0, NaN, Infinity, 2, 20, 10000]) {
    const geometry = createPalmFrondGeometry(segments);
    const position = geometry.getAttribute("position");
    const rows = position.count / 5;
    assert.ok(rows >= 3 && rows <= 49);
    for (let i = 0; i < geometry.index!.count; i++) assert.ok(geometry.index!.getX(i) < position.count);
    geometry.dispose();
  }
});

test("trunk is centred, rooted and tapered, and the crown carries its own colours", () => {
  const trunk = createPalmTrunkGeometry();
  const position = trunk.getAttribute("position");
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < position.count; i++) {
    minY = Math.min(minY, position.getY(i));
    maxY = Math.max(maxY, position.getY(i));
  }
  let rootRadius = 0, topRadius = 0;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    const radius = Math.hypot(position.getX(i), position.getZ(i));
    if (Math.abs(y - minY) < 1e-6) rootRadius = Math.max(rootRadius, radius);
    if (Math.abs(y - maxY) < 1e-6) topRadius = Math.max(topRadius, radius);
  }
  // Centred on the origin so an instance scale of the palm height roots it.
  assert.ok(Math.abs(minY + 0.5) < 1e-9 && Math.abs(maxY - 0.5) < 1e-9);
  assert.ok(rootRadius > topRadius);
  assert.ok(trunk.getAttribute("normal").count === position.count);

  const crown = createPalmCrownGeometry();
  assert.ok(crown.getAttribute("position").count > 0);
  assert.equal(crown.getAttribute("color").count, crown.getAttribute("position").count);
  assert.ok(crown.index && crown.index.count > 0);
  trunk.dispose();
  crown.dispose();
});

test("frond poses form several rings and stay deterministic", () => {
  const poses = palmFrondPoses(20, 1.2, 7);
  assert.equal(poses.length, 20);
  assert.deepEqual(poses, palmFrondPoses(20, 1.2, 7));
  assert.notDeepEqual(poses, palmFrondPoses(20, 0, 7));
  // Upper fronds point up, outer ones spread, lower ones hang down.
  assert.ok(poses.some((pose) => pose.pitch > 0.6));
  assert.ok(poses.some((pose) => pose.pitch < -0.6));
  assert.ok(poses.every((pose) => pose.scale > 0 && Number.isFinite(pose.angle)));
  // Coverage around the trunk, not a fan on one side.
  const quadrants = new Set(poses.map((pose) => Math.floor(((pose.angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI / 2))));
  assert.equal(quadrants.size, 4);
  // Degenerate counts clamp instead of producing empty crowns.
  assert.equal(palmFrondPoses(1).length, 6);
  assert.equal(palmFrondPoses(9999).length, 40);
});

test("every drawn palm crown keeps a ring of drooping fronds", () => {
  // The drawn frond counts per tier, not the full nineteen: a crown that spends
  // all of its blades above the horizontal reads as an artichoke, not a palm.
  for (const count of [8, 9, 11, 12, 19]) {
    const poses = palmFrondPoses(count, 0.4, 21);
    assert.equal(poses.length, count);
    const drooping = poses.filter((pose) => pose.pitch < 0);
    assert.ok(
      drooping.length >= Math.floor(count / 4),
      `${count} fronds left only ${drooping.length} hanging, which closes the crown into a tuft`,
    );
    assert.ok(poses.some((pose) => pose.pitch > 0.6), "a crown still needs blades reaching up");
    // The hanging ring is the longest: it has to carry the silhouette outwards.
    const lowest = drooping.reduce((best, pose) => Math.min(best, pose.pitch), 0);
    assert.ok(lowest < -0.7, "the lowest ring must hang, not just tilt");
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

test("frond and trunk tessellation drop with the quality tier", () => {
  const detail = (tier: "low" | "medium" | "high") => {
    const d = frondDetail(tier);
    const frond = createPalmFrondGeometry(d.segments, { columns: d.columns, length: d.length, width: d.width });
    const trunk = createPalmTrunkGeometry(d.trunk.radial, d.trunk.rings);
    const triangles = { frond: frond.index!.count / 3, trunk: trunk.index!.count / 3, vertices: frond.getAttribute("position").count };
    frond.dispose();
    trunk.dispose();
    return triangles;
  };
  const high = detail("high"), medium = detail("medium"), low = detail("low");
  // The full blade keeps its five columns and nine rows (72 triangles).
  assert.equal(high.frond, 72);
  assert.ok(medium.frond < high.frond / 2);
  assert.ok(low.frond < medium.frond);
  assert.ok(medium.trunk < high.trunk && low.trunk < medium.trunk);
  // A whole crown must get cheaper too, not just a single blade.
  const crown = (tier: "low" | "medium" | "high", fronds: number) => fronds * detail(tier).frond + detail(tier).trunk;
  assert.ok(crown("medium", 11) < crown("high", 19) / 3);
  // 192 against 360 triangles per palm: roughly half, on top of fewer fronds.
  assert.ok(crown("low", 9) < crown("medium", 11) / 1.8);
  // Even the cheapest blade keeps a midrib column, so it still folds.
  assert.equal(frondDetail("low").columns.length, 3);
  assert.equal(frondDetail("medium").columns.length, 3);
  assert.equal(frondDetail("high").columns.length, 5);
  assert.equal(frondDetail("low").segments < frondDetail("high").segments, true);
  // An unknown tier must not throw or return an empty profile.
  assert.deepEqual(frondDetail("unknown" as "low"), frondDetail("medium"));
});
