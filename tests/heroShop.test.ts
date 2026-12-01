import test from "node:test";
import assert from "node:assert/strict";
import { createBuildingLots } from "../src/game/composition/districts.ts";
import { batchStorefronts, createStorefront } from "../src/game/storefronts/layout.ts";
import { isSupported } from "../src/game/storefronts/interior.ts";
import { buildSection } from "../src/game/storefronts/interiorGeometry.ts";
import { dressHeroShop, heroShopIndex } from "../src/game/storefronts/heroShop.ts";
import { createBaristaRig } from "../src/game/storefronts/heroBaristaRig.ts";
import * as THREE from "three";

/** Every frontage in the city, in the order the batcher sees them. */
function allShops() {
  const shops = createBuildingLots().map((building) => createStorefront(building)).filter((shop) => shop);
  return { shops, hero: heroShopIndex(shops) };
}

test("one café on the boulevard is dressed by hand, and it is always the same one", () => {
  const { shops, hero } = allShops();
  assert.ok(hero >= 0, "no frontage was chosen to dress");
  const shop = shops[hero];
  assert.equal(shop.walkIn, true);
  assert.equal(shop.style.kind, "cafe");
  assert.ok(Math.abs(shop.wallX) < 14, "the dressed café is on the boulevard, not round the corner");
  // Deterministic: the same city picks the same shop, and the dressing is stable.
  const again = allShops();
  assert.equal(again.hero, hero);
  assert.deepEqual(dressHeroShop(shop), dressHeroShop(shop));
});

test("the dressed frontage gets a stall riser, transoms, lamps and a mat", () => {
  const { shops, hero } = allShops();
  const before = new Set(shops[hero].boxes.map((box) => box.role));
  const dressed = dressHeroShop(shops[hero]);
  const added = dressed.boxes.filter((box) => !before.has(box.role));
  const roles = new Set(added.map((box) => box.role));
  for (const role of ["stall-riser", "stall-kap".replace("kap", "cap"), "stall-kick", "transom", "lamp-shade", "lamp-arm", "door-mat", "front-pilaster"]) {
    assert.ok(roles.has(role), `the hero frontage has no ${role}`);
  }
  assert.equal(added.filter((box) => box.role === "transom").length, 2, "a transom over each pane");
  // Nothing was taken away, and the shop is otherwise the same shop (trade-blade swapped 1:1 for hero-blade).
  assert.equal(dressed.panels.length, shops[hero].panels.length);
  assert.equal(dressed.doorZ, shops[hero].doorZ);
  for (const box of added) assert.ok(box.height > 0 && box.width > 0 && box.depth > 0);
});

test("the bar behind the glass is furnished and everything in it is held up", () => {
  const { shops, hero } = allShops();
  const room = dressHeroShop(shops[hero]).interior;
  const stock = shops[hero].interior.fixtures.length;
  assert.ok(room.fixtures.length >= stock + 25, `only ${room.fixtures.length - stock} pieces were added`);
  for (const piece of room.fixtures) {
    assert.ok(isSupported(piece, room.fixtures, room), `the hero's ${piece.shape} ${piece.tint} at y ${piece.y.toFixed(2)} floats`);
  }
  const seen = new Set<string>();
  for (const piece of room.fixtures) {
    const key = [piece.shape, piece.x, piece.y, piece.z, piece.width, piece.height, piece.depth]
      .map((value) => (typeof value === "number" ? value.toFixed(3) : value)).join(":");
    assert.ok(!seen.has(key), "two pieces of the hero's room sit in exactly the same place");
    seen.add(key);
  }
  // A bar needs a machine, a case and somewhere to sit.
  const tints = room.fixtures.map((piece) => piece.tint);
  assert.ok(tints.includes("#b3b9bd"), "no espresso machine");
  // The pastry case is real glazing now, with the bakes on show behind it.
  const glazed = room.fixtures.filter((piece) => piece.glass);
  assert.ok(glazed.length >= 4, `the pastry case has ${glazed.length} panes, not three sides and a lid`);
  const caseTop = Math.max(...glazed.map((piece) => piece.y + piece.height / 2));
  const bakes = room.fixtures.filter(
    (piece) => piece.shape === "sphere" && piece.y < caseTop && piece.y > caseTop - 1.2,
  );
  assert.ok(bakes.length >= 6, "the case is empty");
  assert.ok(room.fixtures.filter((piece) => piece.solid).length >= 4, "the bar has nothing solid to sit on");
});

