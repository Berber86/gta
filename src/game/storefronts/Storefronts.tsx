import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { BuildingInput } from "../architecture/design";
import { batchStorefronts, SHOP_STYLES, type ForecourtBatch, type LightPoolBatch, type ShopMaterial, type StoreBoxBatch, type StorePanelBatch } from "./layout";
import { Interiors, ShopInteriorLight } from "./Interiors";
import { createStoreTextures } from "./textures";
import { stoneStuccoTexture } from "../textures";
import { surfaceLighting } from "../graphics/surfaceLighting";
import { useSettings } from "../settings/store";
import { groupZ } from "../performance/Culling";
import { StreamingSection } from "../performance/StreamingSection";
import { useQuality } from "../performance/QualityContext";

interface MaterialDefinition {
  color: string;
  roughness: number;
  metalness: number;
  envMapIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  depthWrite?: boolean;
}

/** Which awning colour a shop's style uses; the valance matches the fabric. */
type AwningName = "awning-red" | "awning-green" | "awning-blue" | "awning-cream";
const batchStyleAwning = (style: number): AwningName => (SHOP_STYLES[style]?.awning ?? "awning-green") as AwningName;

const dummy = new THREE.Object3D();

const MATERIALS: Record<ShopMaterial, MaterialDefinition> = {
  frame: { color: "#364042", roughness: 0.45, metalness: 0.65 },
  stone: { color: "#cabfa9", roughness: 0.91, metalness: 0.02 },
  brass: { color: "#c4a26a", roughness: 0.36, metalness: 0.72 },
  door: { color: "#d8eaef", roughness: 0.04, metalness: 0.24, envMapIntensity: 1.65, transparent: true, opacity: 0.15, depthWrite: false },
  "awning-red": { color: "#ffffff", roughness: 0.93, metalness: 0 },
  "awning-green": { color: "#ffffff", roughness: 0.93, metalness: 0 },
  "awning-blue": { color: "#ffffff", roughness: 0.93, metalness: 0 },
  "awning-cream": { color: "#ffffff", roughness: 0.93, metalness: 0 },
  "awning-hero": { color: "#ffffff", roughness: 0.93, metalness: 0 },
};

