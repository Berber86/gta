import * as THREE from "three";
import type { NpcPose } from "../cityLife/npcPose.ts";
import { NPC_BASE, resolveNpcProfile } from "../cityLife/npcProportions.ts";
import { createNpcRig, type NpcRig } from "../cityLife/npcRig.ts";
import type { NpcTextureAtlas } from "../cityLife/npcTextures.ts";
import type { Pedestrian } from "../cityLife/pedestrians.ts";
import { applyHeroFabricSheenShader } from "../player/heroShaders.ts";
import { applyVertexShade, buildSheet, gaussian, loftRibbon, mergeGeometries } from "../player/meshLoft.ts";
import type { ShopKind } from "./layout.ts";
import { TRADE_APRON_COLOR, type ShopkeeperSpec } from "./shopkeepers.ts";

export interface ShopkeeperPoseInput {
  kind: ShopKind;
  elapsed: number;
  feminine: boolean;
  lookAtYaw: number;
  customerProximity: number;
  wave: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Compute an animated behind-the-counter pose tailored to each shop's trade,
 * smoothly blending customer gaze tracking & friendly greeting gestures.
 */
export function computeShopkeeperPose(input: ShopkeeperPoseInput): NpcPose {
  const { kind, elapsed, feminine, lookAtYaw, customerProximity, wave } = input;
  const breath = Math.sin(elapsed * 1.85);
  const sway = Math.sin(elapsed * 0.68);
  const blinkPhase = (elapsed + 1.1) % 3.9;
  const blink = blinkPhase < 0.14 ? Math.sin((blinkPhase / 0.14) * Math.PI) : 0;

  // Gentle weight shift behind the counter
  const pelvisY = NPC_BASE.hipY;
  const pelvisX = sway * 0.012;
  const pelvisRoll = sway * 0.018;
  const torsoPitch = 0.025 + breath * 0.008 - customerProximity * 0.015;
  const torsoYaw = Math.sin(elapsed * 0.48) * 0.045 + clamp(lookAtYaw, -0.5, 0.5) * 0.14 * customerProximity;
  const torsoRoll = -sway * 0.016;

  // Head tracks approaching customers warmly, otherwise glances across the counter/stock
  const workGlance = Math.sin(elapsed * 0.58) * 0.14;
  const engage = Math.max(customerProximity, wave);
  const headYaw = lerp(workGlance, clamp(lookAtYaw, -0.72, 0.72), engage);
  const workPitch = kind === "books" || kind === "tailor" ? 0.14 : 0.06;
  const headPitch = lerp(workPitch + breath * 0.015, -0.02 + breath * 0.01, engage);

  // Trade-specific working motions for the right (tool-holding) & left arms
  let rUpperX = -0.34;
  let rUpperZ = -0.14;
  let rLowerX = -1.02;
  let rEndX = 0.08;
  let rEndZ = 0;

  let lUpperX = -0.26;
  let lUpperZ = 0.15;
  let lLowerX = -0.84;
  let lEndX = -0.06;
  let lEndZ = 0;

  if (kind === "cafe") {
    // Swirling milk frothing pitcher & tending espresso bar
    const swirl = Math.sin(elapsed * 2.2);
    rUpperX = -0.36 + Math.cos(elapsed * 0.9) * 0.03;
    rLowerX = -1.04 + swirl * 0.05;
    rEndZ = swirl * 0.18;
    lUpperX = -0.28 + Math.sin(elapsed * 1.1) * 0.04;
    lLowerX = -0.88 + Math.sin(elapsed * 1.3) * 0.04;
  } else if (kind === "florist") {
    // Holding & arranging fresh wrapped bouquet with both hands
    const trim = Math.sin(elapsed * 1.6);
    rUpperX = -0.40 + trim * 0.03;
    rUpperZ = -0.10;
    rLowerX = -1.00 + Math.cos(elapsed * 1.6) * 0.05;
    rEndZ = trim * 0.10;
    lUpperX = -0.38 + Math.cos(elapsed * 1.4) * 0.04;
    lUpperZ = 0.10;
    lLowerX = -0.96 + trim * 0.06;
  } else if (kind === "market") {
    // Holding stock clipboard and checking off items
    const check = Math.sin(elapsed * 1.4);
    rUpperX = -0.32;
    rLowerX = -0.98 + check * 0.03;
    lUpperX = -0.36 + Math.sin(elapsed * 1.9) * 0.04;
    lLowerX = -0.88 + Math.cos(elapsed * 1.9) * 0.06;
  } else if (kind === "books") {
    // Cradling an open book and turning pages calmly
    const read = Math.sin(elapsed * 0.9);
    rUpperX = -0.38;
    rUpperZ = -0.09;
    rLowerX = -1.08 + read * 0.02;
    lUpperX = -0.36 + Math.max(0, Math.sin(elapsed * 0.55)) * 0.05;
    lUpperZ = 0.09;
    lLowerX = -1.02;
  } else if (kind === "diner") {
    // Holding coffee carafe ready to pour & tending counter
    const pour = Math.sin(elapsed * 1.5);
    rUpperX = -0.34 + pour * 0.03;
    rLowerX = -1.00 + pour * 0.04;
    rEndX = 0.12 + pour * 0.08;
    lUpperX = -0.24;
    lLowerX = -0.78 + Math.cos(elapsed * 1.2) * 0.05;
  } else {
    // Tailor: working shears & inspecting fabric at cutting table
    const snip = Math.sin(elapsed * 2.4);
    rUpperX = -0.42 + snip * 0.03;
    rUpperZ = -0.11;
    rLowerX = -0.96 + snip * 0.06;
    lUpperX = -0.38;
    lUpperZ = 0.12;
    lLowerX = -0.90 + Math.cos(elapsed * 1.3) * 0.04;
  }

  // Warm greeting wave with the free left hand when customer approaches
  if (wave > 0) {
    const wOsc = Math.sin(elapsed * 7.2) * 0.18 * wave;
    lUpperX = lerp(lUpperX, -0.58, wave);
    lUpperZ = lerp(lUpperZ, 0.44 + wOsc, wave);
    lLowerX = lerp(lLowerX, -1.62, wave);
    lEndZ = lerp(lEndZ, wOsc * 0.85, wave);
  }

  const hipZ = feminine ? 0.005 : 0.018;
  return {
    pelvisY,
    pelvisX,
    pelvisYaw: sway * 0.02,
    pelvisRoll,
    torsoPitch,
    torsoYaw,
    torsoRoll,
    breathScale: 1 + breath * 0.008,
    headYaw,
    headPitch,
    blink,
    ponytailPitch: 0.04 + breath * 0.015,
    ponytailRoll: -sway * 0.03,
    leftLeg: { hipX: 0.015, hipZ, kneeX: 0.03, ankleX: -0.02 },
    rightLeg: { hipX: -0.015, hipZ: -hipZ, kneeX: 0.03, ankleX: -0.02 },
    leftArm: {
      upperX: lUpperX,
      upperZ: lUpperZ,
      lowerX: lLowerX,
      endX: lEndX,
      endZ: lEndZ,
      fingerCurl: wave > 0.3 ? 0.18 : 0.42,
    },
    rightArm: {
      upperX: rUpperX,
      upperZ: rUpperZ,
      lowerX: rLowerX,
      endX: rEndX,
      endZ: rEndZ,
      fingerCurl: 0.68,
    },
  };
}

function createApronOverlay() {
  const bib = buildSheet(12, 8, (u, v, out) => {
    const theta = THREE.MathUtils.lerp(Math.PI * 0.22, Math.PI * 0.78, u);
    const y = THREE.MathUtils.lerp(1.06, 1.385, v);
    const widthT = THREE.MathUtils.lerp(1.0, 0.64, v);
    const rx = 0.182 * widthT;
    const rz = 0.144 + 0.008 * Math.sin(v * Math.PI);
    out.set(rx * Math.cos(theta), y - NPC_BASE.chestY, rz * Math.sin(theta) + 0.008);
  });

  const skirt = buildSheet(14, 10, (u, v, out) => {
    const theta = THREE.MathUtils.lerp(Math.PI * 0.08, Math.PI * 0.92, u);
    const y = THREE.MathUtils.lerp(0.68, 1.07, v);
    const flare = THREE.MathUtils.lerp(1.06, 0.98, v);
    const rx = 0.194 * flare;
    const rz = 0.150 * flare;
    const pleat = Math.sin(u * Math.PI * 5) * (1 - v) * 0.004;
    out.set((rx + pleat) * Math.cos(theta), y - NPC_BASE.chestY, (rz + pleat) * Math.sin(theta) + 0.008);
  });

  const pocket = new THREE.BoxGeometry(0.088, 0.095, 0.014);
  pocket.translate(-0.055, 1.245 - NPC_BASE.chestY, 0.150);

  const apron = mergeGeometries([bib, skirt, pocket]);
  bib.dispose();
  skirt.dispose();
  pocket.dispose();
  applyVertexShade(apron, (p) => {
    const y = p.y + NPC_BASE.chestY;
    const waistShadow = gaussian(y, 1.065, 0.024) * 0.16;
    const pocketEdge = gaussian(p.x, -0.055, 0.05) * gaussian(y, 1.195, 0.016) * 0.14;
    const pleatShade = Math.max(0, -Math.sin(p.x * 38)) * (y < 1.05 ? 0.08 : 0);
    return 1.0 - waistShadow - pocketEdge - pleatShade;
  });

  const neckLoop = loftRibbon(
    [
      new THREE.Vector3(-0.068, 1.38 - NPC_BASE.chestY, 0.114),
      new THREE.Vector3(-0.060, 1.456 - NPC_BASE.chestY, 0.026),
      new THREE.Vector3(0.0, 1.470 - NPC_BASE.chestY, -0.068),
      new THREE.Vector3(0.060, 1.456 - NPC_BASE.chestY, 0.026),
      new THREE.Vector3(0.068, 1.38 - NPC_BASE.chestY, 0.114),
    ],
    0.010,
    0.004,
    18,
    4,
  );
  const frontBand = loftRibbon(
    [
      new THREE.Vector3(-0.172, 1.065 - NPC_BASE.chestY, 0.03),
      new THREE.Vector3(-0.105, 1.065 - NPC_BASE.chestY, 0.136),
      new THREE.Vector3(0.0, 1.065 - NPC_BASE.chestY, 0.152),
      new THREE.Vector3(0.105, 1.065 - NPC_BASE.chestY, 0.136),
      new THREE.Vector3(0.172, 1.065 - NPC_BASE.chestY, 0.03),
    ],
    0.011,
    0.0042,
    16,
    4,
  );
  const straps = mergeGeometries([neckLoop, frontBand]);
  neckLoop.dispose();
  frontBand.dispose();

  const ringL = new THREE.TorusGeometry(0.010, 0.0024, 6, 10);
  ringL.translate(-0.068, 1.38 - NPC_BASE.chestY, 0.118);
  const ringR = new THREE.TorusGeometry(0.010, 0.0024, 6, 10);
  ringR.translate(0.068, 1.38 - NPC_BASE.chestY, 0.118);
  const pen = new THREE.CylinderGeometry(0.0038, 0.0038, 0.055, 6);
  pen.rotateZ(-0.12);
  pen.translate(-0.072, 1.298 - NPC_BASE.chestY, 0.153);
  const hardware = mergeGeometries([ringL, ringR, pen]);
  ringL.dispose();
  ringR.dispose();
  pen.dispose();

  // Tailor measuring tape draped cleanly around the neck and down the lapels
  const tape = loftRibbon(
    [
      new THREE.Vector3(-0.072, 1.18 - NPC_BASE.chestY, 0.132),
      new THREE.Vector3(-0.075, 1.36 - NPC_BASE.chestY, 0.095),
      new THREE.Vector3(-0.066, 1.46 - NPC_BASE.chestY, 0.025),
      new THREE.Vector3(0.0, 1.475 - NPC_BASE.chestY, -0.074),
      new THREE.Vector3(0.066, 1.46 - NPC_BASE.chestY, 0.025),
      new THREE.Vector3(0.075, 1.36 - NPC_BASE.chestY, 0.095),
      new THREE.Vector3(0.072, 1.14 - NPC_BASE.chestY, 0.132),
    ],
    0.015,
    0.0035,
    24,
    4,
  );

  const towel = buildSheet(7, 9, (u, v, out) => {
    const x = 0.106 + u * 0.056;
    const y = THREE.MathUtils.lerp(0.91, 1.07, v) - NPC_BASE.chestY;
    const z = 0.128 + Math.sin(u * Math.PI * 2.5) * 0.005 * (1 - v) + Math.sin(v * Math.PI) * 0.009;
    out.set(x, y, z);
  });

  return { apron, straps, hardware, tape, towel };
}

function createHandProps(
  steelMat: THREE.Material,
  brassMat: THREE.Material,
  apronMat: THREE.Material,
  paperMat: THREE.Material,
  leatherMat: THREE.Material,
  foliageMat: THREE.Material,
  bloomMat: THREE.Material,
  coffeeMat: THREE.Material,
): Record<ShopKind, THREE.Group> {
  // Note: with upperX ≈ -0.35 & lowerX ≈ -1.0, local +Z of hand points UP and local -Y points FORWARD.
  const makeCafePitcher = () => {
    const g = new THREE.Group();
    const body = new THREE.CylinderGeometry(0.034, 0.045, 0.102, 12);
    body.rotateX(Math.PI / 2);
    body.translate(0, -0.03, 0.02);
    const spout = new THREE.ConeGeometry(0.013, 0.025, 8);
    spout.rotateX(-Math.PI * 0.12);
    spout.translate(0, -0.068, 0.064);
    const handle = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.008, 0.055),
        new THREE.Vector3(0, 0.028, 0.042),
        new THREE.Vector3(0, 0.028, -0.006),
        new THREE.Vector3(0, 0.008, -0.018),
      ]),
      10,
      0.004,
      6,
      false,
    );
    const pitcher = mergeGeometries([body, spout, handle]);
    body.dispose();
    spout.dispose();
    handle.dispose();
    g.add(new THREE.Mesh(pitcher, steelMat));
    return g;
  };

  const makeFloristBouquet = () => {
    const g = new THREE.Group();
    const wrap = new THREE.ConeGeometry(0.055, 0.145, 10, 1, true);
    wrap.rotateX(-Math.PI / 2);
    wrap.translate(0, -0.02, -0.01);
    const ribbon = new THREE.TorusGeometry(0.028, 0.0045, 6, 12);
    ribbon.translate(0, -0.02, -0.025);
    const leaf1 = new THREE.ConeGeometry(0.024, 0.065, 5);
    leaf1.scale(1.2, 1, 0.3);
    leaf1.rotateZ(0.45);
    leaf1.translate(-0.026, -0.02, 0.065);
    const leaf2 = leaf1.clone();
    leaf2.rotateZ(-0.9);
    leaf2.translate(0.052, 0, 0);
    const leafGeo = mergeGeometries([leaf1, leaf2]);
    leaf1.dispose();
    leaf2.dispose();
    const bloom1 = new THREE.DodecahedronGeometry(0.024, 1);
    bloom1.translate(-0.016, -0.02, 0.095);
    const bloom2 = new THREE.DodecahedronGeometry(0.021, 1);
    bloom2.translate(0.020, -0.008, 0.088);
    const bloom3 = new THREE.DodecahedronGeometry(0.019, 1);
    bloom3.translate(0.002, -0.036, 0.092);
    g.add(
      new THREE.Mesh(wrap, paperMat),
      new THREE.Mesh(ribbon, bloomMat),
      new THREE.Mesh(leafGeo, foliageMat),
      new THREE.Mesh(bloom1, bloomMat),
      new THREE.Mesh(bloom2, paperMat),
      new THREE.Mesh(bloom3, bloomMat),
    );
    return g;
  };

  const makeMarketClipboard = () => {
    const g = new THREE.Group();
    const board = new THREE.BoxGeometry(0.14, 0.18, 0.012);
    board.rotateX(-0.35);
    board.translate(0.01, -0.04, 0.04);
    const sheet = new THREE.BoxGeometry(0.115, 0.15, 0.006);
    sheet.rotateX(-0.35);
    sheet.translate(0.01, -0.04, 0.047);
    const clip = new THREE.BoxGeometry(0.048, 0.022, 0.016);
    clip.rotateX(-0.35);
    clip.translate(0.01, 0.04, 0.018);
    g.add(
      new THREE.Mesh(board, leatherMat),
      new THREE.Mesh(sheet, paperMat),
      new THREE.Mesh(clip, steelMat),
    );
    return g;
  };

  const makeBooksVolume = () => {
    const g = new THREE.Group();
    const cover = new THREE.BoxGeometry(0.15, 0.18, 0.026);
    cover.rotateX(-0.42);
    cover.translate(0.04, -0.04, 0.03);
    applyVertexShade(cover, () => 1.0);
    const pages = new THREE.BoxGeometry(0.136, 0.166, 0.020);
    pages.rotateX(-0.42);
    pages.translate(0.044, -0.04, 0.035);
    const bookmark = new THREE.BoxGeometry(0.010, 0.042, 0.004);
    bookmark.rotateX(-0.42);
    bookmark.translate(0.055, -0.122, 0.068);
    g.add(new THREE.Mesh(cover, apronMat), new THREE.Mesh(pages, paperMat), new THREE.Mesh(bookmark, brassMat));
    return g;
  };

  const makeDinerCarafe = () => {
    const g = new THREE.Group();
    const pot = new THREE.CylinderGeometry(0.036, 0.054, 0.112, 12);
    pot.rotateX(Math.PI / 2);
    pot.translate(0, -0.04, 0.01);
    const brew = new THREE.CylinderGeometry(0.046, 0.050, 0.058, 12);
    brew.rotateX(Math.PI / 2);
    brew.translate(0, -0.04, -0.012);
    const lid = new THREE.CylinderGeometry(0.039, 0.039, 0.016, 12);
    lid.rotateX(Math.PI / 2);
    lid.translate(0, -0.04, 0.068);
    const handle = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.008, 0.055),
        new THREE.Vector3(0, 0.020, 0.042),
        new THREE.Vector3(0, 0.018, -0.018),
        new THREE.Vector3(0, -0.008, -0.028),
      ]),
      10,
      0.005,
      6,
      false,
    );
    const lidAndHandle = mergeGeometries([lid, handle]);
    lid.dispose();
    handle.dispose();
    g.add(
      new THREE.Mesh(pot, steelMat),
      new THREE.Mesh(brew, coffeeMat),
      new THREE.Mesh(lidAndHandle, leatherMat),
    );
    return g;
  };

  const makeTailorShears = () => {
    const g = new THREE.Group();
    const bladeA = new THREE.BoxGeometry(0.012, 0.145, 0.004);
    bladeA.rotateZ(0.14);
    bladeA.translate(0, -0.05, 0.02);
    const bladeB = new THREE.BoxGeometry(0.012, 0.145, 0.004);
    bladeB.rotateZ(-0.14);
    bladeB.translate(0, -0.05, 0.024);
    const loopA = new THREE.TorusGeometry(0.015, 0.0036, 6, 12);
    loopA.scale(0.82, 1.25, 1);
    loopA.translate(-0.013, 0.025, 0.022);
    const loopB = new THREE.TorusGeometry(0.015, 0.0036, 6, 12);
    loopB.scale(0.82, 1.25, 1);
    loopB.translate(0.013, 0.025, 0.022);
    const handles = mergeGeometries([loopA, loopB]);
    loopA.dispose();
    loopB.dispose();
    g.add(
      new THREE.Mesh(bladeA, steelMat),
      new THREE.Mesh(bladeB, steelMat),
      new THREE.Mesh(handles, brassMat),
    );
    return g;
  };

  return {
    cafe: makeCafePitcher(),
    florist: makeFloristBouquet(),
    market: makeMarketClipboard(),
    books: makeBooksVolume(),
    diner: makeDinerCarafe(),
    tailor: makeTailorShears(),
  };
}

