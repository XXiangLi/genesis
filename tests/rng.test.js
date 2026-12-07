import test from 'node:test';
import assert from 'node:assert/strict';
import { RNG, hashSeed } from '../src/rng.js';

test('RNG is deterministic for a seed and diverges for another seed', () => {
  const a = new RNG('genesis-04');
  const b = new RNG('genesis-04');
  const c = new RNG('genesis-05');
  const seqA = Array.from({ length: 12 }, () => a.next());
  const seqB = Array.from({ length: 12 }, () => b.next());
  const seqC = Array.from({ length: 12 }, () => c.next());
  assert.deepEqual(seqA, seqB);
  assert.notDeepEqual(seqA, seqC);
  assert.ok(seqA.every((v) => v >= 0 && v < 1));
});

test('hashSeed is stable and integer', () => {
  const h = hashSeed('seed');
  assert.equal(h, hashSeed('seed'));
  assert.ok(Number.isInteger(h));
  assert.ok(h >= 0);
});

test('RNG helpers stay in bounds and are reproducible', () => {
  const a = new RNG('helper-seed');
  const b = new RNG('helper-seed');
  for (let i = 0; i < 50; i += 1) {
    assert.equal(a.int(3, 8), b.int(3, 8));
  }
  const r = new RNG('normal');
  for (let i = 0; i < 100; i += 1) {
    const n = r.normal(0, 1);
    assert.ok(Number.isFinite(n));
    assert.ok(n > -8 && n < 8);
  }
  const w = new RNG('weighted');
  const picked = w.weighted(['a', 'b'], (x) => (x === 'a' ? 10 : 0));
  assert.equal(picked, 'a');
});
