// 使用者設定：存在 localStorage（API key 只存在使用者自己的瀏覽器，不會進到程式碼或 repo）
const KEY = 'athena.settings.v1';

export const PROVIDERS = {
  gemini: {
    label: 'Google Gemini',
    baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai',
    keyUrl: 'https://aistudio.google.com/apikey',
    // 2026-12-18 實測：flash-lite 1–3 秒回應且穩定；完整 flash 系列常 40–100 秒或 503
    defaultModels: { main: 'gemini-3.5-flash-lite', reflect: 'gemini-3.5-flash-lite' },
    // 備援：主模型回 503／429 時改用。必須和主模型「不同」才有意義（之前兩者相同，備援從沒生效過）。
    // 2026-12-18 Gemini 過載時實測：3.5-flash-lite 8 次只成功 1 次；3.1-flash-lite 3/3 成功、1–1.6 秒；
    // flash-lite-latest 有 503；2.5 系列已下架（404）
    fallbackModel: 'gemini-3.1-flash-lite',
    suggestions: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite','gemini-3.7-flash', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-flash-latest', 'gemini-flash-lite-latest'],
    modelFilter: (id) => /gemini/i.test(id) && !/(tts|image|embedding|omni|aqa)/i.test(id),
  },
  groq: {
    label: 'Groq（備用）',
    baseURL: 'https://api.groq.com/openai/v1',
    keyUrl: 'https://console.groq.com/keys',
    defaultModels: { main: 'openai/gpt-oss-120b', reflect: 'openai/gpt-oss-20b' },
    fallbackModel: null,
    suggestions: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
    modelFilter: (id) => !/(whisper|tts|guard|playai|orpheus)/i.test(id),
  },
};

const DEFAULTS = {
  provider: 'gemini',
  keys: { gemini: '', groq: '' },
  models: {
    gemini: { ...PROVIDERS.gemini.defaultModels },
    groq: { ...PROVIDERS.groq.defaultModels },
  },
};

const listeners = new Set();

function safeParse(raw) {
  try { return raw ? JSON.parse(raw) : null; } catch { return null; }
}

export function getSettings() {
  let saved = null;
  try { saved = safeParse(localStorage.getItem(KEY)); } catch { /* storage blocked */ }
  const s = saved || {};
  return {
    provider: PROVIDERS[s.provider] ? s.provider : DEFAULTS.provider,
    keys: { ...DEFAULTS.keys, ...(s.keys || {}) },
    models: {
      gemini: { ...DEFAULTS.models.gemini, ...(s.models?.gemini || {}) },
      groq: { ...DEFAULTS.models.groq, ...(s.models?.groq || {}) },
    },
  };
}

export function saveSettings(patch) {
  const next = { ...getSettings(), ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ }
  listeners.forEach((fn) => fn(next));
  return next;
}

export function clearSettings() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  listeners.forEach((fn) => fn(getSettings()));
}

export function subscribeSettings(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** 目前供應商是否有 key（決定 AI 按鈕能不能用） */
export function hasApiKey(s = getSettings()) {
  return Boolean(s.keys[s.provider]?.trim());
}
