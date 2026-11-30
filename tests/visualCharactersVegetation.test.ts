import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { BODY_PARTS, bodyPartColor, pedestrianDetail } from "../src/game/cityLife/appearance.ts";
import { bodyMetrics, solveKnee, stridePhase, walkPose } from "../src/game/cityLife/anatomy.ts";
import { createPedestrians, pedestrianPosition } from "../src/game/cityLife/pedestrians.ts";
import { createPalms, PALM_WELL_RADIUS } from "../src/game/composition/palms.ts";
import { createPalmField, walkableLine, PALM_CLEARANCE, WALK_HALF, type PalmField } from "../src/game/cityLife/palmAvoidance.ts";
import {
  createCanopyMassGeometry,
  createLeafSprayGeometry,
  createPalmCrownGeometry,
  createPalmFrondGeometry,
  createPalmTrunkGeometry,
  createPalmWellGeometry,
  createShrubMassGeometry,
  frondDetail,
  frondHalfWidth,
  frondSpine,
  palmFrondPoses,
  palmTrunkPose,
} from "../src/game/vegetation/palmGeometry.ts";
import { createCanopyMaterial, createLeafSprayMaterial, updateCanopySun } from "../src/game/vegetation/canopyMaterial.ts";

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

  // Every palm trunk triangle must wind outward (front-face outward, not inside-out).
  const idx = trunk.index!;
  const norm = trunk.getAttribute("normal");
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), face = new THREE.Vector3(), centroid = new THREE.Vector3();
  for (let i = 0; i < idx.count; i += 3) {
    a.fromBufferAttribute(position, idx.getX(i));
    b.fromBufferAttribute(position, idx.getX(i + 1));
    c.fromBufferAttribute(position, idx.getX(i + 2));
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    face.crossVectors(ab, ac);
    centroid.addVectors(a, b).add(c).divideScalar(3);
    assert.ok(face.x * centroid.x + face.z * centroid.z > 0, `trunk triangle ${i / 3} must wind outward`);
  }
  // Seam normals at u = 0 and u = 1 must match smoothly on every ring.
  const radial = 12;
  const cols = radial + 1;
  const rows = Math.floor(position.count / cols);
  for (let r = 0; r < rows; r++) {
    const i0 = r * cols;
    const i1 = r * cols + radial;
    assert.ok(Math.abs(norm.getX(i0) - norm.getX(i1)) < 1e-4, `seam normal X matches on row ${r}`);
    assert.ok(Math.abs(norm.getZ(i0) - norm.getZ(i1)) < 1e-4, `seam normal Z matches on row ${r}`);
  }

  // The trunk has to leave soil visible inside the pit: a root flare wider than
  // the bed is a trunk growing out of a stone washer.
  const bedRadius = 0.46;
  assert.ok(rootRadius < bedRadius - 0.12, `root ${rootRadius.toFixed(2)} m must sit inside the ${bedRadius} m bed`);

  const well = createPalmWellGeometry();
  const wellPos = well.getAttribute("position");
  const wellColor = well.getAttribute("color");
  assert.ok(wellPos.count > 0 && wellColor.count === wellPos.count);
  assert.ok(well.index && well.index.count > 0);
  let wellMinY = Infinity, wellMaxY = -Infinity;
  for (let i = 0; i < wellPos.count; i++) {
    wellMinY = Math.min(wellMinY, wellPos.getY(i));
    wellMaxY = Math.max(wellMaxY, wellPos.getY(i));
  }
  assert.ok(wellMinY <= 0 && wellMaxY > 0.04, "tree well sits into pavement and rises slightly around the root");

  well.dispose();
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

