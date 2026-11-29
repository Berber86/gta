import { createContext, useContext } from "react";
import { qualityProfile, type QualityProfile, type QualityTier } from "./qualityProfile";

/** Tier is shared through context so deep components do not need prop drilling. */
export const QualityContext = createContext<QualityTier>("high");

export function useQualityTier(): QualityTier {
  return useContext(QualityContext);
}

export function useQuality(): QualityProfile {
  return qualityProfile(useContext(QualityContext));
}
