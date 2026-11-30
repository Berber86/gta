import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * A pigeon is mostly plumage, so the colour has to live in the geometry: the
 * blue-grey back, the paler breast, the two dark bars across the folded wing and
 * that green-to-purple neck. All of it is vertex colour, so one instanced mesh
 * with one material can still show every bird tinted a little differently.
 */
type Paint = THREE.Color | ((x: number, y: number, z: number) => THREE.Color);

const BODY = new THREE.Color("#b9c2c6");
const BREAST = new THREE.Color("#c9d1d3");
const WING = new THREE.Color("#8d979c");
const BAR = new THREE.Color("#4b5458");
const TAIL = new THREE.Color("#9aa3a7");
const BEAK = new THREE.Color("#5c5850");
const LEG = new THREE.Color("#b28a7c");

function paint(geometry: THREE.BufferGeometry, colour: Paint) {
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const value = typeof colour === "function"
      ? colour(position.getX(i), position.getY(i), position.getZ(i))
      : colour;
    colors[i * 3] = value.r;
    colors[i * 3 + 1] = value.g;
    colors[i * 3 + 2] = value.b;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** The neck is the one place a pigeon is not grey: teal at the back, wine at the
 *  front, the way the light catches the hackles. */
function neckColour(_x: number, _y: number, z: number): THREE.Color {
  const t = Math.max(0, Math.min(1, (z + 0.06) / 0.14));
  const teal = new THREE.Color("#2f6f5e");
  const wine = new THREE.Color("#6b4066");
  return teal.clone().lerp(wine, t);
}

/** Feet-down body: the origin is at the pavement, the bird sits on top of it. */
export function pigeonBodyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const body = new THREE.SphereGeometry(0.082, 12, 9);
  body.scale(1.02, 0.92, 1.45);
  body.translate(0, 0.132, -0.02);
  parts.push(paint(body, (_x, _y, z) => (z > 0.03 ? BREAST : BODY)));

  // A short neck band, mostly sunk into the shoulders: only the hackles show.
  const neck = new THREE.CylinderGeometry(0.031, 0.048, 0.07, 10);
  neck.rotateX(0.3);
  neck.translate(0, 0.187, 0.058);
  parts.push(paint(neck, neckColour));

  const head = new THREE.SphereGeometry(0.038, 10, 8);
  head.scale(1, 0.96, 1.1);
  head.translate(0, 0.221, 0.097);
  parts.push(paint(head, BODY));

  const beak = new THREE.ConeGeometry(0.011, 0.046, 6);
  beak.rotateX(Math.PI / 2);
  beak.translate(0, 0.215, 0.147);
  parts.push(paint(beak, BEAK));

  // Folded wings are bulges down the flanks, not flat panels: a squashed sphere
  // takes the light like feathers, where a box just looks like a box.
  for (const side of [-1, 1] as const) {
    const wing = new THREE.SphereGeometry(0.06, 9, 7);
    wing.scale(0.42, 0.64, 1.4);
    wing.rotateZ(side * 0.12);
    wing.rotateY(side * 0.05);
    wing.translate(side * 0.062, 0.143, -0.025);
    parts.push(paint(wing, (_x, _y, z) => (z > -0.075 && z < -0.025 ? BAR : WING)));
  }

  // Tail: three feathers fanned out, held just off the ground.
  for (const spread of [-1, 0, 1] as const) {
    const feather = new THREE.BoxGeometry(0.03, 0.01, 0.13);
    feather.rotateY(spread * 0.14);
    feather.rotateX(-0.14);
    feather.translate(spread * 0.016, 0.098, -0.17);
    parts.push(paint(feather, (_x, _y, z) => (z < -0.215 ? TAIL : WING)));
  }

  for (const side of [-1, 1] as const) {
    const leg = new THREE.CylinderGeometry(0.0055, 0.005, 0.07, 5);
    leg.translate(side * 0.026, 0.035, -0.004);
    parts.push(paint(leg, LEG));

    const foot = new THREE.BoxGeometry(0.024, 0.007, 0.038);
    foot.translate(side * 0.026, 0.004, 0.006);
    parts.push(paint(foot, LEG));
  }

  const merged = mergeGeometries(parts, false);
  for (const geometry of parts) geometry.dispose();
  if (!merged) throw new Error("Unable to merge pigeon geometry");
  merged.computeVertexNormals();
  return merged;
}

/**
 * One wing, hinged at the shoulder so a flap can rotate it about the body. The
 * leading edge is longer than the trailing one, which is enough to read as a
 * wing rather than a paddle.
 */
export function pigeonWingGeometry(side: 1 | -1): THREE.BufferGeometry {
  const shape = new THREE.BufferGeometry();
  const s = side;
  shape.setAttribute("position", new THREE.Float32BufferAttribute([
    0, 0, 0.05,
    s * 0.2, 0, 0.035,
    s * 0.19, 0, -0.055,
    0, 0, -0.06,
  ], 3));
  shape.setIndex([0, 1, 2, 0, 2, 3]);
  shape.computeVertexNormals();
  const colors = new Float32Array(12);
  for (let i = 0; i < 4; i++) {
    const tint = i === 1 || i === 2 ? 0.42 : 0.62;
    colors[i * 3] = tint;
    colors[i * 3 + 1] = tint * 1.02;
    colors[i * 3 + 2] = tint * 1.04;
  }
  shape.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return shape;
}
