import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { createDrainLayout, createRoadArrows, createSidewalkDebris, createSpeedSigns } from "./streetDetails";
import { createWarningSigns } from "../composition/utilityLines";
import { arrowTexture, debrisTexture, drainTexture, leftArrowTexture, speedSignTexture, turnArrowTexture, warningSignTexture } from "./streetTextures";
import { PAVEMENT_TOP } from "../composition/lotSurfaces";
import { useQuality } from "../performance/QualityContext";
import { inWorldScopeXZ, type WorldScope } from "../world";

const dummy = new THREE.Object3D();
const shade = new THREE.Color();

function RoadArrows({ scope }: { scope: WorldScope }) {
  const straightRef = useRef<THREE.InstancedMesh>(null);
  const comboRef = useRef<THREE.InstancedMesh>(null);
  const leftRef = useRef<THREE.InstancedMesh>(null);
  const arrows = useMemo(
    () => createRoadArrows().filter((a) => inWorldScopeXZ(a.x, a.z, scope, -6, -4)),
    [scope],
  );
  const straightArrows = useMemo(() => arrows.filter((a) => a.kind !== "combo" && a.kind !== "left"), [arrows]);
  const comboArrows = useMemo(() => arrows.filter((a) => a.kind === "combo"), [arrows]);
  const leftArrows = useMemo(() => arrows.filter((a) => a.kind === "left"), [arrows]);
  const straightTex = useMemo(() => arrowTexture(), []);
  const comboTex = useMemo(() => turnArrowTexture(), []);
  const leftTex = useMemo(() => leftArrowTexture(), []);
  useEffect(() => () => {
    straightTex.dispose();
    comboTex.dispose();
    leftTex.dispose();
  }, [straightTex, comboTex, leftTex]);
  useLayoutEffect(() => {
    if (straightRef.current) {
      straightArrows.forEach((arrow, index) => {
        dummy.position.set(arrow.x, 0.016, arrow.z);
        dummy.rotation.set(-Math.PI / 2, 0, arrow.yaw);
        dummy.scale.set(1.08 * arrow.scale, 3.1 * arrow.scale, 1);
        dummy.updateMatrix();
        straightRef.current!.setMatrixAt(index, dummy.matrix);
      });
      straightRef.current.instanceMatrix.needsUpdate = true;
      straightRef.current.computeBoundingSphere();
    }
    if (comboRef.current) {
      comboArrows.forEach((arrow, index) => {
        dummy.position.set(arrow.x, 0.016, arrow.z);
        dummy.rotation.set(-Math.PI / 2, 0, arrow.yaw);
        dummy.scale.set(1.38 * arrow.scale, 3.1 * arrow.scale, 1);
        dummy.updateMatrix();
        comboRef.current!.setMatrixAt(index, dummy.matrix);
      });
      comboRef.current.instanceMatrix.needsUpdate = true;
      comboRef.current.computeBoundingSphere();
    }
    if (leftRef.current) {
      leftArrows.forEach((arrow, index) => {
        dummy.position.set(arrow.x, 0.016, arrow.z);
        dummy.rotation.set(-Math.PI / 2, 0, arrow.yaw);
        dummy.scale.set(1.32 * arrow.scale, 3.05 * arrow.scale, 1);
        dummy.updateMatrix();
        leftRef.current!.setMatrixAt(index, dummy.matrix);
      });
      leftRef.current.instanceMatrix.needsUpdate = true;
      leftRef.current.computeBoundingSphere();
    }
  }, [straightArrows, comboArrows, leftArrows]);
  return <>
    <instancedMesh ref={straightRef} args={[undefined, undefined, Math.max(1, straightArrows.length)]}>
      <planeGeometry />
      <meshStandardMaterial map={straightTex} transparent alphaTest={0.12} roughness={0.92} depthWrite={false} />
    </instancedMesh>
    <instancedMesh ref={comboRef} args={[undefined, undefined, Math.max(1, comboArrows.length)]}>
      <planeGeometry />
      <meshStandardMaterial map={comboTex} transparent alphaTest={0.12} roughness={0.92} depthWrite={false} />
    </instancedMesh>
    <instancedMesh ref={leftRef} args={[undefined, undefined, Math.max(1, leftArrows.length)]}>
      <planeGeometry />
      <meshStandardMaterial map={leftTex} transparent alphaTest={0.12} roughness={0.92} depthWrite={false} />
    </instancedMesh>
  </>;
}