test("the planters on the pavement keep the doorway clear", () => {
  const { shops, hero } = allShops();
  const dressed = dressHeroShop(shops[hero]);
  const planted = dressed.forecourt.filter((part) => part.id.startsWith("hero-"));
  assert.ok(planted.length >= 6, "two tubs of box, each with some foliage");
  for (const part of planted) {
    // Window boxes hang above head height for a buggy; only what a person walks
    // into has to clear the doorway.
    const standsOnThePavement = part.y - part.height / 2 < 0.6;
    if (standsOnThePavement) {
      assert.ok(Math.abs(part.z - dressed.doorZ) > 1.05 + part.depth / 2, "a planter stands in the doorway");
    }
    assert.ok(Math.abs(part.z - dressed.centerZ) <= dressed.width / 2, "a planter is off its own frontage");
    assert.ok(part.y - part.height / 2 >= 0.14, "a planter is buried in the paving");
  }
});

test("the street the player actually gets holds the dressed shop", () => {
  const batches = batchStorefronts(createBuildingLots(), 220, 60);
  const roles = new Set(batches.boxes.flatMap((batch) => batch.boxes.map((box) => box.role)));
  assert.ok(roles.has("stall-riser"), "the batched street has no dressed frontage");
  const rooms = batches.interiors.flatMap((batch) => batch.rooms);
  assert.equal(rooms.filter((room) => room.fixtures.some((piece) => piece.tint === "#c9c0ae")).length, 1,
    "either no room or several rooms got the bar top");
});

test("nothing solid stands in the line you walk in on", () => {
  const { shops, hero } = allShops();
  const dressed = dressHeroShop(shops[hero]);
  const room = dressed.interior;
  const doorV = dressed.doorZ - dressed.centerZ;
  for (const piece of room.fixtures) {
    if (!piece.solid) continue;
    const v = (piece.z - dressed.centerZ) * (room.direction === 1 ? 1 : -1);
    if (Math.abs(v - doorV) > 0.5 + piece.depth / 2) continue;
    // The bar itself may front the door — you walk up to it — but nothing may
    // stand in the first couple of metres, where the player is still entering.
    const u = (dressed.wallX - piece.x) * dressed.direction;
    assert.ok(u > 2.6, `a solid ${piece.tint} stands ${u.toFixed(2)} m in, right where you walk in`);
  }
});

test("the bar has a barista behind it, standing on its own floor", () => {
  const { shops, hero } = allShops();
  const dressed = dressHeroShop(shops[hero]);
  const room = dressed.interior;
  const floorY = room.floorY;
  // The figure is the only thing in the room wearing the shop's apron green.
  const apron = room.fixtures.filter((piece) => piece.tint === "#2c4a3c");
  assert.ok(apron.length >= 2, "nobody is wearing the apron");
  const heads = room.fixtures.filter(
    (piece) => piece.shape === "sphere" && piece.tint === "#c08a63" && piece.y - floorY > 1.4,
  );
  assert.equal(heads.length, 1, "the barista has one head");
  const head = heads[0];
  assert.ok(head.y - floorY > 1.4 && head.y - floorY < 1.9, "the barista is not a person's height");
  // Behind the bar, not in it and not through the wall behind.
  const u = (dressed.wallX - head.x) * dressed.direction;
  assert.ok(u > 3.6 && u < room.depth - 0.2, `the barista stands ${u.toFixed(2)} m in, off the back of the bar`);
  for (const piece of apron) {
    const depth = (dressed.wallX - piece.x) * dressed.direction;
    assert.ok(depth > 3.6 && depth < room.depth, "an apron is hanging in the bar or in the wall");
  }
});

