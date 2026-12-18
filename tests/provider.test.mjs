import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRetryDelay, extractJSON } from '../src/lib/llm/provider.js';

const headers = (h = {}) => ({ get: (k) => h[k.toLowerCase()] ?? null });

test('parseRetryDelay reads Retry-After, Gemini retryDelay, and message text', () => {
  assert.equal(parseRetryDelay(headers({ 'retry-after': '7' }), null), 7000);
  const gemini = [{ error: { code: 429, status: 'RESOURCE_EXHAUSTED', details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '13s' }] } }];
  assert.equal(parseRetryDelay(headers(), gemini), 13000);
  assert.equal(parseRetryDelay(headers(), { error: { message: 'Quota exceeded. Please retry in 21.4s.' } }), 21400);
  assert.equal(parseRetryDelay(headers(), { error: { message: 'other' } }), null);
});

test('extractJSON tolerates code fences and surrounding text', () => {
  assert.deepEqual(extractJSON('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(extractJSON('好的，結果如下：{"a":[1,2]} 以上'), { a: [1, 2] });
  assert.throws(() => extractJSON(''), /空的回應/);
});
