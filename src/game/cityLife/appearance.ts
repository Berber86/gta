import type { Pedestrian } from "./pedestrians.ts";

/**
 * Full anatomical & layered-wardrobe body parts for the crowd. Each part routes
 * to a dedicated sculpted instanced mesh so forty-eight distinct pedestrians
 * render in ~22 GPU draw calls with physical skin, fabric, hair, leather and
 * wet-cornea materials.
 */
export const BODY_PARTS = [
  "pelvis",
  "abdomen",
  "chest",
  "collar",
  "belt",
  "neck",
  "head",
  "eyes",
  "hair",
  "hat",
  "sunglasses",
  "leftUpperArm",
  "leftForearm",
  "leftHand",
  "rightUpperArm",
  "rightForearm",
  "rightHand",
  "leftThigh",
  "leftShin",
  "leftSock",
  "leftFoot",
  "rightThigh",
  "rightShin",
  "rightSock",
  "rightFoot",
  "coat",
  "leftSleeveCuff",
  "rightSleeveCuff",
  "watch",
  "phone",
  "bag",
] as const;

export type BodyPart = typeof BODY_PARTS[number];

/** Which palette family a part takes from the wardrobe. */
export type PartMaterial = "shirt" | "coat" | "trousers" | "shoes" | "skin" | "hair" | "bag" | "accessory";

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
    case "rightForearm":
      return "skin";
    case "hair":
      return "hair";
    case "bag":
      return "bag";
    case "eyes":
    case "hat":
    case "sunglasses":
    case "belt":
    case "leftSock":
    case "rightSock":
    case "watch":
    case "phone":
      return "accessory";
    case "abdomen":
      return "coat";
    default:
      return "shirt";
  }
}

/** True when this pedestrian's forearms are bare sun-kissed skin rather than long sleeves. */
export function hasBareForearms(person: Pedestrian): boolean {
  return !person.outfit.coat && person.outfit.sleeveStyle !== "long";
}

/** True when this pedestrian wears summer shorts/skirt with bare sculpted calves. */
export function hasBareCalves(person: Pedestrian): boolean {
  return person.outfit.bottomStyle === "shorts";
}

/**
 * Per-part hex tint multiplied with the sculpted mesh's vertex/texture shading.
 * Every branch returns a strict 6-digit `#rrggbb` colour.
 */
export function bodyPartColor(person: Pedestrian, part: BodyPart): string {
  const outfit = person.outfit;
  switch (part) {
    case "coat":
      return outfit.coat ?? outfit.trousers;
    case "collar":
      // Contrast inner shirt collar remains visible even inside an open coat!
      return outfit.shirt;
    case "belt":
      return "#ffffff"; // vertex-coloured leather strap + brushed silver buckle
    case "leftSleeveCuff":
    case "rightSleeveCuff":
      return outfit.coat ?? outfit.shirt;
    case "leftForearm":
    case "rightForearm":
      return hasBareForearms(person) ? outfit.skin : outfit.coat ?? outfit.shirt;
    case "abdomen":
      return outfit.shirt;
    case "chest":
    case "leftUpperArm":
    case "rightUpperArm":
      return outfit.coat ?? outfit.shirt;
    case "pelvis":
    case "leftThigh":
    case "rightThigh":
      return outfit.trousers;
    case "leftShin":
    case "rightShin":
      return hasBareCalves(person) ? outfit.skin : outfit.trousers;
    case "leftSock":
    case "rightSock":
      return "#ebe7de";
    case "neck":
    case "head":
    case "leftHand":
    case "rightHand":
      return outfit.skin;
    case "eyes":
      return outfit.eyeColor;
    case "hair":
      return outfit.hair;
    case "hat":
      return outfit.hatColor;
    case "sunglasses":
      return person.id % 2 === 0 ? "#1b1f24" : "#3a281d"; // matte black or tortoiseshell
    case "leftFoot":
    case "rightFoot":
      return outfit.shoes;
    case "watch":
      return "#ffffff"; // vertex-coloured strap + brushed steel bezel + dark dial
    case "phone":
      return "#ffffff"; // vertex-coloured aluminium body + lit display
    case "bag":
      return outfit.bagColor;
    default:
      return outfit.shirt;
  }
}

/** Parts dropped progressively on lower mobile quality presets while keeping full anatomy. */
export const OPTIONAL_PARTS: readonly BodyPart[] = [
  "coat",
  "leftSleeveCuff",
  "rightSleeveCuff",
  "bag",
  "hat",
  "sunglasses",
  "watch",
  "phone",
  "belt",
  "collar",
  "leftSock",
  "rightSock",
];

/** Detail level for the crowd: which optional parts survive, and how round the sculpted shells are. */
export interface PedestrianDetail {
  parts: readonly BodyPart[];
  /** Radial segments on the lofted anatomical & garment shells. */
  segments: number;
  /** Longitudinal rings along the torso & head shells. */
  torsoRings: number;
  castShadows: boolean;
}

const MEDIUM_DROPPED: readonly BodyPart[] = ["watch", "phone", "belt"];

export function pedestrianDetail(tier: "low" | "medium" | "high"): PedestrianDetail {
  if (tier === "high") {
    return { parts: BODY_PARTS, segments: 20, torsoRings: 10, castShadows: true };
  }
  if (tier === "medium") {
    return {
      parts: BODY_PARTS.filter((part) => !MEDIUM_DROPPED.includes(part)),
      segments: 14,
      torsoRings: 8,
      castShadows: false,
    };
  }
  return {
    parts: BODY_PARTS.filter((part) => !OPTIONAL_PARTS.includes(part)),
    segments: 10,
    torsoRings: 6,
    castShadows: false,
  };
}
