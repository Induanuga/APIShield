import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Breaker } from '../src/breaker.ts';

test('opens, allows one trial, then closes', () => {
  const b = new Breaker(2, 100);
  b.failure(0); b.failure(0);
  assert.equal(b.tryAcquire(50), false);
  assert.equal(b.tryAcquire(150), true);
  assert.equal(b.tryAcquire(150), false);
  b.success();
  assert.equal(b.state, 'closed');
});
