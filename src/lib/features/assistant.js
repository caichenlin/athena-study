// 功能 G：學習助理（Tool Use Agent）
// 使用 function calling 的多步驟工具迴圈：模型自己決定要查講義、查錯題、查各章答對率、還是出練習卷。
import { db } from '../db.js';
import { runToolLoop } from '../llm/agent.js';
import { searchMaterials } from '../rag/retrieve.js';
import { createExam, answerText } from './exam.js';
import { QTYPES, QTYPE_KEYS } from '../qtypes.js';
import { delatex, stripLinks } from '../text.js';

const strip = (t) => String(t || '').replace(/\[\[c:[^\]]+\]\]/g, '').replace(/\s+/g, ' ').trim();

/** 科目名稱或 id → 科目（模糊比對，「統計」也能找到「統計學」） */
async function resolveSubject(nameOrId) {
  const all = await db.subjects.toArray();
  if (!nameOrId) return all.length === 1 ? all[0] : null;
  const s = String(nameOrId).trim();
  return all.find((x) => x.id === s) || all.find((x) => x.name === s) || all.find((x) => x.name.includes(s) || s.includes(x.name)) || null;
}

async function needSubject(name) {
  const s = await resolveSubject(name);
  if (!s) {
    const names = (await db.subjects.toArray()).map((x) => x.name);
    throw new Error(`找不到科目「${name || ''}」。目前的科目有：${names.join('、') || '（沒有）'}`);
  }
  return s;
}

/** 各章答對率（彙整所有已批改的作答） */
export async function chapterStats(subjectId) {
  const [chapters, attempts, wrongs] = await Promise.all([
    db.chapters.where('subjectId').equals(subjectId).sortBy('order'),
    db.attempts.where('subjectId').equals(subjectId).filter((a) => a.status === 'graded').toArray(),
    db.wrongs.where('subjectId').equals(subjectId).toArray(),
  ]);
  const agg = new Map(chapters.map((c) => [c.id, { chapterId: c.id, title: c.title, order: c.order, questions: 0, correct: 0, earned: 0, max: 0, openWrongs: 0, lastTested: null }]));
  for (const a of attempts) {
    for (const [cid, v] of Object.entries(a.byChapter || {})) {
      const key = cid === '_all' ? '_all' : cid;
      if (!agg.has(key)) agg.set(key, { chapterId: key, title: v.title, order: 99, questions: 0, correct: 0, earned: 0, max: 0, openWrongs: 0, lastTested: null });
      const g = agg.get(key);
      g.questions += v.n; g.correct += v.correct; g.earned += v.earned; g.max += v.max;
      g.lastTested = Math.max(g.lastTested || 0, a.submittedAt || 0);
    }
  }
  for (const w of wrongs) if (w.status !== 'mastered' && agg.has(w.chapterId || '_all')) agg.get(w.chapterId || '_all').openWrongs++;
  const rows = [...agg.values()].map((g) => ({
    ...g,
    accuracy: g.max ? Math.round((g.earned / g.max) * 100) : null,
    lastTested: g.lastTested ? new Date(g.lastTested).toISOString().slice(0, 10) : null,
  }));
  const tested = rows.filter((r) => r.accuracy !== null);
  const total = tested.reduce((s, r) => ({ e: s.e + r.earned, m: s.m + r.max }), { e: 0, m: 0 });
  return {
    attempts: attempts.length,
    overallAccuracy: total.m ? Math.round((total.e / total.m) * 100) : null,
    chapters: rows.sort((a, b) => a.order - b.order),
    weakest: [...tested].sort((a, b) => a.accuracy - b.accuracy).slice(0, 3).map((r) => r.title),
  };
}

