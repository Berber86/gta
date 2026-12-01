import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { planStreetLitter, type LitterPile, type StreetLitterPlan } from "./litter";
import { createPavementsForScope, PAVEMENT_TOP } from "../composition/lotSurfaces";
import type { WorldScope } from "../world";
import { useQuality } from "../performance/QualityContext";

const dummy = new THREE.Object3D();
const colour = new THREE.Color();

/** How high off the paving each kind of pile is stacked. */
const PILE_COLOURS = {
  bags: ["#2b2f2a", "#31352c", "#24282a"],
  cardboard: ["#8a6a44", "#96754b", "#7d5f3d"],
  crate: ["#c9a63a", "#a8442f", "#3d6f8e"],
} as const;

function litterMaterials() {
  return {
    drum: new THREE.MeshStandardMaterial({ color: "#3f5a42", roughness: 0.72, metalness: 0.24 }),
    steel: new THREE.MeshStandardMaterial({ color: "#7c8480", roughness: 0.42, metalness: 0.62 }),
    lid: new THREE.MeshStandardMaterial({ color: "#2b3630", roughness: 0.56, metalness: 0.38 }),
    bags: new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.44, metalness: 0.04, flatShading: true }),
    cardboard: new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.94 }),
    crate: new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.72 }),
    cup: new THREE.MeshStandardMaterial({ color: "#e8e3d6", roughness: 0.7 }),
    butt: new THREE.MeshStandardMaterial({ color: "#d9cdb6", roughness: 0.9 }),
    can: new THREE.MeshStandardMaterial({ color: "#a8b0ae", roughness: 0.3, metalness: 0.72 }),
    paper: new THREE.MeshStandardMaterial({ color: "#d8d3c6", roughness: 0.95, side: THREE.DoubleSide }),
  };
}