function BoxBatch({
  batch,
  high,
  map,
}: {
  batch: StoreBoxBatch;
  high: boolean;
  map?: THREE.Texture;
}) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const transform = new THREE.Object3D();
    batch.boxes.forEach((item, index) => {
      transform.position.set(item.x, item.y, item.z);
      // Awnings are canvas on a frame and fall away from the wall; everything
      // else sits square on the frontage.
      transform.rotation.set(0, 0, item.pitch ?? 0);
      transform.scale.set(item.width, item.height, item.depth);
      transform.updateMatrix();
      mesh.current!.setMatrixAt(index, transform.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [batch]);
  const material = MATERIALS[batch.material];
  const castShadow = !material.transparent && (high || batch.material.startsWith("awning"));
  // Transparent leaves have no depth write, and an instanced batch cannot be
  // sorted per shop, so the blending order is pinned instead of guessed: the
  // glazed door draws before the shopfront pane in front of it.
  const order = material.transparent ? 1 : 0;
  return <instancedMesh ref={mesh} args={[undefined, undefined, batch.boxes.length]} castShadow={castShadow} receiveShadow={high && !material.transparent} renderOrder={order}>
    <boxGeometry />
    <meshStandardMaterial
      color={material.color}
      map={map ?? null}
      metalness={material.metalness}
      roughness={material.roughness}
      envMapIntensity={material.envMapIntensity ?? 1}
      transparent={material.transparent}
      opacity={material.opacity ?? 1}
      depthWrite={material.depthWrite ?? true}
    />
  </instancedMesh>;
}

function PanelBatch({ batch, texture }: { batch: StorePanelBatch; texture?: THREE.Texture }) {
  const glass = batch.kind === "glass";
  const fabric = batch.kind === "valance" || batch.kind === "hero-valance";
  const steel = batch.kind === "shutter";
  // The fascia name is lit from within at night: the sign's own canvas supplies
  // the letters, so only the paint glows and the board stays dark.
  const sign = batch.kind === "sign" || batch.kind === "hero-sign" || batch.kind === "hero-blade" || batch.kind === "trade-blade";
  const time = useSettings((state) => state.preferences.timeOfDay);
  const weather = useSettings((state) => state.preferences.weather);
  const emission = surfaceLighting(time, weather).shopEmission;
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const transform = new THREE.Object3D();
    batch.panels.forEach((panel, index) => {
      transform.position.set(panel.x, panel.y, panel.z);
      transform.rotation.set(0, panel.yaw ?? (panel.direction * Math.PI) / 2, 0);
      transform.scale.set(panel.width, panel.height, 1);
      transform.updateMatrix();
      mesh.current!.setMatrixAt(index, transform.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [batch]);
  return <instancedMesh ref={mesh} args={[undefined, undefined, batch.panels.length]} renderOrder={glass ? 2 : 0}>
    <planeGeometry />
    <meshStandardMaterial
      map={texture ?? null}
      color={glass ? "#dcecf0" : "#ffffff"}
      roughness={glass ? 0.03 : fabric ? 0.92 : steel ? 0.52 : batch.kind === "window" ? 0.11 : 0.85}
      // Clear architectural shopfront glass: crisp sky & street reflections at
      // grazing angles while keeping the warm interior legible inside.
      metalness={glass ? 0.30 : steel ? 0.55 : batch.kind === "window" ? 0.22 : 0}
      envMapIntensity={glass ? 1.95 : batch.kind === "window" ? 1.65 : steel ? 1.1 : 0.9}
      transparent={glass}
      alphaTest={fabric ? 0.5 : 0}
      side={fabric ? THREE.DoubleSide : THREE.FrontSide}
      opacity={glass ? 0.14 : 1}
      depthWrite={!glass}
      emissive={batch.kind === "window" ? "#ffdcb0" : sign ? "#fff0d2" : "#000000"}
      emissiveMap={batch.kind === "window" || sign ? texture ?? null : null}
      emissiveIntensity={batch.kind === "window" ? emission * 0.42 : sign ? emission * 0.92 : 0}
    />
  </instancedMesh>;
}

/**
 * The pendant lamps of a shop window. Every shop in the reference has a filament
 * bulb hanging behind the glass, and one warm point of light is what turns a
 * painted panel into a room someone is standing in.
 */
function ShopLamps({ windows }: { windows: readonly StorePanelBatch[] }) {
  const lamps = useMemo(() => {
    const out: Array<{ x: number; y: number; z: number; direction: -1 | 1 }> = [];
    for (const batch of windows) {
      for (const panel of batch.panels) {
        const count = Math.max(2, Math.min(4, Math.round(panel.width / 2.6)));
        const span = panel.width - 1.4;
        for (let i = 0; i < count; i++) {
          const t = count === 1 ? 0.5 : i / (count - 1);
          out.push({
            // Between the painted room at 75 mm and the pane at 195 mm.
            x: panel.x + panel.direction * 0.035,
            y: panel.y + panel.height * 0.38,
            z: panel.z - span / 2 + span * t,
            direction: panel.direction,
          });
        }
      }
    }
    return out;
  }, [windows]);
  const bulbRef = useRef<THREE.InstancedMesh>(null);
  const shadeRef = useRef<THREE.InstancedMesh>(null);
  const cordRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const place = (mesh: THREE.InstancedMesh | null, offsetY: number, scale: number, cord: boolean) => {
      if (!mesh) return;
      lamps.forEach((lamp, index) => {
        const y = lamp.y + offsetY + (cord ? 0.11 : 0);
        dummy.position.set(lamp.x, y, lamp.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(scale, cord ? 0.22 : scale, scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(index, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    };
    place(shadeRef.current, 0.055, 1, false);
    place(bulbRef.current, 0, 1, false);
    place(cordRef.current, 0, 1, true);
  }, [lamps]);
  return <>
    <instancedMesh ref={shadeRef} args={[undefined, undefined, Math.max(1, lamps.length)]}>
      <coneGeometry args={[0.085, 0.075, 10, 1, true]} />
      <meshStandardMaterial color="#3a3128" roughness={0.55} metalness={0.45} side={THREE.DoubleSide} />
    </instancedMesh>
    <instancedMesh ref={bulbRef} args={[undefined, undefined, Math.max(1, lamps.length)]}>
      <sphereGeometry args={[0.042, 8, 6]} />
      <meshStandardMaterial color="#ffdca8" emissive="#ffb45c" emissiveIntensity={2.4} roughness={0.4} toneMapped={false} />
    </instancedMesh>
    <instancedMesh ref={cordRef} args={[undefined, undefined, Math.max(1, lamps.length)]}>
      <cylinderGeometry args={[0.006, 0.006, 0.22, 4]} />
      <meshStandardMaterial color="#23201b" roughness={0.8} />
    </instancedMesh>
  </>;
}

/**
 * The goods on the pavement: buckets and blooms, produce crates, a book trestle,
 * A-boards. Three instanced primitives carry every shop's stand, coloured per
 * instance from the plan.
 */
function Forecourt({ batches, high }: { batches: readonly ForecourtBatch[]; high: boolean }) {
  const parts = useMemo(() => batches.flatMap((batch) => batch.parts), [batches]);
  const boxes = useMemo(() => parts.filter((part) => part.shape === "box"), [parts]);
  const cylinders = useMemo(() => parts.filter((part) => part.shape === "cylinder"), [parts]);
  const spheres = useMemo(() => parts.filter((part) => part.shape === "sphere"), [parts]);
  const boxRef = useRef<THREE.InstancedMesh>(null);
  const cylinderRef = useRef<THREE.InstancedMesh>(null);
  const sphereRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const shade = new THREE.Color();
    const place = (mesh: THREE.InstancedMesh | null, list: typeof parts) => {
      if (!mesh) return;
      list.forEach((part, index) => {
        dummy.position.set(part.x, part.y, part.z);
        dummy.rotation.set(0, 0, part.roll);
        dummy.scale.set(part.width, part.height, part.depth);
        dummy.updateMatrix();
        mesh.setMatrixAt(index, dummy.matrix);
        shade.set(part.tint);
        mesh.setColorAt(index, shade);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.count = list.length;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    };
    place(boxRef.current, boxes);
    place(cylinderRef.current, cylinders);
    place(sphereRef.current, spheres);
  }, [boxes, cylinders, spheres]);
  return <>
    <instancedMesh ref={boxRef} args={[undefined, undefined, Math.max(1, boxes.length)]} castShadow={high} receiveShadow={high}>
      <boxGeometry />
      <meshStandardMaterial color="#ffffff" roughness={0.82} />
    </instancedMesh>
    <instancedMesh ref={cylinderRef} args={[undefined, undefined, Math.max(1, cylinders.length)]} castShadow={high} receiveShadow={high}>
      <cylinderGeometry args={[0.5, 0.42, 1, 9]} />
      <meshStandardMaterial color="#ffffff" roughness={0.6} metalness={0.32} />
    </instancedMesh>
    <instancedMesh ref={sphereRef} args={[undefined, undefined, Math.max(1, spheres.length)]} castShadow={high}>
      <icosahedronGeometry args={[0.5, 1]} />
      <meshStandardMaterial color="#ffffff" roughness={0.78} flatShading />
    </instancedMesh>
  </>;
}

/**
 * The warm rectangle of light a lit shop throws across the paving. Additive, so
 * it adds to whatever the paving already is; its strength follows the same
 * shop-emission clock the windows use, which leaves it invisible at noon.
 */
function ShopPools({ batches, spill }: { batches: readonly LightPoolBatch[]; spill: THREE.Texture }) {
  const pools = useMemo(() => batches.flatMap((batch) => batch.pools), [batches]);
  const mesh = useRef<THREE.InstancedMesh>(null);
  const time = useSettings((state) => state.preferences.timeOfDay);
  const weather = useSettings((state) => state.preferences.weather);
  const emission = surfaceLighting(time, weather).shopEmission;
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const shade = new THREE.Color();
    pools.forEach((pool, index) => {
      dummy.position.set(pool.x, pool.y, pool.z);
      dummy.rotation.set(-Math.PI / 2, 0, pool.direction * Math.PI / 2);
      dummy.scale.set(pool.width, pool.depth, 1);
      dummy.updateMatrix();
      mesh.current!.setMatrixAt(index, dummy.matrix);
      shade.setScalar(pool.strength);
      mesh.current!.setColorAt(index, shade);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [pools]);
  return <instancedMesh ref={mesh} args={[undefined, undefined, Math.max(1, pools.length)]} renderOrder={5}>
    <planeGeometry />
    <meshBasicMaterial
      map={spill}
      transparent
      opacity={Math.min(1, emission * 1.15)}
      blending={THREE.AdditiveBlending}
      depthWrite={false}
      polygonOffset
      polygonOffsetFactor={-2}
      toneMapped={false}
    />
  </instancedMesh>;
}

/** Designed facades replace the original dark monolithic storefront blocks. */
/** Which canvas a panel is painted with; one place, so no branch is forgotten. */
function panelTexture(
  batch: StorePanelBatch,
  textures: ReturnType<typeof createStoreTextures>,
): THREE.Texture | undefined {
  switch (batch.kind) {
    case "glass":
      return undefined;
    case "hero-sign":
      return textures.heroSign;
    case "hero-valance":
      return textures.heroValance;
    case "hero-blade":
      return textures.heroBlade;
    case "trade-blade":
      return textures.tradeBlades[batch.style] ?? textures.tradeBlades[0];
    case "window":
      return textures.windows[batch.style];
    case "valance":
      return textures.valances[batchStyleAwning(batch.style)];
    case "shutter":
      return textures.shutters[batch.sign ?? 0] ?? textures.shutters[0];
    default:
      return textures.signs[batch.style]?.[batch.sign ?? 0] ?? textures.signs[batch.style]?.[0];
  }
}

export function Storefronts({ buildings }: { buildings: readonly BuildingInput[] }) {
  const quality = useQuality();
  // Shorter sections on mobile tiers let culling shed shops behind/down the avenue.
  const sectionSize = quality.tier === "high" ? 100 : 120;
  // Rooms are cut finer than street furniture so culling can drop the ones
  // behind the player instead of holding the whole avenue of shelves.
  const interiorSectionSize = 60;
  const batches = useMemo(
    () => batchStorefronts(buildings, sectionSize, interiorSectionSize),
    [buildings, sectionSize, interiorSectionSize],
  );
  const textures = useMemo(createStoreTextures, []);
  const stoneTex = useMemo(() => stoneStuccoTexture(), []);
  useEffect(() => () => {
    const all = [
      ...textures.windows,
      ...textures.signs.flat(),
      ...Object.values(textures.awnings),
      ...Object.values(textures.valances),
      ...textures.shutters,
      textures.spill,
      textures.floor,
      textures.plaster,
      textures.fixture,
      textures.fixtureRoughness,
      textures.boards,
      textures.heroSign,
      textures.heroAwning,
      textures.heroValance,
      textures.heroBlade,
      ...textures.tradeBlades,
    ];
    for (const texture of all) texture.dispose();
  }, [textures]);
  const windows = useMemo(() => batches.panels.filter((batch) => batch.kind === "window"), [batches]);

  const materialMap = (material: ShopMaterial): THREE.Texture | undefined => {
    if (material === "stone") return stoneTex;
    if (material === "awning-hero") return textures.heroAwning;
    if (material in textures.awnings) return textures.awnings[material as keyof typeof textures.awnings];
    return undefined;
  };
  return <>
    {batches.boxes.map((batch) => (
      <StreamingSection key={batch.key} z={groupZ(batch.section, sectionSize)} from={batch.from} to={batch.to} hysteresis={1.5}>
        <BoxBatch batch={batch} high={quality.tier === "high"} map={materialMap(batch.material)} />
      </StreamingSection>
    ))}
    {batches.panels.map((batch) => (
      <StreamingSection key={batch.key} z={groupZ(batch.section, sectionSize)} range={quality.tier === "high" ? 260 : 140} from={batch.from} to={batch.to} hysteresis={1.25}>
        <PanelBatch
          batch={batch}
          texture={panelTexture(batch, textures)}
        />
      </StreamingSection>
    ))}
    {windows.map((batch) => (
      <StreamingSection key={`lamps-${batch.key}`} z={groupZ(batch.section, sectionSize)} range={quality.tier === "high" ? 160 : 85} from={batch.from} to={batch.to} hysteresis={1}>
        <ShopLamps windows={[batch]} />
      </StreamingSection>
    ))}
    {batches.pools.map((batch) => (
      <StreamingSection key={`pools-${batch.key}`} z={groupZ(batch.section, sectionSize)} range={quality.tier === "high" ? 200 : 100} from={batch.from} to={batch.to} hysteresis={1}>
        <ShopPools batches={[batch]} spill={textures.spill} />
      </StreamingSection>
    ))}
    {batches.interiors.length ? (
      <>
        <Interiors
          batches={batches.interiors}
          floorTexture={textures.floor}
          plasterTexture={textures.plaster}
          fixtureTexture={textures.fixture}
          fixtureRoughnessTexture={textures.fixtureRoughness}
          boardTexture={textures.boards}
          sectionSize={interiorSectionSize}
        />
        <ShopInteriorLight rooms={batches.interiors.flatMap((batch) => batch.rooms)} />
      </>
    ) : null}
    {batches.props.map((batch) => (
      <StreamingSection key={batch.key} z={groupZ(batch.section, sectionSize)} from={batch.from} to={batch.to} hysteresis={1.5}>
        <Forecourt batches={[batch]} high={quality.tier === "high"} />
      </StreamingSection>
    ))}
  </>;
}
