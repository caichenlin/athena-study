// 功能 I：預先產生示範資料（用 .env 的 GEMINI_API_KEY，跑「真的」流程，不是手寫假資料）
// 產出 src/demo/generated/demo-data.json，部署後沒有 key 的訪客也能逛完整流程。
//
//   node scripts/generate-demo.mjs            兩個科目都產生
//   node scripts/generate-demo.mjs demo-stats 只產生一個科目（其他科目沿用舊檔）
//
// 流程（每個科目）：快速學習 → 出題風格 → 第 1 輪模擬考 → 模擬學生作答 → 真的批改 → 錯題講解
//   → 規劃下一輪 → 依計畫出第 2 輪 → 作答（進步了）→ 批改 → 再規劃一次（留一份待確認的計畫給訪客看）
// 統計學另外產生一段學習助理對話。
import 'fake-indexeddb/auto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from './env.mjs';
import { db, uid } from '../src/lib/db.js';
import { buildDemoBase, DEMO_SUBJECTS } from '../src/demo/seed.js';
import { buildStudyGuide, generateChapter } from '../src/lib/features/learn.js';
import { analyzeStyle } from '../src/lib/features/style.js';
import { createExam } from '../src/lib/features/exam.js';
import { gradeAttempt } from '../src/lib/features/grade.js';
import { explainWrong } from '../src/lib/features/wrongs.js';
import { planNextRound, examFromPlan } from '../src/lib/features/plan.js';
import { askAssistant } from '../src/lib/features/assistant.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'src/demo/generated/demo-data.json');
const key = loadEnv().GEMINI_API_KEY;
if (!key) { console.error('請在 .env 設定 GEMINI_API_KEY'); process.exit(1); }
const config = { provider: 'gemini', key };
const only = process.argv[2];
const DAY = 86400000;
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s]`, ...a);

// 可重現的亂數，讓「模擬學生」每次表現一樣
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }

/**
 * 模擬學生作答。skill[章節順序] = 答對機率。
 * 客觀題依機率答對或選一個錯的；計算/申論題：程度好寫完整答案，程度差只寫前半段（讓 AI 給部分分數）。
 */
function simulateAnswers(exam, chapters, skill, rand) {
  const order = Object.fromEntries(chapters.map((c) => [c.id, c.order]));
  const answers = {};
  for (const q of exam.questions) {
    const p = skill[order[q.chapterId] - 1] ?? 0.6;
    const ok = rand() < p;
    if (q.type === 'choice') answers[q.id] = ok ? q.answer : 'ABCD'.split('').filter((x) => x !== q.answer && x.charCodeAt(0) - 65 < q.options.length)[Math.floor(rand() * 3) % (q.options.length - 1)];
    else if (q.type === 'tf') answers[q.id] = ok ? q.answer : !q.answer;
    else if (q.type === 'fill') answers[q.id] = ok ? String(q.answer) : '不確定';
    else {
      const full = String(q.answer).replace(/\[\[c:[^\]]+\]\]/g, '');
      answers[q.id] = p >= 0.75 ? full : p >= 0.45 ? full.slice(0, Math.ceil(full.length * 0.55)) : full.slice(0, Math.ceil(full.length * 0.25));
    }
  }
  return answers;
}

async function takeAndGrade(exam, chapters, skill, rand, when) {
  const id = uid('a_');
  const answers = simulateAnswers(exam, chapters, skill, rand);
  const minutes = Math.round(exam.config.timeLimit * (0.6 + rand() * 0.3));
  await db.attempts.put({ id, examId: exam.id, subjectId: exam.subjectId, status: 'submitted', startedAt: when - minutes * 60000, submittedAt: when, deadline: when - minutes * 60000 + exam.config.timeLimit * 60000, answers, flags: {} });
  const r = await gradeAttempt(id, { config });
  if (!r.complete) { log('  ⚠ 有主觀題批改失敗，重批一次'); await gradeAttempt(id, { config }); }
  const a = await db.attempts.get(id);
  // 錯題的建立時間對齊作答時間
  await db.wrongs.where('subjectId').equals(exam.subjectId).filter((w) => w.attemptId === id).modify({ createdAt: when });
  return a;
}

async function buildGuide(subjectId) {
  await buildStudyGuide(subjectId, { config, onStep: (s) => s && log('  ' + s) });
  for (let round = 0; round < 2; round++) {
    const bad = await db.chapters.where('subjectId').equals(subjectId).filter((c) => c.status !== 'ready').toArray();
    if (!bad.length) break;
    log(`  重試 ${bad.length} 章失敗的重點整理`);
    for (const c of bad) await generateChapter(subjectId, c, { config });
  }
  const ch = await db.chapters.where('subjectId').equals(subjectId).sortBy('order');
  if (ch.some((c) => c.status !== 'ready')) throw new Error('快速學習有章節失敗');
  return ch;
}

const PROFILES = {
  // 第 1 輪：第 1 章穩、第 2 章普通、第 3 章很弱；第 2 輪依計畫加強後第 3 章明顯進步
  'demo-stats': { types: { choice: 4, tf: 2, fill: 1, calc: 2, essay: 1 }, time: 50, r1: [0.9, 0.65, 0.2], r2: [0.9, 0.75, 0.65], seed: 7 },
  'demo-ds': { types: { choice: 4, tf: 2, fill: 2, calc: 1, essay: 1 }, time: 45, r1: [0.85, 0.35, 0.6], r2: [0.9, 0.7, 0.65], seed: 11 },
};

async function generateSubject(s) {
  const P = PROFILES[s.id];
  const rand = rng(P.seed);
  const now = Date.now();
  log(`== ${s.name} ==`);
  log('快速學習…');
  const chapters = await buildGuide(s.id);
  log(`  ${chapters.length} 章：${chapters.map((c) => `${c.title}（${c.cards?.length} 張卡）`).join('、')}`);
  log('出題風格分析…');
  const style = await analyzeStyle(s.id, { config });
  log('  ' + style.typeDistribution.map((t) => `${t.type} ${Math.round(t.ratio * 100)}%`).join(' '));

  log('第 1 輪模擬考出題…');
  const e1 = await createExam({ subjectId: s.id, chapterIds: chapters.map((c) => c.id), types: P.types, difficulty: 'mixed', timeLimit: P.time, title: `${s.name} 期中模擬考（第 1 輪）` }, { config, onStep: (x) => x && log('  ' + x) });
  log(`  ${e1.questions.length} 題，審題首輪通過 ${e1.reviewLog.stats.firstPass}/${e1.reviewLog.stats.requested}，重出 ${e1.reviewLog.stats.regenerated}，淘汰 ${e1.reviewLog.stats.dropped}`);
  const a1 = await takeAndGrade(e1, chapters, P.r1, rand, now - 6 * DAY);
  log(`  第 1 輪 ${Math.round(a1.score)} 分`);

  const wrongs = await db.wrongs.where('subjectId').equals(s.id).toArray();
  const toExplain = [...wrongs].sort((a, b) => (a.question.type === 'calc' ? -1 : 0) - (b.question.type === 'calc' ? -1 : 0)).slice(0, 3);
  for (const w of toExplain) {
    try { const ex = await explainWrong(w.id, { config }); log(`  講解錯題（${w.question.type}）引文核對：${ex.quoteVerified ? '通過' : '未通過'}`); } catch (e) { log('  ⚠ 講解失敗', e.message); }
  }

  log('規劃下一輪…');
  const plan1 = await planNextRound(s.id, { config });
  log('  ' + plan1.chapters.map((c) => `${c.title} ${c.questions}題/${c.difficulty}`).join('、'));
  const e2 = await examFromPlan(plan1.id, { config, onStep: (x) => x && log('  ' + x) });
  const a2 = await takeAndGrade(e2, chapters, P.r2, rand, now - 2 * DAY);
  log(`  第 2 輪 ${Math.round(a2.score)} 分（${e2.questions.length} 題）`);

  // 把時間往前移，讓儀表板的趨勢與日期看起來合理
  await db.exams.update(e1.id, { createdAt: now - 6 * DAY - 3600000 });
  await db.exams.update(e2.id, { createdAt: now - 2 * DAY - 3600000 });
  await db.plans.update(plan1.id, { createdAt: now - 6 * DAY + 600000, usedAt: now - 2 * DAY - 3600000, basedOn: { ...plan1.basedOn, lastAttemptAt: now - 6 * DAY } });

  // 前兩次錯題中，第 1 輪且第 2 輪同章答對的標成已掌握一部分，錯題本才有「已掌握」可看
  const w1 = await db.wrongs.where('subjectId').equals(s.id).filter((w) => w.attemptId === a1.id).toArray();
  for (const w of w1.slice(0, Math.min(2, Math.floor(w1.length / 3)))) await db.wrongs.update(w.id, { status: 'mastered' });

  log('再規劃一次（留給訪客看的待確認計畫）…');
  const plan2 = await planNextRound(s.id, { config });
  log('  ' + plan2.summary);

  if (s.id === 'demo-stats') {
    log('學習助理對話…');
    const history = [];
    const turns = ['我統計學哪裡最弱？幫我出 5 題練習', '信賴區間 95% 到底是什麼意思？為什麼不能說母體平均數有 95% 機率落在區間內？'];
    for (const q of turns) {
      history.push({ role: 'user', content: q, at: Date.now() });
      const res = await askAssistant(history, { config });
      history.push({ role: 'assistant', content: res.content, trace: res.trace, quiz: res.quiz, at: Date.now() });
      log(`  ${res.trace.map((t) => t.name).join(' → ')}`);
    }
    // 對話時間放在第 1 輪之後
    history.forEach((m, i) => { m.at = now - 5 * DAY + i * 90000; });
    await db.chats.put({ id: 'demo-chat-stats', title: turns[0].slice(0, 24), messages: history, updatedAt: history.at(-1).at, demo: true });
    // 助理出的練習卷也放在那個時間點
    const quizIds = history.filter((m) => m.quiz).map((m) => m.quiz.examId || m.quiz.id).filter(Boolean);
    for (const id of quizIds) await db.exams.update(id, { createdAt: now - 5 * DAY + 60000 });
  }
}

// 1. 寫入講義
await db.open();
const base = buildDemoBase();
for (const [t, rows] of Object.entries(base)) await db.table(t).bulkPut(rows);

// 2. 逐科產生
const targets = DEMO_SUBJECTS.filter((s) => !only || s.id === only);
for (const s of targets) await generateSubject(s);

// 3. 匯出（講義本身由原始碼產生，不放進 JSON）
const KEEP = ['chapters', 'styles', 'exams', 'attempts', 'wrongs', 'chats', 'plans'];
let tables = {};
if (only && fs.existsSync(OUT)) {
  const old = JSON.parse(fs.readFileSync(OUT, 'utf8')).tables || {};
  for (const t of KEEP) tables[t] = (old[t] || []).filter((r) => (r.subjectId ?? r.id) !== only && !(t === 'chats' && only === 'demo-stats'));
}
for (const t of KEEP) tables[t] = [...(tables[t] || []), ...(await db.table(t).toArray())];
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), model: 'gemini-3.5-flash-lite', tables }));
const size = (fs.statSync(OUT).size / 1024).toFixed(0);
log(`完成 → ${path.relative(ROOT, OUT)}（${size} KB）`, Object.fromEntries(KEEP.map((t) => [t, tables[t].length])));
