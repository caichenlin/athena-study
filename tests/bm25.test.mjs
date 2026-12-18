import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenize, BM25 } from '../src/lib/rag/bm25.js';
import { resolveCitations, formatPassages, citedChunkIds } from '../src/lib/rag/retrieve.js';

test('tokenize: Chinese bigrams, English words, NFKC', () => {
  assert.deepEqual(tokenize('標準差'), ['標準', '準差']);
  assert.deepEqual(tokenize('Merge Sort 是 O(n log n)'), ['merge', 'sort', 'o', 'n', 'log', 'n']);
  assert.deepEqual(tokenize('ＡＢＣ　統計'), ['abc', '統計']);
  assert.deepEqual(tokenize('的'), []);
});

test('BM25 ranks the relevant page first and ignores non-matching pages', () => {
  const docs = [
    { id: 'a', text: '樣本平均數的抽樣分配，中央極限定理說明樣本數夠大時近似常態。' },
    { id: 'b', text: '堆疊 stack 是後進先出 LIFO 的資料結構，push 與 pop 都是 O(1)。' },
    { id: 'c', text: '標準差是變異數的平方根，衡量資料的離散程度。標準差越大越分散。' },
  ];
  const idx = new BM25(docs);
  assert.equal(idx.search('什麼是標準差')[0].doc.id, 'c');
  assert.equal(idx.search('中央極限定理')[0].doc.id, 'a');
  assert.equal(idx.search('stack LIFO')[0].doc.id, 'b');
  assert.equal(idx.search('量子力學').length, 0);
  assert.deepEqual(idx.search('標準差', { filter: (d) => d.id !== 'c' }).map((h) => h.doc.id), []);
});

test('resolveCitations handles single, multiple, full-width and unknown refs', () => {
  const map = { 1: 'm1_p3', 2: 'm1_p4' };
  assert.equal(resolveCitations('A [#1]。B [#1, #2] C【#2】 D [#9]', map), 'A [[c:m1_p3]]。B [[c:m1_p3]][[c:m1_p4]] C[[c:m1_p4]] D ');
  assert.deepEqual(citedChunkIds('x [[c:m1_p3]] y [[c:m2_p1]]'), ['m1_p3', 'm2_p1']);
});

test('formatPassages numbers passages and truncates by budget', () => {
  const ps = Array.from({ length: 5 }, (_, i) => ({ id: `m_p${i + 1}`, materialName: '講義.pdf', page: i + 1, text: 'x'.repeat(100) }));
  const { text, map } = formatPassages(ps, { maxChars: 250 });
  assert.match(text, /\[#1\]《講義\.pdf》第 1 頁/);
  assert.equal(map[1], 'm_p1');
  assert.ok(Object.keys(map).length < 5);
});