test("the fascias the player meets are painted by hand, not by the generator", () => {
  const { shops, hero } = allShops();
  const dressed = dressHeroShop(shops[hero]);
  const sign = dressed.panels.find((panel) => panel.kind === "hero-sign");
  assert.ok(sign, "the dressed café still carries a generic fascia");
  assert.equal(dressed.panels.filter((panel) => panel.kind === "sign").length, 0, "a generic fascia survived");
  // No wider than its own frontage, and no wider than the painted canvas reads.
  assert.ok(sign.width <= dressed.width - 0.4, "the fascia overhangs its own shop");
  assert.ok(sign.width <= 8.2 + 1e-6, "the fascia is wider than the texture was drawn for");
  assert.ok(sign.height > 0.4 && sign.height < 1, "the fascia is not a fascia");
});

test("the awning over the café is cut from the paint on its fascia, not the shared canvas", () => {
  const { shops, hero } = allShops();
  const shop = shops[hero];
  const dressed = dressHeroShop(shop);
  const cloth = (boxes: typeof shop.boxes) => boxes.filter((box) => box.role === "awning" || box.role === "awning-bar");
  const before = cloth(shop.boxes);
  const after = cloth(dressed.boxes);
  assert.ok(before.length >= 2, "the café had no awning to re-cover");
  assert.equal(after.length, before.length, "the awning lost a piece");
  for (const box of after) assert.equal(box.material, "awning-hero", `${box.role} still hangs the shared canvas`);
  // Nothing else on the frontage was re-covered with it: the timber stays timber.
  assert.equal(dressed.boxes.filter((box) => box.material === "awning-hero").length, after.length);
  // Same frame, new cloth: the awning still stands where the generator hung it.
  after.forEach((box, i) => {
    assert.equal(box.x, before[i].x);
    assert.equal(box.y, before[i].y);
    assert.deepEqual([box.width, box.height, box.depth], [before[i].width, before[i].height, before[i].depth]);
  });
  // The hem under it is cut from the same cloth, and still spans the frontage.
  const hem = dressed.panels.find((panel) => panel.kind === "hero-valance");
  assert.ok(hem, "the café kept the shared valance");
  const original = shop.panels.find((panel) => panel.kind === "valance")!;
  assert.equal(hem.width, original.width);
  assert.equal(hem.height, original.height);
});

test("the batched street puts the café's own cloth on the café and nobody else", () => {
  const batches = batchStorefronts(createBuildingLots(), 220, 60);
  const clothBatches = batches.boxes.filter((batch) => batch.material === "awning-hero");
  assert.equal(clothBatches.length, 1, "the striped canvas is hung on more than one frontage");
  const hemBatches = batches.panels.filter((batch) => batch.kind === "hero-valance");
  assert.equal(hemBatches.length, 1, "the scalloped hem is on more than one frontage");
  const bladeBatches = batches.panels.filter((batch) => batch.kind === "hero-blade");
  assert.equal(bladeBatches.length, 1, "only the hero café hangs the painted Coast Coffee blade sign");
});

test("hero valance sits proud of awning-bar and blade sign carries double-sided Coast Coffee artwork", () => {
  const { shops, hero } = allShops();
  const dressed = dressHeroShop(shops[hero]);
  const bar = dressed.boxes.find((b) => b.role === "awning-bar");
  const hem = dressed.panels.find((p) => p.kind === "hero-valance");
  assert.ok(bar && hem, "awning bar and hero valance exist");
  const barFront = bar.x + dressed.direction * (bar.width / 2);
  assert.ok(
    (hem.x - barFront) * dressed.direction >= 0,
    "hero valance sits in front of awning-bar so the bar UV never smears across the hem",
  );

  const blades = dressed.panels.filter((p) => p.kind === "hero-blade");
  assert.equal(blades.length, 2, "hanging blade sign has painted panels on both sides");
  assert.deepEqual(
    blades.map((b) => b.yaw).sort((a, b) => (a ?? 0) - (b ?? 0)),
    [0, Math.PI],
    "blade panels face both +Z and -Z down the sidewalk",
  );
});

