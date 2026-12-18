// 備援模型：主模型 503／429 時立刻換備援、之後 5 分鐘直接走備援、時間到回主模型；串流被切斷也會換
// 用假的 fetch，不打真的 API
import test from 'node:test';
import assert from 'node:assert/strict';
import { PROVIDERS } from '../src/lib/settings.js';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
store.set('athena.settings.v1', JSON.stringify({ provider: 'gemini', keys: { gemini: 'test-key' } }));

const { chat, getFallback } = await import('../src/lib/llm/provider.js');
const MAIN = PROVIDERS.gemini.defaultModels.main;
const FB = PROVIDERS.gemini.fallbackModel;

let calls = [];
let behave = {}; // model → 'ok' | 503 | 429 | 'cut'
const json = (status, data) => ({ ok: status < 300, status, headers: { get: () => null }, json: async () => data });
const sse = (text) => {
  const enc = new TextEncoder();
  const parts = [enc.encode(text)];
  return { ok: true, status: 200, headers: { get: () => null }, body: { getReader: () => ({ read: async () => (parts.length ? { value: parts.shift(), done: false } : { done: true }) }) } };
};
globalThis.fetch = async (_url, init) => {
  const body = JSON.parse(init.body);
  calls.push({ model: body.model, stream: !!body.stream });
  const b = behave[body.model] ?? 'ok';
  if (b === 503) return json(503, [{ error: { code: 503, message: 'high demand', status: 'UNAVAILABLE' } }]);
  if (b === 429) return json(429, [{ error: { code: 429, message: 'quota', status: 'RESOURCE_EXHAUSTED' } }]);
  if (b === 'cut') return sse('data: {"choices":[{"delta":{"content":"{\\"a\\":"}}]}\n\n[{\n  "error": {"code": 503, "message": "high demand"}\n}\n]');
  if (body.stream) return sse(`data: {"choices":[{"delta":{"content":"hi from ${body.model}"}}]}\n\ndata: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n`);
  return json(200, { choices: [{ message: { role: 'assistant', content: `hi from ${body.model}` } }] });
};

test('fallback model differs from the main model', () => {
  assert.notEqual(FB, MAIN);
});

test('503 on the main model → switches to the fallback at once and remembers it', async () => {
  calls = []; behave = { [MAIN]: 503 };
  const r = await chat({ messages: [{ role: 'user', content: 'x' }] });
  assert.equal(r.model, FB);
  assert.equal(r.content, `hi from ${FB}`);
  assert.deepEqual(calls.map((c) => c.model), [MAIN, FB]); // 沒有在主模型上重試等待
  const fb = getFallback();
  assert.equal(fb.from, MAIN); assert.equal(fb.to, FB); assert.equal(fb.status, 503);

  // 5 分鐘內的下一個請求直接用備援
  calls = [];
  const r2 = await chat({ messages: [{ role: 'user', content: 'y' }] });
  assert.equal(r2.model, FB);
  assert.deepEqual(calls.map((c) => c.model), [FB]);
});

test('after the sticky window the main model is used again', async () => {
  const realNow = Date.now;
  Date.now = () => realNow() + 6 * 60 * 1000;
  try {
    assert.equal(getFallback(), null);
    calls = []; behave = {};
    const r = await chat({ messages: [{ role: 'user', content: 'z' }] });
    assert.equal(r.model, MAIN);
  } finally { Date.now = realNow; }
});

test('429 (quota) also switches; a stream cut off by a mid-stream 503 also switches', async () => {
  const realNow = Date.now;
  let shift = 12 * 60 * 1000; // 每個情境前把 sticky 狀態推到過期
  Date.now = () => realNow() + shift;
  try {
    calls = []; behave = { [MAIN]: 429 };
    const r = await chat({ messages: [{ role: 'user', content: 'q' }] });
    assert.equal(r.model, FB);
    assert.equal(getFallback().status, 429);

    shift += 6 * 60 * 1000;
    calls = []; behave = { [MAIN]: 'cut' };
    const deltas = [];
    const r2 = await chat({ messages: [{ role: 'user', content: 's' }], onDelta: (p) => deltas.push(p) });
    assert.equal(r2.model, FB);
    assert.equal(r2.content, `hi from ${FB}`); // 不會把半截內容當成功
    assert.deepEqual(calls, [{ model: MAIN, stream: true }, { model: FB, stream: false }]); // 重試不再串流
  } finally { Date.now = realNow; }
});