function RoadDrains({ scope }: { scope: WorldScope }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const drains = useMemo(() => createDrainLayout().filter((d) => inWorldScopeXZ(d.x, d.z, scope, -2, -2)), [scope]);
  const texture = useMemo(drainTexture, []);
  useEffect(() => () => texture.dispose(), [texture]);
  useLayoutEffect(() => {
    if (!ref.current) return;
    drains.forEach((drain, index) => {
      dummy.position.set(drain.x, 0.022, drain.z);
      dummy.rotation.set(-Math.PI / 2, 0, drain.yaw);
      dummy.scale.set(0.45, 1, 1);
      dummy.updateMatrix();
      ref.current!.setMatrixAt(index, dummy.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  }, [drains]);
  return <instancedMesh ref={ref} args={[undefined, undefined, Math.max(1, drains.length)]}>
    <planeGeometry />
    <meshStandardMaterial map={texture} roughness={0.7} metalness={0.45} />
  </instancedMesh>;
}

function SpeedSigns({ scope }: { scope: WorldScope }) {
  const posts = useRef<THREE.InstancedMesh>(null);
  const signs = useRef<THREE.InstancedMesh>(null);
  const layout = useMemo(() => createSpeedSigns().filter((s) => inWorldScopeXZ(s.x, s.z, scope, -2, -2)), [scope]);
  const texture = useMemo(speedSignTexture, []);
  useEffect(() => () => texture.dispose(), [texture]);
  useLayoutEffect(() => {
    if (!posts.current || !signs.current) return;
    layout.forEach((sign, index) => {
      dummy.position.set(sign.x, 1.45, sign.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.07, 2.9, 0.07);
      dummy.updateMatrix();
      posts.current!.setMatrixAt(index, dummy.matrix);
      dummy.position.set(sign.x, 2.65, sign.z + (sign.yaw === 0 ? 0.05 : -0.05));
      dummy.rotation.set(0, sign.yaw, 0);
      dummy.scale.set(0.7, 0.7, 1);
      dummy.updateMatrix();
      signs.current!.setMatrixAt(index, dummy.matrix);
    });
    posts.current.instanceMatrix.needsUpdate = true;
    signs.current.instanceMatrix.needsUpdate = true;
  }, [layout]);
  return <>
    <instancedMesh ref={posts} args={[undefined, undefined, Math.max(1, layout.length)]}>
      <boxGeometry />
      <meshStandardMaterial color="#69706c" roughness={0.6} metalness={0.5} />
    </instancedMesh>
    <instancedMesh ref={signs} args={[undefined, undefined, Math.max(1, layout.length)]}>
      <planeGeometry />
      <meshStandardMaterial map={texture} transparent alphaTest={0.25} roughness={0.8} />
    </instancedMesh>
  </>;
}

function SidewalkDebris({ scope }: { scope: WorldScope }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const layout = useMemo(() => createSidewalkDebris().filter((d) => inWorldScopeXZ(d.x, d.z, scope, -2, -2)), [scope]);
  const texture = useMemo(() => debrisTexture(), []);
  useEffect(() => () => texture.dispose(), [texture]);
  useLayoutEffect(() => {
    if (!ref.current) return;
    layout.forEach((debris, index) => {
      dummy.position.set(debris.x, 0.157, debris.z);
      dummy.rotation.set(-Math.PI / 2, 0, debris.yaw);
      dummy.scale.setScalar(debris.scale);
      dummy.updateMatrix();
      ref.current!.setMatrixAt(index, dummy.matrix);
      shade.setScalar(debris.tint);
      ref.current!.setColorAt(index, shade);
    });
    ref.current.instanceMatrix.needsUpdate = true;
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
  }, [layout]);
  return <instancedMesh ref={ref} args={[undefined, undefined, Math.max(1, layout.length)]}>
    <planeGeometry />
    <meshStandardMaterial map={texture} transparent alphaTest={0.1} roughness={1} depthWrite={false} />
  </instancedMesh>;
}

function WarningSigns({ scope }: { scope: WorldScope }) {
  const high = useQuality().tier === "high";
  const posts = useRef<THREE.InstancedMesh>(null);
  const signs = useRef<THREE.InstancedMesh>(null);
  const layout = useMemo(() => createWarningSigns().filter((w) => inWorldScopeXZ(w.x, w.z, scope, -2, -3)), [scope]);
  const texture = useMemo(warningSignTexture, []);
  useEffect(() => () => texture.dispose(), [texture]);
  useLayoutEffect(() => {
    if (!posts.current || !signs.current) return;
    layout.forEach((sign, index) => {
      dummy.position.set(sign.x, PAVEMENT_TOP + 1.35, sign.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.06, 2.7, 0.06);
      dummy.updateMatrix();
      posts.current!.setMatrixAt(index, dummy.matrix);
      dummy.position.set(sign.x, PAVEMENT_TOP + 2.55, sign.z + (sign.yaw === 0 ? 0.045 : -0.045));
      dummy.rotation.set(0, sign.yaw, 0);
      dummy.scale.set(0.76, 0.76, 1);
      dummy.updateMatrix();
      signs.current!.setMatrixAt(index, dummy.matrix);
    });
    posts.current.instanceMatrix.needsUpdate = true;
    signs.current.instanceMatrix.needsUpdate = true;
  }, [layout]);
  return <>
    <instancedMesh ref={posts} args={[undefined, undefined, Math.max(1, layout.length)]} castShadow={high}>
      <boxGeometry />
      <meshStandardMaterial color="#585f5d" roughness={0.55} metalness={0.55} />
    </instancedMesh>
    <instancedMesh ref={signs} args={[undefined, undefined, Math.max(1, layout.length)]}>
      <planeGeometry />
      <meshStandardMaterial map={texture} transparent alphaTest={0.25} roughness={0.68} side={THREE.DoubleSide} />
    </instancedMesh>
  </>;
}

export function StreetDetails({ scope = "full" }: { scope?: WorldScope }) {
  return <group>
    <RoadArrows scope={scope} />
    <RoadDrains scope={scope} />
    <SpeedSigns scope={scope} />
    <WarningSigns scope={scope} />
    <SidewalkDebris scope={scope} />
  </group>;
}
