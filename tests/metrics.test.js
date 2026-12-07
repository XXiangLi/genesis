import test from 'node:test';
import assert from 'node:assert/strict';
import { gini, quantile, wealthHistogram, normalizedEntropy } from '../src/metrics.js';

test('Gini is zero for perfect equality', () => {
  assert.equal(gini([10, 10, 10, 10]), 0);
});

test('Gini approaches one under extreme concentration', () => {
  const value = gini([0, 0, 0, 0, 100]);
  assert.ok(value > 0.75 && value < 1);
});

test('Gini handles empty and zero distributions', () => {
  assert.equal(gini([]), 0);
  assert.equal(gini([0, 0, 0]), 0);
});

test('quantile interpolates', () => {
  assert.equal(quantile([0, 10, 20, 30], 0.5), 15);
  assert.equal(quantile([5], 0.9), 5);
});

test('wealth histogram partitions all observations', () => {
  const bins = wealthHistogram([1, 7, 12, 30, 50, 90, 200]);
  assert.equal(bins.reduce((sum, b) => sum + b.count, 0), 7);
  assert.equal(bins.find((b) => b.label === '160+').count, 1);
});

test('entropy is zero for one class', () => {
  assert.equal(normalizedEntropy({ forager: 10 }), 0);
  assert.ok(normalizedEntropy({ forager: 5, artisan: 5 }) > 0);
});
