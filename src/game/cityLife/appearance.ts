import type { Pedestrian } from "./pedestrians.ts";

export const BODY_PARTS = ["torso", "hips", "neck", "head", "hair", "leftArm", "rightArm", "leftForearm", "rightForearm", "leftHand", "rightHand", "leftLeg", "rightLeg", "leftShoe", "rightShoe"] as const;
export type BodyPart = typeof BODY_PARTS[number];
export interface PartPose {
  position: [number, number, number];
  scale: [number, number, number];
  rotationX: number;
  rotationZ: number;
}

/** Local-space transforms; limb and foot endpoints share the same joint angles. */
export function bodyPartPose(key: BodyPart, person: Pedestrian, gait: number): PartPose {
  const h = person.height, b = person.build;
  const swing = Math.max(-1, Math.min(1, Number.isFinite(gait) ? gait : 0)) * 0.42;
  const pose = (position: [number, number, number], scale: [number, number, number], rotationX = 0, rotationZ = 0): PartPose => ({ position, scale, rotationX, rotationZ });
  switch (key) {
    case "torso": return pose([0, h * 0.635, 0], [0.39 * b, h * 0.30, 0.23 * b]);
    case "hips": return pose([0, h * 0.465, 0], [0.32 * b, h * 0.09, 0.22 * b]);
    case "neck": return pose([0, h * 0.814, 0], [0.11 * b, h * 0.065, 0.11 * b]);
    case "head": return pose([0, h * 0.902, 0], [0.205 * b, h * 0.155, 0.195 * b]);
    case "hair": return pose([0, h * 0.969, -0.008], [0.21 * b, h * 0.065, 0.2 * b]);
    case "leftArm": case "rightArm": case "leftForearm": case "rightForearm": case "leftHand": case "rightHand": {
      const side = key.startsWith("left") ? -1 : 1;
      const angle = swing * side;
      const length = h * 0.265;
      const isHand = key.endsWith("Hand");
      const isForearm = key.endsWith("Forearm");
      const fraction = isHand ? 1 : isForearm ? 0.73 : 0.25;
      const size = isHand ? [0.085 * b, h * 0.047, 0.09 * b] : isForearm ? [0.09 * b, length * 0.50, 0.10 * b] : [0.115 * b, length * 0.53, 0.12 * b];
      return pose([side * 0.235 * b, h * 0.775 - Math.cos(angle) * length * fraction, Math.sin(angle) * length * fraction], size as [number, number, number], angle, side * 0.035);
    }
    case "leftLeg": case "rightLeg": case "leftShoe": case "rightShoe": {
      const side = key.startsWith("left") ? -1 : 1;
      const angle = -swing * side;
      const length = h * 0.405;
      const shoe = key.endsWith("Shoe");
      const fraction = shoe ? 1 : 0.5;
      return pose([side * 0.088 * b, h * 0.43 - Math.cos(angle) * length * fraction, Math.sin(angle) * length * fraction + (shoe ? 0.035 : 0)], shoe ? [0.145 * b, h * 0.05, 0.25 * b] : [0.145 * b, length, 0.16 * b], shoe ? angle * 0.5 : angle);
    }
  }
}

export function bodyPartColor(person: Pedestrian, key: BodyPart): string {
  switch (key) {
    case "torso": case "leftArm": case "rightArm": return person.shirt;
    case "hips": case "leftLeg": case "rightLeg": return person.trousers;
    case "neck": case "head": case "leftHand": case "rightHand": return person.skin;
    // Some people wear long sleeves, others have bare forearms.
    case "leftForearm": case "rightForearm": return person.id % 3 === 0 ? person.shirt : person.skin;
    case "hair": return person.hair;
    case "leftShoe": case "rightShoe": return person.id % 3 === 0 ? "#574b40" : "#292b2c";
  }
}