test("every body part has a valid colour at every tier", () => {
  for (const person of createPedestrians().slice(0, 25)) for (const part of BODY_PARTS) {
    assert.match(bodyPartColor(person, part), /^#[0-9a-f]{6}$/i, part);
  }
  // The coat covers the upper arms as well as the chest: a naked sleeve on a
  // coated person was the first thing that read as a broken doll.
  const coated = createPedestrians().find((person) => person.outfit.coat);
  if (coated) {
    assert.equal(bodyPartColor(coated, "chest"), coated.outfit.coat);
    assert.equal(bodyPartColor(coated, "leftUpperArm"), coated.outfit.coat);
  }
});

test("the skeleton matches adult proportions", () => {
  for (const height of [1.5, 1.75, 1.94]) {
    const metrics = bodyMetrics(height, 1);
    const ratio = (value: number) => value / height;
    // Shoulder breadth is a quarter of stature, hips a little less.
    assert.ok(Math.abs(ratio(metrics.shoulderHalfWidth * 2) - 0.224) < 0.01);
    assert.ok(ratio(metrics.shoulderHalfWidth) > ratio(metrics.hipHalfWidth));
    // Hip at 0.53, crown at 1.0: the head must clear the shoulders on its own neck.
    // The pelvis sits at roughly half of stature once the walking knee bend is
    // accounted for, which is 0.50 +/- 0.03 of stature for an adult.
    assert.ok(Math.abs(ratio(metrics.hipHeight) - 0.5) < 0.035, `hip at ${ratio(metrics.hipHeight).toFixed(3)} h`);
    assert.ok(ratio(metrics.neckHeight) > ratio(metrics.shoulderHeight) + 0.03);
    assert.ok(Math.abs(ratio(metrics.headRadius) - 0.07) < 0.005);
    // A stride is the distance a planted foot covers in one half cycle.
    assert.ok(Math.abs(metrics.stride - Math.PI / 5.4) < 1e-9);
  }
});

test("a walk bends the knee forward and never hyperextends it", () => {
  const metrics = bodyMetrics(1.78, 1);
  let deepest = 0;
  let kneeAheadOfAnkle = true;
  for (let phase = 0; phase < Math.PI * 2; phase += 0.05) {
    const pose = walkPose(metrics, phase, false, 0, { armSwing: 1, idlePhase: 0 });
    for (const leg of [pose.legs.left, pose.legs.right]) {
      // Knee forward of the hip-to-ankle line is the only way a human knee bends.
      const t = (leg.knee.y - pose.hip.y) / (leg.ankle.y - pose.hip.y || 1);
      const lineZ = pose.hip.z + (leg.ankle.z - pose.hip.z) * t;
      if (leg.knee.z < lineZ - 1e-6) kneeAheadOfAnkle = false;
      const bend = Math.PI - Math.acos(
        ((pose.hip.z - leg.knee.z) * (leg.ankle.z - leg.knee.z) + (pose.hip.y - leg.knee.y) * (leg.ankle.y - leg.knee.y))
        / (metrics.thigh * metrics.shin),
      );
      deepest = Math.max(deepest, Math.abs(bend));
    }
  }
  assert.ok(kneeAheadOfAnkle, "the knee must not bend backwards");
  assert.ok(deepest > 0.35, `the knee barely bends: ${deepest.toFixed(2)} rad`);
});

test("the pelvis drops when the legs are apart, which is the walk bob", () => {
  const metrics = bodyMetrics(1.75, 1);
  const spread = walkPose(metrics, 0, false, 0, { armSwing: 1, idlePhase: 0 });
  const under = walkPose(metrics, Math.PI / 2, false, 0, { armSwing: 1, idlePhase: 0 });
  assert.ok(spread.hip.y < under.hip.y, "a walker must not glide at a fixed height");
  assert.ok(under.hip.y - spread.hip.y > 0.02);
});

test("a planted foot always touches the pavement", () => {
  const metrics = bodyMetrics(1.7, 1);
  for (let phase = 0; phase < Math.PI * 2; phase += 0.02) {
    const pose = walkPose(metrics, phase, false, 0, { armSwing: 1, idlePhase: 0 });
    for (const leg of [pose.legs.left, pose.legs.right]) {
      if (!leg.planted) continue;
      assert.ok(Math.abs(leg.ankle.y - metrics.ankleHeight) < 1e-9, "a stance foot sinks or floats");
    }
  }
});

test("the stride clock keeps the speed the pedestrian actually walks", () => {
  const person = createPedestrians()[0];
  // Half a cycle of the stride must advance the body by exactly one stride, or a
  // planted foot slides across the pavement.
  const metrics = bodyMetrics(person.height, person.build);
  const phase = stridePhase(0.5, 1, 0);
  assert.ok(Math.abs(phase - 0.5 * 5.4) < 1e-9);
  // The foot travels 2 * stride over the cycle; so does the body.
  // A planted foot must travel backwards at exactly the body's speed, so the
  // foot's half-stride over half a cycle equals the distance the body covers in
  // one full cycle... which reduces to: the step a foot takes is the step the
  // body takes. This is the whole anti-skating constraint, in one line.
  const halfCycleSeconds = Math.PI / (person.strideSpeed * 5.4);
  const bodyDistanceInHalfCycle = person.speed * halfCycleSeconds;
  assert.ok(Math.abs(bodyDistanceInHalfCycle - metrics.stride) < 1e-9, "the foot would skate");
  // The phase clock runs at the walking speed, exactly: any difference is a foot
  // sliding across the pavement.
  assert.equal(person.strideSpeed, person.speed);
});

test("a knee solve clamps an unreachable ankle instead of snapping", () => {
  const knee = solveKnee({ z: 0, y: 0.9 }, { z: 0, y: 0 }, 0.44, 0.43);
  assert.ok(Number.isFinite(knee.z) && Number.isFinite(knee.y));
  assert.ok(Math.hypot(knee.z, knee.y - 0.9) <= 0.44 + 1e-9);
  // An ankle far below the hip still yields a knee, not NaN.
  const stretched = solveKnee({ z: 0, y: 0.9 }, { z: 0, y: -3 }, 0.44, 0.43);
  assert.ok(Number.isFinite(stretched.z) && Number.isFinite(stretched.y));
});

test("standing people keep their feet together and their hands still", () => {
  const metrics = bodyMetrics(1.72, 1);
  const pose = walkPose(metrics, 1.3, true, 12, { armSwing: 1, idlePhase: 0.5 });
  assert.ok(Math.abs(pose.legs.left.ankle.z - pose.legs.right.ankle.z) < 0.3);
  assert.ok(Math.abs(pose.arms.right.swing) < 0.2);
  // Head looks around while standing, so a waiting crowd is not a shop window.
  const later = walkPose(metrics, 1.3, true, 14, { armSwing: 1, idlePhase: 0.5 });
  assert.notEqual(pose.headYaw, later.headYaw);
});

test("pockets hide the hands and a greeting raises one", () => {
  const metrics = bodyMetrics(1.75, 1);
  const free = walkPose(metrics, 0.7, false, 0, { armSwing: 1, idlePhase: 0 });
  const pocketed = walkPose(metrics, 0.7, false, 0, { armSwing: 1, idlePhase: 0, handsInPockets: true });
  // In a pocket the hand sits closer to the body than a swinging hand ever does.
  const freeReach = Math.abs(free.arms.right.hand.x - free.spine.chest.x);
  const pocketReach = Math.abs(pocketed.arms.right.hand.x - pocketed.spine.chest.x);
  assert.ok(pocketReach < freeReach + 1e-9);
  // A pocketed hand drops away from the line the free hand swings along.
  assert.ok(pocketed.arms.right.hand.y < pocketed.arms.right.elbow.y);
  const waving = walkPose(metrics, 0.7, false, 0, { armSwing: 1, idlePhase: 0, wave: 1 });
  assert.ok(waving.arms.right.hand.y > waving.arms.right.shoulder.y, "the raised hand must clear the shoulder");
});

test("the crowd is dressed differently and walks at its own pace", () => {
  const people = createPedestrians();
  assert.ok(people.length > 150, `only ${people.length} people`);
  assert.ok(new Set(people.map((person) => person.outfit.shirt)).size >= 8);
  assert.ok(new Set(people.map((person) => person.outfit.coat ?? "none")).size >= 5);
  assert.ok(people.some((person) => person.outfit.bag !== "none"));
  assert.ok(people.some((person) => person.handsInPockets));
  assert.ok(people.some((person) => person.greets));
  // Everybody keeps their own line on the pavement, inside its width.
  for (const person of people) {
    assert.ok(Math.abs(person.kerbOffset) <= 1.4, "a pedestrian stepped off the pavement");
    assert.ok(person.weaveAmplitude < 0.6);
  }
  const tiers = ["low", "medium", "high"] as const;
  const counts = tiers.map((tier) => pedestrianDetail(tier).parts.length);
  assert.ok(counts[0] < counts[1] && counts[1] < counts[2], `detail must grow with the tier: ${counts}`);
});

test("the swerve around a palm well eases in and out and stays on the paving", () => {
  const palm = { x: 9.15, z: 0, h: 12, lean: 0, rot: 0, seed: 0 };
  const center = 9.1;
  // Someone on a collision line is pushed clear at the trunk and let go far away.
  assert.ok(Math.abs(walkableLine(9.15, 0, center, [palm]) - 9.15) >= PALM_CLEARANCE - 1e-9);
  assert.equal(walkableLine(9.15, 9, center, [palm]), 9.15, "far from a well nobody is nudged");
  // The step is continuous: no frame-to-frame teleport along the walk.
  let previous = walkableLine(9.15, -6, center, [palm]);
  for (let z = -6; z <= 6; z += 0.05) {
    const x = walkableLine(9.15, z, center, [palm]);
    assert.ok(Math.abs(x - previous) < 0.05, `the line jumps at z=${z.toFixed(2)}`);
    assert.ok(x >= center - WALK_HALF - 1e-9 && x <= center + WALK_HALF + 1e-9, "stepped off the paving");
    previous = x;
  }
  // Never inside the well, measured as a real distance rather than a lateral gap.
  for (let z = -3; z <= 3; z += 0.05) {
    const x = walkableLine(9.15, z, center, [palm]);
    const distance = Math.hypot(x - palm.x, z - palm.z);
    assert.ok(distance > PALM_WELL_RADIUS, `walked through the well at z=${z.toFixed(2)}`);
  }
});

test("the crowd keeps to the paving and steps around every palm well", () => {
  for (const scope of ["district", "full"] as const) {
    const people = createPedestrians(48301, scope);
    const palms = createPalms(scope);
    assert.ok(palms.length > 4, `only ${palms.length} palms in ${scope}`);
    const field: PalmField = createPalmField(palms);
    for (const person of people) {
      for (let t = 0; t < 120; t += 2.5) {
        const position = pedestrianPosition(person, t);
        assert.ok(Math.abs(position.x - person.segment.x) <= WALK_HALF + 1e-9, "a pedestrian left the pavement");
        for (const palm of field.near(position.z)) {
          const distance = Math.hypot(position.x - palm.x, position.z - palm.z);
          if (distance > 6) continue;
          // A body is about half a metre wide; the well has to be cleared by more
          // than its own radius, or the trunk goes through a shoulder.
          assert.ok(distance > PALM_WELL_RADIUS + 0.15, `a body passes ${distance.toFixed(2)} m from a trunk at z=${position.z.toFixed(1)}`);
        }
      }
    }
  }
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
  // Every tier keeps a round trunk now (ten sides even on low), because a
  // six-sided trunk reads as a faceted pole from the pavement; the saving
  // therefore has to come from the blades, which it does.
  assert.ok(crown("low", 9) < crown("medium", 11), "a low palm is still cheaper than a medium one");
  const bladeShare = (tier: "low" | "medium" | "high", fronds: number) =>
    (fronds * detail(tier).frond) / crown(tier, fronds);
  assert.ok(bladeShare("low", 9) < bladeShare("high", 19));
  assert.ok(frondDetail("low").trunk.radial >= 10, "even the cheap trunk stays round");
  // Even the cheapest blade keeps a midrib column, so it still folds.
  assert.equal(frondDetail("low").columns.length, 3);
  assert.equal(frondDetail("medium").columns.length, 3);
  assert.equal(frondDetail("high").columns.length, 5);
  assert.equal(frondDetail("low").segments < frondDetail("high").segments, true);
  // An unknown tier must not throw or return an empty profile.
  assert.deepEqual(frondDetail("unknown" as "low"), frondDetail("medium"));
});

test("canopy masses are welded isotropic foliage volumes without polar pinch", () => {
  const low = createCanopyMassGeometry({ widthSegments: 10, seed: 3.7 });
  const high = createCanopyMassGeometry({ widthSegments: 14, seed: 3.7 });
  assert.ok(low.index && high.index);
  assert.ok(low.index.count < high.index.count, "low tier canopy reduces triangle count");
  for (const geo of [low, high]) {
    const pos = geo.getAttribute("position");
    const norm = geo.getAttribute("normal");
    const uv = geo.getAttribute("uv");
    assert.equal(norm.count, pos.count);
    assert.equal(uv.count, pos.count);
    const p = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      n.fromBufferAttribute(norm, i);
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z));
      assert.ok(Math.abs(n.length() - 1) < 1e-3, `vertex normal ${i} is unit length`);
      assert.ok(n.dot(p) > 0, `vertex normal ${i} faces outward`);
    }
    geo.dispose();
  }
});

