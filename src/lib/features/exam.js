// 功能 E：模擬考出題
// 流程：檢索相關段落 → 生成題目（JSON）→ 程式結構檢查 → Reflection（第二次 LLM 呼叫逐題審查）
//       → 不合格的題目帶著審查意見重新生成（最多 2 次）→ 通過才出題
import { db, uid } from '../db.js';
import { chatJSON } from '../llm/provider.js';
import { searchMaterials, getPassages, getAllLecturePassages, formatPassages, resolveCitations, citedChunkIds } from '../rag/retrieve.js';
import { getStyle, styleToPrompt } from './style.js';
import { QTYPES, DIFFICULTIES } from '../qtypes.js';

export const MAX_REGEN = 2; // Reflection 不合格最多重新生成 2 次
const BATCH = 6; // 一次生成幾題（太多 JSON 容易出錯，太少呼叫次數變多）
const PASSAGE_BUDGET = 15000;
export const TYPE_WEIGHT = { choice: 1, tf: 1, fill: 1, calc: 3, essay: 3 };

const SYSTEM = '你是台灣的大學教授，正在依自己的講義出期中考題。使用繁體中文（台灣用語）。題目只能考講義內有教的內容，答案必須能由講義推得。公式一律用純文字與 Unicode 符號（例如 n₂、x²、σ/√n、≤），不要使用 LaTeX 或 $ 符號。';

// ---------------------------------------------------------------------------
// 1. 檢索：依選定章節取出相關段落
// ---------------------------------------------------------------------------
export async function collectPassages(subjectId, chapters, { budget = PASSAGE_BUDGET, focus = '' } = {}) {
  if (!chapters.length) {
    const all = await getAllLecturePassages(subjectId);
    if (focus) {
      const hits = await searchMaterials(subjectId, focus, { k: 12 });
      if (hits.length) return trimToBudget(hits, budget);
    }
    return trimToBudget(all, budget);
  }
  const perChapter = Math.floor(budget / chapters.length);
  const out = [];
  for (const ch of chapters) {
    const pages = await getPassages(subjectId, ch.chunkIds);
    const size = pages.reduce((s, p) => s + p.text.length, 0);
    if (size <= perChapter) { out.push(...pages); continue; }
    // 章節太長：用章名 + 名詞 + 容易考提示當查詢，BM25 挑出最相關的頁
    const query = [ch.title, focus, ...(ch.terms || []).map((t) => t.term), ...(ch.tips || []).map((t) => t.tip)].join(' ');
    const hits = await searchMaterials(subjectId, query, { k: 30, chunkIds: ch.chunkIds });
    const picked = trimToBudget(hits.length ? hits : pages, perChapter);
    const order = new Map(ch.chunkIds.map((id, i) => [id, i]));
    out.push(...picked.sort((a, b) => order.get(a.id) - order.get(b.id)));
  }
  return out;
}

function trimToBudget(passages, budget) {
  const out = [];
  let used = 0;
  for (const p of passages) {
    if (used + Math.min(p.text.length, 1800) > budget && out.length) break;
    out.push(p);
    used += Math.min(p.text.length, 1800);
  }
  return out;
}

// ---------------------------------------------------------------------------
// 2. 藍圖：每一題的題型、章節、難度
// ---------------------------------------------------------------------------
/**
 * @param {object} config {types:{choice:3,...}, chapterIds, difficulty, chapterWeights?}
 */
export function buildBlueprint(config, chapters) {
  const slots = [];
  const order = ['choice', 'tf', 'fill', 'calc', 'essay'];
  for (const t of order) for (let i = 0; i < (config.types[t] || 0); i++) slots.push({ type: t });
  // 章節輪流分配；有權重（下一輪規劃）時依權重分配
  const chs = chapters.length ? chapters : [null];
  const weights = chs.map((c) => (c && config.chapterWeights?.[c.id]) ?? 1);
  const quota = largestRemainder(weights, slots.length);
  const seq = [];
  // 交錯排列，讓每種題型都盡量分散到不同章節
  const remaining = [...quota];
  while (seq.length < slots.length) {
    for (let i = 0; i < chs.length && seq.length < slots.length; i++) if (remaining[i] > 0) { seq.push(i); remaining[i]--; }
  }
  const diffs = config.difficulty === 'mixed' ? ['easy', 'medium', 'medium', 'hard'] : [config.difficulty || 'medium'];
  return slots.map((s, i) => ({
    ...s,
    slot: i + 1,
    chapterId: chs[seq[i]]?.id || null,
    chapterTitle: chs[seq[i]]?.title || '全部範圍',
    difficulty: config.chapterDifficulty?.[chs[seq[i]]?.id] || diffs[i % diffs.length],
  }));
}

