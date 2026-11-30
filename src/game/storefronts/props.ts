import * as THREE from "three";

/**
 * The things that stand in a shop, as geometry rather than as spheres.
 *
 * A croissant is not an ellipsoid. The pastry case used to be a row of
 * squashed spheres, the bread basket three more of the same in a different
 * colour, and the mugs were cylinders with nothing to hold them by — at the
 * distance you stand from a shop window that reads as "shop", and no closer.
 * These are small procedural meshes instead: a croissant is a tapered tube
 * swept round an arc, a baguette is the same tube pulled straight with the
 * slashes cut into its radius, a danish is a folded square with a dimple.
 *
 * Every mesh is built inside a unit box, centred on the origin, so the section
 * builder can scale it to the width, height and depth the plan asked for
 * without knowing what shape it is. Nothing here allocates a texture or a
 * material: the interiors are drawn with one material and vertex colours, so a
 * croissant is just another piece of the same merged mesh.
 */

/** How coarse the props are. Shops are seen from the pavement, not the table. */
const AROUND = 8;
const ALONG = 10;

/** A crown of vertices round a circle, with the seam shared. */
function ringAt(
  centre: THREE.Vector3,
  axis: THREE.Vector3,
  forward: THREE.Vector3,
  radius: number,
  sides: number,
): THREE.Vector3[] {
  const up = new THREE.Vector3().crossVectors(axis, forward).normalize();
  const points: THREE.Vector3[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = (i / sides) * Math.PI * 2;
    points.push(
      new THREE.Vector3()
        .copy(centre)
        .addScaledVector(up, Math.cos(angle) * radius)
        .addScaledVector(forward, Math.sin(angle) * radius),
    );
  }
  return points;
}

/**
 * Turn a list of rings into triangles, with a cap at each end when asked.
 * Indexed: the section merges these meshes with boxes and cylinders, and
 * three's merge refuses a list that mixes indexed and plain geometry.
 */
function loft(rings: THREE.Vector3[][], capStart: boolean, capEnd: boolean): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const sides = rings[0]!.length;
  const push = (point: THREE.Vector3, u: number, v: number): number => {
    positions.push(point.x, point.y, point.z);
    uvs.push(u, v);
    return positions.length / 3 - 1;
  };
  const row: number[][] = [];
  for (let r = 0; r < rings.length; r++) {
    const v = r / (rings.length - 1);
    const ring = rings[r]!;
    const ids: number[] = [];
    for (let i = 0; i < sides; i++) ids.push(push(ring[i]!, i / sides, v));
    row.push(ids);
  }
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      const a = row[r]![i]!;
      const b = row[r]![j]!;
      const c = row[r + 1]![i]!;
      const d = row[r + 1]![j]!;
      // Two triangles a quad, wound so the outside faces out.
      indices.push(a, c, d, a, d, b);
    }
  }
  const cap = (ring: THREE.Vector3[], flip: boolean) => {
    const centre = new THREE.Vector3();
    for (const point of ring) centre.add(point);
    centre.multiplyScalar(1 / ring.length);
    const hub = push(centre, 0.5, 0.5);
    const ids = ring.map((point) => push(point, 0.5, 0.5));
    for (let i = 0; i < ids.length; i++) {
      const j = (i + 1) % ids.length;
      if (flip) indices.push(hub, ids[j]!, ids[i]!);
      else indices.push(hub, ids[i]!, ids[j]!);
    }
  };
  if (capStart) cap(rings[0]!, true);
  if (capEnd) cap(rings[rings.length - 1]!, false);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** A tube swept along a curve, its radius given by a function of t. */
function swept(
  curve: (t: number) => THREE.Vector3,
  radius: (t: number) => number,
  along: number,
  sides: number,
  capEnds = true,
): THREE.BufferGeometry {
  const rings: THREE.Vector3[][] = [];
  const forward = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  for (let i = 0; i <= along; i++) {
    const t = i / along;
    const centre = curve(t);
    const next = curve(Math.min(1, t + 0.01));
    const previous = curve(Math.max(0, t - 0.01));
    tangent.subVectors(next, previous).normalize();
    // Any vector across the tangent works as the ring's forward direction; the
    // world up keeps the tube from twisting as it curves.
    forward.set(0, 1, 0).cross(tangent);
    if (forward.lengthSq() < 1e-5) forward.set(1, 0, 0);
    forward.normalize();
    rings.push(ringAt(centre, tangent, forward, Math.max(0.0005, radius(t)), sides));
  }
  return loft(rings, capEnds, capEnds);
}