test("canopy shader rotates instance normals, blends world-space leaves and supports fog", () => {
  const map = new THREE.DataTexture(new Uint8Array([90, 120, 50, 255]), 1, 1);
  const mat = createCanopyMaterial(map);
  assert.equal(mat.fog, true);
  assert.ok("fogColor" in mat.uniforms && "fogNear" in mat.uniforms && "fogFar" in mat.uniforms);
  assert.ok(mat.vertexShader.includes("mat3(instanceMatrix)"));
  assert.ok(mat.vertexShader.includes("#ifdef USE_INSTANCING"));
  assert.ok(mat.fragmentShader.includes("vPositionW.xz"));
  assert.ok(mat.fragmentShader.includes("#include <fog_fragment>"));

  const sunDir = new THREE.Vector3(-2, 1, -3);
  const sunCol = new THREE.Color("#ffc888");
  const skyCol = new THREE.Color("#8a9bc2");
  updateCanopySun(mat, sunDir, sunCol, skyCol);
  assert.ok(Math.abs((mat.uniforms.uSunDirection.value as THREE.Vector3).length() - 1) < 1e-6);
  assert.equal((mat.uniforms.uSunColor.value as THREE.Color).getHexString(), sunCol.getHexString());
  assert.equal((mat.uniforms.uSkyColor.value as THREE.Color).getHexString(), skyCol.getHexString());

  mat.dispose();
  map.dispose();
});

