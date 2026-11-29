/** Ground-plane position, in metres. The camera's forward direction is -z. */
export interface Point {
  x: number;
  z: number;
}

export interface Destination extends Point {
  id: string;
  name: string;
  district: string;
  description: string;
  category: "landmark" | "viewpoint" | "service";
}

export interface Route {
  points: Point[];
  distance: number;
}

export type ManeuverKind = "straight" | "left" | "right" | "arrive";

export interface Maneuver {
  kind: ManeuverKind;
  distance: number;
  point: Point;
}
