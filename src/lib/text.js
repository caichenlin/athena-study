// 把模型偶爾輸出的 LaTeX 轉成可讀的純文字（介面不載入數學排版引擎）
const SUB = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', i: 'ᵢ', j: 'ⱼ', n: 'ₙ', k: 'ₖ', '+': '₊', '-': '₋' };
const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', n: 'ⁿ', i: 'ⁱ', '+': '⁺', '-': '⁻' };
const SYMBOLS = {
  times: '×', cdot: '·', div: '÷', pm: '±', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈',
  infty: '∞', sum: 'Σ', prod: 'Π', mu: 'μ', sigma: 'σ', Sigma: 'Σ', alpha: 'α', beta: 'β', lambda: 'λ', theta: 'θ', pi: 'π',
  rightarrow: '→', to: '→', Rightarrow: '⇒', leftarrow: '←', in: '∈', log: 'log', ln: 'ln', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉',
  bar: '', hat: '', quad: ' ', qquad: '  ', ldots: '…', cdots: '⋯', left: '', right: '',
};
// 單一項（沒有空白或運算子）不需要加括號
const simple = (x) => /^[^\s+\-*/=]+$/.test(x);
const mapChars = (s, table) => ([...s].every((c) => table[c]) ? [...s].map((c) => table[c]).join('') : null);

function convert(m) {
  let s = m;
  for (let i = 0; i < 3; i++) {
    s = s.replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_, a, b) => `${simple(a) ? a : `(${a})`}/${simple(b) ? b : `(${b})`}`)
      .replace(/\\sqrt\s*\{([^{}]*)\}/g, (_, a) => (simple(a) ? `√${a}` : `√(${a})`))
      .replace(/\\(?:text|mathrm|mathbf|operatorname)\s*\{([^{}]*)\}/g, '$1')
      .replace(/\\bar\s*\{([^{}]*)\}/g, '$1̄').replace(/\\hat\s*\{([^{}]*)\}/g, '$1̂')
      .replace(/\\binom\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, 'C($1, $2)');
  }
  s = s.replace(/_\{([^{}]*)\}|_(\w)/g, (all, a, b) => mapChars(a ?? b, SUB) ?? `_${a ?? b}`)
    .replace(/\^\{([^{}]*)\}|\^(\w)/g, (all, a, b) => mapChars(a ?? b, SUP) ?? `^(${a ?? b})`)
    .replace(/\\([a-zA-Z]+)/g, (all, w) => (w in SYMBOLS ? SYMBOLS[w] : w))
    .replace(/\\[,;!: ]/g, ' ')
    .replace(/[{}]/g, '');
  return s;
}

/** 只轉換 $...$、$$...$$、\(...\) 內的內容，以及常見的獨立 LaTeX 指令 */
export function delatex(text) {
  if (typeof text !== 'string' || !/[$\\]/.test(text)) return text;
  return text
    .replace(/\$\$([^$]+)\$\$/g, (_, m) => convert(m))
    .replace(/\$([^$\n]{1,200})\$/g, (_, m) => convert(m))
    .replace(/\\\(([\s\S]{1,200}?)\\\)/g, (_, m) => convert(m))
    .replace(/\\(frac|sqrt|times|cdot|le|ge|leq|geq|neq|approx|mu|sigma|alpha|beta|lambda|pi|sum|log|bar|hat|binom)\b[^\s，。、]*/g, (m) => convert(m));
}

/**
 * 移除助理回覆中的連結與網址（助理沒有上網工具，任何網址都是編造的；練習卷一律用聊天中的卡片開啟）
 * - 整行只有一個連結（「→ [開始練習](https://…)」這種行動按鈕）→ 整行拿掉
 * - 句中的 [文字](網址) → 只留文字；圖片語法 ![…](…) → 拿掉
 * - 裸網址 https://…、www.…、<https://…> → 拿掉
 * - 串流中尚未完成的「[文字](https://…」→ 只留文字
 * 不影響出處標記 [[c:…]]（後面沒有接括號）
 */
export function stripLinks(text) {
  if (typeof text !== 'string' || !/\]\(|https?:|www\./i.test(text)) return text;
  const LINK = /!?\[([^\[\]\n]*)\]\(([^()\s]*(?:\([^()\s]*\)[^()\s]*)*)(?:\s+"[^"]*")?\)?/g;
  const hasLink = (line) => /!?\[[^\[\]\n]*\]\(/.test(line);
  // 拿掉清單記號、連結、標點與符號（含 emoji、箭頭）後，什麼字都不剩 → 這行只是一顆連結按鈕
  const onlyLink = (line) => !line.replace(/^\s*(?:[-•*]|\d+[.)、])\s+/, '').replace(LINK, '').replace(/[\s\p{P}\p{S}]/gu, '');
  return text
    .split('\n')
    .filter((line) => !(hasLink(line) && onlyLink(line)))
    .join('\n')
    .replace(LINK, (m, label) => (m.startsWith('!') ? '' : label))
    .replace(/<\s*(?:https?:\/\/|www\.)[^>\s]*>/gi, '')
    .replace(/(?:https?:\/\/|www\.)[^\s，。、；！？）)\]」』]*/gi, '')
    .replace(/[（(]\s*[)）]/g, '')
    .replace(/[ \t]+([，。、；！？])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function delatexDeep(obj) {
  if (typeof obj === 'string') return delatex(obj);
  if (Array.isArray(obj)) return obj.map(delatexDeep);
  if (obj && typeof obj === 'object') return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, typeof v === 'boolean' || typeof v === 'number' ? v : delatexDeep(v)]));
  return obj;
}
