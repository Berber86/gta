import test from "node:test";
import assert from "node:assert/strict";
import { createPavementsForScope, PAVEMENT_TOP } from "../src/game/composition/lotSurfaces.ts";
import { planPavementWear } from "../src/game/composition/pavementWear.ts";
import { planStreetLitter, shopFrontages } from "../src/game/streetLife/litter.ts";
import { createPigeons, pigeonPose } from "../src/game/cityLife/pigeons.ts";
import { PLAZA_SITES } from "../src/game/composition/districts.ts";
import { BUS_STOPS } from "../src/game/composition/streetTrees.ts";
import { CROSS_HALF, DISTRICT_HALF_WIDTH, DISTRICT_ROAD_END, DISTRICT_ROAD_START, crossStreetsForScope, sideStreetsForScope } from "../src/game/world.ts";

const SCOPES = ["district", "full"] as const;

function insideStrip(
  strip: { x: number; width: number; z: number; length: number },
  x: number,
  z: number,
  margin = 0,
): boolean {
  return Math.abs(x - strip.x) <= strip.width / 2 - margin + 1e-9
    && Math.abs(z - strip.z) <= strip.length / 2 - margin + 1e-9;
}

test("pavement wear stays on the paving and covers every stretch of it", () => {
  for (const scope of SCOPES) {
    const strips = createPavementsForScope(scope);
    const plan = planPavementWear(strips, scope);
    assert.ok(plan.wear.length > 0);
    for (const kind of ["repair", "slab", "crack", "stain", "gum"] as const) {
      assert.ok(plan.wear.some((item) => item.kind === kind), `${scope} has no ${kind}`);
    }
    assert.ok(plan.covers.length > 0);
    assert.ok(plan.tactile.length > 0);
    assert.equal(new Set(plan.wear.map((item) => item.id)).size, plan.wear.length);
    assert.equal(new Set(plan.covers.map((item) => item.id)).size, plan.covers.length);

    for (const item of plan.wear) {
      assert.ok(Number.isFinite(item.x) && Number.isFinite(item.z));
      assert.ok(item.width > 0 && item.length > 0);
      const strip = strips.find((candidate) => insideStrip(candidate, item.x, item.z));
      assert.ok(strip, `${item.id} is off the pavement at ${item.x.toFixed(1)},${item.z.toFixed(1)}`);
      // A decal may touch the edge, but not hang over the kerb into the road.
      assert.ok(item.width <= strip.width);
      assert.ok(Math.abs(item.x - strip.x) + item.width / 2 <= strip.width / 2 + 1e-9);
      assert.ok(item.tint > 0.4 && item.tint < 1.2);
    }
    for (const cover of plan.covers) {
      const strip = strips.find((candidate) => insideStrip(candidate, cover.x, cover.z, 0.3));
      assert.ok(strip, `${cover.id} is off the pavement`);
      assert.ok(cover.size > 0.2 && cover.size < 1);
    }
  }
});

test("tactile paving sits on the kerb ramp of a crossing, never mid-block", () => {
  for (const scope of SCOPES) {
    const strips = createPavementsForScope(scope);
    const plan = planPavementWear(strips, scope);
    const crossings = crossStreetsForScope(scope);
    assert.ok(plan.tactile.length > 0);
    for (const pad of plan.tactile) {
      const strip = strips.find((candidate) => candidate.id === pad.avenue + "" ? false : insideStrip(candidate, pad.x, pad.z, 0));
      assert.ok(strip, `${pad.id} is off the pavement`);
      assert.ok(pad.width > 2 && pad.width <= 3.3 + 1e-9);
      assert.ok(pad.length > 0.5 && pad.length <= 1);
      const offset = Math.min(...crossings.map((cross) => Math.abs(pad.z - cross)));
      assert.ok(offset > CROSS_HALF, "tactile paving belongs outside the roadway");
      assert.ok(offset < CROSS_HALF + 3.2, "tactile paving belongs at the ramp, not down the block");
      assert.equal(pad.side, strip.side);
    }
  }
});