export interface ShopkeeperRig {
  root: THREE.Group;
  bindShopkeeper: (spec: ShopkeeperSpec, person: Pedestrian) => void;
  setInteriorFill: (emission: number) => void;
  update: (
    spec: ShopkeeperSpec,
    person: Pedestrian,
    elapsed: number,
    lookAtYaw: number,
    customerProximity: number,
    wave: number,
  ) => void;
  dispose: () => void;
}

export function createShopkeeperRig(atlas: NpcTextureAtlas | null, lightweight = false): ShopkeeperRig {
  const baseRig: NpcRig = createNpcRig(atlas, { lightweight });

  const makeOverlayMat = (params: THREE.MeshStandardMaterialParameters) =>
    new THREE.MeshStandardMaterial(params);

  const apronMat = makeOverlayMat({
    color: 0x2c4a3c,
    map: atlas?.cotton.map ?? null,
    roughness: 0.86,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  applyHeroFabricSheenShader(apronMat, 0x627c6e);
  const leatherMat = makeOverlayMat({
    color: 0x5f3d26,
    map: atlas?.leather.map ?? null,
    roughness: 0.56,
  });
  const brassMat = makeOverlayMat({
    color: 0xc8a258,
    metalness: 0.86,
    roughness: 0.28,
  });
  const steelMat = makeOverlayMat({
    color: 0xcfd6db,
    metalness: 0.90,
    roughness: 0.22,
  });
  const tapeMat = makeOverlayMat({
    color: 0xdfc36b,
    roughness: 0.72,
    side: THREE.DoubleSide,
  });
  const paperMat = makeOverlayMat({
    color: 0xefe7d5,
    roughness: 0.88,
    side: THREE.DoubleSide,
  });
  const foliageMat = makeOverlayMat({
    color: 0x4b773c,
    roughness: 0.78,
  });
  const bloomMat = makeOverlayMat({
    color: 0xd45b63,
    roughness: 0.65,
  });
  const coffeeMat = makeOverlayMat({
    color: 0x3b2214,
    roughness: 0.35,
  });
  const dinerCapMat = makeOverlayMat({
    color: 0xf0e9da,
    roughness: 0.85,
  });
  const dinerTrimMat = makeOverlayMat({
    color: 0x8d3a34,
    roughness: 0.75,
  });

  const overlay = createApronOverlay();
  const apronMesh = new THREE.Mesh(overlay.apron, apronMat);
  const strapsMesh = new THREE.Mesh(overlay.straps, leatherMat);
  const hardwareMesh = new THREE.Mesh(overlay.hardware, brassMat);
  const tapeMesh = new THREE.Mesh(overlay.tape, tapeMat);
  const towelMesh = new THREE.Mesh(overlay.towel, paperMat);
  baseRig.attachments.torso.add(apronMesh, strapsMesh, hardwareMesh, tapeMesh, towelMesh);

  // Classic diner pleated garrison service hat (oval profile seated neatly on crown)
  const dinerCapGroup = new THREE.Group();
  dinerCapGroup.position.set(0, 0.088, 0.005);
  const crownGeo = new THREE.CylinderGeometry(0.064, 0.072, 0.052, 16);
  crownGeo.scale(0.84, 1, 1.18);
  const bandGeo = new THREE.CylinderGeometry(0.074, 0.074, 0.015, 16);
  bandGeo.scale(0.84, 1, 1.18);
  const capCrown = new THREE.Mesh(crownGeo, dinerCapMat);
  const capBand = new THREE.Mesh(bandGeo, dinerTrimMat);
  capBand.position.y = -0.020;
  dinerCapGroup.add(capCrown, capBand);
  baseRig.attachments.head.add(dinerCapGroup);

  // Bookseller reading spectacles with delicate brass rims & temple arms
  const specsGroup = new THREE.Group();
  specsGroup.position.set(0, 0.006, 0.095);
  const lensRingGeo = new THREE.TorusGeometry(0.015, 0.0022, 6, 14);
  const ringL = new THREE.Mesh(lensRingGeo, brassMat);
  ringL.position.x = 0.026;
  const ringR = new THREE.Mesh(lensRingGeo, brassMat);
  ringR.position.x = -0.026;
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.0028, 0.0028), brassMat);
  const templeGeo = new THREE.BoxGeometry(0.0024, 0.0026, 0.092);
  const templeL = new THREE.Mesh(templeGeo, brassMat);
  templeL.position.set(0.042, 0.003, -0.046);
  templeL.rotation.y = 0.14;
  const templeR = new THREE.Mesh(templeGeo, brassMat);
  templeR.position.set(-0.042, 0.003, -0.046);
  templeR.rotation.y = -0.14;
  specsGroup.add(ringL, ringR, bridge, templeL, templeR);
  baseRig.attachments.head.add(specsGroup);

  const handProps = createHandProps(
    steelMat,
    brassMat,
    apronMat,
    paperMat,
    leatherMat,
    foliageMat,
    bloomMat,
    coffeeMat,
  );
  for (const prop of Object.values(handProps)) {
    prop.visible = false;
    baseRig.attachments.rightHand.add(prop);
  }

  let currentKey = "";
  const bindShopkeeper = (spec: ShopkeeperSpec, person: Pedestrian) => {
    const key = `${person.id}:${spec.kind}`;
    if (key === currentKey) return;
    currentKey = key;
    if (baseRig.personId !== person.id) {
      baseRig.bindPerson(person);
    }
    const apronColor = TRADE_APRON_COLOR[spec.kind];
    const hasApron = apronColor !== null;
    apronMesh.visible = hasApron;
    strapsMesh.visible = hasApron;
    hardwareMesh.visible = hasApron;
    towelMesh.visible = spec.kind === "cafe" || spec.kind === "diner";

    // Fit apron, straps, tape, and towel snugly to feminine vs masculine chest width
    const sx = baseRig.isFeminine ? 0.87 : 1.0;
    const sy = baseRig.isFeminine ? 0.96 : 1.0;
    const sz = baseRig.isFeminine ? 0.88 : 1.0;
    const py = baseRig.isFeminine ? 0.008 : 0.0;
    for (const m of [apronMesh, strapsMesh, hardwareMesh, tapeMesh, towelMesh]) {
      m.scale.set(sx, sy, sz);
      m.position.y = py;
    }
    if (apronColor) {
      apronMat.color.set(apronColor);
    } else if (spec.kind === "books") {
      apronMat.color.set("#7a3b34");
    }

    const profile = resolveNpcProfile(person);
    tapeMesh.visible = spec.kind === "tailor";
    dinerCapGroup.visible =
      spec.kind === "diner" && (profile.hairKind === "crop" || profile.hairKind === "bald" || profile.hairKind === "bob");
    specsGroup.visible = spec.kind === "books";

    for (const [k, group] of Object.entries(handProps) as Array<[ShopKind, THREE.Group]>) {
      group.visible = k === spec.kind;
    }
  };

  const setInteriorFill = (emission: number) => {
    const intensity = 0.11 + emission * 0.16;
    baseRig.setInteriorFill(0x3a2d20, intensity);
    for (const m of [apronMat, leatherMat, tapeMat, paperMat, foliageMat, dinerCapMat, dinerTrimMat]) {
      m.emissive.setHex(0x3a2d20);
      m.emissiveIntensity = intensity;
    }
  };

  const update = (
    spec: ShopkeeperSpec,
    person: Pedestrian,
    elapsed: number,
    lookAtYaw: number,
    customerProximity: number,
    wave: number,
  ) => {
    bindShopkeeper(spec, person);
    const pose = computeShopkeeperPose({
      kind: spec.kind,
      elapsed,
      feminine: baseRig.isFeminine,
      lookAtYaw,
      customerProximity,
      wave,
    });
    baseRig.applyPose(pose);
  };

  const dispose = () => {
    overlay.apron.dispose();
    overlay.straps.dispose();
    overlay.hardware.dispose();
    overlay.tape.dispose();
    overlay.towel.dispose();
    capCrown.geometry.dispose();
    capBand.geometry.dispose();
    lensRingGeo.dispose();
    bridge.geometry.dispose();
    templeGeo.dispose();
    for (const prop of Object.values(handProps)) {
      prop.traverse((child) => {
        if (child instanceof THREE.Mesh) child.geometry.dispose();
      });
    }
    for (const m of [
      apronMat,
      leatherMat,
      brassMat,
      steelMat,
      tapeMat,
      paperMat,
      foliageMat,
      bloomMat,
      coffeeMat,
      dinerCapMat,
      dinerTrimMat,
    ]) {
      m.dispose();
    }
    baseRig.dispose();
  };

  return {
    root: baseRig.root,
    bindShopkeeper,
    setInteriorFill,
    update,
    dispose,
  };
}
