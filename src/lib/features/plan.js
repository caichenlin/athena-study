// 功能 H：弱點分析與下一輪規劃（Planning）
// 1. 從作答紀錄算出各章答對率、題型表現、成績趨勢、未掌握錯題
// 2. LLM 依統計產生下一輪計畫（各章題數比重、難度、理由）
// 3. 使用者確認後，用同一套出題 + 審題流程一鍵產生考卷
import { db, uid } from '../db.js';
import { chatJSON } from '../llm/provider.js';
import { chapterStats } from './assistant.js';
import { createExam } from './exam.js';
import { getStyle } from './style.js';
import { QTYPES, QTYPE_KEYS, DIFFICULTIES } from '../qtypes.js';

const strip = (t) => String(t || '').replace(/\[\[c:[^\]]+\]\]/g, '').replace(/\s+/g, ' ').trim();
const TYPE_ZH = { choice: '選擇題', tf: '是非題', fill: '填空題', calc: '計算題', essay: '申論題' };
/** 模型的理由常夾帶 easy / hard / calc 等代碼，顯示前換成中文 */
export function zhCodes(text) {
  return String(text || '')
    .replace(/\b(easy|medium|hard)\b/gi, (m) => DIFFICULTIES[m.toLowerCase()])
    .replace(/\b(choice|tf|fill|calc|essay)\b/g, (m) => TYPE_ZH[m])
    .replace(/[（(]\s*(基礎|中等|困難)\s*[)）]/g, '');
}

/** 儀表板用的完整統計 */
export async function subjectAnalytics(subjectId) {
  const [st, attempts, exams] = await Promise.all([
    chapterStats(subjectId),
    db.attempts.where('subjectId').equals(subjectId).filter((a) => a.status === 'graded').sortBy('submittedAt'),
    db.exams.where('subjectId').equals(subjectId).toArray(),
  ]);
  const examMap = Object.fromEntries(exams.map((e) => [e.id, e]));
  const types = {};
  for (const a of attempts) {
    for (const [t, v] of Object.entries(a.byType || {})) {
      types[t] ??= { type: t, earned: 0, max: 0, n: 0, correct: 0 };
      types[t].earned += v.earned; types[t].max += v.max; types[t].n += v.n; types[t].correct += v.correct;
    }
  }
  return {
    ...st,
    types: QTYPE_KEYS.filter((t) => types[t]).map((t) => ({ ...types[t], label: QTYPES[t].label, accuracy: Math.round((types[t].earned / types[t].max) * 100) })),
    trend: attempts.map((a) => ({ id: a.id, date: a.submittedAt, score: a.score, title: examMap[a.examId]?.title || '模擬考', kind: examMap[a.examId]?.config?.kind || 'exam', planned: Boolean(examMap[a.examId]?.config?.planId) })),
  };
}

const SYSTEM = '你是大學生的讀書教練，根據模擬考的統計資料規劃下一輪練習。使用繁體中文。計畫要具體、可執行，理由要引用統計數字。';