test("hero barista renders as sculpted articulated rig and metal hardware separates cleanly", () => {
  const { shops, hero } = allShops();
  const dressed = dressHeroShop(shops[hero]);
  const room = dressed.interior;
  assert.ok(room.barista, "dressed café exports sculpted barista placement");
  assert.equal(room.barista.y, room.floorY, "barista stands directly on shop floor");

  const built = buildSection([room]);
  assert.ok(built.metals && built.metals.getAttribute("position").count > 0, "brushed metal fixtures batch into metals geometry");
  assert.ok(built.shadows, "interior section generates floor contact shadows");
  const shadowVerts = built.shadows.getAttribute("position");
  const pedestalCount = room.fixtures.filter((f) => {
    if (f.role === "barista") return false;
    const bottom = f.y - f.height / 2;
    return bottom <= room.floorY + 0.06 && (f.solid || f.width * f.depth >= 0.01);
  }).length;
  const dropCount = room.fixtures.filter((f) => {
    if (f.role === "barista" || f.glass || f.lit || f.board) return false;
    const bottom = f.y - f.height / 2;
    return bottom > room.floorY + 0.06 && f.solid && bottom <= room.floorY + 1.05 && f.width >= 0.30 && f.depth >= 0.30;
  }).length;
  assert.ok(pedestalCount >= 10 && dropCount >= 4, "coffee shop exports slender pedestals and raised seats/tables");
  assert.equal(shadowVerts.count, (pedestalCount + dropCount) * 4, "every floor pedestal and raised table/seat gets a floor contact shadow quad");
  for (const part of Object.values(built)) part?.dispose();

  for (const lightweight of [false, true]) {
    const rig = createBaristaRig(null, lightweight);
    rig.update(1.2, new THREE.Vector3(room.barista.x + 1, room.floorY, room.barista.z));
    rig.root.updateMatrixWorld(true);
    let meshCount = 0;
    let hasContactShadow = false;
    rig.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        meshCount += 1;
        if (obj.name === "ContactShadow") {
          hasContactShadow = true;
          assert.equal((obj as THREE.Mesh).castShadow, false);
        }
      }
    });
    assert.ok(hasContactShadow, `barista rig (lightweight=${lightweight}) includes ContactShadow`);
    assert.ok(meshCount <= 35, `expected merged barista draw calls <= 35, got ${meshCount}`);
    const box = new THREE.Box3().setFromObject(rig.root);
    assert.ok(box.min.y >= -0.03 && box.min.y <= 0.03, `barista grounded (${box.min.y.toFixed(3)})`);
    assert.ok(box.max.y > 1.65 && box.max.y < 1.9, `barista human height (${box.max.y.toFixed(3)})`);
    rig.dispose();
  }

  // Coast Coffee replaces generic stump stools & rug with sculpted bistro chairs, wainscot & picture light
  assert.equal(room.fixtures.filter((f) => f.shape === "cylinder" && f.tint === "#4a3a2c").length, 0, "no generic stump stools");
  assert.equal(room.fixtures.filter((f) => f.tint === "#5d4a4a").length, 0, "no overlapping generic floor rug");
  assert.ok(room.fixtures.some((f) => f.tint === "#4a3f38"), "woven runner and doorway mat present");
  assert.ok(room.fixtures.some((f) => f.tint === "#8c4e2e"), "cognac leather cushions present");
  assert.ok(room.fixtures.some((f) => f.tint === "#4a3220"), "walnut wainscot & ceiling joists present");
  assert.ok(room.fixtures.some((f) => f.tint === "#ffe0a3" && f.lit), "brass picture-rail light bar present");
  const edisonBulbs = room.fixtures.filter((f) => f.tint === "#ffd794" && f.lit);
  assert.equal(edisonBulbs.length, 4, "four Edison pendants span the bar and pastry case");
  const gantryShelf = room.fixtures.find((f) => f.tint === "#8a6f52" && Math.abs(f.depth - 2.1) < 0.05);
  assert.ok(gantryShelf && gantryShelf.y < 1.75, "barista gantry sits cleanly between upper and lower back shelves");
});
