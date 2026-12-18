// BM25 檢索。中文用「字元 bigram」斷詞；英文、數字用整個單字。
// 為什麼不用 embedding：Groq 沒有 embedding API，而且純前端要在瀏覽器裡建向量索引成本高；
// BM25 + bigram 不需要任何模型或伺服器，對「講義裡有沒有出現這些詞」這類檢索已經夠用。

const CJK = /[㐀-鿿豈-﫿]/;
const STOP = new Set(['的', '是', '在', '和', '與', '及', '或', '了', '也', '就', '都', '而', '之', 'the', 'a', 'an', 'of', 'to', 'in', 'and', 'is', 'are', 'for', 'on', 'by', 'with']);

/** 斷詞：中文連續字串 → 字元 bigram（單一字就用 unigram）；英數 → 小寫單字 */
export function tokenize(text) {
  const tokens = [];
  const s = String(text || '').toLowerCase().normalize('NFKC');
  const re = /[㐀-鿿豈-﫿]+|[a-z0-9][a-z0-9_.\-+]*/g;
  let m;
  while ((m = re.exec(s))) {
    const w = m[0];
    if (CJK.test(w[0])) {
      if (w.length === 1) { if (!STOP.has(w)) tokens.push(w); continue; }
      for (let i = 0; i < w.length - 1; i++) tokens.push(w.slice(i, i + 2));
    } else {
      const t = w.replace(/[.\-+]+$/, '');
      if (t && !STOP.has(t)) tokens.push(t);
    }
  }
  return tokens;
}

export class BM25 {
  constructor(docs, { k1 = 1.5, b = 0.75 } = {}) {
    this.k1 = k1; this.b = b;
    this.docs = docs; // [{id, text, ...}]
    this.tf = [];
    this.len = [];
    this.df = new Map();
    for (const d of docs) {
      const counts = new Map();
      const toks = tokenize(d.text);
      for (const t of toks) counts.set(t, (counts.get(t) || 0) + 1);
      this.tf.push(counts);
      this.len.push(toks.length);
      for (const t of counts.keys()) this.df.set(t, (this.df.get(t) || 0) + 1);
    }
    this.N = docs.length;
    this.avgdl = this.len.reduce((a, b2) => a + b2, 0) / Math.max(1, this.N);
  }

  idf(t) {
    const n = this.df.get(t) || 0;
    return Math.log(1 + (this.N - n + 0.5) / (n + 0.5));
  }

  /** @returns {Array<{doc, score, index}>} 依分數排序 */
  search(query, { k = 6, filter } = {}) {
    const q = [...new Set(tokenize(query))];
    if (!q.length || !this.N) return [];
    const out = [];
    for (let i = 0; i < this.N; i++) {
      const d = this.docs[i];
      if (filter && !filter(d)) continue;
      const tf = this.tf[i];
      let score = 0;
      for (const t of q) {
        const f = tf.get(t);
        if (!f) continue;
        score += this.idf(t) * (f * (this.k1 + 1)) / (f + this.k1 * (1 - this.b + this.b * (this.len[i] / (this.avgdl || 1))));
      }
      if (score > 0) out.push({ doc: d, score, index: i });
    }
    return out.sort((a, b2) => b2.score - a.score).slice(0, k);
  }
}

/** 在文字中標出與查詢相符的片段（給「查看原文」用） */
export function highlightTerms(query) {
  const terms = new Set();
  for (const t of tokenize(query)) if (t.length >= 2) terms.add(t);
  return [...terms];
}