function largestRemainder(weights, total) {
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  const raw = weights.map((w) => (w / sum) * total);
  const base = raw.map(Math.floor);
  let left = total - base.reduce((a, b) => a + b, 0);
  raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { base[i]++; left--; } });
  return base;
}

// ---------------------------------------------------------------------------
// 3. 生成
// ---------------------------------------------------------------------------
const TYPE_SPEC = {
  choice: '"options":["選項一","選項二","選項三","選項四"]（不要加 (A) 前綴）, "answer":"A|B|C|D"（只有一個正確答案）',
  tf: '"answer":true 或 false（敘述要明確，不要模稜兩可）',
  fill: '"stem" 中用 ____ 表示空格（只有一個空格）, "answer":"標準答案（簡短的詞、數字或式子）", "accept":["其他可接受的寫法"]',
  calc: '"answer":"完整計算過程與最終答案", "rubric":[{"point":"給分要點","score":分數}]（總分 10）',
  essay: '"answer":"參考答案（150–250 字）", "rubric":[{"point":"給分要點","score":分數}]（總分 10）',
};

function slotLine(s) {
  return `第 ${s.slot} 題：${QTYPES[s.type].label}｜章節「${s.chapterTitle}」｜難度 ${DIFFICULTIES[s.difficulty]}${s.feedback ? `\n  ⚠ 上一版被審題退回：${s.feedback}（這次請避免同樣的問題，換一個角度出題）` : ''}`;
}

async function generateBatch({ slots, passageText, styleText, extra, existing = [], config, signal, onCount }) {
  const types = [...new Set(slots.map((s) => s.type))];
  // 串流時數「已經寫完的題目」（有題幹且後面已經開始下一題，或已有詳解），回報進度
  const onPartial = onCount && ((d) => {
    const qs = Array.isArray(d?.questions) ? d.questions : [];
    onCount(qs.filter((q, i) => q?.stem && (i < qs.length - 1 || q.explanation)).length);
  });
  const { data } = await chatJSON({
    config, signal, onPartial,
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: `${styleText}

講義段落（題目只能根據這些內容）：
${passageText}

請出以下 ${slots.length} 題：
${slots.map(slotLine).join('\n')}
${extra ? `\n額外要求：${extra}\n` : ''}${existing.length ? `\n考卷上已經有這些題目，新題目不可以考同一個觀念或用同一個情境：\n${existing.map((x) => `- ${x}`).join('\n')}\n` : ''}
規則：
- 每題都要能由上面的講義段落回答，用 "sources":["[#編號]"] 標出依據的段落（1–3 個）
- 題目之間不要重複考同一個點；選擇題的錯誤選項要有誘答力，但不能也是對的
- 計算題數字設計成好算；申論題要能在 10 分鐘內寫完
- 難度：基礎＝直接考定義或公式；中等＝需要理解或一步推導；困難＝結合兩個以上觀念或多步計算
- "explanation" 是詳解（60–150 字），句尾用 [#編號] 標出處

各題型的欄位：
${types.map((t) => `- ${t}：${TYPE_SPEC[t]}`).join('\n')}

輸出 JSON：{"questions":[{"slot":1,"type":"choice","stem":"題幹",...題型欄位,"explanation":"詳解","sources":["[#3]"]}]}` },
    ],
    validate: (d) => (!Array.isArray(d?.questions) ? '缺少 questions 陣列' : null),
  });
  return data.questions;
}

/** 程式端的結構檢查（不花 API）：格式錯的直接當作不合格 */
export function structuralCheck(q, slot) {
  if (!q || typeof q.stem !== 'string' || q.stem.trim().length < 6) return '題幹缺漏或太短';
  if (q.type !== slot.type) return `題型應為 ${slot.type}`;
  switch (q.type) {
    case 'choice':
      if (!Array.isArray(q.options) || q.options.length !== 4 || q.options.some((o) => !String(o).trim())) return '選擇題需要 4 個選項';
      if (new Set(q.options.map((o) => String(o).trim())).size !== 4) return '選項重複';
      if (!/^[ABCD]$/.test(q.answer)) return '答案需為 A–D';
      break;
    case 'tf': if (typeof q.answer !== 'boolean') return '是非題答案需為 true/false'; break;
    case 'fill':
      if (!String(q.answer || '').trim()) return '填空題缺少答案';
      if (!/_{2,}|＿{2,}|（\s*）|\(\s*\)/.test(q.stem)) return '填空題題幹缺少空格 ____';
      break;
    case 'calc': case 'essay':
      if (!String(q.answer || '').trim()) return '缺少參考答案';
      if (!Array.isArray(q.rubric) || !q.rubric.length) return '缺少評分標準';
      break;
    default: return '未知題型';
  }
  return null;
}

