import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {
  BODY_PARTS,
  bodyPartColor,
  hasBareCalves,
  hasBareForearms,
  pedestrianDetail,
} from "../src/game/cityLife/appearance.ts";
import { bodyMetrics, walkPose } from "../src/game/cityLife/anatomy.ts";
import {
  createPartGeometry,
  maxSlotsPerPerson,
  MESH_KIND_LIST,
  pedestrianMatrices,
  resolveMeshKind,
  type Appearance,
  type MeshKind,
} from "../src/game/cityLife/bodyGeometry.ts";
import {
  createCrowdTextures,
  paintCrowdEye,
  paintCrowdFace,
  type CrowdCanvasContextLike,
} from "../src/game/cityLife/crowdTextures.ts";
import { createPedestrians, pedestrianPosition } from "../src/game/cityLife/pedestrians.ts";

function assertOutwardHealthyGeometry(label: string, geometry: THREE.BufferGeometry): THREE.Box3 {
  const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
  const norm = geometry.getAttribute("normal") as THREE.BufferAttribute;
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
  assert.ok(pos && pos.count >= 12, `${label} must contain sculpted vertices`);
  assert.ok(norm && norm.count === pos.count, `${label} must have per-vertex normals`);
  assert.ok(uv && uv.count === pos.count, `${label} must have per-vertex UVs`);

  const box = new THREE.Box3().setFromBufferAttribute(pos);
  const center = new THREE.Vector3();
  box.getCenter(center);

  let dotSum = 0;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = norm.getX(i), ny = norm.getY(i), nz = norm.getZ(i);
    const u = uv.getX(i), v = uv.getY(i);
    assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), `${label} vertex ${i} pos finite`);
    assert.ok(Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz), `${label} vertex ${i} normal finite`);
    assert.ok(Number.isFinite(u) && Number.isFinite(v), `${label} vertex ${i} uv finite`);
    const nLen = Math.hypot(nx, ny, nz);
    assert.ok(nLen > 0.85 && nLen < 1.15, `${label} vertex ${i} normal unit length (${nLen})`);
    dotSum += (x - center.x) * nx + (y - center.y) * ny + (z - center.z) * nz;
  }
  assert.ok(dotSum / pos.count > 0.002, `${label} must have outward normals (avg dot = ${dotSum / pos.count})`);
  return box;
}

test("all 23 sculpted crowd MeshKinds have finite UVs, unit outward normals and scale across quality tiers", () => {
  const tierTris: Record<"low" | "medium" | "high", number> = { low: 0, medium: 0, high: 0 };
  for (const tier of ["low", "medium", "high"] as const) {
    const detail = pedestrianDetail(tier);
    for (const kind of MESH_KIND_LIST) {
      const geo = createPartGeometry(kind, detail);
      assertOutwardHealthyGeometry(`${tier}:${kind}`, geo);
      const tris = geo.index ? geo.index.count / 3 : geo.getAttribute("position").count / 3;
      tierTris[tier] += tris;
      geo.dispose();
    }
  }
  assert.ok(
    tierTris.low < tierTris.medium && tierTris.medium < tierTris.high,
    `crowd mesh complexity must scale cleanly across tiers: ${JSON.stringify(tierTris)}`,
  );
});