/** A surface of revolution from a profile, closed at both ends of the profile. */
function lathe(profile: Array<[number, number]>, segments: number): THREE.BufferGeometry {
  const points = profile.map(([radius, y]) => new THREE.Vector2(Math.max(0.0005, radius), y));
  return new THREE.LatheGeometry(points, segments);
}

/** Scale and centre anything that came out of a generator off-unit. */
function unit(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const size = new THREE.Vector3();
  box.getSize(size);
  const centre = new THREE.Vector3();
  box.getCenter(centre);
  const scale = 1 / Math.max(size.x, size.y, size.z, 1e-4);
  geometry.translate(-centre.x, -centre.y, -centre.z);
  geometry.scale(scale, scale, scale);
  return geometry;
}

/**
 * A croissant: a tube thicker in the middle than at the horns, swept round two
 * thirds of a circle, with the folds of the roll pressed into it.
 */
export function croissant(): THREE.BufferGeometry {
  const span = Math.PI * 1.15;
  const geometry = swept(
    (t) => {
      const angle = -span / 2 + span * t;
      return new THREE.Vector3(Math.cos(angle) * 0.5, Math.sin(angle) * 0.18 - 0.18, Math.sin(angle) * 0.5);
    },
    (t) => {
      // Fat in the middle, pointed at the horns, with a ripple where the dough
      // was rolled and folded.
      const taper = Math.sin(Math.PI * t) ** 0.6;
      const folds = 1 + 0.16 * Math.sin(t * Math.PI * 7);
      return 0.3 * taper * folds;
    },
    ALONG,
    AROUND,
  );
  // Longest along x, like the baguette and the loaf: the plan's width is the
  // length of anything bread-shaped.
  geometry.rotateY(Math.PI / 2);
  return unit(geometry);
}

/** A baguette: straight, tapered at both ends, slashed along the top. */
export function baguette(): THREE.BufferGeometry {
  const geometry = swept(
    (t) => new THREE.Vector3(0, 0, -0.5 + t),
    (t) => {
      const taper = Math.sin(Math.PI * t) ** 0.35;
      const slashes = 1 + 0.1 * Math.sin(t * Math.PI * 9);
      return 0.17 * taper * slashes;
    },
    14,
    7,
  );
  geometry.rotateX(Math.PI / 2);
  return unit(geometry);
}

/** A danish: a folded square, its corners pulled in and a dimple in the middle. */
export function danish(): THREE.BufferGeometry {
  const rings: THREE.Vector3[][] = [];
  const steps = 5;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // The profile of the fold: a flat base, a raised rim, a dish in the middle.
    const radius = 0.12 + 0.36 * t;
    const y = 0.42 * Math.sin(t * Math.PI * 0.85) - (t > 0.85 ? 0.1 : 0);
    const ring: THREE.Vector3[] = [];
    for (let s = 0; s < AROUND; s++) {
      const angle = (s / AROUND) * Math.PI * 2;
      // A square with soft corners, which is what a folded pastry is.
      const square = 1 / Math.max(Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle)));
      const shaped = radius * (0.82 + 0.18 * Math.min(1.6, square));
      ring.push(new THREE.Vector3(Math.cos(angle) * shaped, y, Math.sin(angle) * shaped));
    }
    rings.push(ring);
  }
  // Cap the middle with a dimple rather than a lid.
  const dimple = rings[0]!.map(() => new THREE.Vector3(0, 0.3, 0));
  rings.unshift(dimple);
  return unit(loft(rings, true, true));
}

/** A cut cake: a squat cylinder with a lip of icing over the edge. */
export function cake(): THREE.BufferGeometry {
  const geometry = lathe(
    [
      [0.0, -0.5],
      [0.42, -0.5],
      [0.46, -0.42],
      [0.46, 0.16],
      [0.5, 0.2],
      [0.5, 0.3],
      [0.44, 0.34],
      [0.0, 0.34],
    ],
    12,
  );
  return unit(geometry);
}

/** A muffin: a straight-sided base under a domed top, which is the whole trick. */
export function muffin(): THREE.BufferGeometry {
  const profile: Array<[number, number]> = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    // A cylinder up to the tin's lip, then a dome over the top.
    const radius = t < 0.55 ? 0.36 : 0.36 + 0.14 * Math.sin(Math.PI * (t - 0.55) / 0.45);
    profile.push([radius, -0.5 + t]);
  }
  profile.push([0, 0.52]);
  return unit(lathe(profile, 10));
}