export function buildTools({ onQuiz, config, signal, onStep } = {}) {
  const returned = new Set(); // search_materials 回傳過的 chunkId（用來過濾編造的出處）
  const tools = [
    {
      name: 'list_subjects',
      description: '列出使用者所有科目與各科的章節名稱',
      parameters: { type: 'object', properties: {} },
      run: async () => {
        const subs = await db.subjects.toArray();
        return Promise.all(subs.map(async (s) => ({ subject: s.name, chapters: (await db.chapters.where('subjectId').equals(s.id).sortBy('order')).map((c) => c.title) })));
      },
    },
    {
      name: 'search_materials',
      description: '在某科目的講義中檢索與問題相關的段落（BM25）。回答觀念問題前要先用這個工具查講義，並引用回傳的 cite 標記。',
      parameters: { type: 'object', properties: { subject: { type: 'string', description: '科目名稱' }, query: { type: 'string', description: '要查的關鍵詞或問題' }, k: { type: 'integer', description: '回傳幾段，預設 4，最多 8' } }, required: ['subject', 'query'] },
      run: async ({ subject, query, k = 4 }) => {
        const s = await needSubject(subject);
        const hits = await searchMaterials(s.id, query, { k: Math.min(8, Math.max(1, k)) });
        hits.forEach((h) => returned.add(h.id));
        if (!hits.length) return { subject: s.name, results: [], note: '講義中找不到相關內容' };
        return { subject: s.name, results: hits.map((h) => ({ cite: `[[c:${h.id}]]`, file: h.materialName, page: h.page, text: h.text.slice(0, 700) })) };
      },
    },
    {
      name: 'get_wrong_answers',
      description: '查詢錯題本。可依科目、章節篩選，預設只回傳尚未掌握的錯題。',
      parameters: { type: 'object', properties: { subject: { type: 'string' }, chapter: { type: 'string', description: '章節名稱（選填）' }, include_mastered: { type: 'boolean' }, limit: { type: 'integer', description: '預設 10' } } },
      run: async ({ subject, chapter, include_mastered = false, limit = 10 }) => {
        const s = subject ? await needSubject(subject) : null;
        let list = await db.wrongs.orderBy('createdAt').reverse().toArray();
        if (s) list = list.filter((w) => w.subjectId === s.id);
        if (chapter) list = list.filter((w) => w.chapterTitle?.includes(chapter) || chapter.includes(w.chapterTitle || '∅'));
        if (!include_mastered) list = list.filter((w) => w.status !== 'mastered');
        const subjNames = Object.fromEntries((await db.subjects.toArray()).map((x) => [x.id, x.name]));
        return {
          total: list.length,
          items: list.slice(0, Math.min(20, limit)).map((w) => ({
            subject: subjNames[w.subjectId], chapter: w.chapterTitle, type: QTYPES[w.question.type].label,
            question: strip(w.question.stem).slice(0, 160), yourAnswer: answerText(w.question, w.userAnswer).slice(0, 120),
            correctAnswer: strip(answerText(w.question)).slice(0, 160), score: `${w.result?.earned ?? 0}/${w.result?.max}`, date: new Date(w.createdAt).toISOString().slice(0, 10),
          })),
        };
      },
    },
    {
      name: 'get_chapter_stats',
      description: '查詢某科目各章節的答對率（彙整所有考過的模擬考）、未掌握錯題數、最弱的章節',
      parameters: { type: 'object', properties: { subject: { type: 'string' } }, required: ['subject'] },
      run: async ({ subject }) => {
        const s = await needSubject(subject);
        const st = await chapterStats(s.id);
        return { subject: s.name, ...st, chapters: st.chapters.map(({ chapterId, order, earned, max, ...r }) => r) };
      },
    },
    {
      name: 'create_practice_quiz',
      description: '為使用者建立一份練習卷（會經過 AI 審題），完成後使用者可以在聊天中點擊開始作答。',
      parameters: {
        type: 'object',
        properties: {
          subject: { type: 'string' },
          chapters: { type: 'array', items: { type: 'string' }, description: '要出題的章節名稱；不填代表全部章節' },
          count: { type: 'integer', description: '題數 1–15' },
          types: { type: 'array', items: { type: 'string', enum: QTYPE_KEYS }, description: '題型（choice/tf/fill/calc/essay），預設選擇與是非' },
          difficulty: { type: 'string', enum: ['easy', 'medium', 'hard', 'mixed'] },
          focus: { type: 'string', description: '想加強的觀念（選填）' },
        },
        required: ['subject', 'count'],
      },
      run: async ({ subject, chapters = [], count = 5, types, difficulty = 'mixed', focus = '' }) => {
        const s = await needSubject(subject);
        const all = await db.chapters.where('subjectId').equals(s.id).sortBy('order');
        const picked = chapters.length ? all.filter((c) => chapters.some((n) => c.title.includes(n) || n.includes(c.title))) : all;
        const n = Math.max(1, Math.min(15, Number(count) || 5));
        const ts = (types?.length ? types : ['choice', 'tf']).filter((t) => QTYPE_KEYS.includes(t));
        const typeCounts = {};
        ts.forEach((t, i) => { typeCounts[t] = Math.floor(n / ts.length) + (i < n % ts.length ? 1 : 0); });
        const exam = await createExam({
          subjectId: s.id, chapterIds: picked.map((c) => c.id), types: typeCounts, difficulty, focus,
          timeLimit: Math.max(5, n * 2 + (typeCounts.calc || 0) * 6 + (typeCounts.essay || 0) * 8),
          title: `${s.name} 練習卷：${picked.length && picked.length < all.length ? picked.map((c) => c.title).join('、') : '綜合'}`,
          kind: 'practice', extra: focus ? `特別加強：${focus}` : '',
        }, { config, signal, onStep });
        onQuiz?.({ examId: exam.id, title: exam.title, count: exam.questions.length, timeLimit: exam.config.timeLimit });
        return { created: true, examId: exam.id, title: exam.title, questions: exam.questions.length, chapters: picked.map((c) => c.title), reviewSummary: exam.reviewLog.stats, note: '介面會在你的回覆下方自動顯示這份練習卷的卡片（含「開始練習」按鈕）。請用一句話告訴使用者點下方卡片開始；不要輸出任何連結、網址或 Markdown 連結語法。' };
      },
    },
  ];
  return { tools, returned };
}

