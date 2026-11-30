import * as THREE from "three";

/**
 * Surface relief: the thing that separates a render from a room.
 *
 * Measured against the reference interior, 47 % of this game's pixels had no
 * local variation at all, against 27 % in the reference: the plaster, the
 * floorboards and the bar top were each a single flat colour under one even
 * light, and a flat colour is a flat colour whatever the lighting does. Three
 * maps fix it, all drawn from the same canvas the colour already comes from:
 *
 *  - a **bump map**, so the grain of the plaster and the joints between the
 *    boards catch the light in the shader;
 *  - a **roughness map**, so a wiped wall is dull in the hollows and polished
 *    on the ridges, which is what makes a surface read as a material and not
 *    as a decal;
 *  - the colour map, already there, with its existing micro-speckle.
 *
 * The bump is generated from luminance: every mark the painter draws in the
 * colour map is a change of height, so a trowel blob becomes a swell and a
 * board joint becomes a groove without a second canvas to keep in sync.
 */
export interface SurfaceRelief {
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
}

/**
 * Derive a bump map and a roughness map from a finished colour canvas.
 *
 * `grain` is the height range in 8-bit units: plaster wants a shallow one so
 * trowel work reads as texture rather than as a mountain range, timber wants a
 * deeper one for the joints. `base` is the roughness of the flat surface, and
 * `depth` how far the hollows are rougher than the ridges.
 */
/**
 * The pixel half of the relief, kept separate from the canvas so it can be
 * tested in a plain Node process: given RGBA source pixels, return the bump and
 * the roughness in the same layout.
 */
export function reliefPixels(
  read: Uint8ClampedArray,
  count: number,
  options: { grain: number; base: number; depth: number },
): { bump: Uint8ClampedArray; roughness: Uint8ClampedArray } {
  const bump = new Uint8ClampedArray(count * 4);
  const roughness = new Uint8ClampedArray(count * 4);
  const scale = options.grain / 32;
  for (let i = 0; i < count; i++) {
    const r = read[i * 4];
    const g = read[i * 4 + 1];
    const b = read[i * 4 + 2];
    // Luminance, recentred on mid-grey: the average of a wall is neither a
    // mountain nor a pit, so the mean sits at 128 and the paint pulls up or
    // down around it.
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const offset = (luma - 128) * scale;
    const lifted = Math.max(0, Math.min(255, Math.round(128 + offset)));
    bump[i * 4] = lifted;
    bump[i * 4 + 1] = lifted;
    bump[i * 4 + 2] = lifted;
    bump[i * 4 + 3] = 255;
    // Roughness: a hollow is duller than a ridge. Dark marks in the colour map
    // are the joints and the pits, so they take the rougher end of the range.
    const value = Math.round(255 * Math.min(1, Math.max(0.04, options.base + ((-offset) / 255) * options.depth)));
    roughness[i * 4] = value;
    roughness[i * 4 + 1] = value;
    roughness[i * 4 + 2] = value;
    roughness[i * 4 + 3] = 255;
  }
  return { bump, roughness };
}

export function surfaceRelief(source: HTMLCanvasElement, options: { grain: number; base: number; depth: number }): SurfaceRelief {
  const { width, height } = source;
  const read = source.getContext("2d")!.getImageData(0, 0, width, height).data;
  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bumpCtx = bumpCanvas.getContext("2d")!;
  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = width;
  roughCanvas.height = height;
  const roughCtx = roughCanvas.getContext("2d")!;
  const bump = bumpCtx.createImageData(width, height);
  const rough = roughCtx.createImageData(width, height);
  const pixels = reliefPixels(read, width * height, options);
  bump.data.set(pixels.bump);
  rough.data.set(pixels.roughness);
  bumpCtx.putImageData(bump, 0, 0);
  roughCtx.putImageData(rough, 0, 0);
  const bumpTexture = new THREE.CanvasTexture(bumpCanvas);
  bumpTexture.wrapS = bumpTexture.wrapT = THREE.RepeatWrapping;
  bumpTexture.anisotropy = 4;
  const roughTexture = new THREE.CanvasTexture(roughCanvas);
  // Roughness is data, not colour: reading it as sRGB would crush every value
  // in the middle of the range and make the whole room look wet.
  roughTexture.colorSpace = THREE.NoColorSpace;
  roughTexture.wrapS = roughTexture.wrapT = THREE.RepeatWrapping;
  roughTexture.anisotropy = 4;
  return { bump: bumpTexture, roughness: roughTexture };
}