/** A mug: a tapered body with a handle on one side. */
export function mug(): THREE.BufferGeometry {
  const body = lathe(
    [
      [0.0, -0.5],
      [0.36, -0.46],
      [0.4, 0.42],
      [0.34, 0.44],
      [0.3, 0.34],
      [0.0, 0.3],
    ],
    12,
  );
  const handle = new THREE.TorusGeometry(0.26, 0.07, 5, 8, Math.PI * 1.25);
  handle.rotateY(Math.PI / 2);
  handle.rotateZ(Math.PI / 2);
  handle.translate(0.34, 0.02, 0);
  const merged = new THREE.BufferGeometry();
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (const part of [body, handle]) {
    const position = part.getAttribute("position");
    const uv = part.getAttribute("uv");
    const offset = positions.length / 3;
    for (let vertex = 0; vertex < position.count; vertex++) {
      positions.push(position.getX(vertex), position.getY(vertex), position.getZ(vertex));
      uvs.push(uv ? uv.getX(vertex) : 0, uv ? uv.getY(vertex) : 0);
    }
    const index = part.getIndex();
    if (index) for (let i = 0; i < index.count; i++) indices.push(index.getX(i) + offset);
    else for (let i = 0; i < position.count; i++) indices.push(i + offset);
  }
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  merged.setIndex(indices);
  merged.computeVertexNormals();
  body.dispose();
  handle.dispose();
  return unit(merged);
}

/** A tumbler: a straight glass that narrows to the base. */
export function tumbler(): THREE.BufferGeometry {
  return unit(
    lathe(
      [
        [0.0, -0.5],
        [0.3, -0.5],
        [0.36, 0.5],
        [0.31, 0.5],
        [0.26, -0.42],
        [0.0, -0.42],
      ],
      10,
    ),
  );
}

/** A bowl: a shallow dish on a foot, which is what a stack of them looks like. */
export function bowl(): THREE.BufferGeometry {
  return unit(
    lathe(
      [
        [0.0, -0.5],
        [0.2, -0.5],
        [0.24, -0.34],
        [0.46, 0.18],
        [0.5, 0.3],
        [0.44, 0.3],
        [0.4, 0.16],
        [0.2, -0.1],
        [0.0, -0.1],
      ],
      12,
    ),
  );
}

/** A loaf: a box shouldered like a tin loaf, with a rise along the top. */
export function loaf(): THREE.BufferGeometry {
  const rings: THREE.Vector3[][] = [];
  const steps = 8;
  const sides = 8;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const along = -0.5 + t;
    const rise = Math.sin(Math.PI * t) ** 0.3;
    const width = 0.34 * rise + 0.16;
    const height = 0.3 * rise + 0.2;
    const ring: THREE.Vector3[] = [];
    for (let s = 0; s < sides; s++) {
      const angle = (s / sides) * Math.PI * 2;
      ring.push(new THREE.Vector3(Math.cos(angle) * width, Math.sin(angle) * height + 0.02, along * 0.9));
    }
    rings.push(ring);
  }
  const geometry = loft(rings, true, true);
  geometry.rotateX(Math.PI / 2);
  return unit(geometry);
}

/** A plate: a shallow dish with a lip, which is what a plate is. */
export function plate(): THREE.BufferGeometry {
  return unit(
    lathe(
      [
        [0.0, -0.3],
        [0.26, -0.3],
        [0.3, -0.2],
        [0.5, 0.16],
        [0.46, 0.2],
        [0.28, -0.06],
        [0.0, -0.06],
      ],
      12,
    ),
  );
}

/** A jar: a straight body with a shoulder and a lid, for beans and preserves. */
export function jar(): THREE.BufferGeometry {
  return unit(
    lathe(
      [
        [0.0, -0.5],
        [0.34, -0.5],
        [0.36, -0.2],
        [0.3, 0.16],
        [0.32, 0.3],
        [0.3, 0.34],
        [0.3, 0.5],
        [0.0, 0.5],
      ],
      10,
    ),
  );
}

/** A florist's bucket: a flared pail that the stems stand in. */
export function bucket(): THREE.BufferGeometry {
  return unit(
    lathe(
      [
        [0.0, -0.5],
        [0.3, -0.5],
        [0.4, 0.36],
        [0.44, 0.44],
        [0.4, 0.5],
        [0.34, 0.42],
        [0.26, -0.4],
        [0.0, -0.4],
      ],
      12,
    ),
  );
}

