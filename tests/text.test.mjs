import test from 'node:test';
import assert from 'node:assert/strict';
import { delatex } from '../src/lib/text.js';
test('delatex converts common math to readable text', () => {
  assert.equal(delatex('則 $n_0$ 與 $n_2$ 的關係為 $n_0 = n_2 + 1$'), '則 n₀ 與 n₂ 的關係為 n₀ = n₂ + 1');
  assert.equal(delatex('$\\frac{\\sigma}{\\sqrt{n}}$'), 'σ/√n');
  assert.equal(delatex('$O(n^2)$ 與 $2^{n}$ 與 $x^{n-1}$'), 'O(n²) 與 2ⁿ 與 x⁽ⁿ⁻¹⁾'.replace('⁽ⁿ⁻¹⁾', 'ⁿ⁻¹'));
  assert.equal(delatex('$\\lfloor i/2 \\rfloor$'), '⌊ i/2 ⌋');
  assert.equal(delatex('$a \\times b \\le c$'), 'a × b ≤ c');
  assert.equal(delatex('價格 $100 元'), '價格 $100 元');          // 單一 $ 不動
  assert.equal(delatex('沒有數學'), '沒有數學');
});
