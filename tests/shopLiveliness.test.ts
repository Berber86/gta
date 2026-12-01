import test from "node:test";
import assert from "node:assert/strict";
import { createBuildingLots } from "../src/game/composition/districts.ts";
import { batchStorefronts, createStorefront, type ShopKind } from "../src/game/storefronts/layout.ts";
import { createShopkeeperPedestrian, shopkeeperWave } from "../src/game/storefronts/shopkeepers.ts";

const buildings = createBuildingLots();
const walkIn = buildings
  .map((b) => createStorefront(b))
  .filter((s): s is NonNullable<typeof s> => Boolean(s && s.walkIn));

test("every non-hero walk-in shop has an interior shopkeeper standing clear of solid furniture", () => {
  const counts = new Map<ShopKind, number>();
  for (const shop of walkIn) {
    const room = shop.interior;
    const keeper = room.shopkeeper;
    assert.ok(keeper, `${shop.style.kind} at z=${shop.centerZ} is missing a shopkeeper`);
    assert.equal(keeper.kind, shop.style.kind);
    assert.equal(keeper.y, room.floorY);
    assert.equal(keeper.yaw, (shop.direction * Math.PI) / 2);

    const u = (shop.wallX - keeper.x) * shop.direction;
    const v = keeper.z - shop.centerZ;
    assert.ok(u >= 0.75 && u <= room.depth - 0.35, `${shop.style.kind} keeper u=${u.toFixed(2)} out of bounds`);
    assert.ok(Math.abs(v) <= room.width / 2 - 0.35, `${shop.style.kind} keeper v=${v.toFixed(2)} out of bounds`);

    // Must not stand inside a solid counter, booth, or rack.
    for (const piece of room.fixtures) {
      if (!piece.solid) continue;
      if (piece.y + piece.height / 2 < room.floorY + 0.2) continue;
      const inX = Math.abs(keeper.x - piece.x) < piece.width / 2 + 0.14;
      const inZ = Math.abs(keeper.z - piece.z) < piece.depth / 2 + 0.14;
      assert.equal(inX && inZ, false, `${shop.style.kind} shopkeeper clips solid ${piece.tint} at u=${u.toFixed(2)}`);
    }
    counts.set(shop.style.kind, (counts.get(shop.style.kind) ?? 0) + 1);
  }
  for (const kind of ["cafe", "market", "books", "florist", "diner", "tailor"] as const) {
    assert.ok((counts.get(kind) ?? 0) > 5, `expected > 5 ${kind} shopkeepers, got ${counts.get(kind) ?? 0}`);
  }
});

test("hero shop keeps its bespoke barista and avoids spawning a duplicate shopkeeper", () => {
  const batched = batchStorefronts(buildings, 220, 60);
  const rooms = batched.interiors.flatMap((b) => b.rooms);
  const heroRooms = rooms.filter((r) => r.barista);
  assert.equal(heroRooms.length, 1);
  assert.equal(heroRooms[0].shopkeeper, undefined);
  assert.ok(rooms.filter((r) => r.shopkeeper).length >= rooms.length - 1);
});

test("shopkeeper pedestrian descriptors and greetings are deterministic and bounded", () => {
  const kinds: ShopKind[] = ["cafe", "market", "books", "florist", "diner", "tailor"];
  for (let i = 0; i < kinds.length; i++) {
    const spec = { x: 18, y: 0.15, z: 10 + i * 12, yaw: Math.PI / 2, kind: kinds[i], seed: 1000 + i * 37 };
    const a = createShopkeeperPedestrian(spec, i);
    const b = createShopkeeperPedestrian(spec, i);
    assert.deepEqual(a, b);
    assert.ok(a.height >= 1.65 && a.height <= 1.9);
    assert.equal(a.outfit.bag, "none");
    assert.equal(shopkeeperWave(spec, 3.0, 100), 0);
    for (let t = 0; t < 20; t += 0.25) {
      const w = shopkeeperWave(spec, t, 9);
      assert.ok(w >= 0 && w <= 1);
    }
  }
});

test("every non-flagship trade carries its signature glazed, metallic, and lit craftsmanship", () => {
  const byKind = new Map<ShopKind, typeof walkIn[number]>();
  for (const shop of walkIn) {
    if (!byKind.has(shop.style.kind)) byKind.set(shop.style.kind, shop);
  }
  const cafe = byKind.get("cafe")!.interior;
  assert.ok(cafe.fixtures.some((p) => p.glass), "generic cafe should have glazed pastry case / hopper");
  assert.ok(cafe.fixtures.some((p) => p.finish === "metal"), "generic cafe should have brushed metal espresso hardware");

  const market = byKind.get("market")!.interior;
  assert.ok(market.fixtures.some((p) => p.glass), "market should have glazed drink chiller");
  assert.ok(market.fixtures.some((p) => p.lit), "market chiller should have interior illumination");
  assert.ok(market.fixtures.some((p) => p.finish === "metal"), "market should have metal produce scale");

  const books = byKind.get("books")!.interior;
  assert.ok(books.fixtures.some((p) => p.tint === "#3f6a47"), "books should have green banker lamp");
  assert.ok(books.fixtures.some((p) => p.lit), "books should have warm desk/rail lighting");

  const florist = byKind.get("florist")!.interior;
  assert.ok(florist.fixtures.some((p) => p.finish === "metal"), "florist should have metal watering can / rods");
  assert.equal(
    florist.fixtures.some((p) => p.shape === "sphere" && (p.tint === "#4b783c" || p.tint === "#5a8846")),
    false,
    "florist must keep leaf blades rather than green spheres",
  );

  const diner = byKind.get("diner")!.interior;
  assert.ok(diner.fixtures.some((p) => p.glass), "diner should have glass pie cloche and booth tumblers");
  assert.ok(diner.fixtures.some((p) => p.finish === "metal"), "diner should have chrome mixer / stool stems");

  const tailor = byKind.get("tailor")!.interior;
  assert.ok(tailor.fixtures.some((p) => p.finish === "metal"), "tailor should have garment rail & shears");
  assert.ok(tailor.fixtures.some((p) => p.lit), "tailor should have task lamp glow");
});
