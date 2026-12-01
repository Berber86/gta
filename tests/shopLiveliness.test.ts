import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createBuildingLots } from "../src/game/composition/districts.ts";
import { batchStorefronts, createStorefront, type ShopKind } from "../src/game/storefronts/layout.ts";
import { createShopkeeperPedestrian, shopkeeperGreeting, shopkeeperWave, TRADE_APRON_COLOR } from "../src/game/storefronts/shopkeepers.ts";
import { useGame } from "../src/game/store.ts";
import { computeShopkeeperPose, createShopkeeperRig } from "../src/game/storefronts/shopkeeperRig.ts";
import { createBaristaRig } from "../src/game/storefronts/heroBaristaRig.ts";
import { resolveNpcProfile } from "../src/game/cityLife/npcProportions.ts";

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

test("indoor shopkeepers never wear outdoor sunglasses and each trade has tailored poses & aprons", () => {
  for (let i = 0; i < walkIn.length; i++) {
    const keeper = walkIn[i].interior.shopkeeper!;
    const person = createShopkeeperPedestrian(keeper, i);
    const profile = resolveNpcProfile(person);
    assert.equal(profile.eyewear, "none", `${keeper.kind} shopkeeper #${i} got outdoor sunglasses`);
  }

  assert.ok(TRADE_APRON_COLOR.cafe && TRADE_APRON_COLOR.florist && TRADE_APRON_COLOR.market && TRADE_APRON_COLOR.diner);
  assert.equal(TRADE_APRON_COLOR.tailor, null);
  assert.equal(TRADE_APRON_COLOR.books, null);

  const kinds: ShopKind[] = ["cafe", "market", "books", "florist", "diner", "tailor"];
  const rightArmSignatures = new Set<string>();
  for (const kind of kinds) {
    const idlePose = computeShopkeeperPose({
      kind,
      elapsed: 2.3,
      feminine: false,
      lookAtYaw: 0.6,
      customerProximity: 0,
      wave: 0,
    });
    const greetedPose = computeShopkeeperPose({
      kind,
      elapsed: 2.3,
      feminine: false,
      lookAtYaw: 0.6,
      customerProximity: 1,
      wave: 0.85,
    });
    assert.ok(Number.isFinite(idlePose.rightArm.lowerX));
    assert.ok(greetedPose.headYaw > idlePose.headYaw, `${kind} should turn head toward approaching customer`);
    assert.ok(greetedPose.leftArm.lowerX < idlePose.leftArm.lowerX, `${kind} should lift left arm during greeting`);
    rightArmSignatures.add(
      `${idlePose.rightArm.upperX.toFixed(2)}:${idlePose.rightArm.lowerX.toFixed(2)}:${idlePose.headPitch.toFixed(2)}`,
    );
  }
  assert.ok(rightArmSignatures.size >= 5, "trades should have distinct counter-work poses");
});

test("hero barista and shopkeeper rigs carry skin SSS, fabric sheen, and valid vertexColors across tiers", () => {
  for (const lite of [false, true]) {
    const barista = createBaristaRig(null, lite);
    barista.update(1.4, null);
    let baristaSss = 0;
    let baristaFabric = 0;
    barista.root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mat = obj.material as THREE.MeshStandardMaterial;
      if (mat.userData?.skinSss) baristaSss++;
      if (mat.userData?.fabricSheen) baristaFabric++;
      if (mat.vertexColors) {
        const col = obj.geometry.getAttribute("color");
        const pos = obj.geometry.getAttribute("position");
        assert.ok(col && col.count === pos.count, `barista (lite=${lite}) vertexColors mesh has color attribute`);
      }
    });
    assert.ok(baristaSss >= 2, `barista (lite=${lite}) enables skin SSS shader`);
    assert.ok(baristaFabric >= 3, `barista (lite=${lite}) enables fabric sheen shader`);
    barista.dispose();

    const keeper = createShopkeeperRig(null, lite);
    for (let i = 0; i < Math.min(6, walkIn.length); i++) {
      const spec = walkIn[i].interior.shopkeeper!;
      const person = createShopkeeperPedestrian(spec, i);
      keeper.update(spec, person, 1.2, 0.2, 0.5, 0.3);
      keeper.root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
        const mat = obj.material as THREE.MeshStandardMaterial;
        if (mat.vertexColors) {
          const col = obj.geometry.getAttribute("color");
          const pos = obj.geometry.getAttribute("position");
          assert.ok(col && col.count === pos.count, `shopkeeper ${spec.kind} (lite=${lite}) has color attribute`);
        }
      });
    }
    keeper.dispose();
  }
});

test("shopkeeperGreeting provides tailored trade greetings and setShopVisit preserves active reference", () => {
  const coast = shopkeeperGreeting("cafe", "Coast Coffee");
  assert.ok(coast.length > 10 && /латте|эспрессо|помол/i.test(coast));

  for (const kind of ["cafe", "florist", "market", "books", "diner", "tailor"] as const) {
    const line = shopkeeperGreeting(kind, `Test ${kind}`);
    assert.ok(line.length >= 15, `${kind} greeting should be descriptive`);
    assert.equal(line, shopkeeperGreeting(kind, `Test ${kind}`), "greeting must be deterministic");
  }

  useGame.getState().setShopVisit({ name: "Coast Coffee", subtitle: "Кофейня", kind: "cafe", greeting: coast });
  const firstRef = useGame.getState().shopVisit;
  useGame.getState().setShopVisit({ name: "Coast Coffee", subtitle: "Кофейня", kind: "cafe", greeting: coast });
  assert.equal(useGame.getState().shopVisit, firstRef, "repeating same shop keeps plaque timer stable");
  useGame.getState().setShopVisit(null);
  assert.equal(useGame.getState().shopVisit, null);
});
