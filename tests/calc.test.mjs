import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../src/lib/calc.js';
const near = (a, b, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
test('arithmetic & precedence', () => {
  assert.equal(evaluate('1 + 2 * 3'), 7);
  assert.equal(evaluate('(1 + 2) * 3'), 9);
  assert.equal(evaluate('2^3^2'), 512);
  assert.equal(evaluate('-3^2'), -9);
  assert.equal(evaluate('2(3+4)'), 14);
  assert.equal(evaluate('10 / 4'), 2.5);
});
test('unicode & stats helpers', () => {
  assert.equal(evaluate('20 × 0.3 × (1 − 0.3)').toFixed(2), '4.20');
  near(evaluate('(85 − 70) / 10'), 1.5);
  near(evaluate('1 - phi(1.5)'), 0.0668, 1e-4);
  near(evaluate('phi(1.96)'), 0.975, 1e-4);
  near(evaluate('(1.96 × 15 / 3)²'), 96.04);
  near(evaluate('12.4 + 2.064 * 4 / √25'), 14.0512);
  assert.equal(evaluate('C(10, 3) * 0.25^3 * 0.75^7').toFixed(4), '0.2503');
  assert.equal(evaluate('5!'), 120);
  assert.equal(evaluate('1,000 + 1'), 1001);
});
test('rejects unsafe or invalid input', () => {
  assert.throws(() => evaluate('alert(1)'), /不支援/);
  assert.throws(() => evaluate('constructor'), /未知/);
  assert.throws(() => evaluate('toString()'), /不支援/);
  assert.throws(() => evaluate('__proto__'), /未知/);
  assert.throws(() => evaluate('1/0'), /有限/);
  assert.throws(() => evaluate('2 +'), /無法解析/);
  assert.throws(() => evaluate('3 4)'), /多餘/);
});
