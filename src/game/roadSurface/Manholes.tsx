import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { createManholes } from "./manholes";
import { inWorldScopeXZ, type WorldScope } from "../world";

/** Cast-iron pattern is baked into one small texture shared across the city. */
function manholeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to create utility cover texture");
  ctx.beginPath();
  ctx.arc(128, 128, 123, 0, Math.PI * 2);
  ctx.fillStyle = "#555956";
  ctx.fill();
  ctx.strokeStyle = "#a09e92";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(128, 128, 108, 0, Math.PI * 2);
  ctx.strokeStyle = "#303431";
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.arc(128, 128, 100, 0, Math.PI * 2);
  ctx.clip();
  ctx.strokeStyle = "#737870";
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
  ctx.fillStyle = "#555a55";
  ctx.fill();
  ctx.strokeStyle = "#90958b";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = "#b1b2a5";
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
  useEffect(() => () => texture.dispose(), [texture]);
  useLayoutEffect(() => {
    if (!ref.current || !apronRef.current) return;
    const object = new THREE.Object3D();
    const color = new THREE.Color();
    covers.forEach((cover, index) => {
      object.position.set(cover.x, 0.015, cover.z);
      object.rotation.set(-Math.PI / 2, 0, 0);
      object.scale.set(cover.radius * 3.1, cover.radius * 3.1, 1);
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
        <meshStandardMaterial color="#8f8b82" roughness={0.94} polygonOffset polygonOffsetFactor={-1} />
      </instancedMesh>
      <instancedMesh ref={ref} args={[undefined, undefined, Math.max(1, covers.length)]}>
        <planeGeometry />
        <meshStandardMaterial map={texture} transparent alphaTest={0.5} metalness={0.65} roughness={0.72} />
      </instancedMesh>
    </>
  );
}
