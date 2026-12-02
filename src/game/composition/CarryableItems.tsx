import { CARRYABLE_ITEMS, useCarry, type CarryItemSpec } from "../items/carry";

/**
 * Renderable mesh for each carryable prop, shared between the world (where the
 * item lies on the sand) and the hero's hand (where it rides while carried).
 * Centred on the item's origin — callers place the group.
 */
export function CarryItemMesh({ spec }: { spec: CarryItemSpec }) {
  if (spec.kind === "beachBall") {
    return (
      <group>
        <mesh castShadow>
          <sphereGeometry args={[0.22, 18, 14]} />
          <meshStandardMaterial color={spec.color} roughness={0.32} />
        </mesh>
        {/* White equator band + pole cap make the ball read as a beach ball */}
        <mesh rotation-x={Math.PI / 2}>
          <torusGeometry args={[0.21, 0.033, 6, 22]} />
          <meshStandardMaterial color="#f8f6ee" roughness={0.42} />
        </mesh>
        <mesh position={[0, 0.19, 0]}>
          <sphereGeometry args={[0.082, 10, 8]} />
          <meshStandardMaterial color="#f8f6ee" roughness={0.42} />
        </mesh>
        <mesh position={[0, -0.19, 0]}>
          <sphereGeometry args={[0.082, 10, 8]} />
          <meshStandardMaterial color="#f8f6ee" roughness={0.42} />
        </mesh>
      </group>
    );
  }
  // Beach cooler: body, contrasting lid and a slim folding handle it can be carried by
  return (
    <group>
      <mesh castShadow>
        <boxGeometry args={[0.54, 0.36, 0.36]} />
        <meshStandardMaterial color={spec.color} roughness={0.48} />
      </mesh>
      <mesh position={[0, 0.19, 0]}>
        <boxGeometry args={[0.56, 0.07, 0.38]} />
        <meshStandardMaterial color="#f6f4ee" roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.27, 0]}>
        <boxGeometry args={[0.4, 0.035, 0.07]} />
        <meshStandardMaterial color="#e9e7de" roughness={0.5} />
      </mesh>
    </group>
  );
}

/**
 * Every un-carried prop, drawn where it lies. Mounted inside the cape
 * distance-stream so the whole set unmounts with the beach.
 */
export function CarryableItems() {
  const positions = useCarry((state) => state.positions);
  const carriedId = useCarry((state) => state.carriedId);

  return (
    <group>
      {CARRYABLE_ITEMS.map((spec) => {
        if (spec.id === carriedId) return null;
        const p = positions[spec.id];
        if (!p) return null;
        return (
          <group key={spec.id} position={[p.x, p.y, p.z]} rotation-y={p.yaw}>
            <CarryItemMesh spec={spec} />
          </group>
        );
      })}
    </group>
  );
}
