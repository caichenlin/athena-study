// 功能 F：批改
// 選擇 / 是非 / 填空：程式直接比對（快、零成本、不會錯）
// 計算 / 申論：LLM 依評分標準給分 —— 用 Tool Use：模型可以呼叫 calculate 驗算學生的數字，最後必須呼叫 submit_grade 送出分數
import { db } from '../db.js';
import { runToolLoop } from '../llm/agent.js';
import { evaluate } from '../calc.js';
import { hasApiKey } from '../settings.js';

export const WRONG_THRESHOLD = 0.6; // 得分率低於 60% 就算錯題

const norm = (s) => String(s ?? '').normalize('NFKC').toLowerCase()
  .replace(/[\s，,。.、；;：:「」『』"'`（）()[\]{}]/g, '')
  .replace(/[−–—]/g, '-');

function asNumber(s) {
  const t = String(s ?? '').normalize('NFKC').replace(/[,\s]/g, '').replace(/%$/, 'e-2');
  if (!/^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(t)) return null;
  return Number(t);
}

/** 填空題比對：完全相同（忽略空白標點全半形）、可接受的寫法、或數值在 0.5% 誤差內 */
export function matchFill(user, answer, accept = []) {
  const u = norm(user);
  if (!u) return false;
  for (const a of [answer, ...(accept || [])]) {
    if (norm(a) === u) return true;
    const x = asNumber(user); const y = asNumber(a);
    if (x !== null && y !== null && Math.abs(x - y) <= Math.max(1e-9, Math.abs(y) * 0.005)) return true;
  }
  return false;
}

export function gradeObjective(q, ans) {
  let correct = false;
  if (q.type === 'choice') correct = ans === q.answer;
  else if (q.type === 'tf') correct = ans === q.answer;
  else if (q.type === 'fill') correct = matchFill(ans, q.answer, q.accept);
  return { correct, earned: correct ? q.points : 0, max: q.points, ratio: correct ? 1 : 0, by: 'program' };
}

const GRADER_SYSTEM = `你是大學課程的助教，依「評分標準」批改學生的計算題或申論題。使用繁體中文。
原則：
- 逐項對照評分標準給分，每項分數介於 0 和該項滿分之間，可以給部分分數（0.5 為單位）
- 計算題：學生寫出的數字請用 calculate 工具驗算，不要心算；過程對但最後算錯，依標準給部分分數
- 申論題：看觀念是否正確、是否涵蓋要點，不因文筆扣分；與參考答案用字不同但意思正確要給分
- 不要因為學生沒寫參考答案以外的內容而扣分
完成後必須呼叫 submit_grade 一次送出結果。`;

export async function gradeSubjective(q, ans, { config, signal } = {}) {
  const rubric = q.rubric?.length ? q.rubric : [{ point: '答案正確完整', score: 10 }];
  const rubricMax = rubric.reduce((s, r) => s + r.score, 0) || 10;
  if (!String(ans ?? '').trim()) {
    return { earned: 0, max: q.points, ratio: 0, correct: false, by: 'program', feedback: '未作答。', rubricScores: rubric.map((r) => ({ point: r.point, max: r.score, score: 0, comment: '未作答' })), trace: [] };
  }
  const tools = [
    {
      name: 'calculate',
      description: '計算數學運算式並回傳數值。支援 + - * / ^ ( )、sqrt、ln、log、exp、C(n,k)、階乘 !、phi(z)（標準常態累積機率）、pi、e。',
      parameters: { type: 'object', properties: { expression: { type: 'string', description: '例如 (85-70)/10 或 1-phi(1.5)' } }, required: ['expression'] },
      run: ({ expression }) => ({ expression, value: Math.round(evaluate(expression) * 1e8) / 1e8 }),
    },
    {
      name: 'submit_grade',
      description: '送出批改結果（每個評分項目的分數與評語）',
      parameters: {
        type: 'object',
        properties: {
          items: { type: 'array', items: { type: 'object', properties: { index: { type: 'integer', description: '評分項目編號，從 1 開始' }, score: { type: 'number' }, comment: { type: 'string' } }, required: ['index', 'score', 'comment'] } },
          feedback: { type: 'string', description: '給學生的整體回饋（60–120 字），說明對在哪、錯在哪、怎麼改進' },
        },
        required: ['items', 'feedback'],
      },
      run: (args) => {
        if (!Array.isArray(args.items)) throw new Error('items 必須是陣列');
        return { received: true };
      },
    },
  ];
  const user = `題目（${q.type === 'calc' ? '計算題' : '申論題'}）：
${q.stem.replace(/\[\[c:[^\]]+\]\]/g, '')}

參考答案：
${q.answer}

評分標準（總分 ${rubricMax}）：
${rubric.map((r, i) => `${i + 1}. ${r.point}（${r.score} 分）`).join('\n')}

學生的作答：
"""
${String(ans).slice(0, 4000)}
"""`;
  const run = await runToolLoop({
    messages: [{ role: 'system', content: GRADER_SYSTEM }, { role: 'user', content: user }],
    tools, finishTool: 'submit_grade', maxSteps: 5, config, signal, temperature: 0,
  });
  if (!run.finish) throw new Error('AI 批改沒有回傳分數');
  const items = run.finish.items || [];
  const rubricScores = rubric.map((r, i) => {
    const it = items.find((x) => Number(x.index) === i + 1) || items[i] || {};
    const score = Math.max(0, Math.min(r.score, Math.round((Number(it.score) || 0) * 2) / 2));
    return { point: r.point, max: r.score, score, comment: String(it.comment || '') };
  });
  const raw = rubricScores.reduce((s, r) => s + r.score, 0);
  const ratio = raw / rubricMax;
  return {
    earned: Math.round(ratio * q.points * 10) / 10,
    max: q.points,
    ratio,
    correct: ratio >= WRONG_THRESHOLD,
    by: 'ai',
    feedback: String(run.finish.feedback || ''),
    rubricScores,
    trace: run.trace.map((t) => ({ name: t.name, args: t.args, result: t.result, ok: t.ok })),
  };
}

/** 批改整份作答，寫回 attempts 並更新錯題本 */
export async function gradeAttempt(attemptId, { config, onProgress = () => {}, signal } = {}) {
  const attempt = await db.attempts.get(attemptId);
  const exam = await db.exams.get(attempt.examId);
  const results = { ...(attempt.results || {}) };
  const canAI = config?.key || hasApiKey();
  const subj = [];
  for (const q of exam.questions) {
    const ans = attempt.answers?.[q.id];
    if (['choice', 'tf', 'fill'].includes(q.type)) results[q.id] = gradeObjective(q, ans);
    else if (!results[q.id] || results[q.id].pending || results[q.id].error) subj.push(q);
  }
  // 主觀題：一次 2 題
  let done = 0;
  onProgress({ done, total: subj.length });
  const queue = [...subj];
  await Promise.all(Array.from({ length: Math.min(2, queue.length) }, async () => {
    while (queue.length) {
      const q = queue.shift();
      const ans = attempt.answers?.[q.id];
      if (!canAI && String(ans ?? '').trim()) {
        results[q.id] = { pending: true, earned: 0, max: q.points, ratio: 0, correct: null, by: 'ai', feedback: '需要 API key 才能由 AI 批改這一題。' };
      } else {
        try { results[q.id] = await gradeSubjective(q, ans, { config, signal }); } catch (e) { results[q.id] = { error: e.message, earned: 0, max: q.points, ratio: 0, correct: null, by: 'ai', feedback: `批改失敗：${e.message}` }; }
      }
      done += 1;
      onProgress({ done, total: subj.length });
    }
  }));

  const summary = summarize(exam, results);
  const complete = !Object.values(results).some((r) => r.pending || r.error);
  await db.attempts.update(attemptId, { results, ...summary, status: complete ? 'graded' : 'submitted', gradedAt: Date.now() });
  await syncWrongs({ ...attempt, results }, exam);
  return { results, ...summary, complete };
}

export function summarize(exam, results) {
  const byChapter = {};
  const byType = {};
  let score = 0;
  for (const q of exam.questions) {
    const r = results[q.id] || { earned: 0, max: q.points };
    score += r.earned || 0;
    const ck = q.chapterId || '_all';
    byChapter[ck] ??= { title: q.chapterTitle || '全部範圍', earned: 0, max: 0, n: 0, correct: 0 };
    byChapter[ck].earned += r.earned || 0; byChapter[ck].max += q.points; byChapter[ck].n++; if (r.correct) byChapter[ck].correct++;
    byType[q.type] ??= { earned: 0, max: 0, n: 0, correct: 0 };
    byType[q.type].earned += r.earned || 0; byType[q.type].max += q.points; byType[q.type].n++; if (r.correct) byType[q.type].correct++;
  }
  return { score: Math.round(score * 10) / 10, byChapter, byType };
}

/** 得分率 < 60% 的題目寫入錯題本（同一次作答的同一題只會有一筆） */
async function syncWrongs(attempt, exam) {
  const rows = [];
  for (const q of exam.questions) {
    const r = attempt.results[q.id];
    if (!r || r.pending || r.error || r.ratio >= WRONG_THRESHOLD) continue;
    rows.push({
      id: `w_${attempt.id}_${q.id}`,
      subjectId: exam.subjectId, chapterId: q.chapterId || null, chapterTitle: q.chapterTitle || '全部範圍',
      examId: exam.id, examTitle: exam.title, attemptId: attempt.id,
      question: q, userAnswer: attempt.answers?.[q.id] ?? null, result: r,
      createdAt: attempt.submittedAt || Date.now(), status: 'open',
    });
  }
  if (rows.length) {
    const existing = await db.wrongs.bulkGet(rows.map((r) => r.id));
    // 已存在的保留使用者的狀態與 AI 講解
    await db.wrongs.bulkPut(rows.map((r, i) => (existing[i] ? { ...r, status: existing[i].status, explanation: existing[i].explanation } : r)));
  }
}
