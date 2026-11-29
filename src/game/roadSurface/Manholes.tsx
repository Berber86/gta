import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { createManholes } from "./manholes";
import { inWorldScopeXZ, type WorldScope } from "../world";

/** Concrete collar slab surrounding each manhole cover (matches sunlit street reference). */
function apronTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to create manhole apron texture");
  ctx.fillStyle = "#a39f96";
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = "rgba(62,59,54,0.52)";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 124, 124);
  ctx.strokeStyle = "rgba(240,236,226,0.28)";
  ctx.lineWidth = 2;
  ctx.strokeRect(6, 6, 116, 116);
  for (let i = 0; i < 240; i++) {
    const x = ((i * 73) % 120) + 4;
    const y = ((i * 41) % 120) + 4;
    ctx.fillStyle = i % 2 ? "rgba(255,250,240,0.12)" : "rgba(50,48,44,0.12)";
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
      object.position.set(cover.x, 0.015, cover.z);
      object.rotation.set(-Math.PI / 2, 0, 0);
      object.scale.set(cover.radius * 3.7, cover.radius * 3.7, 1);
      object.updateMatrix();
      apronRef.current!.setMatrixAt(index, object.matrix);

      object.position.set(cover.x, 0.019, cover.z);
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
        <meshStandardMaterial map={apronTex} roughness={0.92} polygonOffset polygonOffsetFactor={-1} />
      </instancedMesh>
      <instancedMesh ref={ref} args={[undefined, undefined, Math.max(1, covers.length)]}>
        <planeGeometry />
        <meshStandardMaterial map={texture} transparent alphaTest={0.5} metalness={0.68} roughness={0.62} />
      </instancedMesh>
    </>
  );
}