test("crowd head has 3D nose, orbital sockets, sculpted 3D lips, 3D ears, wet-cornea 3D eyes and 3 distinct hairstyles", () => {
  const detail = pedestrianDetail("high");

  // 1. Head 3D nose, lips & ears
  const head = createPartGeometry("head", detail);
  const hPos = head.getAttribute("position") as THREE.BufferAttribute;
  let maxNoseZ = -Infinity;
  let maxCheekZ = -Infinity;
  let upperLipZ = -Infinity;
  let oralCreaseZ = -Infinity;
  let maxEarX = 0;
  for (let i = 0; i < hPos.count; i++) {
    const x = hPos.getX(i), y = hPos.getY(i), z = hPos.getZ(i);
    maxEarX = Math.max(maxEarX, Math.abs(x));
    if (Math.abs(y - -0.08) < 0.05) {
      if (Math.abs(x) < 0.04) maxNoseZ = Math.max(maxNoseZ, z);
      if (Math.abs(x) > 0.30 && Math.abs(x) < 0.42) maxCheekZ = Math.max(maxCheekZ, z);
    }
    if (Math.abs(x) < 0.04 && z > 0.5) {
      if (Math.abs(y - -0.335) < 0.03) upperLipZ = Math.max(upperLipZ, z);
      if (Math.abs(y - -0.380) < 0.015) oralCreaseZ = Math.max(oralCreaseZ, z);
    }
  }
  assert.ok(maxNoseZ > maxCheekZ + 0.14, "crowd head must have a sculpted 3D nose protruding ahead of cheeks");
  assert.ok(upperLipZ > oralCreaseZ + 0.01, "crowd head must have sculpted 3D lip relief");
  assert.ok(maxEarX > 0.80, "crowd head must include 3D helical ears");
  head.dispose();

  // 2. Separate 3D eyeballs in left and right sockets
  const eyes = createPartGeometry("eyes", detail);
  const eBox = new THREE.Box3().setFromBufferAttribute(eyes.getAttribute("position") as THREE.BufferAttribute);
  assert.ok(eBox.min.x < -0.42 && eBox.max.x > 0.42, "3D eyeballs must span both orbital sockets");
  assert.ok(eBox.max.z > 0.84, "3D corneal domes must sit at the anterior orbital plane");
  eyes.dispose();

  // 3. Three genuinely distinct 3D hairstyles (crop, wavy bob, cascading ponytail)
  const crop = createPartGeometry("hairCrop", detail);
  const bob = createPartGeometry("hairBob", detail);
  const pony = createPartGeometry("hairPonytail", detail);
  const cropBox = new THREE.Box3().setFromBufferAttribute(crop.getAttribute("position") as THREE.BufferAttribute);
  const bobBox = new THREE.Box3().setFromBufferAttribute(bob.getAttribute("position") as THREE.BufferAttribute);
  const ponyBox = new THREE.Box3().setFromBufferAttribute(pony.getAttribute("position") as THREE.BufferAttribute);
  assert.ok(bobBox.min.y < cropBox.min.y - 0.45, "wavy bob must frame down to the jawline below crop");
  assert.ok(ponyBox.min.z < bobBox.min.z - 0.25, "ponytail must cascade cleanly behind the skull (-Z)");
  crop.dispose();
  bob.dispose();
  pony.dispose();

  // 4. Three distinct 3D bag silhouettes & multi-zone vertex-coloured shoes
  const bp = createPartGeometry("bagBackpack", detail);
  const tote = createPartGeometry("bagTote", detail);
  const sh = createPartGeometry("bagShoulder", detail);
  assert.notEqual(bp.getAttribute("position").count, tote.getAttribute("position").count);
  assert.notEqual(tote.getAttribute("position").count, sh.getAttribute("position").count);
  bp.dispose();
  tote.dispose();
  sh.dispose();

  const shoe = createPartGeometry("shoe", detail);
  const shoeBox = new THREE.Box3().setFromBufferAttribute(shoe.getAttribute("position") as THREE.BufferAttribute);
  assert.ok(Math.abs(shoeBox.min.y - -1.0) < 0.02, "shoe tread must rest at y = -1.0 for exact ankleHeight grounding");
  assert.ok(shoe.getAttribute("color").count === shoe.getAttribute("position").count);
  shoe.dispose();
});