/** An apple: round with a dimple where the stalk was. */
export function apple(): THREE.BufferGeometry {
  const profile: Array<[number, number]> = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const angle = Math.PI * t;
    // A sphere flattened at the poles, then dented at the top.
    const radius = Math.sin(angle) * 0.5;
    const y = -Math.cos(angle) * 0.44;
    const dent = t > 0.86 ? (t - 0.86) * 3 : 0;
    profile.push([radius, y - dent * 0.3]);
  }
  return unit(lathe(profile, 10));
}

/** A cabbage: a ball of leaves, ruffled rather than smooth. */
export function cabbage(): THREE.BufferGeometry {
  const profile: Array<[number, number]> = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const angle = Math.PI * t;
    const ruffle = 1 + 0.09 * Math.sin(t * Math.PI * 5);
    profile.push([Math.sin(angle) * 0.5 * ruffle, -Math.cos(angle) * 0.44]);
  }
  return unit(lathe(profile, 12));
}

/**
 * A coffee bag: a kraft pouch that stands square on its base, leans in a
 * little towards the crimp and carries a printed label on its belly.
 *
 * The stock on the café's shelves used to be a coloured box with a label plate
 * stuck on the front, and at two metres it read as a coloured box with a label
 * plate stuck on the front. A bag has a silhouette of its own: a rounded brick
 * at the foot, a gusset pinch down the diagonals, a shoulder where the paper
 * folds over and a crimped seal across the crown.
 *
 * The mesh fills the unit box, so the plan can scale it to the shelf it stands
 * on. Its label is a separate prop (`bagLabel`) laid on the front face.
 */
export function coffeeBag(): THREE.BufferGeometry {
  const rings: THREE.Vector3[][] = [];
  const steps = 7;
  const sides = 10;
  // Where the shoulder of the fold begins, and how far the paper leans in.
  const SHOULDER = 0.78;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // The body leans in gently, the shoulder folds over quickly, and the last
    // tenth is the crimp, which is a flat strip of paper.
    const lean = t <= SHOULDER
      ? 1 - 0.07 * (t / SHOULDER)
      : t <= 0.92
        ? 0.93 - 0.13 * ((t - SHOULDER) / (0.92 - SHOULDER))
        : 0.8 - 0.06 * ((t - 0.92) / 0.08);
    const ring: THREE.Vector3[] = [];
    for (let s = 0; s < sides; s++) {
      const angle = (s / sides) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      // A rounded rectangle rather than an ellipse, with the four gusset folds
      // pinched in where the sides of the pouch crease.
      const square = 1 / Math.max(Math.abs(cos), Math.abs(sin)) ** 0.72;
      const gusset = 1 - 0.075 * Math.max(0, Math.cos(angle * 4)) ** 2;
      const radius = 0.5 * square * gusset;
      ring.push(new THREE.Vector3(cos * radius * lean, -0.5 + t, sin * radius * 0.72 * lean));
    }
    rings.push(ring);
  }
  const geometry = loft(rings, true, true);
  return unit(geometry);
}

/**
 * A bag label: the printed plate on the belly of a pouch. Its own unit mesh so
 * the plan can cut it to the front of whatever it is stuck on.
 */
export function bagLabel(): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  return unit(geometry);
}

/**
 * A body: the torso of a standing person, lofted from the hips to the
 * shoulders with a waist and a chest, and flattened front to back the way a
 * human is.
 *
 * The barista used to be assembled from four boxes and three spheres, and at
 * three metres he read as a stack of blocks with a ball on top — which is the
 * one thing in a shop the eye is guaranteed to look at. A person needs a
 * silhouette: shoulders wider than hips, a waist, a chest that is not square.
 */
export function figureTorso(): THREE.BufferGeometry {
  // [t, halfWidth, halfDepth] up the body, in unit height.
  const profile: Array<[number, number, number]> = [
    [0.0, 0.30, 0.20],
    [0.12, 0.31, 0.21],
    [0.32, 0.27, 0.19],
    [0.55, 0.31, 0.21],
    [0.74, 0.38, 0.23],
    [0.88, 0.40, 0.22],
    [0.97, 0.36, 0.19],
    [1.0, 0.30, 0.16],
  ];
  const rings: THREE.Vector3[][] = [];
  const sides = 12;
  for (const [t, rx, rz] of profile) {
    const ring: THREE.Vector3[] = [];
    for (let s = 0; s < sides; s++) {
      const angle = (s / sides) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      // A soft chest and a flat back: the back half is shallower than the front.
      const bias = sin > 0 ? 1.06 : 0.92;
      ring.push(new THREE.Vector3(cos * rx, -0.5 + t, sin * rz * bias));
    }
    rings.push(ring);
  }
  return unit(loft(rings, true, true));
}

