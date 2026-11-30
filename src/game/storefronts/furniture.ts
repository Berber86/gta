import type { InteriorFixture } from "./interior.ts";

/**
 * The café's furniture, built out of parts instead of primitives.
 *
 * A bar stool used to be a dark cylinder with a disc on top, and a table a disc
 * on a stick. At the distance the camera sits in a coffee shop, that is the most
 * repeated shape in the room, and it read as the room's furniture being made of
 * bollards. A stool has three or four legs that splay outwards, a foot ring, a
 * seat that is thicker at the rim than in the middle, and a shadow on the floor;
 * a table has a turned column and a wide foot. None of that is expensive: each
 * one is a handful of small boxes and cylinders in the same merged mesh as the
 * rest of the room, so the draw calls do not change.
 *
 * Everything is described in the room's own frame: `u` runs in from the glass,
 * `v` along the frontage, and `y` is a world height.
 */

/** A piece of the room, in the room's own frame, before it is placed. */
export interface FurniturePart {
  shape: InteriorFixture["shape"];
  /** Height above the floor, to the centre of the piece. */
  y: number;
  /** Offset along the frontage from the piece's own centre. */
  v: number;
  /** Offset in from the glass, from the piece's own centre (positive is back). */
  u?: number;
  width: number;
  height: number;
  depth: number;
  tint: string;
  yaw?: number;
  pitch?: number;
  roll?: number;
  solid?: boolean;
}

/** How a bar stool is measured. */
export const STOOL = {
  /** Height of the top of the seat. */
  seat: 0.66,
  seatRadius: 0.17,
  seatThickness: 0.045,
  /** Radius at which the legs meet the floor. */
  footRadius: 0.19,
  legThickness: 0.026,
  /** Height of the brass foot ring. */
  ring: 0.24,
} as const;

/**
 * A four-legged bar stool with a splayed base and a jointed seat.
 *
 * The legs lean out from under the seat to a wider footprint. That cannot be
 * done with a box and a tilt alone (the four legs lean in four directions), so
 * each leg is a thin box pitched and rolled by the angle its own splay needs,
 * positioned at the midpoint between the top and the foot of the leg.
 */
export function stoolParts(tintSeat: string, tintLeg: string, tintRing: string): FurniturePart[] {
  const legs = 4;
  const top = STOOL.seat - STOOL.seatThickness;
  const foot = STOOL.footRadius;
  const head = STOOL.seatRadius * 0.72;
  const rise = top;
  // The lean of a leg is the angle between its foot and its head; a leg is a
  // slender box whose centre sits halfway along that line.
  const lean = Math.atan2(foot - head, rise);
  const height = Math.hypot(rise, foot - head);
  const parts: FurniturePart[] = [];
  for (let i = 0; i < legs; i++) {
    const angle = (i / legs) * Math.PI * 2 + Math.PI / 4;
    const radius = (foot + head) / 2;
    const u = Math.cos(angle) * radius;
    const v = Math.sin(angle) * radius;
    // Pitched about the frontage and rolled about the depth axis: the leg's own
    // splay is a rotation of the vertical towards its foot.
    parts.push({
      shape: "box",
      y: rise / 2,
      u,
      v,
      width: STOOL.legThickness,
      height,
      depth: STOOL.legThickness,
      tint: tintLeg,
      pitch: Math.sin(angle) * lean,
      roll: -Math.cos(angle) * lean,
    });
  }
  // The foot ring: four stretchers at ankle height, which is what makes a bar
  // stool a bar stool and not a plant stand.
  const span = STOOL.footRadius * 0.62;
  for (let i = 0; i < legs; i++) {
    const angle = (i / legs) * Math.PI * 2 + Math.PI / 4;
    parts.push({
      shape: "box",
      y: STOOL.ring,
      u: Math.cos(angle) * span,
      v: Math.sin(angle) * span,
      width: 0.018,
      height: 0.018,
      depth: span * 1.42,
      tint: tintRing,
      yaw: angle + Math.PI / 2,
    });
  }
  // The seat: a disc with a rim, and a slimmer pad on top so the edge is not a
  // paper-thin plate.
  parts.push({ shape: "cylinder", y: top + STOOL.seatThickness / 2, v: 0, width: STOOL.seatRadius * 2, height: STOOL.seatThickness, depth: STOOL.seatRadius * 2, tint: tintSeat });
  parts.push({ shape: "cylinder", y: top + 0.004, v: 0, width: STOOL.seatRadius * 1.82, height: 0.012, depth: STOOL.seatRadius * 1.82, tint: tintSeat });
  // The collar under the seat, where the legs are welded on.
  parts.push({ shape: "cylinder", y: top - 0.02, v: 0, width: 0.09, height: 0.04, depth: 0.09, tint: tintLeg });
  return parts;
}