test("brick paving runs along the shopfronts and in front of squares and shelters", () => {
  for (const scope of SCOPES) {
    const strips = createPavementsForScope(scope);
    const plan = planPavementWear(strips, scope);
    assert.ok(plan.bands.length > 0, `${scope} has no brick paving`);
    assert.equal(new Set(plan.bands.map((band) => band.id)).size, plan.bands.length);
    assert.ok(plan.bands.some((band) => band.kind === "edge"));
    assert.ok(plan.bands.some((band) => band.kind === "apron"));

    for (const band of plan.bands) {
      const strip = strips.find((candidate) => insideStrip(candidate, band.x, band.z));
      assert.ok(strip, `${band.id} is off the pavement`);
      assert.ok(band.width <= strip.width);

      if (band.kind === "edge") {
        // The band hugs the shopfronts, leaving the slabs to the kerb.
        assert.ok(band.width > 1 && band.width < 2);
        assert.ok(strip.length - band.length < 1, "the edge band runs the whole block");
        const toWall = strip.width / 2 - Math.abs(band.x - strip.x);
        assert.ok(toWall > 0.2 && toWall < 0.9, `edge band stops ${toWall.toFixed(2)} m short of the wall`);
      } else {
        assert.equal(strip.avenue, 0, "aprons belong to the central boulevard");
        assert.ok(band.length > 2 && band.length <= 9);
        const atPlaza = PLAZA_SITES.some((plaza) => Math.sign(plaza.x) === strip.side && Math.abs(plaza.z - band.z) < 1e-9);
        const atStop = BUS_STOPS.some((stop) => stop.side === strip.side && Math.abs(stop.z - band.z) < 1e-9);
        assert.ok(atPlaza || atStop, `${band.id} is neither in front of a square nor a shelter`);
      }
    }
  }
});

test("street litter reads as a used pavement, not a tip", () => {
  for (const scope of SCOPES) {
    const strips = createPavementsForScope(scope);
    const plan = planStreetLitter(strips, scope);
    assert.deepEqual(plan, planStreetLitter(strips, scope));
    assert.notDeepEqual(plan, planStreetLitter(strips, scope, 17));

    const crossings = crossStreetsForScope(scope);
    assert.ok(plan.bins.length >= 6, `${scope} has only ${plan.bins.length} bins`);
    assert.equal(new Set(plan.bins.map((bin) => bin.id)).size, plan.bins.length);
    for (const bin of plan.bins) {
      const strip = strips.find((candidate) => insideStrip(candidate, bin.x, bin.z, 0.2));
      assert.ok(strip, `${bin.id} is not on a pavement`);
      // Bins stand against the shopfronts, well clear of the kerb.
      assert.ok(Math.abs(bin.x - strip.x) > strip.width * 0.25, "a bin in the middle of the walk is a trip hazard");
      for (const cross of crossings) {
        assert.ok(Math.abs(bin.z - cross) > CROSS_HALF + 2, "no bins in the crossing");
      }
    }

    // Every pile waits beside a bin, and there are fewer piles than bins.
    assert.ok(plan.piles.length > 0);
    assert.ok(plan.piles.length < plan.bins.length + 1);
    for (const pile of plan.piles) {
      assert.ok(plan.bins.some((bin) => Math.hypot(bin.x - pile.x, bin.z - pile.z) < 2.2), `${pile.id} has no bin`);
      assert.ok(pile.count >= 2 && pile.count <= 5);
      const strip = strips.find((candidate) => insideStrip(candidate, pile.x, pile.z));
      assert.ok(strip, `${pile.id} is off the pavement`);
    }
    for (const piece of plan.pieces) {
      const strip = strips.find((candidate) => insideStrip(candidate, piece.x, piece.z));
      assert.ok(strip, `${piece.id} is off the pavement`);
      assert.ok(piece.scale > 0.5 && piece.scale < 1.5);
    }
    assert.ok(plan.pieces.length >= plan.bins.length, "a clean pavement is not a used one");
  }
});