/** A limb: a tapered tube, wider at the top than at the wrist or ankle. */
export function figureLimb(): THREE.BufferGeometry {
  const rings: THREE.Vector3[][] = [];
  const sides = 10;
  const steps = 6;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const radius = 0.5 - 0.16 * t - 0.06 * t * t;
    const ring: THREE.Vector3[] = [];
    for (let s = 0; s < sides; s++) {
      const angle = (s / sides) * Math.PI * 2;
      ring.push(new THREE.Vector3(Math.cos(angle) * radius, -0.5 + t, Math.sin(angle) * radius * 0.92));
    }
    rings.push(ring);
  }
  return unit(loft(rings, true, true));
}

/**
 * A head: an egg, narrower at the jaw than at the crown, with the chin pushed
 * forward. A sphere on a neck is a mannequin; the jaw line is what makes it a
 * face from behind and in profile.
 */
export function figureHead(): THREE.BufferGeometry {
  const profile: Array<[number, number]> = [];
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = Math.PI * (1 - t);
    // Egg: the widest point sits above the middle, not at it.
    const radius = Math.sin(angle) * 0.5 * (1 + 0.12 * (t - 0.5));
    const y = -Math.cos(angle) * 0.5;
    // The jaw tapers in, and the chin comes forward.
    const jaw = t < 0.3 ? 0.72 + 0.28 * (t / 0.3) : 1;
    profile.push([Math.max(0.001, radius * jaw), y]);
  }
  const geometry = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 12);
  geometry.scale(1, 1, 1.06);
  geometry.translate(0, 0.02, 0.02);
  return unit(geometry);
}

/** A shoe: a rounded wedge, longer than it is wide and flat at the sole. */
export function figureShoe(): THREE.BufferGeometry {
  const rings: THREE.Vector3[][] = [];
  const steps = 5;
  const sides = 10;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // A shoe is low at the heel, high over the instep, and tapers to the toe.
    const along = -0.5 + t;
    const height = 0.22 + 0.3 * Math.sin(Math.PI * Math.min(1, t * 1.15));
    const width = 0.26 + 0.18 * Math.sin(Math.PI * Math.min(1, t * 1.1));
    const ring: THREE.Vector3[] = [];
    for (let s = 0; s < sides; s++) {
      const angle = (s / sides) * Math.PI * 2;
      // Flat sole, rounded top.
      const sin = Math.sin(angle);
      ring.push(new THREE.Vector3(Math.cos(angle) * width, (sin > 0 ? sin : sin * 0.35) * height, along));
    }
    rings.push(ring);
  }
  return unit(loft(rings, true, true));
}

/** A crown: the dome of a cap or a beanie, flattened at the top. */
export function figureCap(): THREE.BufferGeometry {
  const profile: Array<[number, number]> = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    const angle = Math.PI * 0.5 * t;
    profile.push([Math.cos(angle) * 0.5, Math.sin(angle) * 0.42]);
  }
  profile.push([0.001, 0.44]);
  const geometry = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 12);
  geometry.translate(0, -0.2, 0);
  return unit(geometry);
}

/** The props a fixture can name, by the shape the plan writes down. */
export const PROPS = {
  apple,
  bucket,
  cabbage,
  plate,
  jar,
  croissant,
  baguette,
  danish,
  cake,
  muffin,
  mug,
  tumbler,
  bowl,
  loaf,
  coffeeBag,
  bagLabel,
  figureTorso,
  figureLimb,
  figureHead,
  figureShoe,
  figureCap,
} as const;

export type PropShape = keyof typeof PROPS;

/**
 * Templates, built once. A piece in the street gets a clone with the section's
 * transform baked in, because the merged geometry is thrown away with it.
 */
const templates = new Map<PropShape, THREE.BufferGeometry>();

/** A unit mesh for a prop name, or null if the name is a plain solid. */
export function propGeometry(shape: string): THREE.BufferGeometry | null {
  if (!(shape in PROPS)) return null;
  const name = shape as PropShape;
  let template = templates.get(name);
  if (!template) {
    template = PROPS[name]();
    template.computeBoundingSphere();
    templates.set(name, template);
  }
  return template.clone();
}

/** The names a fixture may carry, for the tests and the plan. */
export const PROP_SHAPES = Object.keys(PROPS) as PropShape[];
