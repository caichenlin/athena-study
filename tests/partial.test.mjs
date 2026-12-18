// 串流半截 JSON 解析（重點卡片逐字顯示、出題進度計數都靠它）
import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePartialJSON } from '../src/lib/llm/partial.js';

test('補上未結束的字串與括號', () => {
  assert.deepEqual(parsePartialJSON('{"cards":[{"title":"樣本平均","body":"中央極限'), { cards: [{ title: '樣本平均', body: '中央極限' }] });
});

test('停在 key 中間或冒號後：退回上一個完整的值', () => {
  assert.deepEqual(parsePartialJSON('{"overview":"這章","cards":[{"tit'), { overview: '這章', cards: [{}] });
  assert.deepEqual(parsePartialJSON('{"a":1,"b":'), { a: 1 });
  assert.deepEqual(parsePartialJSON('{"a":1,"ok":tru'), { a: 1 });
});

test('跳脫字元截在中間不會壞掉', () => {
  assert.deepEqual(parsePartialJSON('{"s":"第一行\\'), { s: '第一行' });
  assert.deepEqual(parsePartialJSON('{"s":"x\\u00'), { s: 'x' });
});

test('可以數出已經完整生成的題目', () => {
  const t = '```json\n{"questions":[{"slot":1,"stem":"A"},{"slot":2,"stem":"B"},{"slot":3,"st';
  const d = parsePartialJSON(t);
  assert.equal(d.questions.length, 3);
  assert.equal(d.questions.filter((q) => q.stem).length, 2);
});

test('完整 JSON 照常解析；沒有 JSON 回傳 null', () => {
  assert.deepEqual(parsePartialJSON('{"a":[1,2,{"b":"c"}]}'), { a: [1, 2, { b: 'c' }] });
  assert.equal(parsePartialJSON('好的，'), null);
  assert.equal(parsePartialJSON(''), null);
});
