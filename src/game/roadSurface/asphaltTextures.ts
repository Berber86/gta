import * as THREE from "three";
import { ARTERIAL_ASPHALT, CROSS_ASPHALT, generateAsphaltPixels, type AsphaltPixels } from "./asphalt";

export interface AsphaltMaps {
  color: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
}

function texture(pixels: AsphaltPixels, data: Uint8ClampedArray, srgb: boolean, anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = pixels.size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to create asphalt texture");
  const image = context.createImageData(pixels.size, pixels.size);
  image.data.set(data);
  context.putImageData(image, 0, 0);
  const result = new THREE.CanvasTexture(canvas);
  result.wrapS = result.wrapT = THREE.RepeatWrapping;
  result.anisotropy = anisotropy;
  if (srgb) result.colorSpace = THREE.SRGBColorSpace;
  return result;
}

export function createAsphaltMaps(kind: "arterial" | "cross", repeatX: number, repeatY: number, anisotropy = 4): AsphaltMaps {
  const pixels = generateAsphaltPixels(256, kind === "arterial" ? ARTERIAL_ASPHALT : CROSS_ASPHALT);
  const maps = {
    color: texture(pixels, pixels.color, true, anisotropy),
    normal: texture(pixels, pixels.normal, false, anisotropy),
    roughness: texture(pixels, pixels.roughness, false, anisotropy),
  };
  for (const map of Object.values(maps)) {
    map.repeat.set(repeatX, repeatY);
    map.needsUpdate = true;
  }
  return maps;
}

export function disposeAsphaltMaps(maps: AsphaltMaps): void {
  for (const map of Object.values(maps)) map.dispose();
}
