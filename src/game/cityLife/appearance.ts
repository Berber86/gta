import type { Pedestrian } from "./pedestrians.ts";

/**
 * The body is built from a small set of parts, one instanced mesh each, so a
 * crowd of forty still costs a handful of draw calls. What changed is the
 * proportions: every part is a capsule or a tapered shell hung off the rig in
 * anatomy.ts, instead of a rod on a single joint angle.
 */
export const BODY_PARTS = [
  "pelvis",
  "abdomen",
  "chest",
  "neck",
  "head",
  "hair",
  "leftUpperArm",
  "leftForearm",
  "leftHand",
  "rightUpperArm",
  "rightForearm",
  "rightHand",
  "leftThigh",
  "leftShin",
  "leftFoot",
  "rightThigh",
  "rightShin",
  "rightFoot",
  "coat",
  "leftSleeveCuff",
  "rightSleeveCuff",
  "bag",
] as const;

export type BodyPart = typeof BODY_PARTS[number];

/** Which colour a part takes from the wardrobe. */
export type PartMaterial = "shirt" | "coat" | "trousers" | "shoes" | "skin" | "hair" | "bag";

export function bodyPartMaterial(part: BodyPart): PartMaterial {
  switch (part) {
    case "pelvis":
    case "leftThigh":
    case "rightThigh":
    case "leftShin":
    case "rightShin":
      return "trousers";
    case "coat":
      return "coat";
    case "leftFoot":
    case "rightFoot":
      return "shoes";
    case "head":
    case "neck":
    case "leftHand":
    case "rightHand":
    case "leftForearm":
      return "skin";
    case "hair":
      return "hair";
    case "leftSleeveCuff":
      return "shirt";
    case "rightForearm":
      // Only the arm that is not rolled up shows skin as a rolled sleeve.
      return "skin";
    case "bag":
      return "bag";
    case "abdomen":
      // The coat or the shirt, decided per person by the torso colouring below.
      return "coat";
    default:
      return "shirt";
  }
}

/**
 * A weathered wardrobe needs more than eight colours, but every part still has
 * to be one flat colour for instancing. The coat wins over the shirt on the
 * parts it covers -- and where it stops depends on the person's coat length.
 */
export function bodyPartColor(person: Pedestrian, part: BodyPart): string {
  const outfit = person.outfit;
  switch (part) {
    case "coat":
      // A coat hem: the one part that only exists when there is a coat to hang.
      return outfit.coat ?? outfit.trousers;
    case "leftSleeveCuff":
      // Long sleeves are the default; one in four people has rolled them up.
      return outfit.coat ?? outfit.shirt;
    case "leftForearm":
    case "rightForearm":
      return person.id % 4 === 0 ? outfit.skin : outfit.coat ?? outfit.shirt;
    case "abdomen":
      return outfit.coat ?? outfit.shirt;
    case "chest":
    case "leftUpperArm":
    case "rightUpperArm":
      // A jacket has sleeves, so the upper arm follows the chest, not the shirt
      // underneath it. Only the forearm can be rolled up.
      return outfit.coat ?? outfit.shirt;
    case "pelvis":
      return outfit.trousers;
    case "neck":
    case "head":
    case "leftHand":
    case "rightHand":
      return outfit.skin;
    case "hair":
      return outfit.hair;
    case "leftFoot":
    case "rightFoot":
      return outfit.shoes;
    case "leftThigh":
    case "leftShin":
    case "rightThigh":
    case "rightShin":
      return outfit.trousers;
    case "bag":
      return person.id % 3 === 0 ? "#3b2f28" : person.id % 3 === 1 ? "#26282b" : "#6e5443";
    default:
      return outfit.shirt;
  }
}

/** Parts a tier may drop without changing the silhouette: cuffs, then the bag. */
export const OPTIONAL_PARTS: readonly BodyPart[] = ["coat", "leftSleeveCuff", "rightSleeveCuff", "bag"];

/** Detail level for the crowd: which optional parts survive, and how round the shells are. */
export interface PedestrianDetail {
  parts: readonly BodyPart[];
  /** Radial segments on the body shells. */
  segments: number;
  /** Shoulders, hips and head get a little more geometry than the limbs. */
  torsoRings: number;
  castShadows: boolean;
}

export function pedestrianDetail(tier: "low" | "medium" | "high"): PedestrianDetail {
  if (tier === "high") return { parts: BODY_PARTS, segments: 10, torsoRings: 7, castShadows: true };
  if (tier === "medium") return { parts: BODY_PARTS.filter((part) => part !== "bag"), segments: 7, torsoRings: 5, castShadows: false };
  return { parts: OPTIONAL_PARTS.length ? BODY_PARTS.filter((part) => !OPTIONAL_PARTS.includes(part)) : BODY_PARTS, segments: 6, torsoRings: 4, castShadows: false };
}
