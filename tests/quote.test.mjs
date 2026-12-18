import test from 'node:test';
import assert from 'node:assert/strict';
// 與 wrongs.js 相同的正規化規則
const normalize = (t) => String(t || '').normalize('NFKC').replace(/[\s「」『』"'“”‘’，。、；：！？,.;:!?（）()]/g, '');
test('quote check tolerates quotes/punctuation/whitespace but not changed wording', () => {
  const src = 'CLT 講的是「樣本平均數的分配」，不是說樣本資料本身會變成常態。';
  assert.ok(normalize(src).includes(normalize('CLT 講的是樣本平均數的分配，不是說樣本資料本身會變成常態')));
  assert.ok(normalize(src).includes(normalize('「CLT講的是「樣本平均數的分配」」')));
  assert.ok(!normalize(src).includes(normalize('CLT 說的是樣本平均數的分配')));
});
