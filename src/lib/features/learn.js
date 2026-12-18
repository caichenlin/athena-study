// 功能 C：快速學習 —— 依主題把講義分章，每章產生重點卡片、關鍵名詞、容易考提示
import { db, uid } from '../db.js';
import { chatJSON } from '../llm/provider.js';
import { setLive } from '../live.js';
import { getAllLecturePassages, getPassages, formatPassages, resolveCitationsDeep, CITE_RULE } from '../rag/retrieve.js';

const SYSTEM = '你是台灣大學的資深助教，擅長把老師的講義整理成學生好讀、好複習的重點。一律使用繁體中文（台灣用語）。只根據提供的講義內容，不要加入講義沒有的知識。公式一律用純文字與 Unicode 符號（例如 n₂、x²、σ/√n、≤），不要使用 LaTeX 或 $ 符號。';

/** 第一步：依主題分章。回傳 [{title, chunkIds}] */
export async function segmentChapters(subjectId, { config, signal } = {}) {
  const passages = await getAllLecturePassages(subjectId);
  if (!passages.length) throw new Error('這個科目還沒有可用的講義文字，請先上傳講義');
  // 每頁只給開頭一小段，讓模型看「目錄」就好，省 token
  const outline = passages.map((p, i) => `[#${i + 1}]《${p.materialName}》p.${p.page}：${p.text.replace(/\s+/g, ' ').slice(0, 140)}`).join('\n');
  const n = passages.length;
  const target = n <= 6 ? '1–2' : n <= 20 ? '2–4' : n <= 60 ? '3–8' : '5–12';

  const { data } = await chatJSON({
    config, signal,
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: `以下是講義每一頁的開頭（共 ${n} 頁，依檔案與頁碼排序）。請依「內容主題」把它們分成 ${target} 個章節。
規則：
- 每一頁都要歸到剛好一個章節，章節內的頁碼要連續
- 如果講義本身有「第X章 / Chapter X」標題，優先沿用
- 章節標題簡短（15 字以內），不要加「第X章」前綴

輸出 JSON：{"chapters":[{"title":"章節標題","pages":[1,2,3]}]}（pages 填 [#編號]）

${outline}` },
    ],
    validate: (d) => (Array.isArray(d?.chapters) && d.chapters.length ? null : '缺少 chapters 陣列'),
  });

  // 整理：去除不存在的編號、補上漏掉的頁（併入前一章），維持原順序
  const owner = new Array(n).fill(-1);
  data.chapters.forEach((c, ci) => (c.pages || []).forEach((x) => { const i = parseInt(x, 10) - 1; if (i >= 0 && i < n && owner[i] === -1) owner[i] = ci; }));
  for (let i = 0; i < n; i++) if (owner[i] === -1) owner[i] = i > 0 ? owner[i - 1] : Math.max(0, owner.find((o) => o >= 0) ?? 0);
  const chapters = data.chapters.map((c) => ({ title: String(c.title || '未命名章節').replace(/^第\s*[一二三四五六七八九十\d]+\s*章\s*/, '').trim(), chunkIds: [] }));
  owner.forEach((ci, i) => chapters[ci].chunkIds.push(passages[i].id));
  return chapters.filter((c) => c.chunkIds.length);
}

function validateChapter(d) {
  if (!d || typeof d !== 'object') return '不是物件';
  if (!Array.isArray(d.cards) || d.cards.length < 2) return 'cards 至少要 2 張';
  if (!Array.isArray(d.terms)) return '缺少 terms';
  if (!Array.isArray(d.tips)) return '缺少 tips';
  return null;
}

/** 第二步：一章的重點卡片、名詞、容易考 */
export async function summarizeChapter(subjectId, chapter, { config, signal, onPartial } = {}) {
  const passages = await getPassages(subjectId, chapter.chunkIds);
  const { text, map } = formatPassages(passages, { maxChars: 16000 });
  const { data } = await chatJSON({
    config, signal, onPartial,
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: `章節：「${chapter.title}」
請根據下面的講義段落，整理這一章的學習重點。${CITE_RULE}

輸出 JSON：
{
  "overview": "2–3 句話說明這章在講什麼、為什麼重要",
  "cards": [{"title":"重點標題（12 字內）","body":"80–160 字的重點說明，可用條列（每行以 - 開頭），句尾附 [#編號]"}],
  "terms": [{"term":"名詞（可附英文）","definition":"40 字內的定義","ref":"[#編號]"}],
  "tips": [{"tip":"容易考的點（一句話）","why":"為什麼常考或常錯","ref":"[#編號]"}]
}
數量：cards 4–8 張（依內容多寡），terms 4–10 個，tips 2–5 個。公式請用純文字（例如 s² = Σ(x − x̄)² / (n − 1)）。

講義段落：
${text}` },
    ],
    validate: validateChapter,
  });
  return resolveCitationsDeep({
    overview: String(data.overview || ''),
    cards: data.cards.map((c) => ({ title: String(c.title || ''), body: String(c.body || '') })),
    terms: data.terms.map((t) => ({ term: String(t.term || ''), definition: String(t.definition || ''), ref: String(t.ref || '') })),
    tips: data.tips.map((t) => ({ tip: String(t.tip || ''), why: String(t.why || ''), ref: String(t.ref || '') })),
  }, map);
}

const running = new Map(); // subjectId -> AbortController（避免重複執行）

/**
 * 完整流程：分章 → 逐章整理（同時 2 章）。每一步都寫進 DB，介面即時更新。
 */
export async function buildStudyGuide(subjectId, { config, onStep } = {}) {
  if (running.has(subjectId)) return;
  const ctrl = new AbortController();
  running.set(subjectId, ctrl);
  try {
    onStep?.('分析講義結構、切分章節…');
    const segs = await segmentChapters(subjectId, { config, signal: ctrl.signal });
    const now = Date.now();
    const rows = segs.map((c, i) => ({ id: uid('c_'), subjectId, order: i + 1, title: c.title, chunkIds: c.chunkIds, status: 'pending', createdAt: now }));
    await db.transaction('rw', db.chapters, async () => {
      await db.chapters.where('subjectId').equals(subjectId).delete();
      await db.chapters.bulkPut(rows);
    });
    onStep?.(`已分成 ${rows.length} 章，開始整理重點…`);
    await runPool(rows, 2, (row) => generateChapter(subjectId, row, { config, signal: ctrl.signal }));
    onStep?.(null);
  } finally {
    running.delete(subjectId);
  }
}

export async function generateChapter(subjectId, row, { config, signal } = {}) {
  await db.chapters.update(row.id, { status: 'generating', error: null });
  const liveKey = `chapter:${row.id}`;
  try {
    // 串流：重點卡片邊生成邊顯示（只放在記憶體，完成後才寫入資料庫）
    const content = await summarizeChapter(subjectId, row, { config, signal, onPartial: (d) => setLive(liveKey, d) });
    await db.chapters.update(row.id, { ...content, status: 'ready', generatedAt: Date.now() });
  } catch (e) {
    await db.chapters.update(row.id, { status: 'error', error: e.message });
  } finally {
    setLive(liveKey, null);
  }
}

export function isBuilding(subjectId) { return running.has(subjectId); }

async function runPool(items, size, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(size, queue.length) }, async () => {
    while (queue.length) await fn(queue.shift());
  }));
}
