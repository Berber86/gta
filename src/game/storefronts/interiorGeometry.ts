import * as THREE from "three";
import { boardPlane } from "./boards.ts";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { bakeShading, finishForTint, lightingFor, type InteriorFinish } from "./interiorLighting.ts";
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

/** Where the shopfront head starts, and how far it sits back from the glazing. */
const SHOPFIT = { head: 2.72, headInset: 0.05 } as const;

interface Marked {
  geometry: THREE.BufferGeometry;
  colour: [number, number, number];
}

function plane(width: number, height: number, uRepeat: number, vRepeat: number): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(width, height);
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uRepeat, uv.getY(i) * vRepeat);
  return geometry;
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
  /**
   * Furniture, merged per material: painted, timber, metal, stone, porcelain.
   * `fixtures` is the painted matte pieces (plaster, paper, cloth), and each
   * other finish has its own mesh, null when the section has none of it.
   */
  fixtures: THREE.BufferGeometry | null;
  fixturesWood: THREE.BufferGeometry | null;
  fixturesMetal: THREE.BufferGeometry | null;
  fixturesStone: THREE.BufferGeometry | null;
  fixturesPorcelain: THREE.BufferGeometry | null;
  lamps: THREE.BufferGeometry | null;
  /** Panes, drawn after the solids as one transparent piece. */
  glazing: THREE.BufferGeometry | null;
  /** Pieces that emit: bulbs, neon, lit fridges. Blended additively. */
  glow: THREE.BufferGeometry | null;
  /** Soft dark patches under everything that stands on the floor. */
  shadows: THREE.BufferGeometry | null;
  /** Chalk menus and price cards: quads carrying the board atlas. */
  boards: THREE.BufferGeometry | null;
} {
  const floors: THREE.BufferGeometry[] = [];
  const walls: THREE.BufferGeometry[] = [];
  // One list per finish, so a brass foot rail is drawn as brass and a paper bag
  // is not. The merge at the end puts each list into its own mesh.
  const finishes: Record<InteriorFinish, THREE.BufferGeometry[]> = {
    matte: [],
    wood: [],
    metal: [],
    stone: [],
    porcelain: [],
  };
  const lamps: THREE.BufferGeometry[] = [];
  const glazing: THREE.BufferGeometry[] = [];
  const glow: THREE.BufferGeometry[] = [];
  const shadows: THREE.BufferGeometry[] = [];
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
      board.translate(translate.x, translate.y, translate.z);
      finishes.wood.push(shaded(tinted(board, [0.09, 0.075, 0.06])));
    }

    // Contact shadow: a dark patch on the boards under anything standing on
    // them. The room has one lamp and no occlusion, so without this the stock
    // and the furniture look pasted onto the floor rather than resting on it.
    for (const piece of room.fixtures) {
      const bottom = piece.y - piece.height / 2;
      if (bottom > floorY + 0.06) continue;
      if (!piece.solid && piece.width * piece.depth < 0.12) continue;
      const patch = new THREE.PlaneGeometry(piece.width + 0.18, piece.depth + 0.18);
      patch.rotateX(-Math.PI / 2);
      patch.translate(piece.x, floorY + 0.004, piece.z);
      shadows.push(tinted(patch, [0.02, 0.018, 0.015]).geometry);
    }

    for (const piece of room.fixtures) {
      let geometry: THREE.BufferGeometry;
      const prop = propGeometry(piece.shape);
      if (prop) {
        geometry = prop;
      } else if (piece.shape === "sphere") {
        geometry = new THREE.SphereGeometry(0.5, 10, 7);
      } else if (piece.shape === "cylinder") {
        geometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
      } else {
        geometry = new THREE.BoxGeometry(1, 1, 1);
      }
      const matrix = new THREE.Matrix4().makeRotationY(piece.yaw);
      matrix.scale(new THREE.Vector3(piece.width, piece.height, piece.depth));
      matrix.setPosition(piece.x, piece.y, piece.z);
      geometry.applyMatrix4(matrix);
      // A piece marked lit is light, not paint: it goes to its own additive
      // mesh so a neon sign or a bulb actually glows in a dark room.
      const list = piece.glass
        ? glazing
        : piece.lit
          ? glow
          : finishes[finishForTint(piece.tint)];
      // Glazing and anything lit are not shaded: one is transparent and the
      // other is the light source itself. Furniture is shaded and sorted into
      // the mesh of the material it is made of.
      list.push(list === glazing || list === glow ? tinted(geometry, rgb(piece.tint)).geometry : shaded(tinted(geometry, rgb(piece.tint))));
      // The writing on a board is a quad in front of the slate, with its own
      // uvs into the board atlas; the slate itself is an ordinary fixture.
      if (piece.board) {
        const writing = boardPlane(piece, room.direction);
        if (writing) boards.push(writing);
      }
    }

    // Pendant lamps.
    //
    // They were a 12 mm cord, an open cone and a 19 cm sphere of pure white:
    // three unrelated pieces hung near each other. From the shop floor the
    // sphere read as a lit marble, the cone as a black triangle, and the room
    // was papered with white pills that the bloom then smeared into tubes.
    // A real pendant is a cord into a brass collar into a dome, with the bulb
    // sitting *inside* the dome and only the last few centimetres of it visible
    // from below — which is why the reference's lamps read as lamps at any
    // distance, and why the shade has to be a surface and not a silhouette.
    for (const lamp of room.lamps) {
      const ceiling = floorY + height;
      const cordLength = Math.max(0.12, ceiling - (lamp.y + 0.32));
      const cord = new THREE.CylinderGeometry(0.007, 0.007, cordLength, 4);
      cord.translate(lamp.x, lamp.y + 0.32 + cordLength / 2, lamp.z);
      finishes.matte.push(tinted(cord, [0.05, 0.045, 0.04]).geometry);

      // The rose where the cord leaves the ceiling, so it is not a line that
      // stops in mid-air.
      const rose = new THREE.CylinderGeometry(0.045, 0.052, 0.03, 10);
      rose.translate(lamp.x, ceiling - 0.015, lamp.z);
      finishes.matte.push(tinted(rose, [0.1, 0.09, 0.08]).geometry);

      // Brass dome: open at the bottom, wide enough to read from across the
      // room, with its lip rolled out.
      const shade = propGeometry("pendantShade");
      if (shade) {
        const matrix = new THREE.Matrix4();
        matrix.makeScale(0.30, 0.22, 0.30);
        matrix.setPosition(lamp.x, lamp.y + 0.20, lamp.z);
        shade.applyMatrix4(matrix);
        finishes.metal.push(shaded(tinted(shade, rgb("#a8824a"))));
      }
      const collar = propGeometry("pendantCollar");
      if (collar) {
        const matrix = new THREE.Matrix4();
        matrix.makeScale(0.055, 0.07, 0.055);
        matrix.setPosition(lamp.x, lamp.y + 0.29, lamp.z);
        collar.applyMatrix4(matrix);
        finishes.metal.push(shaded(tinted(collar, rgb("#8a6a3a"))));
      }

      // The bulb: pear-shaped, sat inside the dome so the eye sees the glow at
      // the mouth of the shade rather than a ball hanging under it.
      const bulb = propGeometry("bulb");
      if (bulb) {
        const matrix = new THREE.Matrix4();
        matrix.makeScale(0.075, 0.115, 0.075);
        matrix.setPosition(lamp.x, lamp.y + 0.06, lamp.z);
        bulb.applyMatrix4(matrix);
        lamps.push(tinted(bulb, [1, 1, 1]).geometry);
      }
    }
  }

  const merge = (list: THREE.BufferGeometry[]) => (list.length ? mergeGeometries(list, false) : null);
  const result = {
    floors: merge(floors),
    walls: merge(walls),
    fixtures: merge(finishes.matte),
    fixturesWood: merge(finishes.wood),
    fixturesMetal: merge(finishes.metal),
    fixturesStone: merge(finishes.stone),
    fixturesPorcelain: merge(finishes.porcelain),
    lamps: merge(lamps),
    glazing: merge(glazing),
    glow: merge(glow),
    shadows: merge(shadows),
    boards: merge(boards),
  };
  for (const list of [floors, walls, lamps, glazing, glow, shadows, boards, ...Object.values(finishes)]) {
    for (const geometry of list) geometry.dispose();
  }
  return result;
}