/** Place `items` in an instanced mesh and park every spare slot out of sight. */
function fill<T>(
  mesh: THREE.InstancedMesh | null,
  items: readonly T[],
  place: (item: T, index: number) => void,
) {
  if (!mesh) return;
  items.forEach((item, index) => place(item, index));
  // An unplaced instance still draws at the origin, so the spares go underground.
  for (let index = items.length; index < mesh.count; index += 1) {
    dummy.position.set(0, -1000, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1e-4);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
}

function BinsAndPiles({ plan, high }: { plan: StreetLitterPlan; high: boolean }) {
  const materials = useMemo(litterMaterials, []);
  useEffect(() => () => {
    for (const material of Object.values(materials)) material.dispose();
  }, [materials]);
  const drums = useMemo(() => plan.bins.filter((bin) => bin.kind === "drum"), [plan]);
  const steel = useMemo(() => plan.bins.filter((bin) => bin.kind === "steel"), [plan]);
  const bagPiles = useMemo(() => plan.piles.filter((pile) => pile.kind === "bags"), [plan]);
  const cardboard = useMemo(() => plan.piles.filter((pile) => pile.kind === "cardboard"), [plan]);
  const crates = useMemo(() => plan.piles.filter((pile) => pile.kind === "crate"), [plan]);
  const bagCount = useMemo(() => bagPiles.reduce((total, pile) => total + pile.count, 0), [bagPiles]);
  const cardboardCount = useMemo(() => cardboard.reduce((total, pile) => total + pile.count, 0), [cardboard]);
  const crateCount = useMemo(() => crates.reduce((total, pile) => total + pile.count, 0), [crates]);

  // Bag, sheet and crate slots are numbered across all piles, so a pile knows
  // where its own instances start.
  const bagIndex = useMemo(() => {
    const map = new Map<LitterPile, number>();
    let cursor = 0;
    for (const pile of bagPiles) { map.set(pile, cursor); cursor += pile.count; }
    return map;
  }, [bagPiles]);
  const cardIndex = useMemo(() => {
    const map = new Map<LitterPile, number>();
    let cursor = 0;
    for (const pile of cardboard) { map.set(pile, cursor); cursor += pile.count; }
    return map;
  }, [cardboard]);
  const crateIndex = useMemo(() => {
    const map = new Map<LitterPile, number>();
    let cursor = 0;
    for (const pile of crates) { map.set(pile, cursor); cursor += pile.count; }
    return map;
  }, [crates]);

  const drumRef = useRef<THREE.InstancedMesh>(null);
  const drumLidRef = useRef<THREE.InstancedMesh>(null);
  const steelRef = useRef<THREE.InstancedMesh>(null);
  const steelLidRef = useRef<THREE.InstancedMesh>(null);
  const bagRef = useRef<THREE.InstancedMesh>(null);
  const cardboardRef = useRef<THREE.InstancedMesh>(null);
  const crateRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    fill(drumRef.current, drums, (bin: (typeof drums)[number], index) => {
      dummy.position.set(bin.x, PAVEMENT_TOP + 0.4, bin.z);
      dummy.rotation.set(0, bin.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      drumRef.current!.setMatrixAt(index, dummy.matrix);
      colour.setScalar(bin.tint);
      drumRef.current!.setColorAt(index, colour);
    });
    fill(drumLidRef.current, drums, (bin: (typeof drums)[number], index) => {
      dummy.position.set(bin.x, PAVEMENT_TOP + 0.82, bin.z);
      dummy.rotation.set(0, bin.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      drumLidRef.current!.setMatrixAt(index, dummy.matrix);
    });
    fill(steelRef.current, steel, (bin: (typeof steel)[number], index) => {
      dummy.position.set(bin.x, PAVEMENT_TOP + 0.42, bin.z);
      dummy.rotation.set(0, bin.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      steelRef.current!.setMatrixAt(index, dummy.matrix);
      colour.setScalar(bin.tint);
      steelRef.current!.setColorAt(index, colour);
    });
    fill(steelLidRef.current, steel, (bin: (typeof steel)[number], index) => {
      dummy.position.set(bin.x, PAVEMENT_TOP + 0.87, bin.z);
      dummy.rotation.set(0, bin.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      steelLidRef.current!.setMatrixAt(index, dummy.matrix);
    });

    // Bags are squashed lumps stacked against the bin, not neat parcels.
    bagPiles.forEach((pile) => {
      const start = bagIndex.get(pile) ?? 0;
      for (let i = 0; i < pile.count; i++) {
        const angle = pile.yaw + i * 1.9;
        const spread = 0.16 * i;
        dummy.position.set(
          pile.x + Math.cos(angle) * spread,
          PAVEMENT_TOP + 0.16 * pile.scale + (i > 2 ? 0.16 : 0),
          pile.z + Math.sin(angle) * spread,
        );
        dummy.rotation.set(0.1 * i, angle, 0.08 * (i % 2 ? 1 : -1));
        dummy.scale.set(pile.scale * 0.9, pile.scale * 0.72, pile.scale * 0.82);
        dummy.updateMatrix();
        bagRef.current!.setMatrixAt(start + i, dummy.matrix);
        colour.set(PILE_COLOURS.bags[i % PILE_COLOURS.bags.length]).multiplyScalar(pile.tint);
        bagRef.current!.setColorAt(start + i, colour);
      }
    });
    // Flattened cardboard leans against the wall in a stack.
    cardboard.forEach((pile) => {
      const start = cardIndex.get(pile) ?? 0;
      for (let i = 0; i < pile.count; i++) {
        dummy.position.set(
          pile.x + (i % 2 ? 0.04 : -0.03),
          PAVEMENT_TOP + 0.05 + i * 0.085,
          pile.z + i * 0.04,
        );
        dummy.rotation.set(0, pile.yaw + i * 0.22, 0);
        dummy.scale.set(pile.scale * (1 - i * 0.06), 1, pile.scale * (0.8 + i * 0.04));
        dummy.updateMatrix();
        cardboardRef.current!.setMatrixAt(start + i, dummy.matrix);
        colour.set(PILE_COLOURS.cardboard[i % PILE_COLOURS.cardboard.length]).multiplyScalar(pile.tint);
        cardboardRef.current!.setColorAt(start + i, colour);
      }
    });
    // Crates stack square, two up and two along.
    crates.forEach((pile) => {
      const start = crateIndex.get(pile) ?? 0;
      for (let i = 0; i < pile.count; i++) {
        const across = i % 2;
        const up = Math.floor(i / 2);
        dummy.position.set(
          pile.x + (across ? 0.24 : -0.02),
          PAVEMENT_TOP + 0.15 + up * 0.29,
          pile.z + (across ? 0.2 : -0.18),
        );
        dummy.rotation.set(0, pile.yaw + (across ? Math.PI / 2 : 0) + up * 0.1, 0);
        dummy.scale.setScalar(pile.scale);
        dummy.updateMatrix();
        crateRef.current!.setMatrixAt(start + i, dummy.matrix);
        colour.set(PILE_COLOURS.crate[(i + 1) % PILE_COLOURS.crate.length]).multiplyScalar(pile.tint);
        crateRef.current!.setColorAt(start + i, colour);
      }
    });

    for (const mesh of [bagRef.current, cardboardRef.current, crateRef.current]) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [drums, steel, bagPiles, cardboard, crates, bagIndex, cardIndex, crateIndex]);

  return <>
    <instancedMesh ref={drumRef} args={[undefined, materials.drum, Math.max(1, drums.length)]} castShadow={high} receiveShadow={high}>
      <cylinderGeometry args={[0.27, 0.24, 0.8, 10]} />
    </instancedMesh>
    <instancedMesh ref={drumLidRef} args={[undefined, materials.lid, Math.max(1, drums.length)]} castShadow={high}>
      <cylinderGeometry args={[0.29, 0.29, 0.06, 10]} />
    </instancedMesh>
    <instancedMesh ref={steelRef} args={[undefined, materials.steel, Math.max(1, steel.length)]} castShadow={high} receiveShadow={high}>
      <boxGeometry args={[0.46, 0.84, 0.4]} />
    </instancedMesh>
    <instancedMesh ref={steelLidRef} args={[undefined, materials.lid, Math.max(1, steel.length)]} castShadow={high}>
      <boxGeometry args={[0.5, 0.06, 0.44]} />
    </instancedMesh>
    <instancedMesh ref={bagRef} args={[undefined, materials.bags, Math.max(1, bagCount)]} castShadow={high} receiveShadow={high}>
      <icosahedronGeometry args={[0.32, 1]} />
    </instancedMesh>
    <instancedMesh ref={cardboardRef} args={[undefined, materials.cardboard, Math.max(1, cardboardCount)]} castShadow={high} receiveShadow={high}>
      <boxGeometry args={[0.66, 0.055, 0.86]} />
    </instancedMesh>
    <instancedMesh ref={crateRef} args={[undefined, materials.crate, Math.max(1, crateCount)]} castShadow={high} receiveShadow={high}>
      <boxGeometry args={[0.4, 0.28, 0.3]} />
    </instancedMesh>
  </>;
}

function LitterPieces({ plan }: { plan: StreetLitterPlan }) {
  const cups = useMemo(() => plan.pieces.filter((piece) => piece.kind === "cup"), [plan]);
  const cans = useMemo(() => plan.pieces.filter((piece) => piece.kind === "can"), [plan]);
  const papers = useMemo(() => plan.pieces.filter((piece) => piece.kind === "paper"), [plan]);
  const butts = useMemo(() => plan.pieces.filter((piece) => piece.kind === "butt"), [plan]);
  const materials = useMemo(litterMaterials, []);
  useEffect(() => () => {
    materials.cup.dispose();
    materials.can.dispose();
    materials.paper.dispose();
    materials.butt.dispose();
  }, [materials]);
  const cupRef = useRef<THREE.InstancedMesh>(null);
  const canRef = useRef<THREE.InstancedMesh>(null);
  const paperRef = useRef<THREE.InstancedMesh>(null);
  const buttRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    fill(cupRef.current, cups, (piece: (typeof cups)[number], index) => {
      dummy.position.set(piece.x, PAVEMENT_TOP + 0.014, piece.z);
      dummy.rotation.set(0, piece.yaw, Math.PI / 2);
      dummy.scale.setScalar(piece.scale);
      dummy.updateMatrix();
      cupRef.current!.setMatrixAt(index, dummy.matrix);
      colour.setScalar(piece.tint);
      cupRef.current!.setColorAt(index, colour);
    });
    fill(canRef.current, cans, (piece: (typeof cans)[number], index) => {
      dummy.position.set(piece.x, PAVEMENT_TOP + 0.012, piece.z);
      dummy.rotation.set(0, piece.yaw, Math.PI / 2);
      dummy.scale.setScalar(piece.scale);
      dummy.updateMatrix();
      canRef.current!.setMatrixAt(index, dummy.matrix);
      colour.setScalar(piece.tint);
      canRef.current!.setColorAt(index, colour);
    });
    fill(paperRef.current, papers, (piece: (typeof papers)[number], index) => {
      dummy.position.set(piece.x, PAVEMENT_TOP + 0.008, piece.z);
      dummy.rotation.set(-Math.PI / 2, 0, piece.yaw);
      dummy.scale.setScalar(piece.scale);
      dummy.updateMatrix();
      paperRef.current!.setMatrixAt(index, dummy.matrix);
      colour.setScalar(piece.tint);
      paperRef.current!.setColorAt(index, colour);
    });
    fill(buttRef.current, butts, (piece: (typeof butts)[number], index) => {
      dummy.position.set(piece.x, PAVEMENT_TOP + 0.006, piece.z);
      dummy.rotation.set(0, piece.yaw, Math.PI / 2);
      dummy.scale.setScalar(piece.scale);
      dummy.updateMatrix();
      buttRef.current!.setMatrixAt(index, dummy.matrix);
      colour.setScalar(piece.tint);
      buttRef.current!.setColorAt(index, colour);
    });
  }, [cups, cans, papers, butts]);

  return <>
    <instancedMesh ref={cupRef} args={[undefined, materials.cup, Math.max(1, cups.length)]}>
      <cylinderGeometry args={[0.036, 0.028, 0.1, 6]} />
    </instancedMesh>
    <instancedMesh ref={canRef} args={[undefined, materials.can, Math.max(1, cans.length)]}>
      <cylinderGeometry args={[0.033, 0.033, 0.115, 8]} />
    </instancedMesh>
    <instancedMesh ref={paperRef} args={[undefined, materials.paper, Math.max(1, papers.length)]}>
      <planeGeometry args={[0.18, 0.24]} />
    </instancedMesh>
    <instancedMesh ref={buttRef} args={[undefined, materials.butt, Math.max(1, butts.length)]}>
      <cylinderGeometry args={[0.0055, 0.006, 0.045, 4]} />
    </instancedMesh>
  </>;
}

/** Bins, waiting rubbish and wind-blown scraps on every stretch of pavement. */
export function StreetLitter({ scope = "full" }: { scope?: WorldScope }) {
  const high = useQuality().tier === "high";
  const strips = useMemo(() => createPavementsForScope(scope), [scope]);
  const plan = useMemo(() => planStreetLitter(strips, scope), [strips, scope]);
  return <group>
    <BinsAndPiles plan={plan} high={high} />
    <LitterPieces plan={plan} />
  </group>;
}