test("leaf-spray rosettes and organic shrubs provide 3D foliage geometry and alpha-cut shaders", () => {
  const spray = createLeafSprayGeometry(1);
  const sprayPos = spray.getAttribute("position");
  const sprayNorm = spray.getAttribute("normal");
  const sprayUv = spray.getAttribute("uv");
  assert.equal(sprayPos.count, 27);
  assert.equal(spray.index?.count, 72);
  assert.equal(sprayNorm.count, sprayPos.count);
  assert.equal(sprayUv.count, sprayPos.count);
  const n = new THREE.Vector3();
  for (let i = 0; i < sprayNorm.count; i++) {
    n.fromBufferAttribute(sprayNorm, i);
    assert.ok(Number.isFinite(n.x) && Math.abs(n.length() - 1) < 1e-3);
  }

  const shrub = createShrubMassGeometry(2.4);
  const shrubPos = shrub.getAttribute("position");
  const shrubNorm = shrub.getAttribute("normal");
  assert.ok(shrubPos.count > 40);
  const p = new THREE.Vector3();
  for (let i = 0; i < shrubPos.count; i++) {
    p.fromBufferAttribute(shrubPos, i);
    n.fromBufferAttribute(shrubNorm, i);
    assert.ok(n.dot(p) > 0, "shrub normals face outward");
  }

  const alphaMap = new THREE.DataTexture(new Uint8Array([90, 120, 50, 200]), 1, 1);
  const sprayMat = createLeafSprayMaterial(alphaMap);
  assert.equal(sprayMat.fog, true);
  assert.equal(sprayMat.side, THREE.DoubleSide);
  assert.ok(sprayMat.fragmentShader.includes("discard"));
  updateCanopySun(sprayMat, new THREE.Vector3(1, 1, 1), new THREE.Color("#ffd7a8"), new THREE.Color("#8a9bc2"));

  spray.dispose();
  shrub.dispose();
  sprayMat.dispose();
  alphaMap.dispose();
});
