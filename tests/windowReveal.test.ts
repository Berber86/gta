import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { REVEAL_METRES, glassRect, revealMetrics, skyMix } from '../src/game/architecture/windowReveal.ts';

test('a reveal keeps its physical size whatever the tile resolution', () => {
  // The shop blocks tile 512 px over 7.2 m; the landmarks put 512 px over 12 m.
  const shop = revealMetrics(512 / 7.2);
  const landmark = revealMetrics(512 / 12);
  assert.ok(Math.abs(shop.jamb - (512 / 7.2) * REVEAL_METRES.jamb) < 1e-6);
  assert.ok(Math.abs(landmark.jamb - (512 / 12) * REVEAL_METRES.jamb) < 1e-6);
  // Same building, same 15 cm splay: the coarse tile simply draws it smaller.
  assert.ok(shop.jamb > landmark.jamb);
  assert.ok(Math.abs(shop.jamb / (512 / 7.2) - REVEAL_METRES.jamb) < 1e-6);
  assert.throws(() => revealMetrics(0));
  assert.throws(() => revealMetrics(Number.NaN));
});

test('the casing stays visible on the coarsest tile', () => {
  // 4.4 m across 512 px is 116 px/m; even a quarter of that must not round away.
  for (const pixelsPerMetre of [116, 71, 43, 20]) {
    const metrics = revealMetrics(pixelsPerMetre);
    assert.ok(metrics.casing >= 1, `casing at ${pixelsPerMetre} px/m`);
    assert.ok(metrics.sillHeight >= 1);
    assert.ok(metrics.sillOverhang >= 1);
  }
});

test('glass sits inside the opening by the splay', () => {
  const metrics = revealMetrics(71);
  const glass = glassRect({ x: 10, y: 20, width: 60, height: 90 }, metrics);
  assert.ok(glass.x > 10 && glass.y > 20);
  assert.ok(glass.x + glass.width < 70);
  assert.ok(glass.y + glass.height < 110);
  assert.throws(() => glassRect({ x: 0, y: 0, width: 1, height: 1 }, metrics));
});

test('surround colours lighten and darken without leaving the byte range', () => {
  assert.equal(skyMix('#808080', 0), '#808080');
  assert.equal(skyMix('#000000', 1), '#ffffff');
  assert.equal(skyMix('#ffffff', -1), '#000000');
  assert.equal(skyMix('#336699', 0.5), '#99b3cc');
  // A malformed colour is passed through rather than painted as black.
  assert.equal(skyMix('rgba(1,2,3,1)', 0.2), 'rgba(1,2,3,1)');
});
