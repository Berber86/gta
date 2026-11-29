import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { createDrainLayout, createRoadArrows, createSidewalkDebris, createSpeedSigns } from "./streetDetails";
import { createWarningSigns } from "../composition/utilityLines";
import { arrowTexture, debrisTexture, drainTexture, speedSignTexture, warningSignTexture } from "./streetTextures";
import { PAVEMENT_TOP } from "../composition/lotSurfaces";

const dummy = new THREE.Object3D();
const shade = new THREE.Color();

function RoadArrows() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const arrows = useMemo(createRoadArrows, []);
  const texture = useMemo(() => arrowTexture(), []);
  useEffect(() => () => texture.dispose(), [texture]);
  useLayoutEffect(() => {
    if (!ref.current) return;
    arrows.forEach((arrow, index) => {
      dummy.position.set(arrow.x, 0.016, arrow.z);
      dummy.rotation.set(-Math.PI / 2, 0, arrow.yaw);
      dummy.scale.set(1.05 * arrow.scale, 3 * arrow.scale, 1);
      dummy.updateMatrix();
      ref.current!.setMatrixAt(index, dummy.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  }, [arrows]);
  return <instancedMesh ref={ref} args={[undefined, undefined, arrows.length]}>
    <planeGeometry />
    <meshStandardMaterial map={texture} transparent alphaTest={0.12} roughness={0.95} depthWrite={false} />
  </instancedMesh>;
}

function RoadDrains() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const drains = useMemo(createDrainLayout, []);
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
  return <instancedMesh ref={ref} args={[undefined, undefined, drains.length]}>
    <planeGeometry />
    <meshStandardMaterial map={texture} roughness={0.7} metalness={0.45} />
  </instancedMesh>;
}

function SpeedSigns() {
  const posts = useRef<THREE.InstancedMesh>(null);
  const signs = useRef<THREE.InstancedMesh>(null);
  const layout = useMemo(createSpeedSigns, []);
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
    <instancedMesh ref={posts} args={[undefined, undefined, layout.length]}>
      <boxGeometry />
      <meshStandardMaterial color="#69706c" roughness={0.6} metalness={0.5} />
    </instancedMesh>
    <instancedMesh ref={signs} args={[undefined, undefined, layout.length]}>
      <planeGeometry />
      <meshStandardMaterial map={texture} transparent alphaTest={0.25} roughness={0.8} />
    </instancedMesh>
  </>;
}

function SidewalkDebris() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const layout = useMemo(createSidewalkDebris, []);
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
  return <instancedMesh ref={ref} args={[undefined, undefined, layout.length]}>
    <planeGeometry />
    <meshStandardMaterial map={texture} transparent alphaTest={0.1} roughness={1} depthWrite={false} />
  </instancedMesh>;
}

function WarningSigns() {
  const posts = useRef<THREE.InstancedMesh>(null);
  const signs = useRef<THREE.InstancedMesh>(null);
  const layout = useMemo(createWarningSigns, []);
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
    <instancedMesh ref={posts} args={[undefined, undefined, layout.length]} castShadow>
      <boxGeometry />
      <meshStandardMaterial color="#585f5d" roughness={0.55} metalness={0.55} />
    </instancedMesh>
    <instancedMesh ref={signs} args={[undefined, undefined, layout.length]}>
      <planeGeometry />
      <meshStandardMaterial map={texture} transparent alphaTest={0.25} roughness={0.68} side={THREE.DoubleSide} />
    </instancedMesh>
  </>;
}

export function StreetDetails() {
  return <group>
    <RoadArrows />
    <RoadDrains />
    <SpeedSigns />
    <WarningSigns />
    <SidewalkDebris />
  </group>;
}
