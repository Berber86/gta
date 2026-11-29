/**
 * The crowd's face is painted onto the head sphere instead of modelled, because
 * forty instanced heads cannot afford eyes and ears as geometry. A SphereGeometry
 * maps the facing direction to u = 0.25, so one 512x256 strip holds a face at
 * every scale the player ever sees it from.
 *
 * Everything is greyscale on purpose: the head material multiplies this map by
 * the person's own skin colour, so one texture serves every complexion in the
 * crowd. That is also why the values are near white -- anything darker tints the
 * whole skull rather than just the features.
 */
import * as THREE from "three";
import { paintFace } from "./faceImage";

export const FACE_TILE = { width: 512, height: 256 } as const;
/** The facing direction on a sphere's UV seam. */
export const FACE_CENTRE_U = 0.25;

function canvas(width: number, height: number) {
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  return element;
}

let cached: THREE.CanvasTexture | null = null;

export function faceTexture(): THREE.CanvasTexture {
  if (cached) return cached;
  const { width: w, height: h } = FACE_TILE;
  const surface = canvas(w, h);
  paintFace(surface.getContext("2d")!, w, h);

  const texture = new THREE.CanvasTexture(surface);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  cached = texture;
  return texture;
}
