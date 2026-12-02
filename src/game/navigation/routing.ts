import {
  crossStreetsForScope,
  halfWidthForScope,
  roadEndForScope,
  roadStartForScope,
  sideStreetsForScope,
  type WorldScope,
} from "../world.ts";
import { COUNTRYSIDE_ROADS } from "../composition/countryside.ts";
import type { Maneuver, Point, Route } from "./types.ts";

const EPSILON = 0.001;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function samePoint(a: Point, b: Point): boolean {
  return distance(a, b) < EPSILON;
}

/** Snap a position to the closest road centreline, including its finite endpoints. */
export function nearestRoadPoint(point: Point, scope: WorldScope = "full"): Point {
  const halfWidth = halfWidthForScope(scope);
  const roadStart = roadStartForScope(scope);
  const roadEnd = roadEndForScope(scope);
  const sideStreets = sideStreetsForScope(scope);
  const crossStreets = crossStreetsForScope(scope);
  let best: Point = { x: sideStreets[0], z: clamp(point.z, roadEnd, roadStart) };
  let bestDistance = distance(point, best);
  for (const x of sideStreets) {
    const candidate = { x, z: clamp(point.z, roadEnd, roadStart) };
    const candidateDistance = distance(point, candidate);
    if (candidateDistance < bestDistance) {
      best = candidate;
      bestDistance = candidateDistance;
    }
  }
  for (const z of crossStreets) {
    const candidate = { x: clamp(point.x, -halfWidth, halfWidth), z };
    const candidateDistance = distance(point, candidate);
    if (candidateDistance < bestDistance) {
      best = candidate;
      bestDistance = candidateDistance;
    }
  }
  if (scope === "full") {
    for (const seg of COUNTRYSIDE_ROADS) {
      const minX = Math.min(seg.x0, seg.x1);
      const maxX = Math.max(seg.x0, seg.x1);
      const minZ = Math.min(seg.z0, seg.z1);
      const maxZ = Math.max(seg.z0, seg.z1);
      const candidate =
        seg.z0 === seg.z1
          ? { x: clamp(point.x, minX, maxX), z: seg.z0 }
          : { x: seg.x0, z: clamp(point.z, minZ, maxZ) };
      const candidateDistance = distance(point, candidate);
      if (candidateDistance < bestDistance) {
        best = candidate;
        bestDistance = candidateDistance;
      }
    }
  }
  return best;
}

interface Edge {
  node: number;
  cost: number;
}

interface Graph {
  points: Point[];
  edges: Edge[][];
}

function addPoint(graph: Graph, point: Point): number {
  const existing = graph.points.findIndex((other) => samePoint(other, point));
  if (existing !== -1) return existing;
  graph.points.push(point);
  graph.edges.push([]);
  return graph.points.length - 1;
}

function connect(graph: Graph, a: number, b: number): void {
  if (a === b) return;
  const cost = distance(graph.points[a], graph.points[b]);
  if (cost < EPSILON) return;
  if (graph.edges[a].some((e) => e.node === b)) return;
  graph.edges[a].push({ node: b, cost });
  graph.edges[b].push({ node: a, cost });
}

function makeGraph(start: Point, end: Point, scope: WorldScope = "full"): { graph: Graph; startIndex: number; endIndex: number } {
  const halfWidth = halfWidthForScope(scope);
  const roadStart = roadStartForScope(scope);
  const roadEnd = roadEndForScope(scope);
  const sideStreets = sideStreetsForScope(scope);
  const crossStreets = crossStreetsForScope(scope);
  const graph: Graph = { points: [], edges: [] };
  for (const x of sideStreets) {
    addPoint(graph, { x, z: roadStart });
    addPoint(graph, { x, z: roadEnd });
    for (const z of crossStreets) addPoint(graph, { x, z });
  }
  for (const z of crossStreets) {
    addPoint(graph, { x: -halfWidth, z });
    addPoint(graph, { x: halfWidth, z });
  }
  if (scope === "full") {
    for (const seg of COUNTRYSIDE_ROADS) {
      addPoint(graph, { x: seg.x0, z: seg.z0 });
      addPoint(graph, { x: seg.x1, z: seg.z1 });
    }
    for (const a of COUNTRYSIDE_ROADS) {
      for (const b of COUNTRYSIDE_ROADS) {
        if (a.z0 === a.z1 && b.x0 === b.x1) {
          const minX = Math.min(a.x0, a.x1);
          const maxX = Math.max(a.x0, a.x1);
          const minZ = Math.min(b.z0, b.z1);
          const maxZ = Math.max(b.z0, b.z1);
          if (b.x0 >= minX - EPSILON && b.x0 <= maxX + EPSILON && a.z0 >= minZ - EPSILON && a.z0 <= maxZ + EPSILON) {
            addPoint(graph, { x: b.x0, z: a.z0 });
          }
        }
      }
    }
  }
  const startIndex = addPoint(graph, start);
  const endIndex = addPoint(graph, end);

  // Split each road at intersections and both projected endpoints.
  for (const x of sideStreets) {
    const members = graph.points
      .map((point, index) => ({ point, index }))
      .filter(({ point }) => Math.abs(point.x - x) < EPSILON && point.z >= roadEnd && point.z <= roadStart)
      .sort((a, b) => a.point.z - b.point.z);
    for (let i = 1; i < members.length; i++) connect(graph, members[i - 1].index, members[i].index);
  }
  for (const z of crossStreets) {
    const members = graph.points
      .map((point, index) => ({ point, index }))
      .filter(({ point }) => Math.abs(point.z - z) < EPSILON && Math.abs(point.x) <= halfWidth)
      .sort((a, b) => a.point.x - b.point.x);
    for (let i = 1; i < members.length; i++) connect(graph, members[i - 1].index, members[i].index);
  }
  if (scope === "full") {
    for (const seg of COUNTRYSIDE_ROADS) {
      const minX = Math.min(seg.x0, seg.x1);
      const maxX = Math.max(seg.x0, seg.x1);
      const minZ = Math.min(seg.z0, seg.z1);
      const maxZ = Math.max(seg.z0, seg.z1);
      if (seg.z0 === seg.z1) {
        const members = graph.points
          .map((point, index) => ({ point, index }))
          .filter(({ point }) => Math.abs(point.z - seg.z0) < EPSILON && point.x >= minX - EPSILON && point.x <= maxX + EPSILON)
          .sort((a, b) => a.point.x - b.point.x);
        for (let i = 1; i < members.length; i++) connect(graph, members[i - 1].index, members[i].index);
      } else {
        const members = graph.points
          .map((point, index) => ({ point, index }))
          .filter(({ point }) => Math.abs(point.x - seg.x0) < EPSILON && point.z >= minZ - EPSILON && point.z <= maxZ + EPSILON)
          .sort((a, b) => a.point.z - b.point.z);
        for (let i = 1; i < members.length; i++) connect(graph, members[i - 1].index, members[i].index);
      }
    }
  }
  return { graph, startIndex, endIndex };
}