/** A round café table: a turned column, a wide foot, and a top with an edge. */
export function tableParts(topY: number, radius: number, tintTop: string, tintFrame: string): FurniturePart[] {
  return [
    // Foot: a low disc that the column lands on, not a point.
    { shape: "cylinder", y: 0.018, v: 0, width: radius * 0.86, height: 0.036, depth: radius * 0.86, tint: tintFrame, solid: true },
    { shape: "cylinder", y: 0.05, v: 0, width: radius * 0.5, height: 0.03, depth: radius * 0.5, tint: tintFrame },
    // Column, with a collar where it meets the top.
    { shape: "cylinder", y: (0.06 + topY) / 2, v: 0, width: 0.062, height: topY - 0.06, depth: 0.062, tint: tintFrame },
    { shape: "cylinder", y: topY - 0.05, v: 0, width: 0.1, height: 0.05, depth: 0.1, tint: tintFrame },
    // Top: a slab and a thicker rim, so the edge catches the light.
    { shape: "cylinder", y: topY + 0.018, v: 0, width: radius * 2, height: 0.036, depth: radius * 2, tint: tintTop, solid: true },
    { shape: "cylinder", y: topY, v: 0, width: radius * 1.94, height: 0.012, depth: radius * 1.94, tint: tintFrame },
  ];
}

/**
 * Turn furniture parts into plan pieces: the room's own frame is `u` in from
 * the glass and `v` along it, so this is the one place that converts to world
 * coordinates.
 */
export function placeFurniture(
  parts: readonly FurniturePart[],
  at: (u: number, v: number) => { x: number; z: number },
  floorY: number,
  push: (piece: InteriorFixture) => void,
  centre: { u: number; v: number } = { u: 0, v: 0 },
): void {
  for (const part of parts) {
    const { x, z } = at(centre.u + (part.u ?? 0), centre.v + part.v);
    push({
      shape: part.shape,
      x,
      y: floorY + part.y,
      z,
      width: part.width,
      height: part.height,
      depth: part.depth,
      yaw: part.yaw ?? 0,
      pitch: part.pitch,
      roll: part.roll,
      tint: part.tint,
      solid: part.solid ?? false,
    });
  }
}

/**
 * A standing person, measured in metres above the floor they stand on.
 *
 * This is not a walk cycle. It is the one figure the player stands next to in
 * the first thirty seconds of the game, so it is built from the same plan the
 * rest of the room is: a lofted torso with a waist and shoulders, tapered
 * limbs, a jawed head, shoes with a sole, an apron tied at the waist and a cap
 * on the head. A box torso and a sphere head is what an unbuilt shop assistant
 * looks like, and it was the only thing in the room that was not a mesh.
 */
export const FIGURE = {
  height: 1.78,
  hip: 0.94,
  waist: 1.06,
  chest: 1.30,
  shoulder: 1.44,
  neck: 1.50,
  chin: 1.59,
  headCentre: 1.68,
  headRadius: 0.105,
  hipHalf: 0.16,
  shoulderHalf: 0.2,
  thigh: 0.47,
  shin: 0.44,
  upperArm: 0.30,
  forearm: 0.27,
  /** How far the legs stand apart, and how far the arms hang off the body. */
  stance: 0.1,
} as const;

