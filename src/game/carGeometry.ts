import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

let bodyGeo: THREE.BufferGeometry | null = null;
let glassGeo: THREE.BufferGeometry | null = null;
let trimGeo: THREE.BufferGeometry | null = null;

/**
 * Extrude a side-profile shape sideways, bevel it, then taper the top (tumblehome).
 *
 * `bevelThickness` and `bevelSize` are separate: the bevel has to round the
 * shoulder (across the car) without ballooning the nose and tail along its
 * length, and one number for both is why the shell read as a pressed plastic
 * shell -- every edge rounded by the same 9 cm.
 */
function extrudeProfile(
  shape: THREE.Shape,
  width: number,
  bevel: number,
  taperFrom: number,
  taperAmount: number,
  segs = 5,
  bevelThickness = bevel,
) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2,
    bevelEnabled: true,
    bevelThickness,
    bevelSize: bevel,
    bevelSegments: segs,
    curveSegments: 14,
  });
  // shape x (forward) -> world z, extrusion -> world x
  g.rotateY(-Math.PI / 2);
  g.translate((width - bevel * 2) / 2, 0, 0);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > taperFrom) {
      const t = (y - taperFrom) / 0.6;
      pos.setX(i, pos.getX(i) * (1 - taperAmount * Math.min(t, 1.2)));
    }
  }
  // drop per-face normals/uvs so coincident vertices merge -> smooth shading over bevels
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  const merged = mergeVertices(g, 1e-3);
  merged.computeVertexNormals();
  return merged;
}

/**
 * Side profile of the body, from the rear bumper clockwise over the roof line.
 * x = along the car (+ is the nose), y = up.
 *
 * This is the shell the player sees for the first second of a drive, and on any
 * device where the imported model cannot be decoded. It used to be a single
 * closed shape, so the car had no door shut line, no sill and no separate
 * bumper: one smooth extrusion reads as a moulded toy however good the paint is.
 */
function bodyProfile() {
  const s = new THREE.Shape();
  s.moveTo(-2.3, 0.42);
  s.lineTo(-2.42, 0.62);
  s.quadraticCurveTo(-2.46, 0.86, -2.3, 0.96);
  s.lineTo(-1.5, 1.04); // trunk lid
  s.lineTo(-0.95, 1.04); // beltline under rear glass
  s.lineTo(1.2, 1.0); // beltline under windshield / cowl
  s.quadraticCurveTo(1.9, 0.92, 2.3, 0.82); // hood
  s.quadraticCurveTo(2.5, 0.72, 2.46, 0.56); // nose
  s.lineTo(2.4, 0.38);
  s.lineTo(2.05, 0.3);
  // front wheel arch
  s.lineTo(1.98, 0.3);
  s.absarc(1.5, 0.34, 0.47, 0, Math.PI, false);
  s.lineTo(0.9, 0.3);
  s.lineTo(-0.95, 0.3);
  // rear wheel arch
  s.absarc(-1.5, 0.34, 0.47, 0, Math.PI, false);
  s.lineTo(-2.1, 0.3);
  s.closePath();
  return s;
}

export function getCarBody() {
  if (bodyGeo) return bodyGeo;
  // A shallower bevel rounds the shoulder without fattening the ends; 7 cm of
  // thickness against 4.5 cm of reach keeps the nose crisp.
  bodyGeo = extrudeProfile(bodyProfile(), 1.9, 0.045, 0.78, 0.06, 5, 0.07);
  return bodyGeo;
}

export function getCarGlass() {
  if (glassGeo) return glassGeo;
  const s = new THREE.Shape();
  s.moveTo(-1.52, 1.0);
  s.quadraticCurveTo(-0.95, 1.38, -0.5, 1.46); // rear glass
  s.lineTo(0.45, 1.47); // roof
  s.quadraticCurveTo(0.95, 1.3, 1.25, 1.0); // windshield
  s.closePath();
  glassGeo = extrudeProfile(s, 1.74, 0.05, 1.0, 0.16, 4, 0.05);
  return glassGeo;
}

/**
 * The shut lines, as a thin inset band laid on each flank: two door cuts, the
 * sill along the bottom and the bonnet cut across the top. An extrusion has no
 * UVs to paint them into, and a separate hairline mesh is cheaper than
 * re-topologising the shell for the one second it is on screen.
 */
export function getCarTrim() {
  if (trimGeo) return trimGeo;
  const parts: THREE.BufferGeometry[] = [];
  // The flank is at |x| = 0.975 all the way up to the roof line (the outward tilt
  // happens above that), so the cuts sit a few millimetres proud of it. The door
  // cuts run from the sill to the beltline and stop there: the glass is a separate
  // extrusion inset by 8 cm, and a cut above the beltline would float in the gap.
  const flank = (x: number) => {
    const side = Math.sign(x);
    for (const z of [-0.62, 0.72]) {
      const g = new THREE.PlaneGeometry(0.01, 0.44);
      g.rotateY(side > 0 ? Math.PI / 2 : -Math.PI / 2);
      g.translate(x, 0.55, z);
      parts.push(g);
    }
    // Sill: a 25 mm shadow line under both doors.
    const sill = new THREE.PlaneGeometry(1.5, 0.025);
    sill.rotateY(side > 0 ? Math.PI / 2 : -Math.PI / 2);
    sill.translate(x, 0.4, 0.05);
    parts.push(sill);
  };
  flank(0.978);
  flank(-0.978);
  // Bonnet cut in the flat between the cowl and the windshield base, and the boot
  // cut behind the rear glass. The deck heights come from the profile, not from a
  // round number: a seam 3 cm under the surface is invisible.
  for (const [y, z, width] of [[1.03, 1.26, 1.56], [1.05, -1.29, 1.7]] as const) {
    const seam = new THREE.PlaneGeometry(width, 0.014);
    seam.rotateX(-Math.PI / 2);
    seam.translate(0, y, z);
    parts.push(seam);
  }
  trimGeo = parts.length > 1 ? mergeParts(parts) : parts[0];
  return trimGeo;
}

function mergeParts(parts: THREE.BufferGeometry[]) {
  // Small manual merge: the geometries share the same attribute layout.
  const positions: number[] = [];
  const indices: number[] = [];
  let offset = 0;
  for (const part of parts) {
    const pos = part.getAttribute("position");
    const index = part.getIndex();
    for (let i = 0; i < pos.count; i++) positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
    if (index) for (let i = 0; i < index.count; i++) indices.push(offset + index.getX(i));
    else for (let i = 0; i < pos.count; i++) indices.push(offset + i);
    offset += pos.count;
    part.dispose();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
