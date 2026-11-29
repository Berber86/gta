import * as THREE from "three";
import type { AtmosphereProfile } from "./atmosphere";

/** The reflection environment tracks the sky preset rather than staying orange. */
export function createSkyTexture(profile: AtmosphereProfile): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 8;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to create sky texture");
  const gradient = context.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, profile.skyTop);
  gradient.addColorStop(0.4, profile.skyMiddle);
  gradient.addColorStop(0.5, profile.skyHorizon);
  gradient.addColorStop(0.58, profile.skyHorizon);
  gradient.addColorStop(1, profile.skyGround);
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
