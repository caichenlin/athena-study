// 統一的 LLM provider 介面。
// 各功能只呼叫 chat() / chatJSON()，不需要知道後面是 Gemini 還是 Groq、用哪個模型。
// Gemini 與 Groq 都提供 OpenAI 相容的 /chat/completions，所以用同一套傳輸程式，只換 baseURL / key / 模型。
import { PROVIDERS, getSettings } from '../settings.js';
import { delatexDeep } from '../text.js';
import { parsePartialJSON } from './partial.js';

export class LLMError extends Error {
  constructor(message, { status, code, provider, model, retryAfterMs } = {}) {
    super(message);
    this.name = 'LLMError';
    this.status = status;
    this.code = code;
    this.provider = provider;
    this.model = model;
    this.retryAfterMs = retryAfterMs;
  }
}

const RETRYABLE = new Set([408, 429, 500, 502, 503, 504]);

// ---- 備援模型 ----
// 主模型回 503（過載）或 429（額度）時，立刻改用同供應商的備援模型，不必先把重試用完。
// 之後 5 分鐘內的新請求直接走備援（不要每次都先撞一次 503），時間到自動回到主模型。
// 介面用 subscribeFallback / getFallback 顯示「已改用備援模型」。
const FALLBACK_STICKY_MS = 5 * 60 * 1000;
const SWITCH_NOW = new Set([429, 503]);
let fallback = null; // { from, to, status, until }
const fbListeners = new Set();
function setFallback(v) { fallback = v; fbListeners.forEach((f) => f()); }
// 純讀取（介面在 render 時呼叫，不能在這裡改狀態）；過期就當作沒有
export function getFallback() {
  return fallback && Date.now() <= fallback.until ? fallback : null;
}
export function subscribeFallback(fn) { fbListeners.add(fn); return () => fbListeners.delete(fn); }
const sleep = (ms, signal) => new Promise((res, rej) => {
  const t = setTimeout(res, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); rej(new DOMException('Aborted', 'AbortError')); }, { once: true });
});

// 全站同時最多 3 個 LLM 請求：快速學習、批改都會並行呼叫，太密集容易撞到每分鐘請求上限（429）
const MAX_CONCURRENT = 3;
let active = 0;
const waiting = [];
async function withSlot(fn) {
  if (active >= MAX_CONCURRENT) await new Promise((res) => waiting.push(res));
  active++;
  try { return await fn(); } finally { active--; waiting.shift()?.(); }
}

/** 429 時伺服器會告訴我們要等多久：Retry-After 標頭、Gemini 的 retryDelay "13s"，或訊息中的 "retry in 13.5s" */
export function parseRetryDelay(headers, body) {
  const h = headers?.get?.('retry-after');
  if (h && !Number.isNaN(Number(h))) return Number(h) * 1000;
  const s = typeof body === 'string' ? body : JSON.stringify(body || '');
  const m = s.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/) || s.match(/retry in (\d+(?:\.\d+)?)\s*s/i);
  return m ? Math.ceil(Number(m[1]) * 1000) : null;
}

/** 解析出這次呼叫要用的設定；config 可覆寫（Node 端的示範資料腳本會直接傳入） */
export function resolveConfig({ role = 'main', config } = {}) {
  const s = getSettings();
  const provider = config?.provider || s.provider;
  const p = PROVIDERS[provider];
  if (!p) throw new LLMError(`未知的供應商：${provider}`);
  const key = (config?.key ?? s.keys[provider] ?? '').trim();
  const model = config?.model || s.models[provider]?.[role] || p.defaultModels[role] || p.defaultModels.main;
  return { provider, baseURL: p.baseURL, key, model, fallbackModel: p.fallbackModel };
}

function friendlyError(status, body, provider) {
  const msg = body?.error?.message || body?.[0]?.error?.message || '';
  if (status === 401 || status === 403 || /api key/i.test(msg)) return '金鑰無效或沒有權限，請到「設定」確認 API key。';
  if (status === 429) return '呼叫太頻繁或額度用完了，請稍候再試。';
  if (status === 503) return 'AI 服務目前忙碌（503），請稍後再試或在設定換一個模型。';
  if (status === 404) return `找不到這個模型，請到「設定」換一個（${provider}）。`;
  return msg || `AI 服務回應錯誤（HTTP ${status}）`;
}