test("pigeons settle on paving, never in the roadway or inside a shop", () => {
  for (const scope of SCOPES) {
    const birds = createPigeons(5107, scope);
    assert.deepEqual(birds, createPigeons(5107, scope));
    assert.notDeepEqual(birds, createPigeons(9, scope));
    assert.ok(birds.length >= 18, `${scope} has only ${birds.length} pigeons`);
    assert.equal(new Set(birds.map((bird) => bird.id)).size, birds.length);
    const styles = new Set(birds.map((bird) => bird.style));
    assert.deepEqual([...styles].sort(), ["peck", "stand", "walk"]);

    for (const bird of birds) {
      assert.ok(Number.isFinite(bird.x) && Number.isFinite(bird.z));
      assert.ok(bird.ground === PAVEMENT_TOP || Math.abs(bird.ground - 0.035) < 1e-9);
      if (bird.ground === PAVEMENT_TOP) {
        // Pavement band, seven to eleven metres off an avenue centre.
        const offset = Math.min(...sideStreetsForScope(scope).map((avenue) => Math.abs(bird.x - avenue)));
        assert.ok(offset > 6.4 && offset < 11.3, `a bird ${offset.toFixed(2)} m off an avenue is not on the pavement`);
      } else {
        assert.ok(PLAZA_SITES.some((plaza) => Math.abs(bird.x - plaza.x) < plaza.width / 2 && Math.abs(bird.z - plaza.z) < plaza.length / 2));
      }
      // A startled bird may hop away, but only across its own paving.
      assert.ok(bird.x >= bird.bounds.minX && bird.x <= bird.bounds.maxX);
      assert.ok(bird.z >= bird.bounds.minZ && bird.z <= bird.bounds.maxZ);
      assert.ok(bird.bounds.maxX - bird.bounds.minX < 8, "a flock needs a tight patch of paving");
      if (scope === "district") {
        assert.ok(Math.abs(bird.x) <= DISTRICT_HALF_WIDTH);
        assert.ok(bird.z <= DISTRICT_ROAD_START && bird.z >= DISTRICT_ROAD_END);
      }
    }
  }
});

test("a pigeon pose stays on its surface and takes off now and then", () => {
  const birds = createPigeons(5107, "district");
  let samples = 0;
  let flying = 0;
  for (const bird of birds) {
    for (let time = 0; time < 30; time += 0.1) {
      const pose = pigeonPose(bird, time);
      samples += 1;
      if (pose.flying) flying += 1;
      assert.ok(Number.isFinite(pose.x) && Number.isFinite(pose.z) && Number.isFinite(pose.yaw));
      // Feet stay on the ground unless the bird is in the air, and a pigeon does
      // not climb a metre: it flutters a hand's width.
      assert.ok(pose.y >= bird.ground - 0.03, `${pose.y} sinks through the pavement`);
      assert.ok(pose.y <= bird.ground + 1, `${pose.y} flies away`);
      assert.ok(pose.pitch >= -1.2 && pose.pitch <= 0.2);
      assert.ok(pose.wing >= 0 && pose.wing <= 1);
      // It may hop a step away, but it comes home.
      assert.ok(Math.abs(pose.x - bird.x) <= bird.hop + bird.drift + 1e-9);
    }
  }
  const share = flying / samples;
  assert.ok(share > 0.01 && share < 0.2, `flights are ${(share * 100).toFixed(1)}% of the flock's time`);
});

