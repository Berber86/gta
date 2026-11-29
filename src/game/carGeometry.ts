import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

let bodyGeo: THREE.BufferGeometry | null = null;
let glassGeo: THREE.BufferGeometry | null = null;
let wheelsGeo: THREE.BufferGeometry | null = null;

/** Extrude a side-profile shape sideways, bevel it, then taper the top (tumblehome). */
function extrudeProfile(shape: THREE.Shape, width: number, bevel: number, taperFrom: number, taperAmount: number, segs = 5) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.9,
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

export function getCarBody() {
  if (bodyGeo) return bodyGeo;
  const s = new THREE.Shape();
  // x = along car (+ = front), y = up. Start at rear bottom, go clockwise over the roof line.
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
  bodyGeo = extrudeProfile(s, 1.9, 0.09, 0.78, 0.08);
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
  glassGeo = extrudeProfile(s, 1.74, 0.07, 1.0, 0.22, 4);
  return glassGeo;
}

/** Four wheels merged into one geometry, ready for instancing. */
export function getCarWheels() {
  if (wheelsGeo) return wheelsGeo;
  const parts: THREE.BufferGeometry[] = [];
  for (const x of [-0.82, 0.82]) {
    for (const z of [-1.5, 1.5]) {
      const g = new THREE.CylinderGeometry(0.37, 0.37, 0.26, 12);
      g.rotateZ(Math.PI / 2);
      g.translate(x, 0.37, z);
      parts.push(g);
    }
  }
  wheelsGeo = mergeGeometries(parts, false)!;
  parts.forEach((part) => part.dispose());
  return wheelsGeo;
}
