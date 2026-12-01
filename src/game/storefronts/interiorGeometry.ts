import * as THREE from "three";
import { boardPlane } from "./boards.ts";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { bakeShading, lightingFor } from "./interiorLighting.ts";
import { propGeometry } from "./props.ts";
import type { InteriorRoom } from "./interior";

/**
 * Turns the planned rooms into geometry: one merged mesh for the floors, one for
 * the walls and ceilings, one for everything standing in the rooms, and one for
 * the lamp bulbs. Kept out of the component so it can be tested without a
 * renderer.
 */

/**
 * Metres of room per repeat of the floor and wall textures. The floor canvas
 * holds sixteen 12.5 cm boards across two metres; the plaster one holds a metre
 * of trowel work. Anything coarser reads as painted backdrop at arm's length.
 */
const FLOOR_TILE = 2;
const WALL_TILE = 1;
const FIXTURE_TILE = 0.72;

/** Where the shopfront head starts, and how far it sits back from the glazing. */
const SHOPFIT = { head: 2.72, headInset: 0.05 } as const;

interface Marked {
  geometry: THREE.BufferGeometry;
  colour: [number, number, number];
}

function plane(width: number, height: number, uRepeat: number, vRepeat: number): THREE.BufferGeometry {
  const segW = Math.max(1, Math.min(6, Math.round(width / 1.05)));
  const segH = Math.max(1, Math.min(4, Math.round(height / 1.05)));
  const geometry = new THREE.PlaneGeometry(width, height, segW, segH);
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uRepeat, uv.getY(i) * vRepeat);
  return geometry;
}

/**
 * Scale unit-box UVs into physical metres so long bars, counters, and tabletops
 * show crisp wood/stone grain instead of stretching one tile across four metres.
 */
function scaleBoxUvs(geometry: THREE.BufferGeometry, sx: number, sy: number, sz: number): void {
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute | undefined;
  const normal = geometry.getAttribute("normal") as THREE.BufferAttribute | undefined;
  if (!uv || !normal) return;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(normal.getX(i));
    const ny = Math.abs(normal.getY(i));
    let uScale = sx / FIXTURE_TILE;
    let vScale = sy / FIXTURE_TILE;
    if (nx > 0.5) {
      uScale = sz / FIXTURE_TILE;
      vScale = sy / FIXTURE_TILE;
    } else if (ny > 0.5) {
      uScale = sx / FIXTURE_TILE;
      vScale = sz / FIXTURE_TILE;
    }
    uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale);
  }
}

function scaleCylinderUvs(geometry: THREE.BufferGeometry, width: number, height: number, depth: number): void {
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute | undefined;
  if (!uv) return;
  const circumference = Math.PI * ((width + depth) * 0.5);
  const uScale = Math.max(0.4, circumference / FIXTURE_TILE);
  const vScale = Math.max(0.4, height / FIXTURE_TILE);
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale);
  }
}

function tinted(geometry: THREE.BufferGeometry, colour: [number, number, number]): Marked {
  const count = geometry.getAttribute("position").count;
  const array = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    array[i * 3] = colour[0];
    array[i * 3 + 1] = colour[1];
    array[i * 3 + 2] = colour[2];
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(array, 3));
  return { geometry, colour };
}

const cache = new Map<string, [number, number, number]>();
function rgb(hex: string): [number, number, number] {
  const cached = cache.get(hex);
  if (cached) return cached;
  const colour = new THREE.Color(hex);
  // Vertex colours are linear; Color(hex) already decoded sRGB.
  const value: [number, number, number] = [colour.r, colour.g, colour.b];
  cache.set(hex, value);
  return value;
}

