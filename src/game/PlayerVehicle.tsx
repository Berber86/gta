import { forwardRef } from "react";
import { CarModel, type CarModelHandle } from "./CarModel";

/**
 * Fully local luxury-sedan model. Keeping the player vehicle procedural removes
 * the remote GLB dependency and guarantees the same silhouette on mobile/offline.
 * CarModel's nose points along +Z; the arcade road runs along -Z.
 */
export const PlayerVehicle = forwardRef<CarModelHandle, { color: string }>(function PlayerVehicle({ color }, ref) {
  return (
    <group rotation-y={Math.PI}>
      <CarModel ref={ref} color={color} headlights castShadow />
    </group>
  );
});
