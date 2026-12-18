// 統一的 LLM provider 介面。
// 各功能只呼叫 chat() / chatJSON()，不需要知道後面是 Gemini 還是 Groq、用哪個模型。
// Gemini 與 Groq 都提供 OpenAI 相容的 /chat/completions，所以用同一套傳輸程式，只換 baseURL / key / 模型。
import { PROVIDERS, getSettings } from '../settings.js';
import { delatexDeep } from '../text.js';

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
 * 送一次對話。
 * @param {object} opts
 * @param {Array} opts.messages  OpenAI 格式訊息
 * @param {'main'|'reflect'} [opts.role]  主模型或審題模型
 * @param {boolean} [opts.json]  要求輸出 JSON 物件
 * @param {Array} [opts.tools]  function calling 工具定義
 * @returns {Promise<{content:string, toolCalls:Array, message:object, usage:object, model:string, provider:string, ms:number}>}
 */
export async function chat({ messages, role = 'main', json = false, tools, toolChoice, temperature, maxTokens, signal, config, timeoutMs = 90000, retries = 2, onRetry } = {}) {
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
  for (;;) {
    try {
      const data = await withSlot(() => rawCall(current, body, { signal, timeoutMs }));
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
      // 重試用完：若有較穩定的備援模型就換過去再試一次（429 是額度問題，換模型通常沒用，但同家不同模型額度分開計算）
      if (current.fallbackModel && current.model !== current.fallbackModel) {
        current = { ...current, model: current.fallbackModel };
        attempt = retries; // 備援模型只試一次
        continue;
      }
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
 * @returns {Promise<{data:any, raw:object}>}
 */
export async function chatJSON({ messages, validate, parseRetries = 1, ...opts }) {
  let msgs = messages;
  for (let i = 0; ; i++) {
    const raw = await chat({ ...opts, messages: msgs, json: true });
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