export interface FigureTints {
  skin: string;
  shirt: string;
  apron: string;
  trousers: string;
  shoes: string;
  hair: string;
  cap?: string;
  /** An apron over the shirt, tied at the waist, is what a barista wears. */
  withApron?: boolean;
  /** A camera strap, a scarf: a diagonal across the chest. */
  strap?: string;
}

/**
 * Every piece of a standing figure, with its own place above the floor. The
 * caller puts them where the person stands; nothing here knows about the room.
 */
export function figureParts(tints: FigureTints): FurniturePart[] {
  const F = FIGURE;
  const parts: FurniturePart[] = [];
  const add = (part: FurniturePart) => parts.push(part);
  const limb = (
    y: number,
    v: number,
    width: number,
    height: number,
    tint: string,
    lean = 0,
    pitch = 0,
  ) => add({ shape: "figureLimb", y, v, width, height, depth: width, tint, roll: lean, pitch });

  // Legs: hip to knee to ankle, each a tapered limb. The trouser is the limb;
  // the shoe sits at the bottom of it.
  for (const side of [-1, 1] as const) {
    const v = side * F.stance;
    limb(F.hip - F.thigh / 2 + 0.02, v, 0.155, F.thigh, tints.trousers);
    limb(0.1 + F.shin / 2, v * 0.94, 0.125, F.shin, tints.trousers);
    add({ shape: "figureShoe", y: 0.045, v: v * 0.94, width: 0.11, height: 0.085, depth: 0.26, tint: tints.shoes, yaw: Math.PI / 2 });
    // The bottom of the trouser, where it breaks over the shoe.
    add({ shape: "figureLimb", y: 0.12, v: v * 0.94, width: 0.14, height: 0.06, depth: 0.14, tint: tints.trousers });
  }
  // Hips and torso: one lofted body from the pelvis to the shoulders.
  add({ shape: "figureTorso", y: (F.hip + F.shoulder) / 2, v: 0, width: F.shoulderHalf * 2.1, height: F.shoulder - F.hip + 0.1, depth: 0.24, tint: tints.shirt });
  // The pelvis block under the torso, so the shirt does not float over the legs.
  add({ shape: "figureLimb", y: F.hip - 0.02, v: 0, width: F.hipHalf * 2.1, height: 0.16, depth: 0.23, tint: tints.trousers });
  // A belt line, which is the seam between a shirt and a pair of trousers.
  add({ shape: "cylinder", y: F.hip + 0.06, v: 0, width: F.hipHalf * 2.02, height: 0.035, depth: 0.216, tint: "#3a2f26" });
  // Arms: shoulder to elbow to wrist, hanging just clear of the body.
  for (const side of [-1, 1] as const) {
    const v = side * (F.shoulderHalf - 0.01);
    limb(F.shoulder - F.upperArm / 2, v, 0.11, F.upperArm, tints.shirt, side * -0.06);
    limb(F.shoulder - F.upperArm - F.forearm / 2 + 0.01, v + side * 0.012, 0.093, F.forearm, tints.skin);
    // The hand.
    add({ shape: "figureLimb", y: F.shoulder - F.upperArm - F.forearm - 0.035, v: v + side * 0.014, width: 0.075, height: 0.11, depth: 0.06, tint: tints.skin });
    // A short sleeve cuff, so the shirt reads as a shirt.
    add({ shape: "cylinder", y: F.shoulder - F.upperArm + 0.01, v, width: 0.115, height: 0.05, depth: 0.115, tint: tints.shirt });
  }
  // Neck and head.
  add({ shape: "cylinder", y: F.neck, v: 0, width: 0.088, height: 0.1, depth: 0.088, tint: tints.skin });
  add({ shape: "figureHead", y: F.headCentre, v: 0, width: F.headRadius * 2, height: 0.245, depth: F.headRadius * 2.02, tint: tints.skin });
  // Ears, which is what stops a head reading as an egg in profile.
  for (const side of [-1, 1] as const) {
    add({ shape: "sphere", y: F.headCentre + 0.005, v: side * (F.headRadius - 0.004), width: 0.032, height: 0.058, depth: 0.042, tint: tints.skin });
  }
  // The face, laid on the front of the skull rather than sculpted into it:
  // two eyes, a brow, a nose and a mouth are what the eye looks for first.
  for (const side of [-1, 1] as const) {
    add({ shape: "sphere", y: F.headCentre + 0.028, u: -F.headRadius + 0.012, v: side * 0.038, width: 0.022, height: 0.026, depth: 0.03, tint: "#2b2320" });
    add({ shape: "box", y: F.headCentre + 0.056, u: -F.headRadius + 0.008, v: side * 0.04, width: 0.012, height: 0.012, depth: 0.042, tint: tints.hair });
  }
  add({ shape: "sphere", y: F.headCentre - 0.005, u: -F.headRadius + 0.004, v: 0, width: 0.032, height: 0.045, depth: 0.03, tint: tints.skin });
  add({ shape: "box", y: F.headCentre - 0.045, u: -F.headRadius + 0.012, v: 0, width: 0.014, height: 0.008, depth: 0.042, tint: "#8a5a4a" });
  // Hair at the back and sides of the skull: a shell pushed back, so the face
  // is skin rather than a cap of hair over the eyes.
  add({ shape: "sphere", y: F.headCentre + 0.028, u: 0.022, v: 0, width: F.headRadius * 2.0, height: 0.19, depth: F.headRadius * 2.0, tint: tints.hair });
  if (tints.cap) {
    // A crown over the skull, with the peak over the brow and not across the
    // eyes: the old peak was a slab at eye height and the face disappeared.
    add({ shape: "figureCap", y: F.headCentre + 0.062, v: 0, width: F.headRadius * 2.16, height: 0.13, depth: F.headRadius * 2.16, tint: tints.cap });
    add({ shape: "figureCap", y: F.headCentre + 0.062, v: 0, width: F.headRadius * 2.16, height: 0.05, depth: F.headRadius * 2.16, tint: tints.cap });
    add({ shape: "box", y: F.headCentre + 0.075, u: -0.105, v: 0, width: 0.085, height: 0.014, depth: 0.13, tint: tints.cap, pitch: -0.12 });
  }
  if (tints.withApron) {
    // An apron is a garment, so it is a shell around the body rather than a
    // plate in front of it: a bib that reaches from the chest down to the
    // waist, and a skirt from the waist to the knee, both a little wider than
    // the torso they are worn over.
    add({ shape: "figureTorso", y: (F.waist + F.chest) / 2, v: 0, width: F.shoulderHalf * 1.62, height: F.chest - F.waist + 0.08, depth: 0.2, tint: tints.apron });
    add({ shape: "figureTorso", y: (F.hip + F.waist) / 2 - 0.05, v: 0, width: F.hipHalf * 2.2, height: F.waist - F.hip + 0.34, depth: 0.235, tint: tints.apron });
    // The ties at the waist, and the apron's pocket.
    add({ shape: "cylinder", y: F.waist - 0.01, v: 0, width: F.hipHalf * 2.14, height: 0.03, depth: 0.23, tint: "#c9b48a" });
    add({ shape: "box", y: (F.waist + F.hip) / 2 - 0.08, u: -0.115, v: -0.06, width: 0.012, height: 0.14, depth: 0.16, tint: "#263f33" });
  }
  if (tints.strap) {
    // A camera strap or a satchel: one diagonal across the chest and a bag on
    // the far hip, which is most of the hero's silhouette from behind.
    add({ shape: "box", y: (F.chest + F.waist) / 2, u: -0.1, v: 0.02, width: 0.016, height: 0.42, depth: 0.055, tint: tints.strap, pitch: 0.32, roll: 0 });
    add({ shape: "box", y: F.hip + 0.06, u: 0.02, v: -0.16, width: 0.12, height: 0.22, depth: 0.11, tint: tints.strap });
  }
  return parts;
}