async function systemPrompt() {
  const subs = await db.subjects.toArray();
  const lines = await Promise.all(subs.map(async (s) => `- ${s.name}（章節：${(await db.chapters.where('subjectId').equals(s.id).sortBy('order')).map((c) => c.title).join('、') || '尚未分章'}）`));
  return `你是 Athena，一個大學生的 AI 讀書助理。今天是 ${new Date().toLocaleDateString('zh-TW')}。使用繁體中文（台灣用語），語氣友善、精簡、具體。

使用者的科目：
${lines.join('\n') || '（還沒有科目）'}

你可以使用工具。原則：
- 問到弱點、表現、哪裡要加強 → 先用 get_chapter_stats，必要時再用 get_wrong_answers 看具體錯在哪
- 問到觀念、定義、公式 → 先用 search_materials 查講義，回答時在句尾附上工具回傳的 cite 標記（例如 [[c:xxx_p3]]），原樣複製，不要自己編
- 使用者要練習、出題 → 用 create_practice_quiz；如果使用者問「哪裡弱 + 出題」，先查統計再針對最弱的章節出題。練習卷建立後，介面會在你的回覆下方顯示練習卷卡片，只要請使用者「點下方的練習卷卡片開始作答」，不要另外寫「（卡片會顯示在這裡）」之類的佔位文字
- 絕對不要輸出任何連結或網址：不要寫 http(s)://、www.、也不要用 Markdown 連結語法 [文字](網址)。你沒有上網能力，Athena 也沒有任何對外網址，自己編的連結都是假的、點了會壞掉
- 一次可以呼叫多個工具，也可以依前一個工具的結果決定下一步
- 不知道或資料不足時直接說，不要猜。沒有考試紀錄時，建議使用者先考一份模擬考
- 回答用短段落與條列，不要太長
- 公式用純文字與 Unicode 符號（x̄、σ/√n、≥），不要使用 LaTeX 或 $ 符號`;
}

/** 移除模型編造的出處（不是 search_materials 回傳過的） */
function sanitizeCites(text, allowed) {
  return String(text || '').replace(/\[\[c:([^\]]+)\]\]/g, (m, id) => (allowed.has(id) ? m : ''));
}

/**
 * 送出一則訊息並執行工具迴圈
 * @param {Array} history 顯示用訊息 [{role, content}]
 * @param {(ev)=>void} onEvent 即時事件（工具呼叫中…）
 * @returns {{content, trace, quiz}}
 */
export async function askAssistant(history, { onEvent, config, signal } = {}) {
  let quiz = null;
  const { tools, returned } = buildTools({ onQuiz: (q) => { quiz = q; }, config, signal, onStep: (text, info) => onEvent?.({ type: 'progress', text, ...info }) });
  // 先前已引用過的出處也允許（多輪對話）
  for (const m of history) for (const x of String(m.content || '').matchAll(/\[\[c:([^\]]+)\]\]/g)) returned.add(x[1]);
  const messages = [
    { role: 'system', content: await systemPrompt() },
    ...history.slice(-12).map((m) => ({ role: m.role, content: m.role === 'assistant' && m.trace?.length ? `${m.content}\n（上一輪使用了工具：${m.trace.map((t) => t.name).join('、')}）` : m.content })),
  ];
  // 串流：最後的回答逐字顯示（onEvent 收到 {type:'delta', text}）
  const res = await runToolLoop({ messages, tools, maxSteps: 7, onEvent, config, signal, stream: true });
  const trace = res.trace.map((t) => ({ name: t.name, args: t.args, ok: t.ok, ms: t.ms, summary: summarize(t) }));
  let content = res.content;
  if (!content && res.exhausted) content = '（工具呼叫次數到上限，請把問題拆小一點再問一次）';
  return { content: stripLinks(delatex(sanitizeCites(content, returned))), trace, quiz };
}

function summarize(t) {
  const r = t.result;
  if (!t.ok) return `錯誤：${r?.error}`;
  switch (t.name) {
    case 'search_materials': return `找到 ${r.results?.length || 0} 段：${(r.results || []).map((x) => `p.${x.page}`).join('、')}`;
    case 'get_wrong_answers': return `共 ${r.total} 題錯題，回傳 ${r.items?.length || 0} 題`;
    case 'get_chapter_stats': return r.overallAccuracy == null ? '還沒有考試紀錄' : `整體 ${r.overallAccuracy}%，最弱：${r.weakest?.join('、') || '—'}`;
    case 'create_practice_quiz': return `已建立「${r.title}」${r.questions} 題`;
    case 'list_subjects': return `${r.length} 個科目`;
    default: return '';
  }
}
