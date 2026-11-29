import * as THREE from "three";

/** A frond starts at the crown and bends down progressively towards its tip. */
export function createPalmFrondGeometry(segments = 12): THREE.BufferGeometry {
  const count = Math.max(2, Math.min(64, Math.floor(Number.isFinite(segments) ? segments : 12)));
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const x = 4.6 * t;
    const y = 0.45 * Math.sin(Math.PI * t) - 1.05 * t * t;
    for (const side of [-1, 1]) {
      positions.push(x, y - 0.12 * Math.sin(Math.PI * t), side * 1.15);
      // Canvas textures are flipped vertically by Three. Either side is symmetric.
      uvs.push(t, side === -1 ? 0 : 1);
    }
    if (i < count) {
      const n = i * 2;
      indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Correct endpoints for a cylinder rotated around its centre. */
export function palmTrunkPose(x: number, z: number, height: number, lean: number) {
  return {
    centerX: x - Math.sin(lean) * height / 2,
    centerY: Math.cos(lean) * height / 2,
    z,
    topX: x - Math.sin(lean) * height,
    topY: Math.cos(lean) * height,
  };
}