export async function planNextRound(subjectId, { config, signal } = {}) {
  const [subject, chapters, an, style, wrongs] = await Promise.all([
    db.subjects.get(subjectId),
    db.chapters.where('subjectId').equals(subjectId).sortBy('order'),
    subjectAnalytics(subjectId),
    getStyle(subjectId),
    db.wrongs.where('subjectId').equals(subjectId).filter((w) => w.status !== 'mastered').toArray(),
  ]);
  if (!an.attempts) throw new Error('還沒有考試紀錄，請先完成一次模擬考');
  if (!chapters.length) throw new Error('這個科目還沒分章，請先到「快速學習」整理重點');

  const chapterLines = an.chapters.filter((c) => c.chapterId !== '_all').map((c) => `- 「${c.title}」：${c.accuracy == null ? '尚未考過' : `得分率 ${c.accuracy}%（${c.correct}/${c.questions} 題答對）`}，未掌握錯題 ${c.openWrongs} 題，最後一次考 ${c.lastTested || '—'}`);
  const typeLines = an.types.map((t) => `- ${t.label}：得分率 ${t.accuracy}%（${t.n} 題）`);
  const trend = an.trend.slice(-6).map((t) => `${new Date(t.date).toLocaleDateString('zh-TW')} ${t.title} ${Math.round(t.score)} 分`).join('；');
  const wrongSamples = wrongs.slice(-8).map((w) => `- [${w.chapterTitle}｜${QTYPES[w.question.type].short}] ${strip(w.question.stem).slice(0, 70)}`).join('\n');

  const { data } = await chatJSON({
    config, signal,
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: `科目：${subject.name}

各章表現：
${chapterLines.join('\n')}

題型表現：
${typeLines.join('\n') || '（無）'}

最近成績：${trend}

未掌握的錯題（節錄）：
${wrongSamples || '（無）'}

老師的出題題型分布：${style.typeDistribution.map((t) => `${QTYPES[t.type].short} ${Math.round(t.ratio * 100)}%`).join('、')}

請規劃「下一輪」模擬考：
- 總題數 8–15 題；弱的章節題數比重高、難度先降一級打底；強的章節少量維持、可以提高難度
- 尚未考過的章節也要排一些題目
- 題型以老師的分布為基礎，但表現差的題型可以多練
- 每一章的 reason 要引用上面的數字（例如「得分率 33%，3 題錯題都在信賴區間的解讀」）
- 所有文字欄位都用中文，難度寫「基礎／中等／困難」、題型寫「選擇題」等，不要寫 easy、calc 這類代碼

章節名稱必須完全使用上面「」內的名稱。題型代碼：choice、tf、fill、calc、essay。難度：easy、medium、hard。

輸出 JSON：
{
  "summary": "一句話總結目前狀況與這輪目標（50 字內）",
  "chapters": [{"title":"章節名稱","questions":4,"difficulty":"easy","reason":"理由"}],
  "types": {"choice":4,"tf":2,"fill":1,"calc":2,"essay":1},
  "timeLimit": 40,
  "focus": ["這輪要特別加強的具體觀念，2–4 項"],
  "rationale": "整體安排的理由（100 字內）"
}` },
    ],
    validate: (d) => (!Array.isArray(d?.chapters) || !d.chapters.length || !d.types ? '缺少 chapters 或 types' : null),
  });

  // 驗證並修正：章節對應到真實章節、題數加總一致、題型數量等於總題數
  const rows = [];
  for (const c of data.chapters) {
    const ch = chapters.find((x) => x.title === c.title) || chapters.find((x) => x.title.includes(c.title) || String(c.title).includes(x.title));
    if (!ch || rows.some((r) => r.chapterId === ch.id)) continue;
    const stat = an.chapters.find((s) => s.chapterId === ch.id);
    rows.push({
      chapterId: ch.id, title: ch.title,
      questions: Math.max(0, Math.min(8, Math.round(Number(c.questions) || 0))),
      difficulty: DIFFICULTIES[c.difficulty] ? c.difficulty : 'medium',
      reason: zhCodes(c.reason),
      accuracy: stat?.accuracy ?? null,
    });
  }
  if (!rows.length) throw new Error('AI 規劃的章節無法對應，請重試');
  let total = rows.reduce((s, r) => s + r.questions, 0);
  if (total > 15) { rows.forEach((r) => { r.questions = Math.round((r.questions / total) * 15); }); total = rows.reduce((s, r) => s + r.questions, 0); }
  if (total < 1) { rows[0].questions = 1; total = 1; }
  const types = normalizeTypes(data.types, total);
  const plan = {
    id: uid('p_'),
    subjectId,
    createdAt: Date.now(),
    status: 'draft',
    summary: zhCodes(data.summary),
    chapters: rows,
    types,
    total,
    timeLimit: Math.max(10, Math.min(120, Math.round(Number(data.timeLimit) || total * 3))),
    focus: (data.focus || []).map(zhCodes).slice(0, 5),
    rationale: zhCodes(data.rationale),
    basedOn: { attempts: an.attempts, overallAccuracy: an.overallAccuracy, lastAttemptAt: an.trend.at(-1)?.date },
  };
  await db.plans.put(plan);
  return plan;
}

/** 題型數量調整為剛好等於總題數（最大餘數法） */
export function normalizeTypes(raw, total) {
  const w = QTYPE_KEYS.map((t) => Math.max(0, Number(raw?.[t]) || 0));
  const sum = w.reduce((a, b) => a + b, 0);
  if (!sum) return { choice: total };
  const exact = w.map((x) => (x / sum) * total);
  const base = exact.map(Math.floor);
  let left = total - base.reduce((a, b) => a + b, 0);
  exact.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { base[i]++; left--; } });
  return Object.fromEntries(QTYPE_KEYS.map((t, i) => [t, base[i]]).filter(([, n]) => n > 0));
}

/** 使用者確認後，依計畫出題 */
export async function examFromPlan(planId, { onStep, config, signal } = {}) {
  const plan = await db.plans.get(planId);
  const rows = plan.chapters.filter((c) => c.questions > 0);
  const round = (await db.plans.where('subjectId').equals(plan.subjectId).filter((p) => p.status === 'used').count()) + 2;
  const exam = await createExam({
    subjectId: plan.subjectId,
    chapterIds: rows.map((r) => r.chapterId),
    chapterWeights: Object.fromEntries(rows.map((r) => [r.chapterId, r.questions])),
    chapterDifficulty: Object.fromEntries(rows.map((r) => [r.chapterId, r.difficulty])),
    types: plan.types,
    difficulty: 'mixed',
    timeLimit: plan.timeLimit,
    title: `第 ${round} 輪：${rows.slice().sort((a, b) => b.questions - a.questions)[0]?.title || ''}加強`,
    planId,
    extra: plan.focus.length ? `這輪要特別加強：${plan.focus.join('；')}` : '',
  }, { onStep, config, signal });
  await db.plans.update(planId, { status: 'used', examId: exam.id, usedAt: Date.now() });
  return exam;
}