function normalizeQuestion(raw, slot, map) {
  const q = { ...raw, type: slot.type };
  if (q.type === 'choice') {
    q.options = (q.options || []).map((o) => String(o).replace(/^\s*[(（]?[A-Da-d][)）.、]\s*/, '').trim());
    q.answer = String(q.answer || '').trim().toUpperCase().replace(/[^A-D]/g, '').slice(0, 1);
  }
  if (q.type === 'tf' && typeof q.answer === 'string') q.answer = /^(true|是|對|o|○|t)$/i.test(q.answer.trim()) ? true : /^(false|否|錯|x|×|f)$/i.test(q.answer.trim()) ? false : q.answer;
  if (q.type === 'fill') { q.answer = String(q.answer ?? ''); q.accept = (q.accept || []).map(String); }
  if (q.rubric) q.rubric = q.rubric.map((r) => ({ point: String(r.point || ''), score: Number(r.score) || 0 }));
  const sources = (q.sources || []).map((x) => resolveCitations(String(x).startsWith('[') ? String(x) : `[${x}]`, map)).join('');
  const explanation = resolveCitations(String(q.explanation || ''), map);
  return {
    id: uid('q_'),
    slot: slot.slot,
    type: q.type,
    chapterId: slot.chapterId,
    chapterTitle: slot.chapterTitle,
    difficulty: slot.difficulty,
    stem: resolveCitations(String(q.stem || ''), map).trim(),
    options: q.options,
    answer: q.answer,
    accept: q.accept,
    rubric: q.rubric,
    explanation,
    sources: [...new Set(citedChunkIds(sources + explanation))],
  };
}

// ---------------------------------------------------------------------------
// 4. Reflection 審題
// ---------------------------------------------------------------------------
function questionForReview(q) {
  const lines = [`第 ${q.slot} 題（${QTYPES[q.type].label}，難度 ${DIFFICULTIES[q.difficulty]}）`, `題幹：${q.stem}`];
  if (q.type === 'choice') q.options.forEach((o, i) => lines.push(`(${'ABCD'[i]}) ${o}`));
  lines.push(`標示答案：${q.type === 'tf' ? (q.answer ? '○ 正確' : '✕ 錯誤') : q.answer}`);
  if (q.accept?.length) lines.push(`其他可接受：${q.accept.join('、')}`);
  if (q.rubric) lines.push(`評分標準：${q.rubric.map((r) => `${r.point}（${r.score}分）`).join('；')}`);
  return lines.join('\n');
}

export async function reflect({ questions, passageText, others = [], config, signal, onCount }) {
  const onPartial = onCount && ((d) => onCount((Array.isArray(d?.reviews) ? d.reviews : []).filter((r) => r?.verdict === 'pass' || r?.verdict === 'fail').length));
  const { data, raw } = await chatJSON({
    role: 'reflect', config, signal, onPartial,
    messages: [
      { role: 'system', content: '你是嚴格的審題委員，負責在考卷發出前逐題檢查品質。使用繁體中文。請先自己解題，再和標示答案比對。' },
      { role: 'user', content: `講義段落（出題範圍）：
${passageText}

待審題目：
${questions.map(questionForReview).join('\n\n')}
${others.length ? `\n考卷上其他已定案的題目（只用來檢查重複，不用審）：\n${others.map((x) => `- ${x}`).join('\n')}\n` : ''}
請逐題檢查四件事：
1. inScope：題目考的內容是否都在上面的講義段落內（講義沒教的公式、名詞、數值表都算超出範圍）
2. answerCorrect：先自己解題，標示答案是否正確；選擇題是否「剛好只有一個」正確選項；填空題答案是否唯一明確
3. clear：題意是否清楚、沒有歧義、條件是否足夠作答
4. unique：是否和其他題目（包含待審題目之間）考同一個觀念或使用同一個情境；重複時只把「題號較大」的那題判為不通過

四項都通過才 "verdict":"pass"，任何一項不通過就 "fail"，並在 issues 具體說明問題、在 suggestion 說明怎麼改。

輸出 JSON：{"reviews":[{"slot":1,"inScope":true,"answerCorrect":true,"clear":true,"unique":true,"verdict":"pass","issues":"","suggestion":""}]}` },
    ],
    validate: (d) => (!Array.isArray(d?.reviews) ? '缺少 reviews 陣列' : null),
  });
  const bySlot = new Map(data.reviews.map((r) => [Number(r.slot), r]));
  return {
    model: raw.model,
    reviews: questions.map((q) => {
      const r = bySlot.get(q.slot);
      if (!r) return { slot: q.slot, verdict: 'fail', inScope: null, answerCorrect: null, clear: null, unique: null, issues: '審題結果缺漏這一題', suggestion: '' };
      const ok = r.inScope !== false && r.answerCorrect !== false && r.clear !== false && r.unique !== false && r.verdict !== 'fail';
      return { slot: q.slot, verdict: ok ? 'pass' : 'fail', inScope: r.inScope !== false, answerCorrect: r.answerCorrect !== false, clear: r.clear !== false, unique: r.unique !== false, issues: String(r.issues || ''), suggestion: String(r.suggestion || '') };
    }),
  };
}