test("48 visible pedestrians never overflow per-kind InstancedMesh slot capacities and keep positive matrix determinants", () => {
  const people = createPedestrians().slice(0, 48);
  const detail = pedestrianDetail("high");
  const counts = new Map<MeshKind, number>();
  const walker = new THREE.Object3D();

  for (const person of people) {
    const pos = pedestrianPosition(person, 6.5);
    const metrics = bodyMetrics(person.height, person.build);
    walker.position.set(pos.x, 0.15, pos.z);
    walker.rotation.set(0, pos.direction === 1 ? 0 : Math.PI, 0);
    walker.updateMatrix();

    const pose = walkPose(metrics, pos.gait, pos.waiting, pos.walkingTime, {
      armSwing: person.armSwing,
      idlePhase: person.idlePhase,
      handsInPockets: person.handsInPockets,
    });
    const appearance: Appearance = {
      hairStyle: person.outfit.hairStyle,
      bag: person.outfit.bag,
      hasCoat: person.outfit.coat !== null,
      coatLength: person.outfit.coatLength,
      parts: detail.parts,
      archetype: person.outfit.archetype,
      bareForearms: hasBareForearms(person),
      bareCalves: hasBareCalves(person),
      sleeveStyle: person.outfit.sleeveStyle,
      hatStyle: person.outfit.hatStyle,
      sunglasses: person.outfit.sunglasses,
      watch: person.outfit.watch,
      holdingPhone: pos.waiting && person.outfit.checksPhone,
      lookYawOffset: 0.15,
    };

    pedestrianMatrices(pose, metrics, appearance, walker.matrix, (part, matrix) => {
      const kind = resolveMeshKind(part, appearance);
      counts.set(kind, (counts.get(kind) ?? 0) + 1);
      const det = matrix.determinant();
      assert.ok(Number.isFinite(det) && det > 0, `${part} (${kind}) must have a valid non-inverted transform`);
      assert.match(bodyPartColor(person, part), /^#[0-9a-f]{6}$/i);
    });
  }

  for (const kind of MESH_KIND_LIST) {
    const used = counts.get(kind) ?? 0;
    const capacity = 48 * maxSlotsPerPerson(kind);
    assert.ok(
      used <= capacity,
      `MeshKind ${kind} emitted ${used} instances for 48 people, exceeding capacity ${capacity}`,
    );
  }
  // Ensure every pedestrian got a head and 3D eyes!
  assert.equal(counts.get("head"), 48);
  assert.equal(counts.get("eyes"), 48);
});

test("crowd rig counter-rotates shoulders against hips and supports smartphone-reading posture", () => {
  const detail = pedestrianDetail("high");
  const metrics = bodyMetrics(1.76, 1.0);
  const identity = new THREE.Matrix4();

  // Mid-stride walking counter-rotation
  const walk = walkPose(metrics, 0.25, false, 1.0, { armSwing: 1, idlePhase: 0 });
  const emitted = new Map<string, THREE.Matrix4>();
  pedestrianMatrices(
    walk,
    metrics,
    {
      hairStyle: "bob",
      bag: "tote",
      hasCoat: false,
      coatLength: 0,
      parts: detail.parts,
      archetype: "feminine",
      bareForearms: true,
      bareCalves: true,
      sleeveStyle: "short",
      hatStyle: "none",
      sunglasses: true,
      watch: true,
    },
    identity,
    (part, matrix) => emitted.set(part, matrix.clone()),
  );

  assert.ok(emitted.has("sunglasses") && emitted.has("watch") && emitted.has("leftSock"));
  const chestQuat = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().extractRotation(emitted.get("chest")!),
  );
  const pelvisQuat = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().extractRotation(emitted.get("pelvis")!),
  );
  const chestYaw = new THREE.Euler().setFromQuaternion(chestQuat, "YXZ").y;
  const pelvisYaw = new THREE.Euler().setFromQuaternion(pelvisQuat, "YXZ").y;
  assert.ok(chestYaw * pelvisYaw < 0, "crowd shoulders and pelvis must counter-rotate in opposite yaw directions");

  // Waiting smartphone-reading posture
  const waitPose = walkPose(metrics, 0.4, true, 3.0, { armSwing: 1, idlePhase: 0 });
  const phoneParts = new Map<string, THREE.Matrix4>();
  pedestrianMatrices(
    waitPose,
    metrics,
    {
      hairStyle: "crop",
      bag: "backpack",
      hasCoat: false,
      coatLength: 0,
      parts: detail.parts,
      holdingPhone: true,
    },
    identity,
    (part, matrix) => phoneParts.set(part, matrix.clone()),
  );
  assert.ok(phoneParts.has("phone"), "smartphone-checking pedestrian must emit a 3D phone");
  const phonePos = new THREE.Vector3().setFromMatrixPosition(phoneParts.get("phone")!);
  assert.ok(phonePos.z > 0.15 && phonePos.y > metrics.hipHeight, "held smartphone must sit raised in front of torso");
});

test("crowd face painter, 3D eye painter and 5 PBR normal maps encode rich surface detail", () => {
  let strokes = 0;
  let ellipses = 0;
  const mockCtx: CrowdCanvasContextLike = {
    fillStyle: "#000",
    strokeStyle: "#000",
    lineWidth: 1,
    lineCap: "round",
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {},
    ellipse() {
      ellipses++;
    },
    fill() {},
    stroke() {
      strokes++;
    },
    fillRect() {},
  };

  paintCrowdFace(mockCtx, 1024, 512);
  assert.ok(strokes >= 34 && ellipses >= 10, "crowd face painter must draw feathered brow hairs, lash creases, nostrils and cheek highlights");

  let eyeStrokes = 0;
  paintCrowdEye({ ...mockCtx, stroke() { eyeStrokes++; } }, 256);
  assert.ok(eyeStrokes >= 24, "crowd 3D eye painter must draw radial iris stroma fibres");

  const textures = createCrowdTextures();
  for (const [name, normalTex] of [
    ["skin", textures.skinNormalMap],
    ["woven", textures.wovenNormalMap],
    ["twill", textures.twillNormalMap],
    ["hair", textures.hairNormalMap],
    ["leather", textures.leatherNormalMap],
  ] as const) {
    const data = normalTex.image.data as Uint8Array;
    let minNx = 255;
    let maxNx = 0;
    for (let i = 0; i < data.length; i += 4) {
      minNx = Math.min(minNx, data[i]);
      maxNx = Math.max(maxNx, data[i]);
    }
    assert.ok(maxNx - minNx > 15, `${name} normal map must encode non-flat surface relief`);
  }
  textures.dispose();
});
