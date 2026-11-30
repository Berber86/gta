import * as THREE from "three";
import type { InteriorFixture } from "./interior";

/**
 * The boards a shop writes on, and where each of them lives in one texture.
 *
 * The chalk menu used to be six pale bars painted into a slate box: at two
 * metres it read as a barcode, and at ten, as a dark rectangle. A shop's menu
 * is one of the few places in a low-poly interior where actual writing earns
 * its keep, because the eye is looking for writing.
 *
 * All the boards share one canvas, so the whole street draws them in a single
 * texture and a single mesh per section. Each board is a quad in front of its
 * slate box, with its uvs mapped into its own cell of the atlas.
 */

export type BoardKind = "menu" | "open" | "card";

/** In the order the atlas is painted, which is also the order of the cells. */
export const BOARD_KINDS: readonly BoardKind[] = ["menu", "open", "card"] as const;

/** The atlas: 1024 x 512, two cells across and two down. */
export const BOARD_ATLAS = { width: 1024, height: 512 } as const;

export interface BoardSlot {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

/**
 * Cells, in texture space. The menu takes the whole top half because it is
 * five times wider than it is tall; the hanging sign and the card share the
 * bottom, one each.
 */
export const BOARD_SLOTS: Record<BoardKind, BoardSlot> = {
  menu: { u0: 0.004, v0: 0.504, u1: 0.996, v1: 0.996 },
  open: { u0: 0.004, v0: 0.004, u1: 0.496, v1: 0.496 },
  card: { u0: 0.504, v0: 0.004, u1: 0.996, v1: 0.496 },
};

/**
 * The cell in canvas pixels. A texture's v runs up and a canvas's y runs down,
 * so the top of the atlas is the bottom of the picture.
 */
export function boardRect(kind: BoardKind): { x: number; y: number; width: number; height: number } {
  const slot = BOARD_SLOTS[kind];
  return {
    x: slot.u0 * BOARD_ATLAS.width,
    y: (1 - slot.v1) * BOARD_ATLAS.height,
    width: (slot.u1 - slot.u0) * BOARD_ATLAS.width,
    height: (slot.v1 - slot.v0) * BOARD_ATLAS.height,
  };
}

/** How many pixels a board gets per metre, given the piece it is painted on. */
export function boardResolution(kind: BoardKind, piece: InteriorFixture): number {
  const rect = boardRect(kind);
  return Math.min(rect.width / Math.max(0.2, piece.depth), rect.height / Math.max(0.1, piece.height));
}

/**
 * A quad in front of a slate box, carrying its cell of the atlas. The board
 * faces the street, because a board facing the wall is a board nobody reads.
 */
export function boardPlane(piece: InteriorFixture, direction: -1 | 1): THREE.BufferGeometry | null {
  const kind = piece.board;
  if (!kind) return null;
  const slot = BOARD_SLOTS[kind];
  const plane = new THREE.PlaneGeometry(piece.depth, piece.height);
  // The room's own x axis: the frontage faces the street, so the readable face
  // is the one at the smaller depth, half the piece's thickness out.
  plane.rotateY(direction > 0 ? Math.PI / 2 : -Math.PI / 2);
  plane.translate(piece.x + direction * (piece.width / 2 + 0.004), piece.y, piece.z);
  const uv = plane.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(
      i,
      slot.u0 + uv.getX(i) * (slot.u1 - slot.u0),
      slot.v0 + uv.getY(i) * (slot.v1 - slot.v0),
    );
  }
  plane.setAttribute("uv", uv);
  return plane;
}

/** The aspect a board's writing has to survive being stretched onto. */
export function boardAspect(kind: BoardKind): number {
  const rect = boardRect(kind);
  return rect.width / rect.height;
}