function shortestPath(graph: Graph, start: number, end: number): number[] {
  const costs = graph.points.map(() => Infinity);
  const previous = graph.points.map(() => -1);
  const visited = graph.points.map(() => false);
  costs[start] = 0;
  for (let iteration = 0; iteration < graph.points.length; iteration++) {
    let current = -1;
    for (let i = 0; i < costs.length; i++) {
      if (!visited[i] && (current === -1 || costs[i] < costs[current])) current = i;
    }
    if (current === -1 || !Number.isFinite(costs[current])) break;
    if (current === end) break;
    visited[current] = true;
    for (const edge of graph.edges[current]) {
      const nextCost = costs[current] + edge.cost;
      if (nextCost < costs[edge.node]) {
        costs[edge.node] = nextCost;
        previous[edge.node] = current;
      }
    }
  }
  if (!Number.isFinite(costs[end])) return [];
  const path: number[] = [];
  for (let node = end; node !== -1; node = previous[node]) path.push(node);
  return path.reverse();
}

/** Drop duplicate and collinear points without altering road-aligned turns. */
export function simplifyPath(points: readonly Point[]): Point[] {
  const result: Point[] = [];
  for (const point of points) {
    if (result.length && samePoint(result[result.length - 1], point)) continue;
    while (result.length >= 2) {
      const a = result[result.length - 2];
      const b = result[result.length - 1];
      const cross = (b.x - a.x) * (point.z - b.z) - (b.z - a.z) * (point.x - b.x);
      const dot = (b.x - a.x) * (point.x - b.x) + (b.z - a.z) * (point.z - b.z);
      if (Math.abs(cross) > EPSILON || dot < 0) break;
      result.pop();
    }
    result.push({ ...point });
  }
  return result;
}

export function pathDistance(points: readonly Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1], points[i]);
  return total;
}

/** Shortest route on the street network; endpoints are connected to the road. */
export function findRoute(origin: Point, destination: Point, scope: WorldScope = "full"): Route | null {
  if (![origin.x, origin.z, destination.x, destination.z].every(Number.isFinite)) return null;
  const start = nearestRoadPoint(origin, scope);
  const end = nearestRoadPoint(destination, scope);
  const { graph, startIndex, endIndex } = makeGraph(start, end, scope);
  const path = shortestPath(graph, startIndex, endIndex);
  if (!path.length) return null;
  const points = simplifyPath([origin, ...path.map((index) => graph.points[index]), destination]);
  return { points, distance: pathDistance(points) };
}

/** The next corner is derived from actual route geometry, not the car heading. */
export function nextManeuver(route: Route, scope: WorldScope = "full"): Maneuver | null {
  if (!route.points.length) return null;
  const projectedStart = nearestRoadPoint(route.points[0], scope);
  const startsOffCentre = route.points.length > 2 && !samePoint(route.points[0], projectedStart) && samePoint(route.points[1], projectedStart);
  let distanceToTurn = startsOffCentre ? distance(route.points[0], route.points[1]) : 0;
  for (let i = startsOffCentre ? 2 : 1; i < route.points.length - 1; i++) {
    const a = route.points[i - 1];
    const b = route.points[i];
    const c = route.points[i + 1];
    distanceToTurn += distance(a, b);
    // The final lane-centre offset is not a navigational turn.
    if (i === route.points.length - 2 && distance(b, c) < 10 && samePoint(nearestRoadPoint(c, scope), b)) continue;
    const ux = b.x - a.x, uz = b.z - a.z;
    const vx = c.x - b.x, vz = c.z - b.z;
    const cross = ux * vz - uz * vx;
    const denominator = Math.hypot(ux, uz) * Math.hypot(vx, vz);
    if (denominator > EPSILON && Math.abs(cross / denominator) > 0.35) {
      return { kind: cross < 0 ? "left" : "right", distance: distanceToTurn, point: b };
    }
  }
  const point = route.points[route.points.length - 1];
  return { kind: "arrive", distance: route.distance, point };
}

export function formatDistance(metres: number): string {
  if (!Number.isFinite(metres)) return "—";
  if (metres < 1000) return `${Math.max(0, Math.round(metres / 10) * 10)} м`;
  return `${(metres / 1000).toFixed(1)} км`;
}