async function rawCall(cfg, body, { signal, timeoutMs }) {
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => ctrl.abort(new DOMException('Timeout', 'TimeoutError')), timeoutMs);
  try {
    const res = await fetch(`${cfg.baseURL}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, model: cfg.model }),
      signal: ctrl.signal,
    });
    let data = null;
    try { data = await res.json(); } catch { /* non-JSON */ }
    if (!res.ok) {
      throw new LLMError(friendlyError(res.status, data, cfg.provider), { status: res.status, provider: cfg.provider, model: cfg.model, retryAfterMs: parseRetryDelay(res.headers, data) });
    }
    return data;
  } catch (e) {
    if (e instanceof LLMError) throw e;
    if (signal?.aborted) throw e;
    if (ctrl.signal.aborted) throw new LLMError(`AI 回應逾時（超過 ${Math.round(timeoutMs / 1000)} 秒）`, { status: 408, code: 'timeout', provider: cfg.provider, model: cfg.model });
    throw new LLMError(`連線失敗：${e.message}`, { status: 0, code: 'network', provider: cfg.provider, model: cfg.model });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * 串流版本（stream: true，Server-Sent Events）。回傳和 rawCall 相同的形狀，所以上層邏輯不用改。
 * onDelta(piece, fullText) 每收到一段文字就呼叫；重試時 fullText 會從頭開始，介面一律用 fullText 顯示。
 * 逾時改成「閒置逾時」：只要還有資料進來就不會被切斷。
 */
async function rawStream(cfg, body, { signal, timeoutMs, onDelta }) {
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  let timer;
  const arm = () => { clearTimeout(timer); timer = setTimeout(() => ctrl.abort(new DOMException('Timeout', 'TimeoutError')), timeoutMs); };
  arm();
  try {
    const res = await fetch(`${cfg.baseURL}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, model: cfg.model, stream: true }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      let data = null;
      try { data = await res.json(); } catch { /* non-JSON */ }
      throw new LLMError(friendlyError(res.status, data, cfg.provider), { status: res.status, provider: cfg.provider, model: cfg.model, retryAfterMs: parseRetryDelay(res.headers, data) });
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let content = '';
    let usage = {};
    let finish = null;
    let stray = ''; // 不是 data: 開頭的內容：Gemini 忙碌時會在串流中途直接塞一段 [{"error":…}] 然後斷線
    const toolCalls = [];
    const handle = (line) => {
      if (!line.startsWith('data:')) { if (line.trim() && !line.startsWith(':') && !/^(event|id|retry):/.test(line)) stray += line + '\n'; return; }
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') return;
      let j;
      try { j = JSON.parse(payload); } catch { return; }
      if (j.error) throw new LLMError(friendlyError(j.error.code || 500, j, cfg.provider), { status: Number(j.error.code) || 500, provider: cfg.provider, model: cfg.model });
      if (j.usage) usage = j.usage;
      if (j.choices?.[0]?.finish_reason) finish = j.choices[0].finish_reason;
      const delta = j.choices?.[0]?.delta || {};
      if (typeof delta.content === 'string' && delta.content) {
        content += delta.content;
        onDelta?.(delta.content, content);
      }
      for (const tc of delta.tool_calls || []) {
        const idx = Number.isInteger(tc.index) ? tc.index : toolCalls.length;
        const cur = (toolCalls[idx] ||= { id: tc.id, type: 'function', function: { name: '', arguments: '' } });
        if (tc.id) cur.id = tc.id;
        if (tc.function?.name) cur.function.name = tc.function.name;
        if (tc.function?.arguments) cur.function.arguments += tc.function.arguments;
        if (tc.extra_content) cur.extra_content = tc.extra_content; // Gemini 的 thought_signature，下一輪要原樣送回
      }
    };
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      arm();
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      lines.forEach(handle);
    }
    if (buf) handle(buf);
    // 正常的串流一定以 finish_reason 結束；沒有就是中途被切斷，半截內容不能當成功（交給 chat() 依狀態碼重試）
    if (!finish) {
      let err = null;
      try { const p = JSON.parse(stray); err = Array.isArray(p) ? p[0] : p; } catch { /* 不是 JSON */ }
      const status = Number(err?.error?.code) || 503;
      throw new LLMError(err ? friendlyError(status, err, cfg.provider) : 'AI 回應中途中斷，正在重試', { status, provider: cfg.provider, model: cfg.model });
    }
    const message = { role: 'assistant', content };
    const calls = toolCalls.filter(Boolean);
    if (calls.length) message.tool_calls = calls;
    return { choices: [{ message }], usage };
  } catch (e) {
    if (e instanceof LLMError) throw e;
    if (signal?.aborted) throw e;
    if (ctrl.signal.aborted) throw new LLMError(`AI 回應逾時（超過 ${Math.round(timeoutMs / 1000)} 秒沒有回應）`, { status: 408, code: 'timeout', provider: cfg.provider, model: cfg.model });
    throw new LLMError(`連線失敗：${e.message}`, { status: 0, code: 'network', provider: cfg.provider, model: cfg.model });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * 送一次對話。
 * @param {object} opts
 * @param {Array} opts.messages  OpenAI 格式訊息
 * @param {'main'|'reflect'} [opts.role]  主模型或審題模型
 * @param {boolean} [opts.json]  要求輸出 JSON 物件
 * @param {Array} [opts.tools]  function calling 工具定義
 * @param {(piece:string, full:string)=>void} [opts.onDelta]  有給就用串流，逐段回報文字
 * @returns {Promise<{content:string, toolCalls:Array, message:object, usage:object, model:string, provider:string, ms:number}>}
 */
export async function chat({ messages, role = 'main', json = false, tools, toolChoice, temperature, maxTokens, signal, config, timeoutMs = 90000, retries = 2, onRetry, onDelta } = {}) {
  const cfg = resolveConfig({ role, config });
  if (!cfg.key) throw new LLMError('請於設定輸入 API key', { code: 'no_key', provider: cfg.provider });

  // Gemini 3 的 tool_call 會帶 extra_content.google.thought_signature，必須原樣回傳；其他供應商不認得這個欄位就拿掉
  const body = { messages: cfg.provider === 'gemini' ? messages : stripExtra(messages) };
  if (json) body.response_format = { type: 'json_object' };
  if (tools?.length) { body.tools = tools; body.tool_choice = toolChoice || 'auto'; }
  if (temperature != null) body.temperature = temperature;
  if (maxTokens) body.max_tokens = maxTokens;

  const t0 = Date.now();
  let attempt = 0;
  let current = { ...cfg };
  const canFallback = () => current.fallbackModel && current.model !== current.fallbackModel;
  const toFallback = (status) => {
    setFallback({ from: current.model, to: current.fallbackModel, status, since: Date.now(), until: Date.now() + FALLBACK_STICKY_MS });
    current = { ...current, model: current.fallbackModel };
    attempt = 0; // 備援模型有自己完整的重試次數
  };
  // 主模型最近才過載：直接從備援開始
  const fb = getFallback();
  if (fb && fb.from === current.model && canFallback()) current = { ...current, model: current.fallbackModel };
  // 串流只用在第一次嘗試：Gemini 忙碌時串流常在中途被切斷，重試改用一次回傳的請求，
  // 穩定度就和沒有串流時一樣（畫面上已顯示的半截內容會留著，直到完整結果回來）
  let stream = !!onDelta;
  for (;;) {
    try {
      const data = await withSlot(() => (stream
        ? rawStream(current, body, { signal, timeoutMs, onDelta })
        : rawCall(current, body, { signal, timeoutMs })));
      const msg = data?.choices?.[0]?.message || {};
      return {
        content: typeof msg.content === 'string' ? msg.content : '',
        toolCalls: msg.tool_calls || [],
        message: msg,
        usage: data?.usage || {},
        model: current.model,
        provider: current.provider,
        ms: Date.now() - t0,
      };
    } catch (e) {
      if (!(e instanceof LLMError) || !RETRYABLE.has(e.status)) throw e;
      stream = false;
      // 503／429：不等，直接換備援模型（不同模型的負載與額度分開計算）
      if (SWITCH_NOW.has(e.status) && canFallback()) {
        toFallback(e.status);
        onRetry?.({ status: e.status, attempt: 0, waitMs: 0, fallback: current.model });
        await sleep(300, signal);
        continue;
      }
      if (attempt < retries) {
        attempt += 1;
        // 429（每分鐘額度）：照伺服器說的時間等，最多 60 秒；沒說就等 5、15 秒。其他錯誤用短的指數退避
        const wait = e.status === 429
          ? Math.min(60000, Math.max(2000, e.retryAfterMs ?? (attempt === 1 ? 5000 : 15000)))
          : 1200 * 2 ** (attempt - 1);
        onRetry?.({ status: e.status, attempt, waitMs: wait });
        await sleep(wait + Math.random() * 400, signal);
        continue;
      }
      // 其他暫時性錯誤（500／502／504／逾時）重試用完：也換到備援模型再試
      if (canFallback()) { toFallback(e.status); continue; }
      throw e;
    }
  }
}

function stripExtra(messages) {
  return messages.map((m) => (m.tool_calls ? { ...m, tool_calls: m.tool_calls.map(({ extra_content, ...tc }) => tc) } : m));
}

/** 從模型輸出中取出 JSON（容忍 ```json 包裝或前後多餘文字） */
export function extractJSON(text) {
  if (!text) throw new Error('空的回應');
  let t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(t); } catch { /* try harder */ }
  const start = t.search(/[[{]/);
  const end = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
  if (start >= 0 && end > start) return JSON.parse(t.slice(start, end + 1));
  throw new Error('回應不是有效的 JSON');
}

/**
 * 要求 JSON 輸出並解析；解析失敗或 validate 不通過時，把錯誤回饋給模型重試一次。
 * onPartial(data)：用串流接收，邊收邊把「目前為止的 JSON」補齊解析後回報（約每 80ms 一次），
 * 讓介面可以逐字顯示重點卡片、講解，或算出「已生成 3/10 題」。最後的結果仍以完整 JSON 為準。
 * @returns {Promise<{data:any, raw:object}>}
 */
export async function chatJSON({ messages, validate, parseRetries = 1, onPartial, ...opts }) {
  let msgs = messages;
  let onDelta;
  let pending = null;
  if (onPartial) {
    let last = 0;
    const flush = (full) => { last = Date.now(); const d = parsePartialJSON(full); if (d) onPartial(delatexDeep(d)); };
    onDelta = (_, full) => {
      clearTimeout(pending);
      if (Date.now() - last > 80) flush(full);
      else pending = setTimeout(() => flush(full), 80);
    };
  }
  for (let i = 0; ; i++) {
    const raw = await chat({ ...opts, messages: msgs, json: true, onDelta }).finally(() => clearTimeout(pending));
    try {
      // 模型偶爾會輸出 LaTeX（$n_2$），介面沒有數學排版引擎，統一轉成純文字（n₂）
      const data = delatexDeep(extractJSON(raw.content));
      const problem = validate ? validate(data) : null;
      if (problem) throw new Error(problem);
      return { data, raw };
    } catch (e) {
      if (i >= parseRetries) throw new LLMError(`AI 回傳格式不正確：${e.message}`, { code: 'bad_json', provider: raw.provider, model: raw.model });
      msgs = [...messages, { role: 'assistant', content: raw.content }, { role: 'user', content: `上一個回應無法使用（${e.message}）。請只輸出符合要求格式的 JSON 物件。` }];
    }
  }
}

/** 用使用者的 key 查可用模型（設定頁「取得模型清單」） */
export async function listModels(provider, key) {
  const p = PROVIDERS[provider];
  const res = await fetch(`${p.baseURL}/models`, { headers: { Authorization: `Bearer ${key.trim()}` } });
  let data = null;
  try { data = await res.json(); } catch { /* ignore */ }
  if (!res.ok) throw new LLMError(friendlyError(res.status, data, provider), { status: res.status, provider });
  const ids = (data?.data || []).map((m) => String(m.id).replace(/^models\//, ''));
  return ids.filter(p.modelFilter).sort();
}

/** 設定頁「測試連線」：簡短呼叫一次，回傳延遲與模型 */
export async function testConnection(config) {
  const r = await chat({ config, messages: [{ role: 'user', content: '請只回覆「OK」。' }], maxTokens: 20, retries: 0, timeoutMs: 60000 });
  return { ok: true, ms: r.ms, model: r.model, reply: r.content.trim() };
}
