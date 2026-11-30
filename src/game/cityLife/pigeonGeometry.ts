import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Feet-down body: the origin is at the pavement, the bird sits on top of it. */
export function pigeonBodyGeometry(): THREE.BufferGeometry {
  const body = new THREE.SphereGeometry(0.085, 9, 7);
  body.scale(1.12, 0.94, 1.6);
  body.translate(0, 0.115, -0.01);

  const head = new THREE.SphereGeometry(0.044, 8, 6);
  head.translate(0, 0.2, 0.115);

  const neck = new THREE.CylinderGeometry(0.038, 0.052, 0.07, 7);
  neck.rotateX(0.28);
  neck.translate(0, 0.168, 0.078);

  const beak = new THREE.ConeGeometry(0.013, 0.05, 5);
  beak.rotateX(Math.PI / 2);
  beak.translate(0, 0.196, 0.16);

  const tail = new THREE.BoxGeometry(0.075, 0.016, 0.13);
  tail.rotateX(-0.16);
  tail.translate(0, 0.098, -0.16);

  const legGeo = () => new THREE.CylinderGeometry(0.006, 0.006, 0.075, 4);
  const left = legGeo();
  left.translate(-0.026, 0.038, -0.005);
  const right = legGeo();
  right.translate(0.026, 0.038, -0.005);

  const merged = mergeGeometries([body, head, neck, beak, tail, left, right], false);
  for (const geometry of [body, head, neck, beak, tail, left, right]) geometry.dispose();
  if (!merged) throw new Error("Unable to merge pigeon geometry");
  merged.computeVertexNormals();
  return merged;
}

/** One wing, hinged at the shoulder so a flap can rotate it about the body. */
export function pigeonWingGeometry(side: 1 | -1): THREE.BufferGeometry {
  const wing = new THREE.PlaneGeometry(0.17, 0.1, 1, 1);
  wing.rotateX(-Math.PI / 2);
  wing.rotateY(side * 0.22);
  wing.translate(side * 0.085, 0, 0);
  return wing;
}
