import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

let bodyGeo: THREE.BufferGeometry | null = null;
let glassGeo: THREE.BufferGeometry | null = null;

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
  s.moveTo(-2.34, 0.42);
  s.lineTo(-2.46, 0.61);
  s.quadraticCurveTo(-2.47, 0.85, -2.31, 0.98);
  s.lineTo(-1.72, 1.04); // broad sedan trunk lid
  s.quadraticCurveTo(-1.48, 1.08, -1.22, 1.04); // rear shoulder below the glass
  s.lineTo(0.94, 1.03); // long, level beltline
  s.quadraticCurveTo(1.55, 0.99, 2.18, 0.86); // hood and front fender
  s.quadraticCurveTo(2.48, 0.77, 2.46, 0.58); // soft, upright nose
  s.lineTo(2.39, 0.38);
  s.lineTo(2.06, 0.3);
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
  s.moveTo(-1.52, 1.02);
  s.quadraticCurveTo(-1.06, 1.4, -0.56, 1.48); // fastback rear glass
  s.lineTo(0.42, 1.49); // low, broad roof
  s.quadraticCurveTo(0.94, 1.35, 1.25, 1.03); // swept windshield
  s.closePath();
  glassGeo = extrudeProfile(s, 1.76, 0.065, 1.0, 0.21, 5);
  return glassGeo;
}