export function buildSection(rooms: readonly InteriorRoom[]): {
  floors: THREE.BufferGeometry | null;
  walls: THREE.BufferGeometry | null;
  fixtures: THREE.BufferGeometry | null;
  metals: THREE.BufferGeometry | null;
  lamps: THREE.BufferGeometry | null;
  /** Panes, drawn after the solids as one transparent piece. */
  glazing: THREE.BufferGeometry | null;
  /** Pieces that emit: bulbs, neon, lit fridges. Blended additively. */
  glow: THREE.BufferGeometry | null;
  /** Soft dark patches under everything that stands on the floor. */
  shadows: THREE.BufferGeometry | null;
  /** Soft contact shadows under objects resting on counters, tables, and shelves. */
  surfaceShadows: THREE.BufferGeometry | null;
  /** Chalk menus and price cards: quads carrying the board atlas. */
  boards: THREE.BufferGeometry | null;
} {
  const floors: THREE.BufferGeometry[] = [];
  const walls: THREE.BufferGeometry[] = [];
  const fixtures: THREE.BufferGeometry[] = [];
  const metals: THREE.BufferGeometry[] = [];
  const lamps: THREE.BufferGeometry[] = [];
  const glazing: THREE.BufferGeometry[] = [];
  const glow: THREE.BufferGeometry[] = [];
  const shadows: THREE.BufferGeometry[] = [];
  const surfaceShadows: THREE.BufferGeometry[] = [];
  const boards: THREE.BufferGeometry[] = [];

  for (const room of rooms) {
    const { centerX, centerZ, width, depth, height, floorY } = room;
    // One context per room, then every surface it owns is shaded against it.
    const lighting = lightingFor(room);
    const shaded = (marked: Marked): THREE.BufferGeometry => {
      bakeShading(marked.geometry, lighting);
      return marked.geometry;
    };
    const tint = rgb(room.floorTint);

    // Floor and ceiling.
    const floor = plane(depth, width, depth / FLOOR_TILE, width / FLOOR_TILE);
    floor.rotateX(-Math.PI / 2);
    floor.translate(centerX, floorY, centerZ);
    floors.push(shaded(tinted(floor, tint)));

    const ceiling = plane(depth, width, depth / WALL_TILE, width / WALL_TILE);
    ceiling.rotateX(Math.PI / 2);
    ceiling.translate(centerX, floorY + height, centerZ);
    walls.push(shaded(tinted(ceiling, rgb(room.wallTint))));

    // The room runs from the frontage (u = 0, at the building's street face)
    // back into the building, so the solid wall belongs at the far end; the
    // frontage end is the shop window. Every panel faces into the room, or you
    // see straight through it.
    const back = plane(width, height, width / WALL_TILE, height / WALL_TILE);
    back.rotateY(room.direction * Math.PI / 2);
    back.translate(centerX - room.direction * (depth / 2), floorY + height / 2, centerZ);
    walls.push(shaded(tinted(back, rgb(room.wallTint))));

    for (const side of [-1, 1]) {
      const wall = plane(depth, height, depth / WALL_TILE, height / WALL_TILE);
      if (side > 0) wall.rotateY(Math.PI);
      wall.translate(centerX, floorY + height / 2, centerZ + side * width / 2);
      walls.push(shaded(tinted(wall, rgb(room.wallTint))));
    }

    // Head over the shopfront: the fascia band stopping short of the ceiling
    // would otherwise leave the room open along the top of the window.
    const head = plane(width, height - SHOPFIT.head, width / WALL_TILE, (height - SHOPFIT.head) / WALL_TILE);
    head.rotateY(-room.direction * Math.PI / 2);
    head.translate(
      centerX + room.direction * (depth / 2 - SHOPFIT.headInset),
      floorY + SHOPFIT.head + (height - SHOPFIT.head) / 2,
      centerZ,
    );
    walls.push(shaded(tinted(head, rgb(room.wallTint))));

    // The painted band on the back wall. It is part of the shell, not of the
    // furnishings, so it survives at every distance: down the street a shop is
    // its band, and a room whose colour is culled reads as a hole in the wall.
    const band = room.band;
    if (band && band.width > 0.5) {
      const painted = plane(band.width, band.height, band.width / WALL_TILE, band.height / WALL_TILE);
      painted.rotateY(room.direction * Math.PI / 2);
      painted.translate(
        centerX - room.direction * (depth / 2 - 0.012),
        band.y,
        centerZ,
      );
      walls.push(shaded(tinted(painted, rgb(band.tint))));
    }

    // Skirting, so the wall meets the floor on a line instead of a seam.
    for (const [size, translate] of [
      [new THREE.Vector3(0.04, 0.12, width), new THREE.Vector3(centerX + room.direction * (depth / 2 - 0.02), floorY + 0.06, centerZ)],
      [new THREE.Vector3(depth, 0.12, 0.04), new THREE.Vector3(centerX, floorY + 0.06, centerZ - width / 2 + 0.02)],
      [new THREE.Vector3(depth, 0.12, 0.04), new THREE.Vector3(centerX, floorY + 0.06, centerZ + width / 2 - 0.02)],
    ] as const) {
      const board = new THREE.BoxGeometry(size.x, size.y, size.z);
      scaleBoxUvs(board, size.x, size.y, size.z);
      board.translate(translate.x, translate.y, translate.z);
      fixtures.push(shaded(tinted(board, [0.09, 0.075, 0.06])));
    }

    // Contact shadow: a dark patch on the boards under anything standing on
    // them, plus soft ambient drop shadows under raised tabletops/seats and
    // surface contact shadows on counters and shelves.
    for (const piece of room.fixtures) {
      if (piece.role === "barista") continue;
      const bottom = piece.y - piece.height / 2;
      if (bottom <= floorY + 0.06) {
        if (!piece.solid && piece.width * piece.depth < 0.01) continue;
        const pad = piece.width * piece.depth < 0.08 ? 0.12 : 0.22;
        const patch = new THREE.PlaneGeometry(piece.width + pad, piece.depth + pad);
        patch.rotateX(-Math.PI / 2);
        if (piece.yaw) patch.rotateY(piece.yaw);
        patch.translate(piece.x, floorY + 0.004, piece.z);
        shadows.push(tinted(patch, [0.02, 0.018, 0.015]).geometry);
        continue;
      }
      if (piece.glass || piece.lit || piece.board) continue;
      // Raised solid tabletops and chair seats cast a soft ambient floor shadow underneath.
      if (piece.solid && bottom <= floorY + 1.05 && piece.width >= 0.30 && piece.depth >= 0.30) {
        const drop = new THREE.PlaneGeometry(piece.width + 0.16, piece.depth + 0.16);
        drop.rotateX(-Math.PI / 2);
        if (piece.yaw) drop.rotateY(piece.yaw);
        drop.translate(piece.x, floorY + 0.003, piece.z);
        shadows.push(tinted(drop, [0.04, 0.032, 0.024]).geometry);
      }
      // Match the resting item to the horizontal support surface right beneath it.
      let bestSupport: (typeof room.fixtures)[number] | null = null;
      let bestDelta = 0.045;
      let bestArea = Infinity;
      for (const candidate of room.fixtures) {
        if (candidate === piece || candidate.glass || candidate.lit || candidate.role === "barista") continue;
        if (candidate.width < 0.2 || candidate.depth < 0.2) continue;
        const supTop = candidate.y + candidate.height / 2;
        const delta = Math.abs(bottom - supTop);
        if (delta > bestDelta) continue;
        const dx = piece.x - candidate.x;
        const dz = piece.z - candidate.z;
        const cos = candidate.yaw ? Math.cos(-candidate.yaw) : 1;
        const sin = candidate.yaw ? Math.sin(-candidate.yaw) : 0;
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        if (Math.abs(lx) > candidate.width * 0.5 + 0.02 || Math.abs(lz) > candidate.depth * 0.5 + 0.02) continue;
        const area = candidate.width * candidate.depth;
        if (delta < bestDelta - 0.005 || (Math.abs(delta - bestDelta) <= 0.005 && area < bestArea)) {
          bestSupport = candidate;
          bestDelta = delta;
          bestArea = area;
        }
      }
      if (bestSupport) {
        const pw = Math.min(piece.width + 0.075, bestSupport.width * 0.94);
        const pd = Math.min(piece.depth + 0.075, bestSupport.depth * 0.94);
        if (pw >= 0.05 && pd >= 0.05) {
          const supTop = bestSupport.y + bestSupport.height / 2;
          const patch = new THREE.PlaneGeometry(pw, pd);
          patch.rotateX(-Math.PI / 2);
          if (piece.yaw) patch.rotateY(piece.yaw);
          patch.translate(piece.x, supTop + 0.0028, piece.z);
          surfaceShadows.push(tinted(patch, [0.03, 0.024, 0.018]).geometry);
        }
      }
    }

    for (const piece of room.fixtures) {
      if (piece.role === "barista") continue;
      let geometry: THREE.BufferGeometry;
      const prop = propGeometry(piece.shape);
      const isGlassOrLit = Boolean(piece.glass || piece.lit);
      if (prop) {
        geometry = prop;
      } else if (piece.shape === "sphere") {
        geometry = new THREE.SphereGeometry(0.5, 10, 7);
      } else if (piece.shape === "cylinder") {
        geometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
        if (!isGlassOrLit) scaleCylinderUvs(geometry, piece.width, piece.height, piece.depth);
      } else {
        const segX = !isGlassOrLit && piece.width > 0.85 ? Math.min(4, Math.ceil(piece.width / 0.85)) : 1;
        const segY = !isGlassOrLit && piece.height > 0.9 ? Math.min(3, Math.ceil(piece.height / 0.9)) : 1;
        const segZ = !isGlassOrLit && piece.depth > 0.85 ? Math.min(4, Math.ceil(piece.depth / 0.85)) : 1;
        geometry = new THREE.BoxGeometry(1, 1, 1, segX, segY, segZ);
        if (!isGlassOrLit) scaleBoxUvs(geometry, piece.width, piece.height, piece.depth);
      }
      const matrix = new THREE.Matrix4().makeRotationY(piece.yaw);
      matrix.scale(new THREE.Vector3(piece.width, piece.height, piece.depth));
      matrix.setPosition(piece.x, piece.y, piece.z);
      geometry.applyMatrix4(matrix);
      // A piece marked lit is light, not paint: it goes to its own additive
      // mesh so a neon sign or a bulb actually glows in a dark room.
      const list = piece.glass ? glazing : piece.lit ? glow : piece.finish === "metal" ? metals : fixtures;
      // Glazing and anything lit are not shaded: one is transparent and the
      // other is the light source itself.
      const isSolid = list === fixtures || list === metals;
      list.push(isSolid ? shaded(tinted(geometry, rgb(piece.tint))) : tinted(geometry, rgb(piece.tint)).geometry);
      // The writing on a board is a quad in front of the slate, with its own
      // uvs into the board atlas; the slate itself is an ordinary fixture.
      if (piece.board) {
        const writing = boardPlane(piece, room.direction);
        if (writing) boards.push(writing);
      }
    }

    // Pendant lamps: a brass ceiling rose, cord, stepped collar, flared dome shade, and warm bulb.
    for (const lamp of room.lamps) {
      const ceilingY = floorY + height;
      const rose = new THREE.CylinderGeometry(0.055, 0.065, 0.024, 10);
      rose.translate(lamp.x, ceilingY - 0.012, lamp.z);
      metals.push(tinted(rose, rgb("#b89149")).geometry);

      const cordLen = Math.max(0.12, ceilingY - (lamp.y + 0.14));
      const cord = new THREE.CylinderGeometry(0.011, 0.011, cordLen, 5);
      cord.translate(lamp.x, lamp.y + 0.14 + cordLen / 2, lamp.z);
      metals.push(tinted(cord, [0.06, 0.05, 0.045]).geometry);

      const collar = new THREE.CylinderGeometry(0.036, 0.048, 0.055, 10);
      collar.translate(lamp.x, lamp.y + 0.12, lamp.z);
      metals.push(tinted(collar, rgb("#c29a54")).geometry);

      const shade = new THREE.ConeGeometry(0.17, 0.15, 14, 1, true);
      shade.translate(lamp.x, lamp.y + 0.04, lamp.z);
      metals.push(tinted(shade, rgb("#4b3e30")).geometry);

      const bulb = new THREE.SphereGeometry(0.052, 8, 6);
      bulb.translate(lamp.x, lamp.y + 0.015, lamp.z);
      lamps.push(tinted(bulb, [1, 1, 1]).geometry);
    }
  }

  const merge = (list: THREE.BufferGeometry[]) => (list.length ? mergeGeometries(list, false) : null);
  const result = {
    floors: merge(floors),
    walls: merge(walls),
    fixtures: merge(fixtures),
    metals: merge(metals),
    lamps: merge(lamps),
    glazing: merge(glazing),
    glow: merge(glow),
    shadows: merge(shadows),
    surfaceShadows: merge(surfaceShadows),
    boards: merge(boards),
  };
  for (const list of [floors, walls, fixtures, metals, lamps, glazing, glow, shadows, surfaceShadows, boards]) for (const geometry of list) geometry.dispose();
  return result;
}
