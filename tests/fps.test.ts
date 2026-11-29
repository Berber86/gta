import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { FpsSampler } from '../src/game/fps.ts';

test('reports average rendered frames once per window', () => {
  const sampler = new FpsSampler();
  assert.equal(sampler.sample(0), null);
  for (let i = 1; i < 60; i++) assert.equal(sampler.sample(i * 1000 / 60), null);
  assert.equal(sampler.sample(1000), 60);
  for (let i = 1; i < 30; i++) assert.equal(sampler.sample(1000 + i * 1000 / 30), null);
  assert.equal(sampler.sample(2000), 30);
});

test('reset and a long suspension discard stale timings', () => {
  const sampler = new FpsSampler();
  sampler.sample(0);
  assert.equal(sampler.sample(6000), null);
  sampler.reset();
  assert.equal(sampler.sample(9000), null);
  assert.equal(sampler.sample(10000), 1);
});