// ---------------------------------------------------------------------------
// 5. 主流程
// ---------------------------------------------------------------------------
/**
 * @param {object} cfg {subjectId, chapterIds, types, difficulty, timeLimit, title?, chapterWeights?, extra?, focus?}
 * @param {function} onStep 進度訊息
 * @returns 儲存後的 exam 物件
 */
export async function createExam(cfg, { onStep = () => {}, config, signal } = {}) {
  const { subjectId } = cfg;
  const allChapters = await db.chapters.where('subjectId').equals(subjectId).sortBy('order');
  const chapters = cfg.chapterIds?.length ? allChapters.filter((c) => cfg.chapterIds.includes(c.id)) : allChapters;
  const total = Object.values(cfg.types).reduce((a, b) => a + (b || 0), 0);
  if (!total) throw new Error('至少要出 1 題');
  if (total > 30) throw new Error('一次最多 30 題');

  // onStep(文字, {phase, done, total, round})：介面依 phase 顯示「檢索講義 → 生成題目 3/10 → AI 審題 3/10」
  onStep('檢索講義相關段落…', { phase: 'retrieve' });
  const passages = await collectPassages(subjectId, chapters, { focus: cfg.focus || '' });
  if (!passages.length) throw new Error('找不到講義內容，請先上傳講義');
  const { text: passageText, map } = formatPassages(passages, { maxChars: PASSAGE_BUDGET + 2000 });
  const style = await getStyle(subjectId);
  const styleText = styleToPrompt(style);
  const blueprint = buildBlueprint(cfg, chapters);

  const log = { startedAt: Date.now(), style: style.source, passages: passages.map((p) => p.id), rounds: [], dropped: [], stats: {} };
  const bySlot = new Map(); // slot → 已通過的題目
  let pending = blueprint.map((s) => ({ ...s }));
  const attempts = new Map(); // slot → 已生成次數

  for (let round = 0; round <= MAX_REGEN && pending.length; round++) {
    const genLabel = round === 0 ? '生成題目' : `重新生成不合格的題目（第 ${round} 次）`;
    const genTotal = pending.length;
    const genStep = (done) => onStep(`${genLabel} ${done}/${genTotal}…`, { phase: 'generate', done, total: genTotal, round });
    genStep(0);
    // 分批生成
    const generated = [];
    for (let i = 0; i < pending.length; i += BATCH) {
      const batch = pending.slice(i, i + BATCH);
      // 已通過的題目 + 本輪前面批次的題目，都要避免重複
      const existing = [...bySlot.values(), ...generated.map((g) => g.q).filter(Boolean)].map((q) => q.stem.replace(/\s+/g, ' ').slice(0, 50));
      const before = generated.length;
      const raws = await generateBatch({ slots: batch, passageText, styleText, extra: cfg.extra, existing, config, signal, onCount: (n) => genStep(Math.min(genTotal, before + n)) });
      for (const s of batch) {
        attempts.set(s.slot, (attempts.get(s.slot) || 0) + 1);
        const raw = raws.find((r) => Number(r.slot) === s.slot) || raws[batch.indexOf(s)];
        const q = raw ? normalizeQuestion(raw, s, map) : null;
        generated.push({ slot: s, q, structural: q ? structuralCheck(q, s) : 'AI 沒有產生這一題' });
      }
    }
    // 結構檢查不過的不用送審
    const toReview = generated.filter((g) => !g.structural).map((g) => g.q);
    const revStep = (done) => onStep(`AI 審題 ${done}/${toReview.length}…`, { phase: 'review', done, total: toReview.length, round });
    revStep(0);
    const others = [...bySlot.values()].map((q) => q.stem.replace(/\s+/g, ' ').slice(0, 60));
    const reflection = toReview.length ? await reflect({ questions: toReview, passageText, others, config, signal, onCount: revStep }) : { reviews: [], model: null };
    const rmap = new Map(reflection.reviews.map((r) => [r.slot, r]));

    const entry = { round, at: Date.now(), model: reflection.model, items: [] };
    const nextPending = [];
    for (const g of generated) {
      const r = g.structural
        ? { verdict: 'fail', inScope: null, answerCorrect: null, clear: null, unique: null, issues: `格式檢查未通過：${g.structural}`, suggestion: '' }
        : rmap.get(g.slot.slot);
      entry.items.push({ slot: g.slot.slot, type: g.slot.type, stem: g.q?.stem?.slice(0, 120) || '（無）', answer: g.q ? answerText(g.q) : '', ...r });
      if (r.verdict === 'pass') {
        bySlot.set(g.slot.slot, { ...g.q, review: { round, ...r } });
      } else if (round < MAX_REGEN) {
        nextPending.push({ ...g.slot, feedback: [r.issues, r.suggestion].filter(Boolean).join('；').slice(0, 200) });
      } else {
        log.dropped.push({ slot: g.slot.slot, type: g.slot.type, stem: g.q?.stem?.slice(0, 80) || '', reason: r.issues });
      }
    }
    log.rounds.push(entry);
    pending = nextPending;
  }

  const questions = [...bySlot.values()].sort((a, b) => a.slot - b.slot).map((q, i) => ({ ...q, no: i + 1 }));
  if (!questions.length) throw new Error('所有題目都沒有通過審題，請調整範圍或稍後再試');
  // 配分：依題型權重換算成總分 100
  const wsum = questions.reduce((s, q) => s + TYPE_WEIGHT[q.type], 0);
  let acc = 0;
  questions.forEach((q, i) => {
    q.points = i === questions.length - 1 ? Math.round((100 - acc) * 10) / 10 : Math.round((TYPE_WEIGHT[q.type] / wsum) * 1000) / 10;
    acc += q.points;
  });
  log.finishedAt = Date.now();
  const firstPass = log.rounds[0]?.items.filter((x) => x.verdict === 'pass').length || 0;
  log.stats = { requested: blueprint.length, final: questions.length, firstPass, regenerated: [...attempts.values()].filter((n) => n > 1).length, dropped: log.dropped.length, seconds: Math.round((log.finishedAt - log.startedAt) / 1000) };

  const subject = await db.subjects.get(subjectId);
  const exam = {
    id: uid('e_'),
    subjectId,
    title: cfg.title || `${subject?.name || ''} 模擬考 #${(await db.exams.where('subjectId').equals(subjectId).count()) + 1}`,
    config: { chapterIds: chapters.map((c) => c.id), types: cfg.types, difficulty: cfg.difficulty, timeLimit: cfg.timeLimit, chapterWeights: cfg.chapterWeights || null, planId: cfg.planId || null, kind: cfg.kind || 'exam' },
    questions,
    reviewLog: log,
    createdAt: Date.now(),
  };
  await db.exams.put(exam);
  onStep(null);
  return exam;
}

export function answerText(q, ans = q.answer) {
  if (ans === undefined || ans === null || ans === '') return '（未作答）';
  if (q.type === 'choice') return `(${ans}) ${q.options?.['ABCD'.indexOf(ans)] ?? ''}`.trim();
  if (q.type === 'tf') return ans === true ? '○ 正確' : ans === false ? '✕ 錯誤' : String(ans);
  return String(ans);
}

/** 依科目的出題風格，把總題數分配到各題型 */
export function distributeByStyle(style, total, allowed) {
  const dist = (style.typeDistribution || []).filter((t) => !allowed || allowed.includes(t.type));
  if (!dist.length) return {};
  // 計算 / 申論題一題份量約等於 3 題選擇，用「份量比例 / 權重」換成題數比例
  const w = dist.map((t) => t.ratio / TYPE_WEIGHT[t.type]);
  const counts = largestRemainder(w, total);
  return Object.fromEntries(dist.map((t, i) => [t.type, counts[i]]));
}
