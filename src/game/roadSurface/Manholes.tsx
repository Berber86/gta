import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { createManholes } from "./manholes";
import { inWorldScopeXZ, type WorldScope } from "../world";

/** Concrete collar slab surrounding each manhole cover (weathered asphalt-blended stone). */
function apronTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to create manhole apron texture");
  ctx.clearRect(0, 0, 128, 128);

  // Softly weathered concrete collar with feathered perimeter against asphalt
  ctx.fillStyle = "#7a7871";
  ctx.fillRect(6, 6, 116, 116);
  ctx.strokeStyle = "rgba(44,43,40,0.62)";
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 112, 112);
  ctx.strokeStyle = "rgba(182,178,168,0.28)";
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 12, 104, 104);

  // Hairline diagonal concrete collar relief joints
  ctx.strokeStyle = "rgba(38,37,35,0.34)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(8, 8);
  ctx.lineTo(28, 28);
  ctx.moveTo(120, 8);
  ctx.lineTo(100, 28);
  ctx.moveTo(8, 120);
  ctx.lineTo(28, 100);
  ctx.moveTo(120, 120);
  ctx.lineTo(100, 100);
  ctx.stroke();

  for (let i = 0; i < 320; i++) {
    const x = ((i * 73) % 112) + 8;
    const y = ((i * 41) % 112) + 8;
    ctx.fillStyle = i % 2 ? "rgba(210,206,196,0.14)" : "rgba(36,35,32,0.16)";
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Cast-iron pattern is baked into one small texture shared across the city. */
function manholeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to create utility cover texture");
  ctx.beginPath();
  ctx.arc(128, 128, 123, 0, Math.PI * 2);
  ctx.fillStyle = "#5b5f5c";
  ctx.fill();
  ctx.strokeStyle = "#b0aea2";
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(128, 128, 108, 0, Math.PI * 2);
  ctx.strokeStyle = "#2f3330";
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.arc(128, 128, 100, 0, Math.PI * 2);
  ctx.clip();
  ctx.strokeStyle = "#7b8078";
  ctx.lineWidth = 4;
  for (let i = -256; i <= 256; i += 24) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.moveTo(i + 256, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(128, 128, 42, 0, Math.PI * 2);
  ctx.fillStyle = "#5c605c";
  ctx.fill();
  ctx.strokeStyle = "#9ca096";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = "#c0c1b4";
  ctx.font = "bold 19px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("CITY", 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function Manholes({ scope = "full" }: { scope?: WorldScope }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const apronRef = useRef<THREE.InstancedMesh>(null);
  const covers = useMemo(
    () => createManholes().filter((cover) => inWorldScopeXZ(cover.x, cover.z, scope, -3, -3)),
    [scope],
  );
  const texture = useMemo(manholeTexture, []);
  const apronTex = useMemo(apronTexture, []);
  useEffect(() => () => {
    texture.dispose();
    apronTex.dispose();
  }, [texture, apronTex]);
  useLayoutEffect(() => {
    if (!ref.current || !apronRef.current) return;
    const object = new THREE.Object3D();
    const color = new THREE.Color();
    covers.forEach((cover, index) => {
      object.position.set(cover.x, 0.010, cover.z);
      object.rotation.set(-Math.PI / 2, 0, 0);
      object.scale.set(cover.radius * 3.15, cover.radius * 3.15, 1);
      object.updateMatrix();
      apronRef.current!.setMatrixAt(index, object.matrix);

      object.position.set(cover.x, 0.017, cover.z);
      object.rotation.set(-Math.PI / 2, 0, cover.rotation);
      object.scale.set(cover.radius * 2, cover.radius * 2, 1);
      object.updateMatrix();
      ref.current!.setMatrixAt(index, object.matrix);
      color.setScalar(cover.shade);
      ref.current!.setColorAt(index, color);
    });
    apronRef.current.instanceMatrix.needsUpdate = true;
    apronRef.current.computeBoundingSphere();
    ref.current.instanceMatrix.needsUpdate = true;
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [covers]);
  return (
    <>
      <instancedMesh ref={apronRef} args={[undefined, undefined, Math.max(1, covers.length)]} receiveShadow>
        <planeGeometry />
        <meshStandardMaterial map={apronTex} transparent alphaTest={0.05} roughness={0.93} polygonOffset polygonOffsetFactor={-1} />
      </instancedMesh>
      <instancedMesh ref={ref} args={[undefined, undefined, Math.max(1, covers.length)]} receiveShadow>
        <planeGeometry />
        <meshStandardMaterial map={texture} transparent alphaTest={0.5} metalness={0.68} roughness={0.56} polygonOffset polygonOffsetFactor={-4} />
      </instancedMesh>
    </>
  );
}
