import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { createManholes } from "./manholes";

/**
 * Square poured-concrete asphalt collar with tar-sealed perimeter seam + round
 * waffle-ribbed cast-iron municipal manhole cover (matching `images.jpg`).
 */
function manholeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to create utility cover texture");

  ctx.clearRect(0, 0, 256, 256);

  // Outer dark bitumen tar-seal apron (`8..248`)
  ctx.fillStyle = "rgba(24, 26, 30, 0.88)";
  ctx.beginPath();
  ctx.roundRect(10, 10, 236, 236, 12);
  ctx.fill();

  // Weathered light-grey poured-concrete utility collar (`18..238`)
  ctx.fillStyle = "#95928a";
  ctx.beginPath();
  ctx.roundRect(18, 18, 220, 220, 7);
  ctx.fill();

  // Concrete aggregate speckle + subtle diagonal expansion crack
  for (let i = 0; i < 320; i++) {
    const px = 20 + ((i * 73) % 216);
    const py = 20 + ((i * 137) % 216);
    ctx.fillStyle = i % 2 === 0 ? "rgba(225,220,210,0.22)" : "rgba(58,56,52,0.22)";
    ctx.fillRect(px, py, 2.5, 2.5);
  }
  ctx.strokeStyle = "rgba(62, 58, 54, 0.45)";
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, 216, 216);

  // Cast-iron outer ring & recessed rim (`r = 86`)
  ctx.beginPath();
  ctx.arc(128, 128, 86, 0, Math.PI * 2);
  ctx.fillStyle = "#484c4a";
  ctx.fill();
  ctx.strokeStyle = "#252827";
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(128, 128, 76, 0, Math.PI * 2);
  ctx.strokeStyle = "#7d827c";
  ctx.lineWidth = 3;
  ctx.stroke();

  // Waffle-ribbed cast-iron lid interior
  ctx.save();
  ctx.beginPath();
  ctx.arc(128, 128, 72, 0, Math.PI * 2);
  ctx.clip();
  ctx.strokeStyle = "#696e68";
  ctx.lineWidth = 4;
  for (let i = -256; i <= 256; i += 20) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.moveTo(i + 256, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
  }
  ctx.restore();

  // Pick-holes on left & right of lid
  for (const px of [62, 194]) {
    ctx.fillStyle = "#1c1f1e";
    ctx.fillRect(px - 4, 123, 8, 10);
  }

  // Central embossed medallion
  ctx.beginPath();
  ctx.arc(128, 128, 30, 0, Math.PI * 2);
  ctx.fillStyle = "#4d524f";
  ctx.fill();
  ctx.strokeStyle = "#8d928a";
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = "#b5b7ab";
  ctx.font = "bold 14px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("SUNSET", 128, 122);
  ctx.font = "bold 10px sans-serif";
  ctx.fillText("DPW", 128, 136);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function Manholes() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const covers = useMemo(createManholes, []);
  const texture = useMemo(manholeTexture, []);
  useEffect(() => () => texture.dispose(), [texture]);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const object = new THREE.Object3D();
    const color = new THREE.Color();
    covers.forEach((cover, index) => {
      object.position.set(cover.x, 0.019, cover.z);
      object.rotation.set(-Math.PI / 2, 0, cover.rotation);
      // Scale accommodates the square poured-concrete collar around the cast-iron disc.
      object.scale.set(cover.radius * 2.85, cover.radius * 2.85, 1);
      object.updateMatrix();
      ref.current!.setMatrixAt(index, object.matrix);
      const v = cover.shade;
      ref.current!.setColorAt(index, color.setRGB(v, v, v * 0.98));
    });
    ref.current.instanceMatrix.needsUpdate = true;
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [covers]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, covers.length]} receiveShadow>
      <planeGeometry args={[1, 1]} />
      <meshStandardMaterial
        map={texture}
        transparent
        alphaTest={0.25}
        roughness={0.68}
        metalness={0.32}
        polygonOffset
        polygonOffsetFactor={-2}
      />
    </instancedMesh>
  );
}