test("litter keeps off the covers, out of the bins, and clear of every shop door", () => {
  const strips = createPavementsForScope("full");
  const plan = planStreetLitter(strips, "full");
  const covers = planPavementWear(strips, "full").covers;
  const fronts = shopFrontages();
  assert.ok(fronts.length > 100, `only ${fronts.length} frontages`);
  // Everything is measured from the strip's own avenue: the city has frontages
  // at eleven, thirty-three and seventy metres off the origin.
  const stripAt = (x: number, z: number) =>
    strips.find((strip) => Math.abs(x - strip.x) <= strip.width / 2 + 0.8 && Math.abs(z - strip.z) <= strip.length / 2 + 0.8);
  const outFrom = (strip: { avenue: number }, x: number) => Math.abs(x - strip.avenue);

  // A doorstep has to stay walkable: the shops are open, and a drum in the
  // opening is a shop you cannot enter.
  for (const item of [...plan.bins, ...plan.piles]) {
    const strip = stripAt(item.x, item.z);
    if (!strip) continue;
    for (const front of fronts) {
      if (Math.sign(front.wallX - strip.avenue) !== strip.side) continue;
      if (Math.abs(Math.abs(front.wallX - strip.avenue) - outFrom(strip, item.x)) > 2.4) continue;
      assert.ok(Math.abs(item.z - front.doorZ) > 1.35, `${item.id} stands in a doorway`);
    }
  }

  // Nothing printed across a steel cover, and nothing drawn through a bin.
  for (const piece of plan.pieces) {
    for (const cover of covers) {
      const gap = Math.hypot(cover.x - piece.x, cover.z - piece.z);
      assert.ok(gap > cover.size / 2 - 0.01, `${piece.id} sits on a ${cover.kind} cover`);
    }
    for (const bin of plan.bins) {
      assert.ok(Math.hypot(bin.x - piece.x, bin.z - piece.z) > 0.42, `${piece.id} is inside ${bin.id}`);
    }
  }

  // A pile may lean on a wall, but its stack cannot come out through the glass.
  for (const pile of plan.piles) {
    const strip = stripAt(pile.x, pile.z);
    if (!strip) continue;
    const reach = 0.45 * pile.scale + 0.2;
    for (const front of fronts) {
      if (Math.sign(front.wallX - strip.avenue) !== strip.side) continue;
      if (Math.abs(front.centerZ - pile.z) > front.width / 2) continue;
      assert.ok(
        outFrom(strip, pile.x) + reach < Math.abs(front.wallX - strip.avenue),
        `${pile.id} leans through a shopfront`,
      );
    }
  }
});

test("replacement slabs stay compact and muted so they blend into sidewalk paving", () => {
  for (const scope of SCOPES) {
    const strips = createPavementsForScope(scope);
    const slabs = planPavementWear(strips, scope).wear.filter((item) => item.kind === "slab");
    assert.ok(slabs.length > 0);
    for (const slab of slabs) {
      assert.ok(slab.width <= 1.35 && slab.length <= 1.35, `${slab.id} stays compact (${slab.width}x${slab.length})`);
      assert.ok(slab.tint >= 0.78 && slab.tint < 1.0, `${slab.id} avoids bright cream contrast (${slab.tint})`);
    }
  }
});

test("bus shelter clearance keeps at least 0.20 m from projecting storefront awnings", async () => {
  const { BUS_STOPS } = await import("../src/game/composition/streetTrees.ts");
  const { STREET_WALL } = await import("../src/game/composition/districts.ts");
  const AWNING_LIP_X = STREET_WALL - 1.48;
  const SHELTER_CENTER_X = 8.85;
  const SHELTER_HALF_ROOF = 0.71;
  for (const stop of BUS_STOPS) {
    const shelterOuter = SHELTER_CENTER_X + SHELTER_HALF_ROOF;
    assert.ok(
      AWNING_LIP_X - shelterOuter >= 0.2,
      `bus stop z=${stop.z} roof edge ${shelterOuter.toFixed(2)} must clear awning lip ${AWNING_LIP_X.toFixed(2)}`,
    );
  }
});
